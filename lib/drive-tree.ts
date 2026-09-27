/**
 * Helpers d'arbre per al mòdul Drive: descendents / avantpassats amb CTE
 * recursius (1 sola query en lloc de N+1) i purga definitiva de nodes.
 *
 * Regla de quota (única per a tot el mòdul):
 *  - La paperera (soft delete) NO decrementa la quota: els fitxers segueixen
 *    ocupant disc fins que es purguen.
 *  - La restauració tampoc la toca.
 *  - Només la purga definitiva (esborrat permanent, buidar paperera, cron de
 *    30 dies) decrementa la quota del propietari.
 */

import fs from "fs/promises";
import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { deleteFile, resolvePhysicalPath } from "./drive-storage";
import { decrementUsed } from "./drive-quota";
import { unindexDriveNodes } from "./drive-search";
import { excludeHeldFromPurge } from "./drive-retencio";

export interface DriveTreeRow {
  id: string;
  parentId: string | null;
  tipus: "FITXER" | "CARPETA";
  ownerId: string | null;
  esCompartit: boolean;
  mida: bigint | null;
  rutaFisica: string | null;
  thumbPath: string | null;
  eliminat: boolean;
  eliminatAt: Date | null;
  depth: number;
}

/**
 * Retorna els nodes arrel indicats + tots els seus descendents (qualsevol estat).
 * `depth` = 0 per a les arrels.
 */
export async function getSubtree(rootIds: string[]): Promise<DriveTreeRow[]> {
  if (!rootIds.length) return [];
  const rows = await prisma.$queryRaw<DriveTreeRow[]>`
    WITH RECURSIVE tree AS (
      SELECT id, "parentId", tipus::text AS tipus, "ownerId", "esCompartit", mida,
             "rutaFisica", "thumbPath", eliminat, "eliminatAt", 0 AS depth,
             ARRAY[id] AS path
      FROM "DriveNode" WHERE id IN (${Prisma.join(rootIds)})
      UNION ALL
      SELECT d.id, d."parentId", d.tipus::text, d."ownerId", d."esCompartit", d.mida,
             d."rutaFisica", d."thumbPath", d.eliminat, d."eliminatAt", t.depth + 1,
             t.path || d.id
      FROM "DriveNode" d
      INNER JOIN tree t ON d."parentId" = t.id
      WHERE NOT d.id = ANY(t.path)
    )
    SELECT DISTINCT ON (id) id, "parentId", tipus, "ownerId", "esCompartit", mida,
           "rutaFisica", "thumbPath", eliminat, "eliminatAt", depth
    FROM tree
    ORDER BY id, depth ASC
  `;
  return rows.map((r) => ({ ...r, depth: Number(r.depth) }));
}

/**
 * Comprova si `targetId` és `rootId` o un descendent seu (recorre avantpassats amb CTE).
 */
export async function isDescendantOf(rootId: string, targetId: string): Promise<boolean> {
  if (rootId === targetId) return true;
  const rows = await prisma.$queryRaw<Array<{ id: string }>>`
    WITH RECURSIVE ancestors AS (
      SELECT id, "parentId", ARRAY[id] AS path FROM "DriveNode" WHERE id = ${targetId}
      UNION ALL
      SELECT d.id, d."parentId", a.path || d.id FROM "DriveNode" d
      INNER JOIN ancestors a ON a."parentId" = d.id
      WHERE NOT d.id = ANY(a.path)
    )
    SELECT id FROM ancestors WHERE id = ${rootId} LIMIT 1
  `;
  return rows.length > 0;
}

/**
 * Esborra definitivament els nodes indicats i TOTS els seus descendents:
 *  - fitxers físics, fitxers de versions i miniatures
 *  - directoris físics de carpetes (només si queden buits)
 *  - quota del propietari (una sola vegada, aquí)
 *  - índex de cerca
 *  - files de la BD (versions/comentaris/shares cauen per cascade)
 */
export async function purgeNodes(
  rootIds: string[],
  opts: { rescueLive?: boolean } = {}
): Promise<{ deleted: number }> {
  // Retenció legal: mai es purguen nodes retinguts ni els seus avantpassats
  let rows = await excludeHeldFromPurge(await getSubtree(rootIds));
  if (!rows.length) return { deleted: 0 };

  // Buidat de paperera / cron: un descendent NO eliminat (dades antigues on es
  // restaurava un fill sense el pare) no s'ha d'esborrar per cascade → es rescata
  // movent-lo a l'arrel del seu espai, i s'exclou (amb el seu subarbre) de la purga.
  if (opts.rescueLive) {
    const byParent = new Map<string, DriveTreeRow[]>();
    for (const r of rows) {
      if (!r.parentId) continue;
      const list = byParent.get(r.parentId) ?? [];
      list.push(r);
      byParent.set(r.parentId, list);
    }
    const keep: DriveTreeRow[] = [];
    const rescued: string[] = [];
    const queue = rows.filter((r) => rootIds.includes(r.id));
    const seen = new Set<string>();
    while (queue.length) {
      const r = queue.shift()!;
      if (seen.has(r.id)) continue;
      seen.add(r.id);
      if (!r.eliminat && !rootIds.includes(r.id)) { rescued.push(r.id); continue; }
      keep.push(r);
      queue.push(...(byParent.get(r.id) ?? []));
    }
    if (rescued.length) {
      await prisma.driveNode.updateMany({ where: { id: { in: rescued } }, data: { parentId: null } });
    }
    rows = keep;
    if (!rows.length) return { deleted: 0 };
  }
  const ids = rows.map((r) => r.id);

  const versions = await prisma.driveVersion.findMany({
    where: { nodeId: { in: ids } },
    select: { rutaFisica: true },
  });

  // Rutes físiques encara referenciades per nodes/versions que NO es purguen
  // (p. ex. duplicats antics que compartien fitxer) — no s'han d'esborrar.
  const candidatePaths = Array.from(
    new Set(
      [
        ...rows.filter((r) => r.tipus === "FITXER").map((r) => r.rutaFisica),
        ...rows.map((r) => r.thumbPath),
        ...versions.map((v) => v.rutaFisica),
      ].filter((p): p is string => !!p)
    )
  );
  const stillUsed = new Set<string>();
  if (candidatePaths.length) {
    const [otherNodes, otherThumbs, otherVersions] = await Promise.all([
      prisma.driveNode.findMany({
        where: { rutaFisica: { in: candidatePaths }, id: { notIn: ids } },
        select: { rutaFisica: true },
      }),
      prisma.driveNode.findMany({
        where: { thumbPath: { in: candidatePaths }, id: { notIn: ids } },
        select: { thumbPath: true },
      }),
      prisma.driveVersion.findMany({
        where: { rutaFisica: { in: candidatePaths }, nodeId: { notIn: ids } },
        select: { rutaFisica: true },
      }),
    ]);
    for (const n of otherNodes) if (n.rutaFisica) stillUsed.add(n.rutaFisica);
    for (const n of otherThumbs) if (n.thumbPath) stillUsed.add(n.thumbPath);
    for (const v of otherVersions) stillUsed.add(v.rutaFisica);
  }

  // Esborrar primer de la BD (cascade), després el disc: si el disc falla només
  // queden fitxers orfes, mai files de BD apuntant a fitxers inexistents.
  await prisma.driveNode.deleteMany({ where: { id: { in: ids } } });

  await Promise.all(
    candidatePaths
      .filter((p) => !stillUsed.has(p))
      .map((p) => deleteFile(p).catch(() => null))
  );

  // Directoris de carpetes: del més profund al més superficial, només si són buits
  const folders = rows
    .filter((r) => r.tipus === "CARPETA" && r.rutaFisica)
    .sort((a, b) => b.depth - a.depth);
  for (const f of folders) {
    try {
      const abs = resolvePhysicalPath(f.rutaFisica!);
      await fs.rm(`${abs}/.keep`, { force: true });
      await fs.rmdir(abs);
    } catch {
      // No buit (fitxers d'altres nodes moguts) o inexistent — es deixa
    }
  }

  // Quota: agrupada per propietari
  const quotaByOwner = new Map<string, bigint>();
  for (const r of rows) {
    if (r.tipus === "FITXER" && r.mida && r.ownerId) {
      quotaByOwner.set(r.ownerId, (quotaByOwner.get(r.ownerId) ?? BigInt(0)) + BigInt(r.mida));
    }
  }
  for (const [ownerId, bytes] of Array.from(quotaByOwner.entries())) {
    await decrementUsed(ownerId, bytes).catch(() => null);
  }

  await unindexDriveNodes(ids).catch(() => null);

  return { deleted: ids.length };
}
