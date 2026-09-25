/**
 * Helpers d'accés per als enllaços públics del Drive (/api/share/[id]/*).
 * NOMÉS servidor.
 */

import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { getSubtree } from "@/lib/drive-tree";

/**
 * Clau de rate-limit per IP + enllaç. El token es resumeix (hash) perquè mai quedi
 * en clar en estructures en memòria, logs o mètriques.
 */
export function shareRateKey(prefix: string, ip: string, token: string): string {
  const h = crypto.createHash("sha256").update(token).digest("hex").slice(0, 16);
  return `${prefix}:${ip}:${h}`;
}

/**
 * Petició "principal" d'una descàrrega/preview: sense Range o amb un Range que comença a 0.
 * Les peticions de continuació (seek de vídeo, reprendre descàrrega) no s'auditen i
 * tenen un límit de freqüència més alt.
 */
export function isPrimaryRequest(req: Request): boolean {
  if (req.method === "HEAD") return false;
  const range = req.headers.get("range");
  return !range || /^\s*bytes\s*=\s*0\s*-/i.test(range);
}

/**
 * true si `targetId` és `rootId` o un descendent seu i CAP node del camí (inclòs ell)
 * és a la paperera. Una sola query (CTE d'avantpassats que s'atura a l'arrel).
 */
export async function isLiveDescendantOf(rootId: string, targetId: string): Promise<boolean> {
  const rows = await prisma.$queryRaw<Array<{ id: string; eliminat: boolean }>>`
    WITH RECURSIVE anc AS (
      SELECT id, "parentId", eliminat, ARRAY[id] AS path FROM "DriveNode" WHERE id = ${targetId}
      UNION ALL
      SELECT d.id, d."parentId", d.eliminat, a.path || d.id FROM "DriveNode" d
      INNER JOIN anc a ON a."parentId" = d.id
      WHERE NOT d.id = ANY(a.path) AND a.id <> ${rootId}
    )
    SELECT id, eliminat FROM anc
  `;
  if (!rows.some((r) => r.id === rootId)) return false;
  return rows.every((r) => !r.eliminat);
}

/**
 * Conjunt d'ids accessibles des de `rootId` (ell inclòs), excloent els nodes a la
 * paperera i tot el que pengi d'ells. 1 sola query (getSubtree).
 */
export async function liveSubtreeIds(rootId: string): Promise<Set<string>> {
  const rows = await getSubtree([rootId]);
  const byParent = new Map<string, typeof rows>();
  for (const r of rows) {
    if (!r.parentId) continue;
    const list = byParent.get(r.parentId) ?? [];
    list.push(r);
    byParent.set(r.parentId, list);
  }
  const live = new Set<string>();
  const queue = rows.filter((r) => r.id === rootId && !r.eliminat);
  while (queue.length) {
    const r = queue.shift()!;
    if (live.has(r.id) || r.eliminat) continue;
    live.add(r.id);
    for (const c of byParent.get(r.id) ?? []) queue.push(c);
  }
  return live;
}
