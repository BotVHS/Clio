// GET /api/drive/shared-with-me — nodes compartits amb l'usuari actual
// (DriveShare de tipus USER amb userId = jo, o GRUP d'un grup del qual sóc membre).
// Exclou nodes eliminats (o sota un avantpassat eliminat), comparticions caducades
// i nodes dels quals sóc propietari. Si hi ha diverses comparticions per al mateix
// node, es retorna el permís més alt.
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { checkPermission } from "@/lib/api-permissions";
import { highestPermis } from "@/lib/drive-share-management";
import { withUserStars } from "@/lib/drive-stars";

const MAX_ITEMS = 500;

export async function GET() {
  const perm = await checkPermission("drive", "VIEW");
  if (!perm.ok) return perm.response;
  const userId = perm.session.user.id;

  const memberships = await prisma.grupMembre.findMany({
    where: { userId },
    select: { grupId: true },
  });
  const grupIds = memberships.map((m) => m.grupId);

  const now = new Date();
  const shares = await prisma.driveShare.findMany({
    where: {
      OR: [
        { tipus: "USER", userId },
        ...(grupIds.length ? [{ tipus: "GRUP" as const, grupId: { in: grupIds } }] : []),
      ],
      AND: [{ OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] }],
      node: {
        eliminat: false,
        OR: [{ ownerId: null }, { ownerId: { not: userId } }],
      },
    },
    select: { nodeId: true, permis: true },
    take: MAX_ITEMS * 4,
  });
  if (!shares.length) return Response.json([]);

  const permisByNode = new Map<string, string[]>();
  for (const s of shares) {
    const list = permisByNode.get(s.nodeId) ?? [];
    list.push(s.permis);
    permisByNode.set(s.nodeId, list);
  }
  const candidateIds = Array.from(permisByNode.keys());

  // Excloure nodes que pengen d'un avantpassat a la paperera (1 query amb CTE)
  const deadRows = await prisma.$queryRaw<Array<{ id: string }>>`
    WITH RECURSIVE anc AS (
      SELECT id AS origin, "parentId", ARRAY[id] AS path
      FROM "DriveNode" WHERE id IN (${Prisma.join(candidateIds)})
      UNION ALL
      SELECT a.origin, d."parentId", a.path || d.id
      FROM "DriveNode" d
      INNER JOIN anc a ON a."parentId" = d.id
      WHERE NOT d.id = ANY(a.path) AND d.eliminat = false
    )
    SELECT DISTINCT a.origin AS id
    FROM anc a
    INNER JOIN "DriveNode" p ON p.id = a."parentId"
    WHERE p.eliminat = true
  `;
  const dead = new Set(deadRows.map((r) => r.id));
  const liveIds = candidateIds.filter((id) => !dead.has(id));
  if (!liveIds.length) return Response.json([]);

  const nodes = await prisma.driveNode.findMany({
    where: { id: { in: liveIds }, eliminat: false },
    orderBy: { updatedAt: "desc" },
    take: MAX_ITEMS,
    select: {
      id: true, nom: true, tipus: true, mimetype: true, mida: true,
      thumbPath: true, updatedAt: true, esCompartit: true,
      processatIA: true, resumIA: true,
      tags: true, paraulesClauIA: true, color: true,
      owner: { select: { id: true, name: true } },
    },
  });

  const withStars = await withUserStars(userId, nodes);
  return Response.json(
    withStars.map(({ owner, ...n }) => ({
      ...n,
      mida: n.mida?.toString() ?? null,
      owner: owner ? { id: owner.id, nom: owner.name } : null,
      permis: highestPermis(permisByNode.get(n.id) ?? []) ?? "LECTURA",
    }))
  );
}
