/**
 * Traspàs de propietat del Drive i informe d'elements orfes. NOMÉS servidor.
 *
 * Quan es desactiva un usuari, el seu Drive queda orfe: ningú no el pot
 * gestionar (només l'admin) i les comparticions i enllaços públics continuen
 * vius. transferOwnership() ho traspassa tot (o una part) a un altre usuari
 * en UNA sola transacció:
 *   - canvia ownerId dels nodes (i recull les arrels en una carpeta del destinatari),
 *   - mou usedBytes entre les files de DriveQuota amb SQL atòmic (com lib/drive-quota.ts),
 *   - reassigna o elimina les comparticions USER rebudes per l'usuari d'origen,
 *   - opcionalment revoca els enllaços públics dels nodes traspassats.
 * L'auditoria (DRIVE_OWNER_TRANSFER) s'escriu en confirmar la transacció:
 * audit() fa servir el client global per mantenir la cadena de signatures.
 */

import { randomUUID } from "crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { audit } from "./audit-logger";
import { DEFAULT_QUOTA_BYTES } from "./drive-quota";
import {
  handoverFolderName,
  planHandover,
  planShares,
  type HandoverNodeRow,
  type HandoverSharesMode,
  type ShareRow,
} from "./drive-handover-core";

export class HandoverError extends Error {
  constructor(message: string, public code: "NOT_FOUND" | "VALIDATION_ERROR" | "CONFLICT" = "VALIDATION_ERROR") {
    super(message);
    this.name = "HandoverError";
  }
}

export interface TransferOptions {
  /** Només aquests nodes (i els seus descendents de l'usuari d'origen). Absent = tot el Drive. */
  nodeIds?: string[];
  /** Comparticions USER rebudes per l'usuari d'origen. Per defecte "reassign" (tot) o "keep" (parcial). */
  shares?: HandoverSharesMode;
  /** Elimina els enllaços públics (PUBLIC) dels nodes traspassats. */
  revocarEnllacosPublics?: boolean;
  /** Recull les arrels traspassades en una carpeta nova del destinatari (per defecte sí). */
  carpeta?: boolean;
  /** Qui fa el traspàs (auditoria). */
  actor?: { id: string; email?: string | null };
  ipAddress?: string | null;
  userAgent?: string | null;
}

export interface TransferResult {
  nodes: number;
  bytes: string;
  carpetaId: string | null;
  arrels: number;
  shares: { reassignades: number; eliminades: number; ampliades: number };
  enllacosPublicsEliminats: number;
  /** El destinatari supera el límit de quota després del traspàs (no es bloqueja: és una acció d'admin). */
  quotaSuperada: boolean;
}

const MAX_NODE_IDS = 500;

type Tx = Prisma.TransactionClient;

async function loadNodes(tx: Tx, fromUserId: string, nodeIds?: string[]): Promise<HandoverNodeRow[]> {
  if (!nodeIds) {
    return tx.driveNode.findMany({
      where: { ownerId: fromUserId },
      select: { id: true, parentId: true, ownerId: true, tipus: true, mida: true, esCompartit: true },
    });
  }
  const rows = await tx.$queryRaw<HandoverNodeRow[]>`
    WITH RECURSIVE tree AS (
      SELECT id, "parentId", "ownerId", tipus::text AS tipus, mida, "esCompartit", ARRAY[id] AS path
      FROM "DriveNode" WHERE id IN (${Prisma.join(nodeIds)}) AND "ownerId" = ${fromUserId}
      UNION ALL
      SELECT d.id, d."parentId", d."ownerId", d.tipus::text, d.mida, d."esCompartit", t.path || d.id
      FROM "DriveNode" d
      INNER JOIN tree t ON d."parentId" = t.id
      WHERE NOT d.id = ANY(t.path) AND d."ownerId" = ${fromUserId}
    )
    SELECT DISTINCT ON (id) id, "parentId", "ownerId", tipus, mida, "esCompartit" FROM tree
  `;
  return rows;
}

/** Mou `bytes` de la quota d'origen a la de destí (SQL atòmic dins de la transacció). */
async function moveQuota(tx: Tx, fromUserId: string, toUserId: string, bytes: bigint): Promise<boolean> {
  if (bytes > BigInt(0)) {
    await tx.$executeRaw`
      UPDATE "DriveQuota"
         SET "usedBytes" = GREATEST("usedBytes" - ${bytes}, 0), "updatedAt" = NOW()
       WHERE "userId" = ${fromUserId}
    `;
  }
  await tx.$executeRaw`
    INSERT INTO "DriveQuota" ("id", "userId", "limitBytes", "usedBytes", "updatedAt")
    VALUES (${randomUUID()}, ${toUserId}, ${DEFAULT_QUOTA_BYTES}, ${bytes}, NOW())
    ON CONFLICT ("userId") DO UPDATE
      SET "usedBytes" = "DriveQuota"."usedBytes" + EXCLUDED."usedBytes", "updatedAt" = NOW()
  `;
  const q = await tx.driveQuota.findUnique({ where: { userId: toUserId }, select: { usedBytes: true, limitBytes: true } });
  return !!q && q.usedBytes > q.limitBytes;
}

export async function transferOwnership(
  fromUserId: string,
  toUserId: string,
  opts: TransferOptions = {}
): Promise<TransferResult> {
  if (!fromUserId || !toUserId) throw new HandoverError("Cal indicar origen i destí");
  if (fromUserId === toUserId) throw new HandoverError("L'origen i el destí han de ser usuaris diferents");
  const nodeIds = opts.nodeIds ? Array.from(new Set(opts.nodeIds.filter((x) => typeof x === "string" && x))) : undefined;
  if (nodeIds && !nodeIds.length) throw new HandoverError("Cap node indicat");
  if (nodeIds && nodeIds.length > MAX_NODE_IDS) throw new HandoverError(`Màxim ${MAX_NODE_IDS} nodes per traspàs`);
  const sharesMode: HandoverSharesMode = opts.shares ?? (nodeIds ? "keep" : "reassign");

  const result = await prisma.$transaction(
    async (tx) => {
      const [from, to] = await Promise.all([
        tx.user.findUnique({ where: { id: fromUserId }, select: { id: true, name: true } }),
        tx.user.findUnique({ where: { id: toUserId }, select: { id: true, active: true } }),
      ]);
      if (!from) throw new HandoverError("Usuari d'origen no trobat", "NOT_FOUND");
      if (!to) throw new HandoverError("Usuari de destí no trobat", "NOT_FOUND");
      if (!to.active) throw new HandoverError("El destinatari ha d'estar actiu");

      const nodes = await loadNodes(tx, fromUserId, nodeIds);
      if (nodeIds) {
        const found = new Set(nodes.map((n) => n.id));
        const missing = nodeIds.filter((id) => !found.has(id));
        if (missing.length) throw new HandoverError("Algun node no existeix o no és de l'usuari d'origen", "NOT_FOUND");
      }

      const ids = new Set(nodes.map((n) => n.id));
      const outsideParents = Array.from(
        new Set(nodes.map((n) => n.parentId).filter((p): p is string => !!p && !ids.has(p)))
      );
      const parents = outsideParents.length
        ? await tx.driveNode.findMany({ where: { id: { in: outsideParents } }, select: { id: true, ownerId: true } })
        : [];
      const plan = planHandover(nodes, fromUserId, new Map(parents.map((p) => [p.id, p.ownerId])));

      // 1) Propietat (condicional a ownerId: si algú l'ha canviat entremig, no es trepitja)
      if (plan.nodeIds.length) {
        const upd = await tx.driveNode.updateMany({
          where: { id: { in: plan.nodeIds }, ownerId: fromUserId },
          data: { ownerId: toUserId },
        });
        if (upd.count !== plan.nodeIds.length) {
          throw new HandoverError("El Drive ha canviat durant el traspàs; torna-ho a provar", "CONFLICT");
        }
      }

      // 2) Arrels: a una carpeta nova del destinatari (o a la seva arrel)
      let carpetaId: string | null = null;
      if (plan.rootIds.length) {
        if (opts.carpeta !== false) {
          const carpeta = await tx.driveNode.create({
            data: { nom: handoverFolderName(from.name), tipus: "CARPETA", ownerId: toUserId, esCompartit: false, parentId: null },
            select: { id: true },
          });
          carpetaId = carpeta.id;
        }
        await tx.driveNode.updateMany({ where: { id: { in: plan.rootIds } }, data: { parentId: carpetaId } });
      }

      // 3) Quota
      const quotaSuperada = await moveQuota(tx, fromUserId, toUserId, plan.bytes);

      // 4) Comparticions USER
      // (traspàs parcial: només les comparticions sobre els nodes traspassats)
      const [fromShares, toSharesRows] = await Promise.all([
        sharesMode === "keep"
          ? Promise.resolve([] as ShareRow[])
          : tx.driveShare.findMany({
              where: { tipus: "USER", userId: fromUserId, ...(nodeIds ? { nodeId: { in: plan.nodeIds } } : {}) },
              select: { id: true, nodeId: true, permis: true },
            }),
        tx.driveShare.findMany({
          where: { tipus: "USER", userId: toUserId },
          select: { id: true, nodeId: true, permis: true },
        }),
      ]);
      const sp = planShares(
        fromShares as ShareRow[],
        new Map((toSharesRows as ShareRow[]).map((s) => [s.nodeId, s])),
        new Set(plan.nodeIds),
        sharesMode
      );
      if (sp.deleteIds.length) await tx.driveShare.deleteMany({ where: { id: { in: sp.deleteIds } } });
      if (sp.upgradeIds.length) {
        await tx.driveShare.updateMany({ where: { id: { in: sp.upgradeIds } }, data: { permis: "ESCRIPTURA" } });
      }
      if (sp.reassignIds.length) {
        await tx.driveShare.updateMany({ where: { id: { in: sp.reassignIds } }, data: { userId: toUserId } });
      }

      // 5) Enllaços públics dels nodes traspassats
      let enllacosPublicsEliminats = 0;
      if (opts.revocarEnllacosPublics && plan.nodeIds.length) {
        const del = await tx.driveShare.deleteMany({ where: { tipus: "PUBLIC", nodeId: { in: plan.nodeIds } } });
        enllacosPublicsEliminats = del.count;
      }

      return {
        nodes: plan.nodeIds.length,
        bytes: plan.bytes.toString(),
        carpetaId,
        arrels: plan.rootIds.length,
        shares: { reassignades: sp.reassignIds.length, eliminades: sp.deleteIds.length, ampliades: sp.upgradeIds.length },
        enllacosPublicsEliminats,
        quotaSuperada,
        _nodeIds: plan.nodeIds,
      };
    },
    { timeout: 60_000, maxWait: 10_000 }
  );

  const { _nodeIds, ...out } = result;
  await audit({
    userId: opts.actor?.id ?? null,
    userEmail: opts.actor?.email ?? null,
    action: "DRIVE_OWNER_TRANSFER",
    resource: "User",
    resourceId: fromUserId,
    details: {
      toUserId,
      parcial: !!nodeIds,
      nodes: out.nodes,
      bytes: out.bytes,
      carpetaId: out.carpetaId,
      sharesMode,
      sharesReassignades: out.shares.reassignades,
      sharesEliminades: out.shares.eliminades,
      sharesAmpliades: out.shares.ampliades,
      enllacosPublicsEliminats: out.enllacosPublicsEliminats,
      quotaSuperada: out.quotaSuperada,
    },
    outcome: "SUCCESS",
    severity: "WARN",
    ipAddress: opts.ipAddress ?? null,
    userAgent: opts.userAgent ?? null,
  });

  // Índex de cerca (ownerId és filtrable): fora de la transacció i sense bloquejar
  if (_nodeIds.length) {
    import("./drive-search")
      .then(({ indexDriveNodes }) => indexDriveNodes(out.carpetaId ? [..._nodeIds, out.carpetaId] : _nodeIds))
      .catch(() => null);
  }
  return out;
}

// ─── Informe d'orfes ──────────────────────────────────────────────────────────

export interface OrphanOwner {
  user: { id: string; name: string; email: string };
  nodes: number;
  fitxers: number;
  paperera: number;
  bytes: string;
  arrels: Array<{ id: string; nom: string; tipus: string }>;
}

export interface OrphanReport {
  propietaris: OrphanOwner[];
  comparticions: Array<{
    id: string;
    permis: string;
    expiresAt: string | null;
    node: { id: string; nom: string; tipus: string };
    destinatari: { id: string; name: string; email: string };
    propietari: { id: string; name: string } | null;
  }>;
  enllacosPublics: Array<{
    id: string;
    permis: string;
    expiresAt: string | null;
    caducat: boolean;
    usos: number;
    node: { id: string; nom: string; tipus: string };
    propietari: { id: string; name: string };
  }>;
}

const LIMIT = 200;

export async function getOrphanReport(now = new Date()): Promise<OrphanReport> {
  const agg = await prisma.$queryRaw<
    Array<{ ownerId: string; nodes: number; fitxers: number; paperera: number; bytes: bigint }>
  >`
    SELECT n."ownerId",
           COUNT(*)::int AS nodes,
           (COUNT(*) FILTER (WHERE n.tipus = 'FITXER'))::int AS fitxers,
           (COUNT(*) FILTER (WHERE n.eliminat))::int AS paperera,
           COALESCE(SUM(n.mida) FILTER (WHERE n.tipus = 'FITXER'), 0)::bigint AS bytes
      FROM "DriveNode" n
      JOIN "User" u ON u.id = n."ownerId"
     WHERE u.active = false
     GROUP BY n."ownerId"
     ORDER BY bytes DESC
     LIMIT ${LIMIT}
  `;
  const ownerIds = agg.map((a) => a.ownerId);
  const [owners, roots, shares, links] = await Promise.all([
    ownerIds.length
      ? prisma.user.findMany({ where: { id: { in: ownerIds } }, select: { id: true, name: true, email: true } })
      : Promise.resolve([]),
    ownerIds.length
      ? prisma.driveNode.findMany({
          where: { ownerId: { in: ownerIds }, parentId: null, eliminat: false },
          select: { id: true, nom: true, tipus: true, ownerId: true },
          orderBy: { nom: "asc" },
          take: 1000,
        })
      : Promise.resolve([]),
    prisma.driveShare.findMany({
      where: { tipus: "USER", user: { active: false } },
      select: {
        id: true, permis: true, expiresAt: true,
        node: { select: { id: true, nom: true, tipus: true, owner: { select: { id: true, name: true } } } },
        user: { select: { id: true, name: true, email: true } },
      },
      orderBy: { createdAt: "desc" },
      take: LIMIT,
    }),
    prisma.driveShare.findMany({
      where: { tipus: "PUBLIC", node: { owner: { active: false } } },
      select: {
        id: true, permis: true, expiresAt: true, usos: true,
        node: { select: { id: true, nom: true, tipus: true, owner: { select: { id: true, name: true } } } },
      },
      orderBy: { createdAt: "desc" },
      take: LIMIT,
    }),
  ]);
  const ownerMap = new Map(owners.map((o) => [o.id, o]));
  const rootsBy = new Map<string, Array<{ id: string; nom: string; tipus: string }>>();
  for (const r of roots) {
    const list = rootsBy.get(r.ownerId!) ?? [];
    if (list.length < 20) list.push({ id: r.id, nom: r.nom, tipus: r.tipus });
    rootsBy.set(r.ownerId!, list);
  }
  return {
    propietaris: agg
      .filter((a) => ownerMap.has(a.ownerId))
      .map((a) => ({
        user: ownerMap.get(a.ownerId)!,
        nodes: Number(a.nodes),
        fitxers: Number(a.fitxers),
        paperera: Number(a.paperera),
        bytes: a.bytes.toString(),
        arrels: rootsBy.get(a.ownerId) ?? [],
      })),
    comparticions: shares
      .filter((s) => s.user)
      .map((s) => ({
        id: s.id,
        permis: s.permis,
        expiresAt: s.expiresAt?.toISOString() ?? null,
        node: { id: s.node.id, nom: s.node.nom, tipus: s.node.tipus },
        destinatari: s.user!,
        propietari: s.node.owner,
      })),
    enllacosPublics: links
      .filter((l) => l.node.owner)
      .map((l) => ({
        id: l.id,
        permis: l.permis,
        expiresAt: l.expiresAt?.toISOString() ?? null,
        caducat: !!l.expiresAt && l.expiresAt.getTime() < now.getTime(),
        usos: l.usos,
        node: { id: l.node.id, nom: l.node.nom, tipus: l.node.tipus },
        propietari: l.node.owner!,
      })),
  };
}
