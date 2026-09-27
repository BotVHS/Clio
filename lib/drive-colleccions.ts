/**
 * Col·leccions intel·ligents del Drive — part amb BD. NOMÉS servidor.
 *
 * Resol les parts de les regles que necessiten BD/índex (subarbre de carpeta,
 * cerca full-text o semàntica, compartits amb l'usuari), construeix el where
 * (lib/drive-colleccions-core.ts) i avalua la col·lecció per a qui la consulta:
 *  1. ids candidats (ordenats; màxim COLLECCIO_MAX_CANDIDATS)
 *  2. intersecció amb els nodes visibles (getNodesAccess) → total exacte
 *  3. pàgina demanada amb els camps de la graella/llista de /arxius
 */

import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { getNodeAccess, getNodesAccess, getSharedSubtreeIds, type DriveAccessUser } from "./drive-access";
import { isDriveAdmin } from "./drive-access-core";
import { getSubtree } from "./drive-tree";
import { searchDriveFullText, searchDriveSemantic } from "./drive-search";
import { withUserStars } from "./drive-stars";
import {
  buildColleccioWhere,
  COLLECCIO_MAX_CANDIDATS,
  type ColleccioRegles,
} from "./drive-colleccions-core";

/** Camps dels nodes (mateixos que GET /api/drive/nodes; mai rutaFisica/embedding/xifratge). */
export const COLLECCIO_NODE_SELECT = {
  id: true,
  nom: true,
  tipus: true,
  mimetype: true,
  mida: true,
  esCompartit: true,
  thumbPath: true,
  processatIA: true,
  resumIA: true,
  tags: true,
  paraulesClauIA: true,
  tagsSuggerits: true,
  carpetaSuggeridaId: true,
  estat: true,
  color: true,
  classificacio: true,
  ownerId: true,
  parentId: true,
  createdAt: true,
  updatedAt: true,
  bloquejatFins: true,
  bloquejatPer: { select: { id: true, name: true } },
  esPlantilla: true,
  marcaAigua: true,
  _count: { select: { fills: { where: { eliminat: false } } } },
} satisfies Prisma.DriveNodeSelect;

type NodeRow = Prisma.DriveNodeGetPayload<{ select: typeof COLLECCIO_NODE_SELECT }>;

/** Descendents vius (sense la carpeta mateixa ni res que pengi d'una carpeta a la paperera). */
export async function liveDescendantIds(rootId: string): Promise<string[]> {
  const rows = await getSubtree([rootId]);
  const byParent = new Map<string, typeof rows>();
  for (const r of rows) {
    if (!r.parentId) continue;
    const list = byParent.get(r.parentId) ?? [];
    list.push(r);
    byParent.set(r.parentId, list);
  }
  const out: string[] = [];
  const queue = [...(byParent.get(rootId) ?? [])];
  const seen = new Set<string>([rootId]);
  while (queue.length) {
    const r = queue.shift()!;
    if (seen.has(r.id) || r.eliminat) continue;
    seen.add(r.id);
    out.push(r.id);
    queue.push(...(byParent.get(r.id) ?? []));
  }
  return out;
}

export interface ColleccioResultat {
  nodes: Array<Record<string, unknown>>;
  total: number;
  page: number;
  pageSize: number;
  /** Hi havia més candidats dels que s'avaluen */
  truncat: boolean;
}

/** Ids visibles que compleixen les regles, en l'ordre de presentació. */
export async function resolveColleccioIds(
  user: DriveAccessUser,
  regles: ColleccioRegles
): Promise<{ ids: string[]; truncat: boolean }> {
  const isAdmin = isDriveAdmin(user);

  // Carpeta: només si l'usuari la pot veure; el filtre és el seu subarbre viu
  let subtreeIds: string[] | null = null;
  if (regles.carpetaId) {
    const acc = await getNodeAccess(user, regles.carpetaId);
    if (!acc.canView || acc.node?.tipus !== "CARPETA") return { ids: [], truncat: false };
    subtreeIds = await liveDescendantIds(regles.carpetaId);
    if (!subtreeIds.length) return { ids: [], truncat: false };
  }

  // Cerca a l'índex (els ids es filtren igualment pel where i per getNodesAccess)
  let textIds: string[] | null = null;
  if (regles.q) {
    const opts = { userId: user.id, isAdmin };
    textIds = regles.semantic
      ? await searchDriveSemantic(regles.q, { ...opts, limit: 200 })
      : (await searchDriveFullText(regles.q, { ...opts, limit: 1000 })).hits.map((h) => h.id);
  }

  const sharedIds = isAdmin ? [] : await getSharedSubtreeIds(user).catch(() => [] as string[]);
  const where = buildColleccioWhere(regles, { viewerId: user.id, isAdmin, sharedIds, subtreeIds, textIds });

  const rows = await prisma.driveNode.findMany({
    where,
    select: { id: true },
    orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
    take: COLLECCIO_MAX_CANDIDATS + 1,
  });
  const truncat = rows.length > COLLECCIO_MAX_CANDIDATS;
  let ids = rows.slice(0, COLLECCIO_MAX_CANDIDATS).map((r) => r.id);

  // Semàntica: ordre per similitud
  if (regles.q && regles.semantic && textIds) {
    const rank = new Map(textIds.map((id, i) => [id, i]));
    ids = ids.sort((a, b) => (rank.get(a) ?? 1e9) - (rank.get(b) ?? 1e9));
  }

  // Intersecció SEMPRE amb els nodes visibles (regla única de lib/drive-access)
  if (ids.length) {
    const acc = await getNodesAccess(user, ids);
    ids = ids.filter((id) => acc.get(id)?.canView);
  }
  return { ids, truncat };
}

function serializeNodes(rows: Array<NodeRow & { estelat: boolean }>) {
  const now = Date.now();
  return rows.map(({ bloquejatFins, bloquejatPer, ...n }) => ({
    ...n,
    mida: n.mida?.toString() ?? null,
    bloquejatPer: bloquejatPer && bloquejatFins && bloquejatFins.getTime() > now
      ? { id: bloquejatPer.id, nom: bloquejatPer.name }
      : null,
  }));
}

/** Avalua una col·lecció per a l'usuari (paginat). */
export async function evaluateColleccio(
  user: DriveAccessUser,
  regles: ColleccioRegles,
  page: number,
  pageSize: number
): Promise<ColleccioResultat> {
  const { ids, truncat } = await resolveColleccioIds(user, regles);
  const pageIds = ids.slice((page - 1) * pageSize, page * pageSize);
  let nodes: Array<Record<string, unknown>> = [];
  if (pageIds.length) {
    const rows = await prisma.driveNode.findMany({ where: { id: { in: pageIds } }, select: COLLECCIO_NODE_SELECT });
    const byId = new Map(rows.map((r) => [r.id, r]));
    const ordered = pageIds.map((id) => byId.get(id)).filter((r): r is NodeRow => !!r);
    nodes = serializeNodes(await withUserStars(user.id, ordered));
  }
  return { nodes, total: ids.length, page, pageSize, truncat };
}

// ─── Col·leccions (metadades) ───────────────────────────────────────────────

export const COLLECCIO_SELECT = {
  id: true,
  ownerId: true,
  nom: true,
  icona: true,
  color: true,
  regles: true,
  compartida: true,
  ordre: true,
  createdAt: true,
  updatedAt: true,
  owner: { select: { id: true, name: true } },
} satisfies Prisma.DriveColleccioSelect;

export type ColleccioRow = Prisma.DriveColleccioGetPayload<{ select: typeof COLLECCIO_SELECT }>;

export function serializeColleccio(c: ColleccioRow, viewerId: string) {
  return { ...c, esMeva: c.ownerId === viewerId };
}

/** Col·lecció llegible per l'usuari: pròpia o compartida. */
export async function getReadableColleccio(userId: string, id: string): Promise<ColleccioRow | null> {
  const c = await prisma.driveColleccio.findUnique({ where: { id }, select: COLLECCIO_SELECT });
  if (!c) return null;
  if (c.ownerId !== userId && !c.compartida) return null;
  return c;
}

export const MAX_COLLECCIONS_PER_USUARI = 100;
