/**
 * Terminis parlamentaris — part amb BD. NOMÉS servidor.
 *
 * Les rutes (app/api/terminis/**) són embolcalls prims d'aquestes funcions
 * (permisos del mòdul "agenda" + auditoria); així la lògica es pot provar amb
 * tsx contra una BD real sense passar per NextAuth.
 *
 * Regles:
 *  - Tothom amb "agenda" VIEW veu tots els terminis (calendari compartit).
 *  - Editen (i vinculen documents) el creador i els ADMIN (a més d'"agenda" EDIT,
 *    que comprova la ruta).
 *  - Els documents vinculats només es mostren si l'usuari els pot veure
 *    (getNodesAccess); els altres es compten a `documentsOcults`.
 */

import { esAdminOMaster } from "./roles";
import type { Prisma, Role } from "@prisma/client";
import { prisma } from "./prisma";
import { getNodeAccess, getNodesAccess } from "./drive-access";
import { hasPermission } from "./permissions";
import { notify } from "./notificacions";
import { logger } from "./logger";
import {
  dueRecordatori,
  formatTerminiDateTime,
  recordatoriTitol,
  recordatoriWindow,
  TERMINI_TIPUS_INFO,
  type RecordatoriTipus,
  type TerminiInput,
  type TerminiTipusKey,
} from "./terminis-core";

export interface TerminiViewer {
  id: string;
  role: Role;
}

export interface TerminiDocumentDTO {
  id: string;
  nom: string;
  mimetype: string | null;
  mida: string | null;
  resumIA: string | null;
}

export interface TerminiDTO {
  id: string;
  tipus: TerminiTipusKey;
  titol: string;
  descripcio: string | null;
  data: string;
  comissio: { id: string; nom: string; color: string } | null;
  numTram: string | null;
  font: "MANUAL" | "AUTO";
  externalId: string | null;
  creatPer: { id: string; name: string } | null;
  seguidors: { id: string; name: string }[];
  documents: TerminiDocumentDTO[];
  documentsOcults: number;
  canEdit: boolean;
  createdAt: string;
}

const terminiInclude = {
  comissio: { select: { id: true, nom: true, color: true } },
  creatPer: { select: { id: true, name: true } },
  documents: {
    orderBy: { createdAt: "asc" },
    select: {
      node: {
        select: { id: true, nom: true, mimetype: true, mida: true, resumIA: true, tipus: true, eliminat: true },
      },
    },
  },
} satisfies Prisma.TerminiParlamentariInclude;

type TerminiRow = Prisma.TerminiParlamentariGetPayload<{ include: typeof terminiInclude }>;

export function canEditTermini(viewer: TerminiViewer, t: { creatPerId: string | null }): boolean {
  return esAdminOMaster(viewer.role) || (!!t.creatPerId && t.creatPerId === viewer.id);
}

/** Serialitza una llista de terminis filtrant els documents que l'usuari no pot veure. */
async function toDTOs(viewer: TerminiViewer, rows: TerminiRow[]): Promise<TerminiDTO[]> {
  const nodeIds = Array.from(new Set(rows.flatMap((r) => r.documents.map((d) => d.node.id))));
  const access = nodeIds.length ? await getNodesAccess(viewer, nodeIds) : new Map();
  const seguidorIds = Array.from(new Set(rows.flatMap((r) => r.seguidors)));
  const users = seguidorIds.length
    ? await prisma.user.findMany({ where: { id: { in: seguidorIds } }, select: { id: true, name: true } })
    : [];
  const userMap = new Map(users.map((u) => [u.id, u]));

  return rows.map((r) => {
    const visible = r.documents.filter((d) => !d.node.eliminat && access.get(d.node.id)?.canView);
    return {
      id: r.id,
      tipus: r.tipus as TerminiTipusKey,
      titol: r.titol,
      descripcio: r.descripcio,
      data: r.data.toISOString(),
      comissio: r.comissio,
      numTram: r.numTram,
      font: r.font,
      externalId: r.externalId,
      creatPer: r.creatPer,
      seguidors: r.seguidors.map((id) => userMap.get(id)).filter((u): u is { id: string; name: string } => !!u),
      documents: visible.map((d) => ({
        id: d.node.id,
        nom: d.node.nom,
        mimetype: d.node.mimetype,
        mida: d.node.mida != null ? d.node.mida.toString() : null,
        resumIA: d.node.resumIA,
      })),
      documentsOcults: r.documents.length - visible.length,
      canEdit: canEditTermini(viewer, r),
      createdAt: r.createdAt.toISOString(),
    };
  });
}

export interface ListFilters {
  from?: Date;
  to?: Date;
  tipus?: TerminiTipusKey[];
  comissioId?: string;
  /** Només els terminis vinculats a aquest node (l'accés al node es comprova abans) */
  nodeId?: string;
  q?: string;
}

export const MAX_LIST = 500;

export async function listTerminis(viewer: TerminiViewer, f: ListFilters): Promise<TerminiDTO[]> {
  const where: Prisma.TerminiParlamentariWhereInput = {
    ...(f.from || f.to ? { data: { ...(f.from ? { gte: f.from } : {}), ...(f.to ? { lt: f.to } : {}) } } : {}),
    ...(f.tipus?.length ? { tipus: { in: f.tipus } } : {}),
    ...(f.comissioId ? { comissioId: f.comissioId } : {}),
    ...(f.nodeId ? { documents: { some: { nodeId: f.nodeId } } } : {}),
    ...(f.q ? { OR: [{ titol: { contains: f.q, mode: "insensitive" } }, { numTram: { contains: f.q, mode: "insensitive" } }] } : {}),
  };
  const rows = await prisma.terminiParlamentari.findMany({
    where,
    include: terminiInclude,
    orderBy: { data: "asc" },
    take: MAX_LIST,
  });
  return toDTOs(viewer, rows);
}

export async function getTermini(viewer: TerminiViewer, id: string): Promise<TerminiDTO | null> {
  const row = await prisma.terminiParlamentari.findUnique({ where: { id }, include: terminiInclude });
  if (!row) return null;
  return (await toDTOs(viewer, [row]))[0];
}

/** Només ids d'usuaris existents i actius. */
async function sanitizeSeguidors(ids: string[] | undefined): Promise<string[] | undefined> {
  if (ids === undefined) return undefined;
  if (!ids.length) return [];
  const users = await prisma.user.findMany({ where: { id: { in: ids }, active: true }, select: { id: true } });
  const ok = new Set(users.map((u) => u.id));
  return ids.filter((id) => ok.has(id));
}

async function assertComissio(comissioId: string | null | undefined): Promise<boolean> {
  if (!comissioId) return true;
  return !!(await prisma.comissio.findUnique({ where: { id: comissioId }, select: { id: true } }));
}

export type MutResult<T> =
  | { ok: true; value: T }
  | { ok: false; status: 400 | 403 | 404; error: string };

export async function createTermini(viewer: TerminiViewer, input: Partial<TerminiInput>): Promise<MutResult<TerminiDTO>> {
  if (!input.tipus || !input.titol || !input.data) return { ok: false, status: 400, error: "Falten camps obligatoris" };
  if (!(await assertComissio(input.comissioId))) return { ok: false, status: 400, error: "Comissió inexistent" };
  const created = await prisma.terminiParlamentari.create({
    data: {
      tipus: input.tipus,
      titol: input.titol,
      descripcio: input.descripcio ?? null,
      data: input.data,
      comissioId: input.comissioId ?? null,
      numTram: input.numTram ?? null,
      font: "MANUAL",
      creatPerId: viewer.id,
      seguidors: (await sanitizeSeguidors(input.seguidors)) ?? [],
    },
    select: { id: true },
  });
  return { ok: true, value: (await getTermini(viewer, created.id))! };
}

export async function updateTermini(
  viewer: TerminiViewer,
  id: string,
  input: Partial<TerminiInput>
): Promise<MutResult<TerminiDTO>> {
  const t = await prisma.terminiParlamentari.findUnique({ where: { id }, select: { id: true, creatPerId: true, data: true } });
  if (!t) return { ok: false, status: 404, error: "Termini no trobat" };
  if (!canEditTermini(viewer, t)) return { ok: false, status: 403, error: "Només el creador o un administrador poden editar aquest termini" };
  if (!(await assertComissio(input.comissioId))) return { ok: false, status: 400, error: "Comissió inexistent" };
  const seguidors = await sanitizeSeguidors(input.seguidors);
  const dataChanged = input.data && input.data.getTime() !== t.data.getTime();
  await prisma.$transaction([
    prisma.terminiParlamentari.update({
      where: { id },
      data: {
        ...(input.tipus ? { tipus: input.tipus } : {}),
        ...(input.titol ? { titol: input.titol } : {}),
        ...(input.descripcio !== undefined ? { descripcio: input.descripcio } : {}),
        ...(input.data ? { data: input.data } : {}),
        ...(input.comissioId !== undefined ? { comissioId: input.comissioId } : {}),
        ...(input.numTram !== undefined ? { numTram: input.numTram } : {}),
        ...(seguidors !== undefined ? { seguidors } : {}),
      },
    }),
    // Si canvia la data, els recordatoris s'han de tornar a enviar
    ...(dataChanged ? [prisma.terminiRecordatori.deleteMany({ where: { terminiId: id } })] : []),
  ]);
  return { ok: true, value: (await getTermini(viewer, id))! };
}

export async function deleteTermini(viewer: TerminiViewer, id: string): Promise<MutResult<{ titol: string }>> {
  const t = await prisma.terminiParlamentari.findUnique({ where: { id }, select: { id: true, creatPerId: true, titol: true } });
  if (!t) return { ok: false, status: 404, error: "Termini no trobat" };
  if (!canEditTermini(viewer, t)) return { ok: false, status: 403, error: "Només el creador o un administrador poden eliminar aquest termini" };
  await prisma.terminiParlamentari.delete({ where: { id } });
  return { ok: true, value: { titol: t.titol } };
}

export const MAX_DOCUMENTS = 50;

export async function linkDocument(viewer: TerminiViewer, id: string, nodeId: string): Promise<MutResult<TerminiDTO>> {
  const t = await prisma.terminiParlamentari.findUnique({
    where: { id },
    select: { id: true, creatPerId: true, _count: { select: { documents: true } } },
  });
  if (!t) return { ok: false, status: 404, error: "Termini no trobat" };
  if (!canEditTermini(viewer, t)) return { ok: false, status: 403, error: "Només el creador o un administrador poden vincular documents" };
  const access = await getNodeAccess(viewer, nodeId);
  if (!access.canView) return { ok: false, status: 404, error: "Fitxer no trobat" };
  const node = await prisma.driveNode.findUnique({ where: { id: nodeId }, select: { tipus: true, eliminat: true } });
  if (!node || node.eliminat) return { ok: false, status: 404, error: "Fitxer no trobat" };
  if (node.tipus !== "FITXER") return { ok: false, status: 400, error: "Només es poden vincular fitxers" };
  if (t._count.documents >= MAX_DOCUMENTS) return { ok: false, status: 400, error: `Com a màxim ${MAX_DOCUMENTS} documents per termini` };
  await prisma.terminiDocument.createMany({ data: [{ terminiId: id, nodeId }], skipDuplicates: true });
  return { ok: true, value: (await getTermini(viewer, id))! };
}

export async function unlinkDocument(viewer: TerminiViewer, id: string, nodeId: string): Promise<MutResult<TerminiDTO>> {
  const t = await prisma.terminiParlamentari.findUnique({ where: { id }, select: { id: true, creatPerId: true } });
  if (!t) return { ok: false, status: 404, error: "Termini no trobat" };
  if (!canEditTermini(viewer, t)) return { ok: false, status: 403, error: "Només el creador o un administrador poden treure documents" };
  const res = await prisma.terminiDocument.deleteMany({ where: { terminiId: id, nodeId } });
  if (!res.count) return { ok: false, status: 404, error: "El document no està vinculat" };
  return { ok: true, value: (await getTermini(viewer, id))! };
}

// ─── Recordatoris ────────────────────────────────────────────────────────────

/**
 * Destinataris d'un termini: creador + propietaris dels documents vinculats +
 * seguidors. Només usuaris actius, no "només MCP" i amb accés a l'agenda.
 */
export async function terminiDestinataris(t: {
  creatPerId: string | null;
  seguidors: string[];
  documents: { node: { ownerId: string | null; eliminat: boolean } }[];
}): Promise<string[]> {
  const ids = new Set<string>();
  if (t.creatPerId) ids.add(t.creatPerId);
  for (const s of t.seguidors) ids.add(s);
  for (const d of t.documents) if (d.node.ownerId && !d.node.eliminat) ids.add(d.node.ownerId);
  if (!ids.size) return [];
  const users = await prisma.user.findMany({
    where: { id: { in: Array.from(ids) }, active: true, mcpOnly: false, municipiOnly: false },
    select: { id: true, role: true },
  });
  const allowed = await Promise.all(users.map(async (u) => ((await hasPermission(u.id, u.role, "agenda", "VIEW")) ? u.id : null)));
  return allowed.filter((u): u is string => !!u);
}

export interface RecordatorisStats {
  terminis: number;
  enviats: number;
}

/**
 * Envia els recordatoris pendents (72 h, 24 h, el mateix dia). Idempotent:
 * TerminiRecordatori (PK termini+usuari+tipus) evita repeticions encara que
 * s'executi diverses vegades o en paral·lel.
 */
export async function sendTerminiRecordatoris(now = new Date()): Promise<RecordatorisStats> {
  const w = recordatoriWindow(now);
  const terminis = await prisma.terminiParlamentari.findMany({
    where: { data: { gt: w.from, lte: w.to } },
    select: {
      id: true, titol: true, tipus: true, data: true, creatPerId: true, seguidors: true,
      comissio: { select: { nom: true } },
      documents: { select: { node: { select: { ownerId: true, eliminat: true } } } },
    },
    take: 1000,
  });

  let enviats = 0;
  for (const t of terminis) {
    const tipus: RecordatoriTipus | null = dueRecordatori(t.data, now);
    if (!tipus) continue;
    try {
      const dest = await terminiDestinataris(t);
      if (!dest.length) continue;
      const already = await prisma.terminiRecordatori.findMany({
        where: { terminiId: t.id, tipus, userId: { in: dest } },
        select: { userId: true },
      });
      const done = new Set(already.map((r) => r.userId));
      const pending = dest.filter((u) => !done.has(u));
      if (!pending.length) continue;
      await prisma.terminiRecordatori.createMany({
        data: pending.map((userId) => ({ terminiId: t.id, userId, tipus, enviatAt: now })),
        skipDuplicates: true,
      });
      const info = TERMINI_TIPUS_INFO[t.tipus as TerminiTipusKey];
      enviats += await notify(pending, {
        tipus: "TERMINI",
        titol: recordatoriTitol(tipus, t.titol),
        cos: [info?.label, t.comissio?.nom, formatTerminiDateTime(t.data)].filter(Boolean).join(" · "),
        url: `/agenda?termini=${encodeURIComponent(t.id)}`,
        entitatId: t.id,
      });
    } catch (err) {
      logger.error({ err: String(err), terminiId: t.id }, "[terminis] Error enviant recordatoris");
    }
  }
  return { terminis: terminis.length, enviats };
}

/** Programa els recordatoris cada 30 minuts (vegeu instrumentation.ts). */
export function registerTerminisCron(cron: { schedule: (expr: string, fn: () => void | Promise<void>) => unknown }): void {
  let running = false;
  cron.schedule("*/30 * * * *", async () => {
    if (running) return;
    running = true;
    try {
      const stats = await sendTerminiRecordatoris();
      if (stats.enviats) logger.info(stats, "[terminis] Recordatoris enviats");
    } catch (err) {
      logger.error({ err: String(err) }, "[terminis] Error al cron de recordatoris");
    } finally {
      running = false;
    }
  });
  console.log("[scheduler] Terminis reminders scheduled every 30 minutes");
}
