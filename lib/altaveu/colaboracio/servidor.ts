/**
 * Altaveu v3 · P7 — utilitats de servidor de la col·laboració (G1-G5). NOMÉS servidor.
 *
 * Antifiltració (docs/altaveu/v2-pla.md §3.5): tot el que surt cap a un usuari
 * (mencions, revisors, notificacions) es valida recalculant l'accés del
 * DESTINATARI al projecte amb les mateixes regles (`nivellProjecte`). Així una
 * menció no pot fer arribar res a algú d'un altre municipi ni a qui no veu el
 * projecte, i l'autocompletat no revela usuaris d'altres espais.
 */

import crypto from "crypto";
import type { Prisma, Role } from "@prisma/client";
import { prisma } from "../../prisma";
import { getEffectivePermissions } from "../../permissions";
import { isMasterMunicipi, rolPermisos } from "../../municipi-access";
import { fullMunicipiPermisos, municipiLevelAtLeast } from "../../municipi-permissions";
import { notify } from "../../notificacions";
import { urlProjecte } from "../db";
import { construeixContext, nivellProjecte, type ContextAltaveu, type NivellAltaveu, type ProjecteAcces } from "../acces";
import type { ComentariResum, ConfiguracioAltaveu, EnllacRevisioResum } from "../api-v3";
import { potEditarComentari, potEliminarComentari } from "./regles";

// ─── Context d'un altre usuari ────────────────────────────────────────────────

/** Context d'Altaveu d'un usuari qualsevol (destinatari d'una menció o d'una revisió). */
export async function contextAltaveuUsuari(userId: string): Promise<ContextAltaveu | null> {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, role: true, municipiOnly: true, active: true } });
  if (!u || u.active === false) return null;
  const municipiOnly = !!u.municipiOnly;
  const user = { id: u.id, role: u.role as Role, municipiOnly };
  const [globals, espais] = await Promise.all([
    municipiOnly ? Promise.resolve({} as Record<string, string>) : getEffectivePermissions(u.id, u.role),
    isMasterMunicipi(user)
      ? prisma.espaiMunicipal.findMany({ where: { actiu: true }, select: { id: true, slug: true } }).then((rows) => rows.map((r) => ({ ...r, permisos: fullMunicipiPermisos() })))
      : prisma.municipiMembre
          .findMany({ where: { userId: u.id, espai: { actiu: true } }, select: { espai: { select: { id: true, slug: true } }, rol: { select: { sistema: true, permisos: true } } } })
          .then((rows) => rows.map((r) => ({ id: r.espai.id, slug: r.espai.slug, permisos: rolPermisos(r.rol) }))),
  ]);
  return construeixContext(user, globals as Record<string, string>, espais);
}

/** Nivell d'accés d'un usuari a un projecte (NONE si no existeix o està inactiu). */
export async function nivellUsuariProjecte(userId: string, p: ProjecteAcces): Promise<NivellAltaveu> {
  const ctx = await contextAltaveuUsuari(userId);
  return ctx ? nivellProjecte(ctx, p) : "NONE";
}

/** Dels `userIds`, només els que poden veure el projecte (sense repetir; màx. 20). */
export async function usuarisAmbAcces(p: ProjecteAcces, userIds: string[]): Promise<string[]> {
  const unics = Array.from(new Set(userIds)).slice(0, 20);
  const out: string[] = [];
  for (const id of unics) if ((await nivellUsuariProjecte(id, p)) !== "NONE") out.push(id);
  return out;
}

/**
 * Candidats per a l'autocompletat de mencions i per sol·licitar una revisió:
 * propietari, membres i (segons la visibilitat) membres de l'espai amb
 * `altaveu ≥ VIEW` o usuaris de l'organització. Cada candidat es verifica amb
 * `nivellProjecte` del candidat (mai es retorna algú que no veu el projecte).
 */
export async function candidatsProjecte(p: ProjecteAcces & { id: string }, q: string, opcions: { nomesAprovadors?: boolean; excloure?: string[] } = {}): Promise<Array<{ id: string; name: string }>> {
  const text = q.trim().slice(0, 60);
  const filtreText: Prisma.UserWhereInput = text ? { OR: [{ name: { contains: text, mode: "insensitive" } }, { email: { contains: text, mode: "insensitive" } }] } : {};
  const ids = new Set<string>([...(p.propietariId ? [p.propietariId] : []), ...p.membres.map((m) => m.userId)]);
  if (p.espaiMunicipalId && p.visibilitat !== "PRIVAT") {
    const rows = await prisma.municipiMembre.findMany({
      where: { espaiId: p.espaiMunicipalId, espai: { actiu: true }, user: { active: true, ...filtreText } },
      select: { userId: true, rol: { select: { sistema: true, permisos: true } } },
      take: 200,
    });
    for (const m of rows) if (municipiLevelAtLeast(rolPermisos(m.rol).altaveu, "VIEW")) ids.add(m.userId);
  } else if (!p.espaiMunicipalId && p.visibilitat === "ORGANITZACIO") {
    const rows = await prisma.user.findMany({ where: { active: true, municipiOnly: false, mcpOnly: false, ...filtreText }, select: { id: true }, orderBy: { name: "asc" }, take: 60 });
    for (const u of rows) ids.add(u.id);
  }
  for (const x of opcions.excloure ?? []) ids.delete(x);
  const usuaris = await prisma.user.findMany({ where: { id: { in: Array.from(ids) }, active: true, ...filtreText }, select: { id: true, name: true }, orderBy: { name: "asc" }, take: 60 });
  const out: Array<{ id: string; name: string }> = [];
  for (const u of usuaris) {
    const ctx = await contextAltaveuUsuari(u.id);
    if (!ctx || nivellProjecte(ctx, p) === "NONE") continue;
    if (opcions.nomesAprovadors && !(p.espaiMunicipalId ? ctx.espais.get(p.espaiMunicipalId)?.aprovar : ctx.globalAprovar)) continue;
    out.push({ id: u.id, name: u.name ?? "" });
    if (out.length >= 12) break;
  }
  return out;
}

/** Noms dels usuaris (id → nom). */
export async function nomsUsuaris(ids: Array<string | null | undefined>): Promise<Map<string, string>> {
  const unics = Array.from(new Set(ids.filter((x): x is string => !!x)));
  if (!unics.length) return new Map();
  const rows = await prisma.user.findMany({ where: { id: { in: unics } }, select: { id: true, name: true } });
  return new Map(rows.map((r) => [r.id, r.name ?? ""]));
}

// ─── Notificacions ────────────────────────────────────────────────────────────

/**
 * Notificació ALTAVEU als destinataris que (encara) veuen el projecte, amb
 * l'enllaç correcte segons el compte (municipiOnly → muntatge de l'espai).
 */
export async function notificaProjecte(
  p: ProjecteAcces & { id: string; espaiMunicipal?: { slug: string } | null },
  destinataris: string[],
  payload: { titol: string; cos?: string | null; actorId: string | null; sufix?: string },
): Promise<number> {
  const amb = await usuarisAmbAcces(p, destinataris.filter((d) => d !== payload.actorId));
  if (!amb.length) return 0;
  const comptes = await prisma.user.findMany({ where: { id: { in: amb } }, select: { id: true, municipiOnly: true } });
  let n = 0;
  for (const u of comptes) {
    n += await notify([u.id], {
      tipus: "ALTAVEU",
      titol: payload.titol,
      cos: payload.cos ?? null,
      url: urlProjecte(p, { municipiOnly: u.municipiOnly }) + (payload.sufix ?? ""),
      entitatId: p.id,
      actorId: payload.actorId,
    });
  }
  return n;
}

// ─── Comentaris ───────────────────────────────────────────────────────────────

export const SELECT_COMENTARI = {
  id: true,
  projecteId: true,
  exportId: true,
  pareId: true,
  autorId: true,
  nomExtern: true,
  enllacId: true,
  sequenciaId: true,
  t: true,
  tFi: true,
  text: true,
  mencions: true,
  resolt: true,
  resoltPerId: true,
  resoltAt: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.VideoComentariSelect;

export type ComentariRow = Prisma.VideoComentariGetPayload<{ select: typeof SELECT_COMENTARI }>;

export async function comentarisResum(rows: ComentariRow[], userId: string, nivell: NivellAltaveu): Promise<ComentariResum[]> {
  const noms = await nomsUsuaris(rows.flatMap((r) => [r.autorId, r.resoltPerId, ...(r.mencions ?? [])]));
  const u = (id: string | null) => (id ? { id, name: noms.get(id) ?? "" } : null);
  return rows.map((r) => ({
    id: r.id,
    projecteId: r.projecteId,
    exportId: r.exportId,
    pareId: r.pareId,
    autor: u(r.autorId),
    nomExtern: r.nomExtern,
    sequenciaId: r.sequenciaId,
    t: r.t,
    tFi: r.tFi,
    text: r.text,
    mencions: (r.mencions ?? []).map((m) => ({ id: m, name: noms.get(m) ?? "" })),
    resolt: r.resolt,
    resoltPer: u(r.resoltPerId),
    resoltAt: r.resoltAt?.toISOString() ?? null,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
    editable: potEditarComentari(userId, r) || potEliminarComentari(userId, nivell, r),
  }));
}

// ─── Configuració (G2) ────────────────────────────────────────────────────────

/** Configuració de l'àmbit: la de l'espai per als projectes municipals; la de l'organització per a la resta. */
export async function configuracioDe(espaiMunicipalId: string | null): Promise<ConfiguracioAltaveu> {
  const row = espaiMunicipalId
    ? await prisma.videoConfiguracio.findUnique({ where: { espaiMunicipalId } })
    : await prisma.videoConfiguracio.findFirst({ where: { ambit: "ORGANITZACIO", espaiMunicipalId: null } });
  return {
    ambit: espaiMunicipalId ? "ESPAI" : "ORGANITZACIO",
    espaiMunicipalId,
    exigirAprovacio: !!row?.exigirAprovacio,
    dades: row?.dades && typeof row.dades === "object" && !Array.isArray(row.dades) ? (row.dades as Record<string, unknown>) : {},
  };
}

/** Pot canviar la configuració d'un àmbit: qui hi pot aprovar (municipal o global `altaveu.aprovar`). */
export function potConfigurar(ctx: ContextAltaveu, espaiMunicipalId: string | null): boolean {
  if (espaiMunicipalId) return !!ctx.espais.get(espaiMunicipalId)?.aprovar && ctx.espais.get(espaiMunicipalId)?.nivell === "EDIT";
  return !!ctx.globalAprovar && ctx.global === "EDIT";
}

// ─── Enllaços (G3) ────────────────────────────────────────────────────────────

export function nouTokenRevisio(): string {
  return crypto.randomBytes(32).toString("base64url");
}

export function hashTokenRevisio(token: string): string {
  return crypto.createHash("sha256").update(token, "utf8").digest("hex");
}

export const SELECT_ENLLAC = { id: true, exportId: true, nom: true, caducaAt: true, revocatAt: true, permetComentaris: true, accessos: true, darrerAccesAt: true, createdAt: true } satisfies Prisma.VideoEnllacRevisioSelect;

export function enllacResum(e: Prisma.VideoEnllacRevisioGetPayload<{ select: typeof SELECT_ENLLAC }>, url?: string): EnllacRevisioResum {
  return {
    id: e.id,
    exportId: e.exportId,
    nom: e.nom,
    caducaAt: e.caducaAt.toISOString(),
    revocatAt: e.revocatAt?.toISOString() ?? null,
    permetComentaris: e.permetComentaris,
    accessos: e.accessos,
    darrerAccesAt: e.darrerAccesAt?.toISOString() ?? null,
    createdAt: e.createdAt.toISOString(),
    ...(url ? { url } : {}),
  };
}
