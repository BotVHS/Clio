/**
 * Atles — utilitats compartides de les rutes app/api/atles/** (servidor).
 *
 * Patró de cada ruta: guarda(clau, nivell) → Zod → abast (potEditarAmbit) → Prisma
 * (409 si la revisió no quadra) → auditAtles() → despresDeCanvi() → JSON.
 */

import { NextResponse, type NextRequest } from "next/server";
import type { Session } from "next-auth";
import type { Prisma, Role } from "@prisma/client";
import type { z } from "zod";
import { checkPermission } from "./api-permissions";
import { errorResponse, zodErrorResponse } from "./api-utils";
import { audit, getClientIp, getUserAgent, type AuditAction } from "./audit-logger";
import type { PermLevel } from "./permissions-catalog";
import { abastAtles, arbreAtles, permisosAtles, permisosUi } from "./atles-access";
import { potEditar, potVeure, type AbastAtles, type AmbitNode } from "./atles-ambits";
import { instantaniaAtles, invalidaAtles, registraCanvisEstat, type InstantaniaAtles } from "./atles-dades";
import type { PermisosAtlesEfectius } from "./atles-privacitat";
import { construeixContext, type ContextAtles } from "./atles-resum";
import { aplicaGestio, calculaAlertes, type Alerta, type GestioAlerta } from "./atles-alertes";
import { calculaRadar } from "./atles-radar";
import { KM_PER_UNITAT, municipiRef } from "./territori-catalunya";
import type { AtlesAmbitRef, AtlesPermisos } from "./atles-contracte";
import { prisma } from "./prisma";
import { hashKey } from "./cache";
import { contextEspaiActiu } from "./atles-espai-context";
import { nivellClauAtles, nivellSuficient } from "./atles-espai";

export interface CtxApi {
  session: Session;
  userId: string;
  email: string | null;
  role: Role;
  perm: PermisosAtlesEfectius;
  abast: AbastAtles;
  req: NextRequest;
}

type Guarda = { ok: true; ctx: CtxApi } | { ok: false; response: Response };

/** checkPermission + permisos efectius de l'Atles + abast territorial. */
export async function guarda(req: NextRequest, clau: string, min: PermLevel = "VIEW"): Promise<Guarda> {
  // Des d'un espai municipal (/api/municipi/[slug]/atles/**): permisos i abast de l'espai
  const espai = contextEspaiActiu();
  if (espai) {
    if (!nivellSuficient(nivellClauAtles(espai.perm, clau), min)) return { ok: false, response: errorResponse("No tens permís per a aquesta acció a l'espai municipal", "FORBIDDEN", 403) };
    return { ok: true, ctx: { session: espai.session, userId: espai.userId, email: espai.email, role: espai.role, perm: espai.perm, abast: espai.abast, req } };
  }
  const perm = await checkPermission(clau, min);
  if (!perm.ok) return perm;
  const u = perm.session.user;
  const [permisos, abast] = await Promise.all([permisosAtles(u.id, u.role as Role), abastAtles(u.id, u.role as Role)]);
  return { ok: true, ctx: { session: perm.session, userId: u.id, email: u.email ?? null, role: u.role as Role, perm: permisos, abast, req } };
}

export const foraAbast = () => errorResponse("Aquest àmbit és fora del teu abast territorial", "FORA_ABAST", 403);
export const noTrobat = (que = "Element") => errorResponse(`${que} no trobat`, "NOT_FOUND", 404);
export const conflicte = <T>(actual: T) => NextResponse.json({ error: "Algú altre l'ha modificat mentrestant. Revisa els canvis i torna-ho a provar.", code: "CONFLICT", actual }, { status: 409 });

/** Llegeix i valida el cos JSON. */
export async function cos<S extends z.ZodTypeAny>(req: NextRequest, schema: S): Promise<{ ok: true; data: z.infer<S> } | { ok: false; response: Response }> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return { ok: false, response: errorResponse("Cos de la petició invàlid", "VALIDATION_ERROR", 400) };
  }
  const p = schema.safeParse(body);
  if (!p.success) return { ok: false, response: zodErrorResponse(p.error) };
  return { ok: true, data: p.data };
}

export function potVeureAmbit(ctx: CtxApi, ambitId: string): boolean {
  return potVeure(ctx.abast, ambitId);
}
export function potEditarAmbit(ctx: CtxApi, ambitId: string): boolean {
  return potEditar(ctx.abast, ambitId);
}

export async function ambitNode(ambitId: string): Promise<AmbitNode | null> {
  const { arbre } = await arbreAtles();
  return arbre.nodes.get(ambitId) ?? null;
}

export function ambitRef(a: Pick<AmbitNode, "id" | "tipus" | "codi" | "nom">): AtlesAmbitRef {
  return { id: a.id, tipus: a.tipus, codi: a.codi, nom: a.nom };
}

export async function ambitRefPerId(id: string | null | undefined): Promise<AtlesAmbitRef | null> {
  if (!id) return null;
  const a = await ambitNode(id);
  return a ? ambitRef(a) : null;
}

export async function auditAtles(ctx: CtxApi, action: AuditAction, resource: string, resourceId: string | null, details?: Record<string, unknown>, extra: { severity?: "INFO" | "WARN"; outcome?: "SUCCESS" | "FAILURE" } = {}): Promise<void> {
  await audit({
    userId: ctx.userId,
    userEmail: ctx.email,
    action,
    resource,
    resourceId,
    details: details ?? null,
    outcome: extra.outcome ?? "SUCCESS",
    severity: extra.severity ?? "INFO",
    ipAddress: getClientIp(ctx.req),
    userAgent: getUserAgent(ctx.req),
    // Des d'un espai municipal: també a l'auditoria de l'espai
    espaiId: contextEspaiActiu()?.espai.id ?? null,
  }).catch(() => null);
}

export const iso = (d: Date | null | undefined): string | null => (d ? d.toISOString() : null);
export const dia = (d: Date | null | undefined): string | null => (d ? d.toISOString().slice(0, 10) : null);
export const aData = (s: string | null | undefined): Date | null | undefined => (s === undefined ? undefined : s === null ? null : new Date(s.length === 10 ? `${s}T00:00:00Z` : s));

// ─── Context de càlcul (amb memòria per instantània) ─────────────────────────

export type AlertaGestionada = Alerta & { gestio: GestioAlerta | null; oculta: boolean };

export interface Calcul {
  inst: InstantaniaAtles;
  ctx: ContextAtles;
  /** Alertes visibles (sense les descartades ni les ajornades vigents) */
  alertes: AlertaGestionada[];
  /** Totes, amb la gestió */
  alertesTotes: AlertaGestionada[];
  radar: Map<string, number>;
}

// Un càlcul per instantània (la instantània es renova a cada invalidació o en caducar);
// es desa la promesa perquè les peticions simultànies no el repeteixin.
const calculs = new WeakMap<InstantaniaAtles, Promise<Calcul>>();

export async function calcul(eleccioId?: string | null): Promise<Calcul> {
  const inst = await instantaniaAtles({ eleccioId });
  let p = calculs.get(inst);
  if (!p) {
    p = calculaSobre(inst);
    calculs.set(inst, p);
    p.catch(() => calculs.delete(inst));
  }
  return p;
}

async function calculaSobre(inst: InstantaniaAtles): Promise<Calcul> {
  const ctx = construeixContext(inst.dades);
  const brutes = calculaAlertes(ctx);
  let gestio: GestioAlerta[] = [];
  try {
    gestio = (await prisma.atlesAlertaEstat.findMany({ select: { clau: true, estat: true, assignadaA: true, ajornadaFins: true, motiu: true } })) as GestioAlerta[];
  } catch {
    gestio = [];
  }
  const alertesTotes = aplicaGestio(brutes, gestio, inst.dades.avui, { incloureOcultes: true });
  const alertes = alertesTotes.filter((a) => !a.oculta);
  const radar = new Map(radarDe(ctx).map((r) => [r.ambitId, r.puntuacio]));
  return { inst, ctx, alertes, alertesTotes, radar };
}

// ─── Respostes de lectura en memòria cau ────────────────────────────────────

/**
 * Empremta de la visibilitat d'un usuari: dos usuaris amb els mateixos permisos
 * efectius i el mateix abast reben exactament la mateixa resposta.
 */
export function empremtaVisibilitat(ctx: Pick<CtxApi, "perm" | "abast">): string {
  const p = ctx.perm;
  const perm = [p.atles, p.organs, p.candidatures, p.persones, +p.importar, +p.exportar, +p.configuracio].join(",");
  const a = ctx.abast;
  const abast = a.total ? `T${+a.edicioTotal}` : [...a.arrels].sort().map((id) => (a.editables.has(id) ? `${id}*` : id)).join(",");
  return `${perm}|${abast}`;
}

/** Cos JSON ja serialitzat per instantània i clau (es descarta amb la instantània). */
const respostes = new WeakMap<InstantaniaAtles, Map<string, { cos: string; etag: string }>>();
const MAX_RESPOSTES_PER_INSTANTANIA = 500;

export interface Cronometre {
  /** Marca el final d'una fase (Server-Timing). */
  fase(nom: string): void;
  capcalera(): string;
}

export function cronometre(): Cronometre {
  const fases: Array<[string, number]> = [];
  const inici = performance.now();
  let darrer = inici;
  return {
    fase(nom) {
      const ara = performance.now();
      fases.push([nom, ara - darrer]);
      darrer = ara;
    },
    capcalera() {
      return [...fases.map(([n, d]) => `${n};dur=${d.toFixed(1)}`), `total;dur=${(performance.now() - inici).toFixed(1)}`].join(", ");
    },
  };
}

/**
 * Resposta JSON de lectura memoritzada per (instantània, clau): la primera petició
 * calcula i serialitza; les següents (mateixa clau, sense escriptures entremig)
 * només fan la guarda i tornen el cos desat. Amb ETag: 304 si el client ja el té.
 * La clau ha d'incloure tot el que fa variar la resposta (paràmetres i
 * empremtaVisibilitat de l'usuari).
 */
export async function respostaMemoritzada(
  req: NextRequest,
  c: Calcul,
  clau: string,
  construeix: () => unknown | Promise<unknown>,
  crono?: Cronometre
): Promise<Response> {
  let perInst = respostes.get(c.inst);
  if (!perInst) {
    perInst = new Map();
    respostes.set(c.inst, perInst);
  }
  let r = perInst.get(clau);
  if (r) crono?.fase("memoria");
  else {
    const cos = JSON.stringify(await construeix());
    const etag = `W/"a${c.inst.versio}-${c.inst.carregadaA.toString(36)}-${hashCurt(clau)}"`;
    r = { cos, etag };
    if (perInst.size >= MAX_RESPOSTES_PER_INSTANTANIA) perInst.clear();
    perInst.set(clau, r);
    crono?.fase("calcul");
  }
  const capcaleres: Record<string, string> = { "Cache-Control": "private, max-age=30", ETag: r.etag, Vary: "Cookie" };
  if (crono) capcaleres["Server-Timing"] = crono.capcalera();
  if (req.headers.get("if-none-match") === r.etag) return new Response(null, { status: 304, headers: capcaleres });
  return new Response(r.cos, { status: 200, headers: { ...capcaleres, "Content-Type": "application/json" } });
}

const hashCurt = (s: string): string => hashKey(s).slice(0, 16);

/** Radar d'oportunitat de tots els municipis (factors territorials agregats). */
export function radarDe(ctx: ContextAtles) {
  const d = ctx.ix.dades;
  const ordreMax = Math.max(1, ...ctx.ix.estatsActius.map((e) => e.ordre));
  const entrades = ctx.unitats
    .filter((id) => ctx.ambits.get(id)?.tipus === "MUNICIPI")
    .map((id) => {
      const a = ctx.ambits.get(id)!;
      const ind = ctx.ind.get(id)!;
      const ref = a.municipiIne ? municipiRef(a.municipiIne) : null;
      return {
        ambitId: id,
        poblacio: a.poblacio ?? null,
        pctVot: d.resultats.get(id)?.percentatge ?? null,
        estatOrdre: ctx.estat.get(id)?.estat?.ordre ?? 0,
        militancia: ind.afiliats + (d.parametres.comptarJovesComAfiliats ? 0 : ind.joves),
        c: ref?.c ?? null,
      };
    });
  return calculaRadar(entrades, { pesos: d.parametres.radarPesos, radiKm: d.parametres.radarRadiKm, kmPerUnitat: KM_PER_UNITAT, ordreMax });
}

/**
 * Després d'una modificació: invalida la memòria, recalcula i registra a l'historial
 * els canvis d'estat dels àmbits afectats.
 */
export async function despresDeCanvi(ctx: CtxApi | null, ambitIds: ReadonlyArray<string | null | undefined>, motiu?: string): Promise<void> {
  invalidaAtles();
  const ids = Array.from(new Set(ambitIds.filter((x): x is string => !!x)));
  if (!ids.length) return;
  try {
    const c = await calcul();
    const estats = new Map(ids.map((id) => {
      const e = c.ctx.estat.get(id) ?? null;
      return [id, e?.estat ? { clau: e.estat.clau, manual: e.manual } : null] as const;
    }));
    const n = await registraCanvisEstat(estats, c.inst.dades.implantacions, { ambitIds: ids, autorId: ctx?.userId ?? null, motiu, estatMinim: c.ctx.ix.estatsActius[0]?.clau });
    if (n) invalidaAtles();
  } catch {
    /* l'historial no ha de fer fallar l'operació */
  }
}

export async function permisosResposta(ctx: CtxApi): Promise<AtlesPermisos> {
  return permisosUi(ctx.perm, ctx.abast);
}

/** Filtre Prisma de l'abast per a persones (sense àmbit: només amb abast total). */
export function filtreAbastPersones(ctx: CtxApi): Prisma.AtlesPersonaWhereInput {
  if (ctx.abast.total) return {};
  return { ambitId: { in: Array.from(ctx.abast.visibles) } };
}

/** Pot veure una persona segons l'abast (àmbit de referència). */
export function potVeurePersona(ctx: CtxApi, ambitId: string | null): boolean {
  return ambitId ? potVeure(ctx.abast, ambitId) : ctx.abast.total;
}
