/**
 * Control d'accés del Drive (part amb BD). NOMÉS servidor.
 *
 * La regla és a lib/drive-access-core.ts (pura i testejada). Aquí es carreguen
 * les cadenes d'avantpassats (1 query recursiva per a qualsevol nombre de nodes)
 * i les comparticions USER/GRUP vigents de l'usuari (1-2 queries més, només si cal).
 *
 * Ús:
 *   const acc = await getNodeAccess(session.user, id);
 *   if (!acc.canView) return errorResponse("No trobat", "NOT_FOUND", 404);
 *   const map = await getNodeAccess(session.user, ids); // Map<id, NodeAccess>
 */

import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import {
  decideNodeAccess,
  maxPermis,
  needsShareLookup,
  isDriveAdmin,
  type DecideOptions,
  type DriveAccessUser,
  type DriveChainRow,
  type DrivePermis,
  type NodeAccess,
} from "./drive-access-core";
import { groupChains } from "./drive-mcp-helpers";

export type { NodeAccess, DriveAccessUser, DrivePermis, DriveAccessVia, DriveChainRow } from "./drive-access-core";
export { canMoveWithinShare } from "./drive-access-core";

/** Cadenes d'avantpassats (node primer) de diversos nodes en una sola query. */
export async function getAncestorChains(ids: readonly string[]): Promise<Map<string, DriveChainRow[]>> {
  const unique = Array.from(new Set(ids.filter((id) => typeof id === "string" && id)));
  if (!unique.length) return new Map();
  const rows = await prisma.$queryRaw<Array<DriveChainRow & { origin: string; depth: number }>>`
    WITH RECURSIVE anc AS (
      SELECT id AS origin, id, "parentId", nom, tipus::text AS tipus, "ownerId", "esCompartit",
             eliminat, classificacio::text AS classificacio, 0 AS depth, ARRAY[id] AS path
      FROM "DriveNode" WHERE id IN (${Prisma.join(unique)})
      UNION ALL
      SELECT a.origin, d.id, d."parentId", d.nom, d.tipus::text, d."ownerId", d."esCompartit",
             d.eliminat, d.classificacio::text, a.depth + 1, a.path || d.id
      FROM "DriveNode" d
      INNER JOIN anc a ON a."parentId" = d.id
      WHERE NOT d.id = ANY(a.path) AND a.depth < 64
    )
    SELECT origin, id, "parentId", nom, tipus, "ownerId", "esCompartit", eliminat, classificacio, depth FROM anc
  `;
  return groupChains(rows.map((r) => ({ ...r, depth: Number(r.depth) })));
}

/** Condició Prisma de "compartició USER/GRUP vigent per a l'usuari". */
async function liveShareWhere(userId: string): Promise<Prisma.DriveShareWhereInput> {
  const memberships = await prisma.grupMembre.findMany({ where: { userId }, select: { grupId: true } });
  const grupIds = memberships.map((m) => m.grupId);
  return {
    OR: [
      { tipus: "USER", userId },
      ...(grupIds.length ? [{ tipus: "GRUP" as const, grupId: { in: grupIds } }] : []),
    ],
    AND: [{ OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] }],
  };
}

/**
 * Comparticions USER/GRUP vigents de l'usuari sobre `nodeIds`:
 * nodeId → permís més alt (si n'hi ha diverses per al mateix node).
 */
export async function getLiveSharePermis(
  userId: string,
  nodeIds: readonly string[]
): Promise<Map<string, DrivePermis>> {
  const unique = Array.from(new Set(nodeIds));
  const out = new Map<string, DrivePermis>();
  if (!unique.length) return out;
  const shares = await prisma.driveShare.findMany({
    where: { nodeId: { in: unique }, ...(await liveShareWhere(userId)) },
    select: { nodeId: true, permis: true },
  });
  for (const s of shares) out.set(s.nodeId, maxPermis(out.get(s.nodeId), s.permis as DrivePermis)!);
  return out;
}

/** Ids (d'entre `nodeIds`) amb una compartició USER/GRUP vigent per a l'usuari. */
export async function getSharedNodeIdsForUser(userId: string, nodeIds: readonly string[]): Promise<Set<string>> {
  return new Set((await getLiveSharePermis(userId, nodeIds)).keys());
}

/**
 * Accés de l'usuari a diversos nodes: 1 query de cadenes + (si cal) 2 de
 * comparticions, independentment del nombre de nodes.
 */
export async function getNodesAccess(
  user: DriveAccessUser,
  ids: readonly string[],
  opts: DecideOptions = {}
): Promise<Map<string, NodeAccess>> {
  const chains = await getAncestorChains(ids);
  let shares: Map<string, DrivePermis> = new Map();
  if (!isDriveAdmin(user)) {
    const pending = new Set<string>();
    chains.forEach((chain) => {
      if (needsShareLookup(chain, user)) chain.forEach((r) => pending.add(r.id));
    });
    if (pending.size) shares = await getLiveSharePermis(user.id, Array.from(pending));
  }
  const out = new Map<string, NodeAccess>();
  for (const id of ids) out.set(id, decideNodeAccess(chains.get(id) ?? [], user, shares, opts));
  return out;
}

/**
 * Accés de l'usuari a un node (o a diversos: retorna un Map). Vegeu la regla a
 * lib/drive-access-core.ts.
 */
export async function getNodeAccess(user: DriveAccessUser, nodeId: string, opts?: DecideOptions): Promise<NodeAccess>;
export async function getNodeAccess(
  user: DriveAccessUser,
  nodeIds: readonly string[],
  opts?: DecideOptions
): Promise<Map<string, NodeAccess>>;
export async function getNodeAccess(
  user: DriveAccessUser,
  idOrIds: string | readonly string[],
  opts: DecideOptions = {}
): Promise<NodeAccess | Map<string, NodeAccess>> {
  if (typeof idOrIds === "string") {
    return (await getNodesAccess(user, [idOrIds], opts)).get(idOrIds)!;
  }
  return getNodesAccess(user, idOrIds, opts);
}

/** Ids d'entre `ids` que l'usuari pot veure (conserva l'ordre). */
export async function filterViewableIds(user: DriveAccessUser, ids: readonly string[]): Promise<string[]> {
  if (!ids.length) return [];
  const acc = await getNodesAccess(user, ids);
  return ids.filter((id) => acc.get(id)?.canView);
}

/**
 * Ids de tots els nodes vius als quals l'usuari té accés NOMÉS per compartició
 * (arrels compartides + descendents, sense paperera). Per a la cerca: els nodes
 * propis i de l'Espai Comú ja es filtren per `ownerId`/`esCompartit`.
 * Limitat a `max` ids (el resultat es trunca si el subarbre és enorme).
 */
export async function getSharedSubtreeIds(user: DriveAccessUser, max = 2000): Promise<string[]> {
  if (isDriveAdmin(user)) return [];
  const shares = await prisma.driveShare.findMany({
    where: {
      ...(await liveShareWhere(user.id)),
      node: { eliminat: false, esCompartit: false, OR: [{ ownerId: null }, { ownerId: { not: user.id } }] },
    },
    select: { nodeId: true },
    take: 1000,
  });
  const candidateRoots = Array.from(new Set(shares.map((s) => s.nodeId)));
  if (!candidateRoots.length) return [];
  // Arrels realment accessibles (cap avantpassat a la paperera)
  const acc = await getNodesAccess(user, candidateRoots);
  const roots = candidateRoots.filter((id) => acc.get(id)?.via === "share");
  if (!roots.length) return [];
  const rows = await prisma.$queryRaw<Array<{ id: string }>>`
    WITH RECURSIVE tree AS (
      SELECT id, ARRAY[id] AS path FROM "DriveNode"
      WHERE id IN (${Prisma.join(roots)}) AND eliminat = false
      UNION ALL
      SELECT d.id, t.path || d.id FROM "DriveNode" d
      INNER JOIN tree t ON d."parentId" = t.id
      WHERE NOT d.id = ANY(t.path) AND d.eliminat = false
    )
    SELECT DISTINCT id FROM tree LIMIT ${max}
  `;
  return rows.map((r) => r.id);
}
