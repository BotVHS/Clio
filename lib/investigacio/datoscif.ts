/**
 * Client de xarxa de datoscif.es (NOMÉS servidor): ritme cortès, reintents,
 * detecció de bloqueig, memòria cau persistent (InvCacheFetch) i pont local.
 *
 * - Ritme: totes les peticions del procés passen per una sola cua amb
 *   concurrència INVESTIGACIO_DATOSCIF_CONCURRENCIA (2) i una pausa mínima de
 *   INVESTIGACIO_DATOSCIF_PAUSA_MS (1.200 ms) + soroll entre peticions.
 * - Bloqueig («Acceso restringido», 403/429, HTML on s'esperava JSON): no es desa
 *   a la memòria cau i s'activa un fre global de 5 minuts. Si hi ha un pont local
 *   connectat (lib/investigacio/pont.ts), la petició es fa per allà.
 * - Mode (INVESTIGACIO_DATOSCIF_MODE): «auto» (directe i, si bloqueja, pont),
 *   «directe» o «pont» (sempre pel pont).
 */

import { createHash } from "crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "../prisma";
import { logger } from "../logger";
import {
  DatoscifBloquejat, esBloqueig, parseActes, parseCarrecs, parseFitxa, parseSuggeriments, parseVinculacions,
} from "./datoscif-parse";
import { peticioPerPont, pontActiu } from "./pont";

const BASE = process.env.INVESTIGACIO_DATOSCIF_URL || "https://www.datoscif.es";
const PAUSA_MS = Number(process.env.INVESTIGACIO_DATOSCIF_PAUSA_MS) || 1200;
const CONCURRENCIA = Math.max(1, Number(process.env.INVESTIGACIO_DATOSCIF_CONCURRENCIA) || 2);
const MODE = (process.env.INVESTIGACIO_DATOSCIF_MODE || "auto") as "auto" | "directe" | "pont";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36";
const FRE_MS = 5 * 60_000;

/** Caducitat de la memòria cau per tipus de dada */
export const TTL = {
  suggeriments: 24 * 3600_000,
  vinculacions: 7 * 24 * 3600_000,
  carrecs: 7 * 24 * 3600_000,
  actes: 14 * 24 * 3600_000,
  fitxa: 30 * 24 * 3600_000,
} as const;

// ─── Cua de peticions ──────────────────────────────────────────────────────────

let actives = 0;
let ultimaSortida = 0;
const cua: (() => void)[] = [];
let freFins = 0;
const estadistiques = { peticions: 0, cau: 0, bloquejos: 0, pont: 0, ultimBloqueig: null as string | null };

export function estatClient() {
  return { ...estadistiques, freFins: freFins > Date.now() ? new Date(freFins).toISOString() : null, mode: MODE, pontActiu: pontActiu() };
}

async function torn<T>(fn: () => Promise<T>): Promise<T> {
  if (actives >= CONCURRENCIA) await new Promise<void>((r) => cua.push(r));
  actives++;
  try {
    const espera = ultimaSortida + PAUSA_MS + Math.random() * 600 - Date.now();
    ultimaSortida = Math.max(Date.now(), ultimaSortida + PAUSA_MS);
    if (espera > 0) await new Promise((r) => setTimeout(r, espera));
    return await fn();
  } finally {
    actives--;
    cua.shift()?.();
  }
}

interface Peticio {
  metode: "GET" | "POST";
  ruta: string;
  params: Record<string, string>;
}

async function directe(p: Peticio): Promise<{ status: number; cos: string }> {
  const cos = new URLSearchParams(p.params).toString();
  const ajax = p.ruta.endsWith(".ajax");
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 20_000);
  try {
    const r = await fetch(p.metode === "GET" && cos ? `${BASE}${p.ruta}?${cos}` : `${BASE}${p.ruta}`, {
      method: p.metode,
      headers: {
        "User-Agent": UA,
        Referer: `${BASE}/`,
        "Accept-Language": "es-ES,es;q=0.9,ca;q=0.8",
        Accept: ajax ? "application/json, text/javascript, */*; q=0.01" : "text/html,application/xhtml+xml",
        ...(ajax ? { "X-Requested-With": "XMLHttpRequest" } : {}),
        ...(p.metode === "POST" ? { "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8" } : {}),
      },
      body: p.metode === "POST" ? cos : undefined,
      signal: ctrl.signal,
      cache: "no-store",
    });
    return { status: r.status, cos: await r.text() };
  } finally {
    clearTimeout(t);
  }
}

/** Fa una petició (directa o pel pont) amb reintents; llança DatoscifBloquejat si cal */
async function xarxa(p: Peticio): Promise<string> {
  const esperaJson = p.ruta.endsWith(".ajax");
  const perPont = MODE === "pont" || (MODE === "auto" && freFins > Date.now() && pontActiu());
  if (!perPont && freFins > Date.now()) throw new DatoscifBloquejat();
  let darrerError: unknown = null;
  for (let intent = 0; intent < 3; intent++) {
    if (intent) await new Promise((r) => setTimeout(r, 2000 * 3 ** (intent - 1)));
    try {
      const r = await torn(() => (perPont ? peticioPerPont(p) : directe(p)));
      estadistiques.peticions++;
      if (perPont) estadistiques.pont++;
      if (esBloqueig(r.status, r.cos, esperaJson)) {
        estadistiques.bloquejos++;
        estadistiques.ultimBloqueig = new Date().toISOString();
        if (!perPont) {
          freFins = Date.now() + FRE_MS;
          logger.warn({ ruta: p.ruta, status: r.status }, "[investigacio] datoscif ha bloquejat el servidor");
          // Si hi ha pont, es reintenta per allà
          if (MODE === "auto" && pontActiu()) return xarxa(p);
        }
        throw new DatoscifBloquejat(perPont ? "datoscif també bloqueja el pont local" : undefined);
      }
      if (r.status >= 500) {
        darrerError = new Error(`datoscif ha respost ${r.status}`);
        continue;
      }
      if (r.status >= 400) throw new Error(`datoscif ha respost ${r.status}`);
      return r.cos;
    } catch (e) {
      if (e instanceof DatoscifBloquejat) throw e;
      darrerError = e;
    }
  }
  throw darrerError instanceof Error ? darrerError : new Error("Error de xarxa amb datoscif");
}

/** Petició amb memòria cau persistent */
async function amb(p: Peticio, ttl: number, forcar = false): Promise<string> {
  const ordenats = Object.keys(p.params).sort().map((k) => `${k}=${p.params[k]}`).join("&");
  const clau = createHash("sha256").update(`${p.metode} ${p.ruta}?${ordenats}`).digest("hex");
  if (!forcar) {
    const c = await prisma.invCacheFetch.findUnique({ where: { clau }, select: { cos: true, caducaAt: true } });
    if (c && c.caducaAt > new Date()) {
      estadistiques.cau++;
      return c.cos;
    }
  }
  const cos = await xarxa(p);
  const dades = { endpoint: p.ruta, params: p.params as Prisma.InputJsonValue, status: 200, cos, obtingutAt: new Date(), caducaAt: new Date(Date.now() + ttl) };
  await prisma.invCacheFetch.upsert({ where: { clau }, create: { clau, ...dades }, update: dades }).catch(() => null);
  return cos;
}

// ─── Crides de datoscif ────────────────────────────────────────────────────────

export async function cercaDatoscif(text: string) {
  const nombre = text.trim().slice(0, 120);
  if (nombre.length < 3) return [];
  return parseSuggeriments(await amb({ metode: "POST", ruta: "/sugerencias.ajax", params: { nombre, tipo: "autocompletar" } }, TTL.suggeriments));
}

export interface ParamsVinculacions {
  /** 1 actuals · 0 només antigues · 2 totes */
  activo: 0 | 1 | 2;
  /** 1 consellers/administradors · 2 qualsevol · 0 només apoderats */
  vinculacion: 0 | 1 | 2;
}

export async function vinculacions(slug: string, p: ParamsVinculacions, forcar = false) {
  return parseVinculacions(await amb({ metode: "POST", ruta: "/filtros.ajax", params: { tipo: "vinculaciones", url: slug, activo: String(p.activo), vinculacion: String(p.vinculacion) } }, TTL.vinculacions, forcar));
}

export async function carrecs(slug: string, tipus: "EMPRESA" | "PERSONA", pagina: number, activo: 0 | 1 | 2 = 2, forcar = false) {
  return parseCarrecs(await amb({
    metode: "POST", ruta: "/filtros.ajax",
    params: { tipo: "cargos", url: slug, pagina: String(pagina), activo: String(activo), cargo: "0", nombre: "", tipo_entidad: tipus === "PERSONA" ? "2" : "1" },
  }, TTL.carrecs, forcar));
}

export async function actes(slug: string, pagina: number, token: string, vinculacion: 1 | 2 | 3 = 3, forcar = false) {
  return parseActes(await amb({
    metode: "POST", ruta: "/filtros.ajax",
    params: { tipo: "actos", url: slug, pagina: String(pagina), acto: "0", vinculacion: String(vinculacion), token },
  }, TTL.actes, forcar));
}

export async function fitxa(slug: string, tipus: "EMPRESA" | "PERSONA", forcar = false) {
  const ruta = `/${tipus === "PERSONA" ? "directivo" : "empresa"}/${encodeURIComponent(slug)}`;
  return parseFitxa(await amb({ metode: "GET", ruta, params: {} }, TTL.fitxa, forcar));
}

export const urlFitxa = (slug: string, tipus: "EMPRESA" | "PERSONA") => `${BASE}/${tipus === "PERSONA" ? "directivo" : "empresa"}/${slug}`;
