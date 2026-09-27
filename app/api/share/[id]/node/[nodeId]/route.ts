// GET|HEAD /api/share/[id]/node/[nodeId][?inline=1]
// Descarrega (o mostra inline) un fitxer concret que és descendent d'una carpeta compartida
// públicament. No requereix login. Valida que el fitxer és accessible via el token.
//
// - Streaming + HTTP Range (seek de vídeo/àudio), desxifrat de fitxers xifrats en repòs
// - ?inline=1 → allowlist de tipus segurs (lib/drive-preview.ts: safeInlineType); la resta
//   es serveix com a text/plain sandboxed o com a attachment
// - Rate limit per IP + enllaç, auditoria de l'accés (sense registrar mai el token)

import { NextRequest } from "next/server";
import { publicShareBlocked } from "@/lib/drive-classificacio-server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { resolvePhysicalPath } from "@/lib/drive-storage";
import { checkRateLimit } from "@/lib/rate-limit";
import { getClientIp, audit } from "@/lib/audit-logger";
import { FileNotFoundError } from "@/lib/drive-preview";
import { mustWatermarkNode, publicShareDelivery, serveMaybeWatermarked } from "@/lib/drive-watermark-server";
import { isLiveDescendantOf, isPrimaryRequest, shareRateKey } from "@/lib/drive-share-access";
import { shareGate } from "@/lib/drive-embargo";
import { recordShareDownload } from "@/lib/drive-share-stats";

export const dynamic = "force-dynamic";

async function handler(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; nodeId: string }> }
) {
  const { id, nodeId } = await params;
  const inline = req.nextUrl.searchParams.get("inline") === "1";

  // SEC-004: Rate limiting per IP + enllaç (les continuacions de Range tenen un límit propi més alt)
  const ip = getClientIp(req) ?? "unknown";
  const primary = isPrimaryRequest(req);
  const rl = primary
    ? checkRateLimit(shareRateKey("share-node", ip, id), 60, 60_000)
    : checkRateLimit(shareRateKey("share-node-range", ip, id), 600, 60_000);
  if (!rl.allowed) {
    return errorResponse("Massa peticions. Torna a intentar-ho més tard.", "RATE_LIMITED", 429);
  }

  // Valida token
  const share = await prisma.driveShare.findUnique({
    where: { token: id },
    include: { node: { select: { id: true, tipus: true, eliminat: true } } },
  });

  // Les sol·licituds de fitxers (NOMES_PUJADA) mai no donen accés de lectura
  if (!share || share.tipus !== "PUBLIC" || share.permis === "NOMES_PUJADA" || share.node.eliminat) {
    await audit({
      action: "DRIVE_SHARE_ACCESS_FAILED", resource: "DriveNode",
      details: { reason: "TOKEN_INVALID_O_ELIMINAT", anonymous: true, via: "node" },
      outcome: "FAILURE", severity: "WARN", ipAddress: ip,
    }).catch(() => null);
    return errorResponse("Link no vàlid", "NOT_FOUND", 404);
  }
  if (share.expiresAt && share.expiresAt < new Date()) {
    await audit({
      action: "DRIVE_SHARE_ACCESS_FAILED", resource: "DriveNode", resourceId: share.nodeId,
      details: { reason: "CADUCAT", anonymous: true, via: "node" },
      outcome: "FAILURE", severity: "WARN", ipAddress: ip,
    }).catch(() => null);
    return errorResponse("Link caducat", "GONE", 410);
  }
  const embargat = shareGate(req, share, inline ? "PREVIEW" : "DOWNLOAD");
  if (embargat) return embargat;

  // Valida que nodeId és l'arrel o un descendent, sense cap carpeta a la paperera pel camí
  const rootId = share.node.id;
  if (nodeId !== rootId && !(await isLiveDescendantOf(rootId, nodeId))) {
    return errorResponse("Fitxer no autoritzat", "FORBIDDEN", 403);
  }

  const node = await prisma.driveNode.findUnique({
    where: { id: nodeId },
    select: {
      nom: true, mimetype: true, rutaFisica: true, eliminat: true, tipus: true,
      encryptedFileKey: true, encryptionIV: true, encryptionAuthTag: true,
    },
  });

  if (!node || node.eliminat || node.tipus !== "FITXER" || !node.rutaFisica) {
    return errorResponse("Fitxer no disponible", "NOT_FOUND", 404);
  }
  // Etiqueta de confidencialitat (la cadena inclou l'arrel compartida)
  const blocked = await publicShareBlocked(nodeId, req, { shareId: share.id, step: "node" });
  if (blocked) return blocked;

  let abs: string;
  try {
    abs = resolvePhysicalPath(node.rutaFisica);
  } catch {
    return errorResponse("Fitxer físic no disponible", "NOT_FOUND", 404);
  }

  let res: Response;
  try {
    const wm = (await mustWatermarkNode(nodeId, { publicShare: true }))
      ? publicShareDelivery(share.id, req, { nodeId, nomFitxer: node.nom })
      : null;
    res = await serveMaybeWatermarked(req, {
      absPath: abs,
      filename: node.nom,
      mime: node.mimetype ?? "application/octet-stream",
      disposition: inline ? "inline" : "attachment",
      encryption: node,
      cacheControl: "private, no-store",
      etagSeed: `share-node:${share.id}:${nodeId}`,
      extraHeaders: { "X-Robots-Tag": "noindex, nofollow" },
    }, wm);
  } catch (err) {
    if (!(err instanceof FileNotFoundError)) {
      console.error("[share-node] Error servint fitxer:", err instanceof Error ? err.message : err);
      return errorResponse("Error llegint el fitxer", "INTERNAL_SERVER_ERROR", 500);
    }
    return errorResponse("Fitxer físic no disponible", "NOT_FOUND", 404);
  }

  if (primary && res.status >= 200 && res.status < 300) {
    await audit({
      action: "DRIVE_SHARE_ACCESS",
      resource: "DriveNode",
      resourceId: nodeId,
      details: { shareId: share.id, rootNodeId: rootId, anonymous: true, via: inline ? "node-inline" : "node-download" },
      outcome: "SUCCESS",
      severity: "INFO",
      ipAddress: ip,
    }).catch(() => null);
    void recordShareDownload(req, { shareId: share.id, nodeId, via: inline ? "PREVIEW" : "DOWNLOAD" });
  }
  return res;
}

export { handler as GET, handler as HEAD };
