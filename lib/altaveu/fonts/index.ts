/**
 * Altaveu v2 — fonts de recursos (paquet D; docs/altaveu/v2-pla.md §8).
 * `crearRecurs` és el contracte que fan servir A (POST /api/altaveu/projectes
 * amb `pleMunicipal`) i D (POST /api/altaveu/recursos). NOMÉS servidor.
 *
 * Cada origen té una implementació de `FontRecursos` (ple-municipal.ts,
 * parlament.ts, drive.ts, youtube.ts, pujada.ts i la biblioteca d'aquí).
 * Errors de permisos o de validació: `ErrorFont` (status + codi), que les rutes
 * tradueixen amb `respostaErrorFont`.
 */

import { existsSync } from "fs";
import path from "path";
import type { Prisma, VideoRecurs } from "@prisma/client";
import { prisma } from "../../prisma";
import { errorResponse } from "../../api-utils";
import type { OrigenRecursTipus, SegmentContext } from "../base";
import { comprovaAmbit } from "../edicio";
import { nivellProjecte, type ContextAltaveu } from "../acces";
import type { OrigenRecursInput } from "../api";
import { ADHESIUS, SONS } from "../cataleg";
import { ErrorFont, configRecursos, espaiLliureGb } from "./comu";
import { fontPleMunicipal, espaiDeSlug } from "./ple-municipal";
import { fontParlament } from "./parlament";
import { fontDrive } from "./drive";
import { fontYoutube } from "./youtube";
import { fontGravacio, fontPujada } from "./pujada";
import { fontArxiuExtern } from "./arxiu-extern";

export { ErrorFont } from "./comu";

/**
 * Entrada de la preparació: URL HTTP (amb capçaleres), fitxer local, o un
 * enllaç que cal resoldre amb yt-dlp (YouTube, plens). Camps opcionals afegits
 * pel paquet D: `ytdlp`, `temporal`, `maxDurada`.
 */
export type EntradaPreparacio =
  | { tipus: "url"; url: string; capcaleres?: Record<string, string>; inici?: number; fi?: number }
  | { tipus: "fitxer"; path: string; inici?: number; fi?: number; /** s'esborra en acabar */ temporal?: boolean }
  | { tipus: "ytdlp"; url: string; inici?: number; fi?: number; /** sense interval: durada màxima admesa (s) */ maxDurada?: number };

export interface FontRecursos<I> {
  origen: OrigenRecursTipus;
  /** Valida permisos i calcula hashOrigen; retorna un recurs reutilitzable si ja n'hi ha un que cobreix la petició */
  resol(ctx: ContextAltaveu, input: I): Promise<{ crear: Prisma.VideoRecursCreateInput } | { reutilitza: string; ampliar?: { inici: number; fi: number } }>;
  /** Obté el fitxer d'entrada (URL HTTP amb capçaleres, camí local o fitxer pujat) */
  entrada(recurs: VideoRecurs, signal: AbortSignal): Promise<EntradaPreparacio>;
  /** Transcripció i parlants en temps del recurs, si n'hi ha */
  transcripcio?(recurs: VideoRecurs): Promise<{ segments: SegmentContext[]; parla: Array<[number, number]> } | null>;
}

export interface OpcionsCrearRecurs {
  /** Àmbit municipal (slug) quan l'origen no el fixa (pujades, YouTube…) */
  espaiSlug?: string | null;
  /** Projecte on s'afegirà (per comprovar l'àmbit abans de crear-lo) */
  projecteId?: string | null;
  nom?: string;
}

// ─── Biblioteca (sons i formes lliures de drets) ──────────────────────────────

export interface DefBiblioteca {
  clau: string;
  nom: string;
  tipus: "AUDIO" | "IMATGE";
  /** Camí dins de public/ («/altaveu/so/…») */
  fitxer: string;
  llicencia: string;
  categoria: "musica" | "efecte" | "forma";
}

/** Recursos BIBLIOTECA: sons de lib/altaveu/cataleg.ts (SONS) i adhesius de forma. Els emoji no són recursos (PNG directe). */
export const BIBLIOTECA: DefBiblioteca[] = [
  ...SONS.map((s) => ({ clau: s.clau, nom: s.nom, tipus: "AUDIO" as const, fitxer: s.fitxer, llicencia: s.llicencia, categoria: s.tipus })),
  ...ADHESIUS.filter((a) => a.tipus === "forma").map((a) => ({ clau: a.id, nom: a.nom, tipus: "IMATGE" as const, fitxer: a.fitxer, llicencia: "CC0", categoria: "forma" as const })),
];

export function dirPublic(): string {
  const candidats = [process.env.ALTAVEU_PUBLIC_DIR, path.join(process.cwd(), "public"), "/app/public"];
  for (const c of candidats) if (c && existsSync(c)) return c;
  return path.join(process.cwd(), "public");
}

export const fontBiblioteca: FontRecursos<{ tipus: "BIBLIOTECA"; clau: string }> = {
  origen: "BIBLIOTECA",
  async resol(_ctx, input) {
    const def = BIBLIOTECA.find((b) => b.clau === input.clau);
    if (!def) throw new ErrorFont("Element de la biblioteca no trobat", 404, "NOT_FOUND");
    const existent = await prisma.videoRecurs.findFirst({ where: { origenTipus: "BIBLIOTECA", origenRef: def.clau }, select: { id: true } });
    if (existent) return { reutilitza: existent.id };
    return { crear: dadesBiblioteca(def) };
  },
  async entrada(recurs) {
    const def = BIBLIOTECA.find((b) => b.clau === recurs.origenRef);
    if (!def) throw new Error("Element de la biblioteca desconegut");
    const abs = path.join(dirPublic(), def.fitxer.replace(/^\/+/, ""));
    if (!existsSync(abs)) throw new Error(`Falta el fitxer de la biblioteca: ${def.fitxer}`);
    return { tipus: "fitxer", path: abs };
  },
};

function dadesBiblioteca(def: DefBiblioteca): Prisma.VideoRecursCreateInput {
  return {
    tipus: def.tipus,
    nom: def.nom,
    visibilitat: "ORGANITZACIO",
    origenTipus: "BIBLIOTECA",
    origenRef: def.clau,
    hashOrigen: def.clau,
    origenMeta: { llicencia: def.llicencia, categoria: def.categoria, fitxer: def.fitxer } as Prisma.InputJsonValue,
    teAudio: def.tipus === "AUDIO",
    estat: "PENDENT",
    fase: "A la cua",
  };
}

const gBib = globalThis as unknown as { __altaveuBiblioteca?: Promise<number> };

/**
 * Sembra els recursos BIBLIOTECA que falten (globals, sense quota) i els
 * encua. Idempotent; un cop per procés si no es força.
 */
export function sembraBiblioteca(forca = false): Promise<number> {
  if (!forca && gBib.__altaveuBiblioteca) return gBib.__altaveuBiblioteca;
  gBib.__altaveuBiblioteca = (async () => {
    const existents = await prisma.videoRecurs.findMany({ where: { origenTipus: "BIBLIOTECA" }, select: { id: true, origenRef: true, estat: true } });
    const perClau = new Map(existents.map((e) => [e.origenRef, e]));
    const { encuarPreparacio } = await import("../cua");
    let n = 0;
    for (const def of BIBLIOTECA) {
      const e = perClau.get(def.clau);
      if (e && e.estat !== "ERROR") continue;
      if (!existsSync(path.join(dirPublic(), def.fitxer.replace(/^\/+/, "")))) continue;
      const r = e
        ? await prisma.videoRecurs.update({ where: { id: e.id }, data: { estat: "PENDENT", error: null, fase: "A la cua", intents: { increment: 1 } } })
        : await prisma.videoRecurs.create({ data: dadesBiblioteca(def) });
      await encuarPreparacio(r.id, r.intents);
      n++;
    }
    return n;
  })().catch((err) => {
    gBib.__altaveuBiblioteca = undefined;
    throw err;
  });
  return gBib.__altaveuBiblioteca;
}

// ─── Registre ─────────────────────────────────────────────────────────────────

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const FONTS: Partial<Record<OrigenRecursTipus, FontRecursos<any>>> = {
  PLE_MUNICIPAL: fontPleMunicipal,
  PLE_PARLAMENT: fontParlament,
  DRIVE: fontDrive,
  YOUTUBE: fontYoutube,
  PUJADA: fontPujada,
  GRAVACIO: fontGravacio,
  BIBLIOTECA: fontBiblioteca,
  // v3 (P5, E5): Pexels / Pixabay
  ARXIU_EXTERN: fontArxiuExtern,
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function fontDe(origen: string): FontRecursos<any> | null {
  return FONTS[origen as OrigenRecursTipus] ?? null;
}

// ─── Quotes ───────────────────────────────────────────────────────────────────

/** Error si no hi ha prou espai (disc, quota de l'espai o de l'usuari). */
export async function comprovaQuota(userId: string, espaiId: string | null): Promise<void> {
  const cfg = configRecursos();
  const lliure = await espaiLliureGb();
  if (lliure !== null && lliure < cfg.minLliureGb) throw new ErrorFont(`No hi ha prou espai al disc del servidor (${lliure.toFixed(1)} GB lliures)`, 507, "INSUFFICIENT_STORAGE");
  const max = espaiId ? cfg.maxGbEspai : cfg.maxGbUsuari;
  if (max <= 0) return;
  const r = await prisma.videoRecurs.aggregate({
    where: espaiId ? { espaiMunicipalId: espaiId } : { propietariId: userId, espaiMunicipalId: null, origenTipus: { not: "BIBLIOTECA" } },
    _sum: { mida: true },
  });
  const us = Number(r._sum.mida ?? 0) / 1024 ** 3;
  if (us >= max) {
    throw new ErrorFont(
      `S'ha arribat a la quota d'Altaveu ${espaiId ? "d'aquest espai" : "personal"} (${us.toFixed(1)} de ${max} GB): elimina mitjans que ja no facis servir`,
      507,
      "QUOTA",
    );
  }
}

// ─── Crear ────────────────────────────────────────────────────────────────────

function espaiDeCrear(c: Prisma.VideoRecursCreateInput): string | null {
  return c.espaiMunicipal?.connect?.id ?? null;
}

/**
 * Crea (o reutilitza i, si cal, amplia) un recurs i l'encua per preparar-lo.
 * Llança `ErrorFont` si l'usuari no té permís per a l'origen o l'àmbit és
 * incompatible amb el projecte (422 AMBIT_INCOMPATIBLE).
 */
export async function crearRecurs(ctx: ContextAltaveu, origen: OrigenRecursInput, opcions: OpcionsCrearRecurs = {}): Promise<{ recurs: VideoRecurs; reutilitzat: boolean }> {
  const font = fontDe(origen.tipus);
  if (!font) throw new ErrorFont("Origen no admès", 400, "VALIDATION_ERROR");
  let espaiId: string | null = null;
  if (opcions.espaiSlug) {
    const e = espaiDeSlug(ctx, opcions.espaiSlug);
    if (!e) throw new ErrorFont("Espai no trobat", 404, "NOT_FOUND");
    espaiId = e.id;
  }

  let projecte: { id: string; espaiMunicipalId: string | null; visibilitat: string } | null = null;
  if (opcions.projecteId) {
    const p = await prisma.videoProjecte.findUnique({
      where: { id: opcions.projecteId },
      select: { id: true, propietariId: true, espaiMunicipalId: true, visibilitat: true, membres: { select: { userId: true, rol: true } } },
    });
    if (!p || nivellProjecte(ctx, p) === "NONE") throw new ErrorFont("Projecte no trobat", 404, "NOT_FOUND");
    if (nivellProjecte(ctx, p) !== "EDIT") throw new ErrorFont("No pots editar aquest projecte", 403, "FORBIDDEN");
    projecte = p;
    // Un recurs nou sense àmbit explícit dins d'un projecte amb àmbit hereta l'espai
    if (!espaiId && p.espaiMunicipalId && origen.tipus !== "PLE_PARLAMENT" && origen.tipus !== "BIBLIOTECA") espaiId = p.espaiMunicipalId;
  }

  const r = await font.resol(ctx, { ...origen, espaiId, nom: opcions.nom });
  const { encuarPreparacio } = await import("../cua");
  let recurs: VideoRecurs;
  let reutilitzat: boolean;

  if ("reutilitza" in r) {
    const existent = await prisma.videoRecurs.findUnique({ where: { id: r.reutilitza } });
    if (!existent) throw new ErrorFont("Recurs no trobat", 404, "NOT_FOUND");
    comprovaAmbitProjecte(projecte, existent.espaiMunicipalId);
    recurs = existent;
    reutilitzat = true;
    if (r.ampliar) recurs = await demanaAmpliacio(existent, r.ampliar, encuarPreparacio);
  } else {
    comprovaAmbitProjecte(projecte, espaiDeCrear(r.crear));
    if (origen.tipus !== "BIBLIOTECA") await comprovaQuota(ctx.userId, espaiDeCrear(r.crear));
    recurs = await prisma.videoRecurs.create({ data: r.crear });
    reutilitzat = false;
    await encuarPreparacio(recurs.id, 0);
  }

  if (projecte) await afegeixAProjecte(projecte, recurs);
  return { recurs, reutilitzat };
}

function comprovaAmbitProjecte(projecte: { espaiMunicipalId: string | null } | null, espaiRecurs: string | null): void {
  if (!projecte) return;
  const a = comprovaAmbit(projecte.espaiMunicipalId, [espaiRecurs]);
  if (!a.ok) throw new ErrorFont("No es poden barrejar mitjans de dos municipis en un mateix projecte", 422, "AMBIT_INCOMPATIBLE", { espais: a.error.espais });
}

/** Afegeix el recurs als mitjans del projecte i, si cal, el projecte adopta l'àmbit (§3.5, regla 3). */
export async function afegeixAProjecte(projecte: { id: string; espaiMunicipalId: string | null; visibilitat: string }, recurs: Pick<VideoRecurs, "id" | "espaiMunicipalId">): Promise<void> {
  await prisma.videoProjecteRecurs.upsert({
    where: { projecteId_recursId: { projecteId: projecte.id, recursId: recurs.id } },
    create: { projecteId: projecte.id, recursId: recurs.id },
    update: {},
  });
  if (!projecte.espaiMunicipalId && recurs.espaiMunicipalId) {
    await prisma.videoProjecte.update({
      where: { id: projecte.id },
      data: { espaiMunicipalId: recurs.espaiMunicipalId, ...(projecte.visibilitat === "ORGANITZACIO" ? { visibilitat: "ESPAI" } : {}) },
    });
  }
}

/**
 * Amplia l'interval descarregat d'un recurs. PENDENT: només s'estén l'interval
 * (encara no s'ha descarregat). LLEST: AMPLIANT i s'encua (els fitxers actuals
 * continuen vàlids fins que acabi). Altres estats: no es toca.
 */
export async function demanaAmpliacio(
  recurs: VideoRecurs,
  iv: { inici: number; fi: number },
  encua: (id: string, intent: number, ampliar?: { inici: number; fi: number } | null) => Promise<void>,
): Promise<VideoRecurs> {
  const inici = Math.min(iv.inici, recurs.origenInici ?? iv.inici);
  const fi = Math.max(iv.fi, recurs.origenFi ?? iv.fi);
  if (recurs.origenInici != null && recurs.origenFi != null && inici >= recurs.origenInici - 0.05 && fi <= recurs.origenFi + 0.05) return recurs;
  if (recurs.estat === "PENDENT") {
    return prisma.videoRecurs.update({ where: { id: recurs.id }, data: { origenInici: inici, origenFi: fi, fitxerOffset: inici } });
  }
  if (recurs.estat !== "LLEST") return recurs;
  const r = await prisma.videoRecurs.updateMany({ where: { id: recurs.id, estat: "LLEST" }, data: { estat: "AMPLIANT", progres: 0, fase: "A la cua", error: null, intents: { increment: 1 } } });
  if (!r.count) return recurs;
  const nou = await prisma.videoRecurs.findUniqueOrThrow({ where: { id: recurs.id } });
  await encua(recurs.id, nou.intents, { inici, fi });
  return nou;
}

// ─── Rutes ────────────────────────────────────────────────────────────────────

/** Resposta HTTP d'un ErrorFont (o null si no ho és). */
export function respostaErrorFont(err: unknown): Response | null {
  if (!(err instanceof ErrorFont)) return null;
  if (err.extra && Object.keys(err.extra).length) {
    return Response.json({ error: err.message, code: err.codi, codi: err.codi, ...err.extra }, { status: err.status });
  }
  if (err.codi === "AMBIT_INCOMPATIBLE") return Response.json({ error: err.message, code: err.codi, codi: err.codi }, { status: 422 });
  return errorResponse(err.message, err.codi, err.status);
}
