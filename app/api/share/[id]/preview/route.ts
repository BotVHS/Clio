// GET|HEAD /api/share/[id]/preview — previsualització pública inline (sense login)
// Mateix contracte que /api/drive/preview/[id] (vegeu lib/drive-preview-route.ts), sense ?mode=edit:
//   imatge/PDF/vídeo/àudio → bytes inline amb streaming + Range (seek) + ETag
//   text/DOCX/XLSX/PPTX/ZIP → JSON estructurat (text truncat a 1 MB)
//   ?thumb=1&w=320 → miniatura JPEG
// Tipus actius (HTML, SVG, XML…) es serveixen amb CSP sandbox / text/plain: un enllaç
// públic mai pot executar scripts a l'origen de l'aplicació.
import { NextRequest } from "next/server";
import { publicShareBlocked } from "@/lib/drive-classificacio-server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { resolvePhysicalPath } from "@/lib/drive-storage";
import { handlePreview } from "@/lib/drive-preview-route";
import { checkRateLimit } from "@/lib/rate-limit";
import { getClientIp, audit } from "@/lib/audit-logger";
import { isPrimaryRequest, shareRateKey } from "@/lib/drive-share-access";
import { mustWatermarkNode, publicShareDelivery } from "@/lib/drive-watermark-server";
import { shareGate } from "@/lib/drive-embargo";
import { recordShareDownload } from "@/lib/drive-share-stats";

export const dynamic = "force-dynamic";

async function handler(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  // SEC-004: Rate limiting per IP + enllaç. Les continuacions de Range (seek de vídeo)
  // i les miniatures tenen un límit propi més alt per no trencar la reproducció.
  const ip = getClientIp(req) ?? "unknown";
  const isThumb = req.nextUrl.searchParams.get("thumb") === "1";
  const primary = isPrimaryRequest(req) && !isThumb;
  const rl = primary
    ? checkRateLimit(shareRateKey("share-pv", ip, id), 60, 60_000)
    : checkRateLimit(shareRateKey("share-pv-range", ip, id), 600, 60_000);
  if (!rl.allowed) {
    return errorResponse("Massa peticions. Torna a intentar-ho més tard.", "RATE_LIMITED", 429);
  }

  // SEC-001: Search by token, NOT nodeId - prevents IDOR
  const share = await prisma.driveShare.findFirst({
    // Les sol·licituds de fitxers (NOMES_PUJADA) mai no donen accés de lectura
    where: { token: id, tipus: "PUBLIC", permis: { not: "NOMES_PUJADA" } },
    include: {
      node: {
        select: {
          nom: true, mimetype: true, rutaFisica: true, eliminat: true, tipus: true,
          encryptedFileKey: true, encryptionIV: true, encryptionAuthTag: true,
        },
      },
    },
  });

  if (!share || share.node.eliminat) {
    await audit({
      action: "DRIVE_SHARE_ACCESS_FAILED", resource: "DriveNode",
      details: { reason: "TOKEN_INVALID_O_ELIMINAT", anonymous: true, via: "preview" },
      outcome: "FAILURE", severity: "WARN", ipAddress: ip,
    }).catch(() => null);
    return errorResponse("Fitxer no trobat o ja no és públic", "NOT_FOUND", 404);
  }

  if (share.expiresAt && share.expiresAt < new Date()) {
    await audit({
      action: "DRIVE_SHARE_ACCESS_FAILED", resource: "DriveNode", resourceId: share.nodeId,
      details: { reason: "CADUCAT", anonymous: true, via: "preview" },
      outcome: "FAILURE", severity: "WARN", ipAddress: ip,
    }).catch(() => null);
    return errorResponse("El link públic ha caducat", "GONE", 410);
  }
  const embargat = shareGate(req, share, "PREVIEW");
  if (embargat) return embargat;

  if (share.node.tipus !== "FITXER" || !share.node.rutaFisica) {
    return errorResponse("Fitxer físic no disponible", "NOT_FOUND", 404);
  }
  const blocked = await publicShareBlocked(share.nodeId, req, { shareId: share.id, step: "preview" });
  if (blocked) return blocked;

  let absPath: string;
  try {
    absPath = resolvePhysicalPath(share.node.rutaFisica);
  } catch {
    return errorResponse("Fitxer físic no disponible", "NOT_FOUND", 404);
  }

  const res = await handlePreview(req, {
    absPath,
    nom: share.node.nom,
    mimetype: share.node.mimetype,
    encryption: share.node,
    cacheKey: `share:${share.id}`,
    allowEdit: false,
    // Contingut públic: no deixar-lo en cap caché (proxies/CDN ni disc del navegador)
    cacheControl: "private, no-store",
    watermark: (await mustWatermarkNode(share.nodeId, { publicShare: true }))
      ? publicShareDelivery(share.id, req, { nodeId: share.nodeId, nomFitxer: share.node.nom })
      : null,
  });
  // Els enllaços públics no s'han d'indexar
  res.headers.set("X-Robots-Tag", "noindex, nofollow");

  if (primary && res.status >= 200 && res.status < 300) {
    await audit({
      action: "DRIVE_SHARE_ACCESS",
      resource: "DriveNode",
      resourceId: share.nodeId,
      details: { shareId: share.id, anonymous: true, via: "preview" },
      outcome: "SUCCESS",
      severity: "INFO",
      ipAddress: ip,
    }).catch(() => null);
    void recordShareDownload(req, { shareId: share.id, nodeId: share.nodeId, via: "PREVIEW" });
  }
  return res;
}

export { handler as GET, handler as HEAD };
