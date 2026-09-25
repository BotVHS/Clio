/**
 * Accés al Drive des de les eines MCP (lib/mcp-tools.ts) i la cerca universal:
 * cadenes d'avantpassats (ruta + paperera + compartició heretada) en 1 query
 * i comparticions USER/GRUP vigents. NOMÉS servidor.
 */

import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import {
  evaluateDriveAccess,
  buildDriveRuta,
  groupChains,
  type DriveAccessResult,
  type DriveChainRow,
} from "./drive-mcp-helpers";

/** Cadenes d'avantpassats (node primer) de diversos nodes en una sola query. */
export async function getAncestorChains(ids: readonly string[]): Promise<Map<string, DriveChainRow[]>> {
  const unique = Array.from(new Set(ids));
  if (!unique.length) return new Map();
  const rows = await prisma.$queryRaw<Array<DriveChainRow & { origin: string; depth: number }>>`
    WITH RECURSIVE anc AS (
      SELECT id AS origin, id, "parentId", nom, tipus::text AS tipus, "ownerId", "esCompartit",
             eliminat, 0 AS depth, ARRAY[id] AS path
      FROM "DriveNode" WHERE id IN (${Prisma.join(unique)})
      UNION ALL
      SELECT a.origin, d.id, d."parentId", d.nom, d.tipus::text, d."ownerId", d."esCompartit",
             d.eliminat, a.depth + 1, a.path || d.id
      FROM "DriveNode" d
      INNER JOIN anc a ON a."parentId" = d.id
      WHERE NOT d.id = ANY(a.path) AND a.depth < 64
    )
    SELECT origin, id, "parentId", nom, tipus, "ownerId", "esCompartit", eliminat, depth FROM anc
  `;
  return groupChains(rows.map((r) => ({ ...r, depth: Number(r.depth) })));
}

/** Ids (d'entre `nodeIds`) amb una compartició USER/GRUP vigent per a l'usuari. */
export async function getSharedNodeIdsForUser(userId: string, nodeIds: readonly string[]): Promise<Set<string>> {
  const unique = Array.from(new Set(nodeIds));
  if (!unique.length) return new Set();
  const memberships = await prisma.grupMembre.findMany({ where: { userId }, select: { grupId: true } });
  const grupIds = memberships.map((m) => m.grupId);
  const shares = await prisma.driveShare.findMany({
    where: {
      nodeId: { in: unique },
      OR: [
        { tipus: "USER", userId },
        ...(grupIds.length ? [{ tipus: "GRUP" as const, grupId: { in: grupIds } }] : []),
      ],
      AND: [{ OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] }],
    },
    select: { nodeId: true },
  });
  return new Set(shares.map((s) => s.nodeId));
}

export interface ResolvedDriveAccess {
  access: DriveAccessResult;
  chain: DriveChainRow[];
  ruta: string;
}

/**
 * Resol l'accés d'un usuari a diversos nodes (font de veritat: la BD, no
 * l'índex de cerca). 2-4 queries en total independentment del nombre de nodes.
 */
export async function resolveDriveAccess(
  user: { id: string; role: string },
  ids: readonly string[]
): Promise<Map<string, ResolvedDriveAccess>> {
  const chains = await getAncestorChains(ids);
  let shared = new Set<string>();
  if (user.role !== "ADMIN") {
    // Només cal consultar comparticions per a cadenes que no siguin ja accessibles
    const pending = new Set<string>();
    chains.forEach((chain) => {
      const base = evaluateDriveAccess(chain, user);
      if (!base.ok && base.reason === "FORBIDDEN") chain.forEach((r) => pending.add(r.id));
    });
    if (pending.size) shared = await getSharedNodeIdsForUser(user.id, Array.from(pending));
  }
  const out = new Map<string, ResolvedDriveAccess>();
  for (const id of ids) {
    const chain = chains.get(id) ?? [];
    out.set(id, {
      access: evaluateDriveAccess(chain, user, shared),
      chain,
      ruta: buildDriveRuta(chain, user.id),
    });
  }
  return out;
}
