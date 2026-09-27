// GET|HEAD /api/share/[id]/download — descàrrega pública (sense login, per token PUBLIC)
// El id es verifica contra DriveShare.tipus = PUBLIC
// Streaming + HTTP Range (reprendre descàrregues). Els fitxers xifrats es desxifren
// de forma asíncrona (sense readFileSync, que bloquejava l'event loop).
import { NextRequest } from "next/server";
import { publicShareBlocked } from "@/lib/drive-classificacio-server";
import { stat } from "fs/promises";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { resolvePhysicalPath } from "@/lib/drive-storage";
import { checkRateLimit } from "@/lib/rate-limit";
import { getClientIp, audit } from "@/lib/audit-logger";
import { resolveMimeType } from "@/lib/drive-file-types";
import { FileNotFoundError, isEncrypted, MAX_ENCRYPTED_IN_MEMORY } from "@/lib/drive-preview";
import { isPrimaryRequest } from "@/lib/drive-share-access";
import { mustWatermarkNode, publicShareDelivery, serveMaybeWatermarked } from "@/lib/drive-watermark-server";
import { shareGate } from "@/lib/drive-embargo";
import { recordShareDownload } from "@/lib/drive-share-stats";

export const dynamic = "force-dynamic";

async function handler(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  // SEC-004: Rate limiting per IP en endpoints públics sense autenticació
  const ip = getClientIp(req) ?? "unknown";
  const primary = isPrimaryRequest(req);
  const rl = primary
    ? checkRateLimit(`share-dl:${ip}`, 20, 60_000)
    : checkRateLimit(`share-dl-range:${ip}`, 300, 60_000);
  if (!rl.allowed) {
    return errorResponse("Massa peticions. Torna a intentar-ho més tard.", "RATE_LIMITED", 429);
  }

  const { id } = await params;

  // SEC-001: Search by token, NOT nodeId - prevents IDOR
  const share = await prisma.driveShare.findFirst({
    // Les sol·licituds de fitxers (NOMES_PUJADA) mai no donen accés de lectura
    where: { token: id, tipus: "PUBLIC", permis: { not: "NOMES_PUJADA" } },
    include: {
      node: {
        select: {
          nom: true,
          mimetype: true,
          rutaFisica: true,
          eliminat: true,
          mida: true,
          // SEC-002: Include encryption metadata for decryption
          encryptedFileKey: true,
          encryptionIV: true,
          encryptionAuthTag: true,
        },
      },
    },
  });

  if (!share || share.node.eliminat) {
    await audit({
      action: "DRIVE_SHARE_ACCESS_FAILED", resource: "DriveNode",
      details: { reason: "TOKEN_INVALID_O_ELIMINAT", anonymous: true },
      outcome: "FAILURE", severity: "WARN", ipAddress: getClientIp(req),
    }).catch(() => null);
    return errorResponse("Fitxer no trobat o ja no és públic", "NOT_FOUND", 404);
  }

  if (share.expiresAt && share.expiresAt < new Date()) {
    await audit({
      action: "DRIVE_SHARE_ACCESS_FAILED", resource: "DriveNode", resourceId: share.nodeId,
      details: { reason: "CADUCAT", anonymous: true },
      outcome: "FAILURE", severity: "WARN", ipAddress: getClientIp(req),
    }).catch(() => null);
    return errorResponse("El link públic ha caducat", "GONE", 410);
  }
  const embargat = shareGate(req, share, "DOWNLOAD");
  if (embargat) return embargat;

  if (!share.node.rutaFisica) {
    return errorResponse("Fitxer físic no disponible", "NOT_FOUND", 404);
  }
  // Etiqueta de confidencialitat: CONFIDENCIAL/SECRET mai per enllaç públic
  const blocked = await publicShareBlocked(share.nodeId, req, { shareId: share.id, step: "download" });
  if (blocked) return blocked;

  // SEC-HOTFIX: Validate file size to prevent OOM/DoS attacks
  let abs: string;
  let fileSize: number;
  try {
    abs = resolvePhysicalPath(share.node.rutaFisica);
    fileSize = (await stat(abs)).size;
  } catch {
    return errorResponse("Fitxer físic no disponible", "NOT_FOUND", 404);
  }
  // Prevent absurdly large files (>3GB is the upload limit)
  if (fileSize > 3 * 1024 * 1024 * 1024) {
    return errorResponse("Fitxer massa gran", "BAD_REQUEST", 400);
  }
  // Encrypted files must be decrypted in memory (GCM): reject > 512 MB
  if (isEncrypted(share.node) && fileSize > MAX_ENCRYPTED_IN_MEMORY) {
    return errorResponse("Fitxer xifrat massa gran per descarregar (>512MB)", "BAD_REQUEST", 400);
  }

  // SEC-004: Audit public share access (una sola vegada per descàrrega, no per cada rang)
  if (primary) {
    await audit({
      action: "DRIVE_SHARE_ACCESS",
      resource: "DriveNode",
      resourceId: share.nodeId,
      details: { shareId: share.id, anonymous: true },
      outcome: "SUCCESS",
      severity: "INFO",
      ipAddress: getClientIp(req),
    }).catch(() => null);  // Never break download due to audit failure
    void recordShareDownload(req, { shareId: share.id, nodeId: share.nodeId, via: "DOWNLOAD" });
  }

  try {
    const wm = (await mustWatermarkNode(share.nodeId, { publicShare: true }))
      ? publicShareDelivery(share.id, req, { nodeId: share.nodeId, nomFitxer: share.node.nom })
      : null;
    const res = await serveMaybeWatermarked(req, {
      absPath: abs,
      filename: share.node.nom,
      mime: resolveMimeType(share.node.mimetype, share.node.nom),
      disposition: "attachment",
      encryption: share.node,
      etagSeed: `share:${share.id}`,
      extraHeaders: { "X-Robots-Tag": "noindex, nofollow" },
    }, wm);
    return res;
  } catch (err) {
    if (err instanceof FileNotFoundError) {
      return errorResponse("Fitxer físic no disponible", "NOT_FOUND", 404);
    }
    console.error(`[share-download] Error servint fitxer:`, err instanceof Error ? err.message : err);
    return errorResponse("Error desxifrant o llegint el fitxer", "INTERNAL_SERVER_ERROR", 500);
  }
}

export { handler as GET, handler as HEAD };
