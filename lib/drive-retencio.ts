/**
 * Retenció legal (legal hold) i política de retenció per carpeta del Drive.
 * NOMÉS servidor. La part pura és a lib/drive-retencio-core.ts.
 *
 * - Retenció legal: un node amb `legalHold` (o qualsevol descendent seu) NO es
 *   pot purgar definitivament: esborrat permanent, buidar paperera, cron de
 *   30 dies (tots passen per purgeNodes), purga de versions, i sobreescriure el
 *   contingut sense conservar-ne la versió anterior. Tampoc no s'esborren els
 *   seus registres d'auditoria (lib/log-retention.ts). Enviar-lo a la paperera
 *   sí que es permet (és reversible): hi queda fins que s'aixequi la retenció.
 * - Política de retenció: els fitxers del subarbre creats fa més de
 *   `eliminarDespresDies` dies van a la paperera (cron diari), mai si estan
 *   sota retenció legal. La política més propera (avantpassat més proper) mana.
 */

import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { filterPurgeableRows, pickExpired, type RetentionCandidate, type TreeRowLike } from "./drive-retencio-core";

export { filterPurgeableRows } from "./drive-retencio-core";

/** Ids d'entre `nodeIds` sota retenció legal (el node o algun avantpassat). */
export async function isUnderHold(nodeIds: readonly string[]): Promise<Set<string>> {
  const unique = Array.from(new Set(nodeIds.filter((id) => typeof id === "string" && id)));
  if (!unique.length) return new Set();
  // Drecera: sense cap retenció activa no cal recórrer l'arbre
  const any = await prisma.drivePoliticaRetencio.findFirst({ where: { legalHold: true }, select: { id: true } });
  if (!any) return new Set();
  const rows = await prisma.$queryRaw<Array<{ origin: string }>>`
    WITH RECURSIVE anc AS (
      SELECT id AS origin, id, "parentId", 0 AS depth, ARRAY[id] AS path
      FROM "DriveNode" WHERE id IN (${Prisma.join(unique)})
      UNION ALL
      SELECT a.origin, d.id, d."parentId", a.depth + 1, a.path || d.id
      FROM "DriveNode" d
      INNER JOIN anc a ON a."parentId" = d.id
      WHERE NOT d.id = ANY(a.path) AND a.depth < 64
    )
    SELECT DISTINCT a.origin FROM anc a
    INNER JOIN "DrivePoliticaRetencio" p ON p."nodeId" = a.id AND p."legalHold" = true
  `;
  return new Set(rows.map((r) => r.origin));
}

/**
 * Tots els ids sota retenció legal (nodes retinguts + descendents, en qualsevol
 * estat). Per a filtres massius (purga de versions, retenció de logs).
 */
export async function getAllHeldNodeIds(): Promise<string[]> {
  const rows = await prisma.$queryRaw<Array<{ id: string }>>`
    WITH RECURSIVE tree AS (
      SELECT n.id, ARRAY[n.id] AS path FROM "DriveNode" n
      INNER JOIN "DrivePoliticaRetencio" p ON p."nodeId" = n.id AND p."legalHold" = true
      UNION ALL
      SELECT d.id, t.path || d.id FROM "DriveNode" d
      INNER JOIN tree t ON d."parentId" = t.id
      WHERE NOT d.id = ANY(t.path)
    )
    SELECT DISTINCT id FROM tree
  `;
  return rows.map((r) => r.id);
}

/**
 * Guarda de purgeNodes: treu del subarbre els nodes retinguts i els seus
 * avantpassats (que arrossegarien els retinguts per cascade).
 */
export async function excludeHeldFromPurge<T extends TreeRowLike>(rows: T[]): Promise<T[]> {
  if (!rows.length) return rows;
  const held = await isUnderHold(rows.map((r) => r.id));
  return held.size ? filterPurgeableRows(rows, held) : rows;
}

/** El subarbre de `rootIds` conté algun node sota retenció legal? */
export async function subtreeHasHold(rootIds: readonly string[]): Promise<boolean> {
  if (!rootIds.length) return false;
  if (!(await prisma.drivePoliticaRetencio.findFirst({ where: { legalHold: true }, select: { id: true } }))) return false;
  if ((await isUnderHold(rootIds)).size) return true;
  const rows = await prisma.$queryRaw<Array<{ id: string }>>`
    WITH RECURSIVE tree AS (
      SELECT id, ARRAY[id] AS path FROM "DriveNode" WHERE id IN (${Prisma.join(Array.from(rootIds))})
      UNION ALL
      SELECT d.id, t.path || d.id FROM "DriveNode" d
      INNER JOIN tree t ON d."parentId" = t.id
      WHERE NOT d.id = ANY(t.path)
    )
    SELECT t.id FROM tree t
    INNER JOIN "DrivePoliticaRetencio" p ON p."nodeId" = t.id AND p."legalHold" = true
    LIMIT 1
  `;
  return rows.length > 0;
}

/** Missatge i codi comuns per a les rutes que refusen una operació per retenció. */
export const LEGAL_HOLD_ERROR = {
  message: "Aquest element està sota retenció legal i no es pot eliminar definitivament",
  code: "LEGAL_HOLD",
  status: 423,
} as const;

// ─── Cron de política de retenció ────────────────────────────────────────────

/** Fitxers vius del subarbre d'alguna política amb dies, amb la política més propera. */
async function retentionCandidates(): Promise<RetentionCandidate[]> {
  const rows = await prisma.$queryRaw<Array<RetentionCandidate & { depth: number }>>`
    WITH RECURSIVE pol AS (
      SELECT p."nodeId" AS root, p."eliminarDespresDies" AS dies
      FROM "DrivePoliticaRetencio" p
      INNER JOIN "DriveNode" n ON n.id = p."nodeId" AND n.eliminat = false
      WHERE p."eliminarDespresDies" IS NOT NULL
    ),
    tree AS (
      SELECT n.id, n.tipus::text AS tipus, n."createdAt", pol.root, pol.dies, 0 AS depth, ARRAY[n.id] AS path
      FROM "DriveNode" n INNER JOIN pol ON pol.root = n.id
      UNION ALL
      SELECT d.id, d.tipus::text, d."createdAt", t.root, t.dies, t.depth + 1, t.path || d.id
      FROM "DriveNode" d
      INNER JOIN tree t ON d."parentId" = t.id
      WHERE NOT d.id = ANY(t.path) AND d.eliminat = false
    )
    SELECT DISTINCT ON (id) id, tipus, "createdAt", root, dies, depth
    FROM tree
    ORDER BY id, depth ASC
  `;
  return rows.map((r) => ({ id: r.id, tipus: r.tipus, createdAt: r.createdAt, root: r.root, dies: Number(r.dies) }));
}

/**
 * Envia a la paperera els fitxers que han superat la retenció de la seva
 * carpeta (mai si són sota retenció legal) i n'audita una entrada per política.
 */
export async function runRetentionPurge(now = new Date()): Promise<{ trashed: number; skippedHeld: number }> {
  const expired = pickExpired(await retentionCandidates(), now);
  if (!expired.length) return { trashed: 0, skippedHeld: 0 };
  const held = await isUnderHold(expired.map((r) => r.id));
  const toTrash = expired.filter((r) => !held.has(r.id));

  const byRoot = new Map<string, { dies: number; ids: string[] }>();
  for (const r of toTrash) {
    const g = byRoot.get(r.root) ?? { dies: r.dies, ids: [] };
    g.ids.push(r.id);
    byRoot.set(r.root, g);
  }

  const { audit } = await import("./audit-logger");
  const { unindexDriveNodes } = await import("./drive-search");
  let trashed = 0;
  for (const [root, g] of Array.from(byRoot.entries())) {
    const res = await prisma.driveNode.updateMany({
      where: { id: { in: g.ids }, eliminat: false },
      data: { eliminat: true, eliminatAt: now },
    });
    trashed += res.count;
    await unindexDriveNodes(g.ids).catch(() => null);
    await audit({
      action: "DRIVE_RETENTION_PURGE",
      resource: "DriveNode",
      resourceId: root,
      details: { dies: g.dies, trashed: res.count },
      outcome: "SUCCESS",
      severity: "INFO",
    });
  }
  return { trashed, skippedHeld: expired.length - toTrash.length };
}

type CronLike = { schedule: (expr: string, fn: () => void | Promise<void>) => unknown };

/** Cron diari (03:15, abans de la purga de la paperera de les 03:00 del dia següent). */
export function registerRetencioCron(cron: CronLike): void {
  let running = false;
  cron.schedule("15 3 * * *", async () => {
    if (running) return;
    running = true;
    try {
      const { trashed, skippedHeld } = await runRetentionPurge();
      if (trashed || skippedHeld) {
        console.log(`[cron] Retenció del Drive: ${trashed} fitxers a la paperera, ${skippedHeld} retinguts`);
      }
    } catch (err) {
      console.error("[cron] Error aplicant la retenció del Drive:", err);
    } finally {
      running = false;
    }
  });
  console.log("[scheduler] Drive retention policy scheduled at 03:15 daily");
}
