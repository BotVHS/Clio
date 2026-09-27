/**
 * Estadístiques de descàrrega dels enllaços públics del Drive. NOMÉS servidor.
 *
 * recordShareDownload() es crida (sense await obligatori, no llança mai) des de
 * les rutes públiques de descàrrega, ZIP i previsualització, només a la
 * petició "principal" (no a cada Range). La IP es desa com a HMAC truncat.
 */

import crypto from "crypto";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getClientIp, getUserAgent } from "@/lib/audit-logger";
import { logger } from "@/lib/logger";
import { readMitja } from "@/lib/drive-embargo";

export type DescarregaVia = "DOWNLOAD" | "ZIP" | "PREVIEW";

export function hashShareIp(ip: string, key: string | undefined = process.env.NEXTAUTH_SECRET || process.env.AUTH_SECRET): string {
  const k = crypto.createHmac("sha256", key || "clio-dev").update("clio:drive-share-stats").digest();
  return crypto.createHmac("sha256", k).update(`ip|${ip}`).digest("hex").slice(0, 32);
}

export async function recordShareDownload(
  req: NextRequest,
  data: { shareId: string; nodeId?: string | null; via: DescarregaVia }
): Promise<void> {
  try {
    await prisma.driveShareDescarrega.create({
      data: {
        shareId: data.shareId,
        nodeId: data.nodeId ?? null,
        via: data.via,
        ipHash: hashShareIp(getClientIp(req) ?? "unknown"),
        userAgent: getUserAgent(req)?.slice(0, 300) ?? null,
        mitja: readMitja(req, data.shareId),
      },
    });
  } catch (err) {
    logger.error({ err: String(err), shareId: data.shareId }, "[share-stats] Error registrant la descàrrega");
  }
}

export interface ShareStats {
  total: number;
  visitantsUnics: number;
  perVia: { via: string; count: number }[];
  perFitxer: { nodeId: string | null; nom: string | null; count: number }[];
  perDia: { dia: string; count: number }[];
  perMitja: { mitja: string | null; count: number }[];
}

/** Agrega les descàrregues d'un enllaç (últims `dies` dies per al detall diari). */
export async function getShareStats(shareId: string, dies = 90): Promise<ShareStats> {
  const des = new Date(Date.now() - dies * 86_400_000);
  const [total, unics, perVia, perNode, perMitja, perDia] = await Promise.all([
    prisma.driveShareDescarrega.count({ where: { shareId } }),
    prisma.$queryRaw<Array<{ n: bigint }>>`
      SELECT COUNT(DISTINCT "ipHash")::bigint AS n FROM "DriveShareDescarrega" WHERE "shareId" = ${shareId}`,
    prisma.driveShareDescarrega.groupBy({ by: ["via"], where: { shareId }, _count: { _all: true } }),
    prisma.driveShareDescarrega.groupBy({
      by: ["nodeId"], where: { shareId }, _count: { _all: true },
      orderBy: { _count: { nodeId: "desc" } }, take: 200,
    }),
    prisma.driveShareDescarrega.groupBy({
      by: ["mitja"], where: { shareId }, _count: { _all: true },
      orderBy: { _count: { mitja: "desc" } }, take: 200,
    }),
    prisma.$queryRaw<Array<{ dia: string; n: bigint }>>`
      SELECT to_char(("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Europe/Madrid', 'YYYY-MM-DD') AS dia,
             COUNT(*)::bigint AS n
      FROM "DriveShareDescarrega"
      WHERE "shareId" = ${shareId} AND "createdAt" >= ${des}
      GROUP BY 1 ORDER BY 1 DESC`,
  ]);

  const ids = perNode.map((r) => r.nodeId).filter((x): x is string => !!x);
  const noms = new Map(
    (await prisma.driveNode.findMany({ where: { id: { in: ids } }, select: { id: true, nom: true } })).map((n) => [n.id, n.nom])
  );

  return {
    total,
    visitantsUnics: Number(unics[0]?.n ?? 0),
    perVia: perVia.map((r) => ({ via: r.via, count: r._count._all })),
    perFitxer: perNode
      .map((r) => ({ nodeId: r.nodeId, nom: r.nodeId ? noms.get(r.nodeId) ?? null : null, count: r._count._all }))
      .sort((a, b) => b.count - a.count),
    perDia: perDia.map((r) => ({ dia: r.dia, count: Number(r.n) })),
    perMitja: perMitja.map((r) => ({ mitja: r.mitja, count: r._count._all })).sort((a, b) => b.count - a.count),
  };
}
