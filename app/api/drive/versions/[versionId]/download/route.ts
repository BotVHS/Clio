// GET|HEAD /api/drive/versions/[versionId]/download — descarregar versió anterior
// Streaming + HTTP Range; nom del fitxer codificat segons RFC 5987 (accents, espais…).
import { NextRequest } from "next/server";
import { checkPermission } from "@/lib/api-permissions";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { resolvePhysicalPath } from "@/lib/drive-storage";
import { resolveMimeType } from "@/lib/drive-file-types";
import { FileNotFoundError } from "@/lib/drive-preview";
import { getNodeAccess } from "@/lib/drive-access";
import { policyBlockedResponse } from "@/lib/drive-classificacio-server";
import { mustWatermark, sessionDelivery, serveMaybeWatermarked } from "@/lib/drive-watermark-server";

export const dynamic = "force-dynamic";

async function handler(
  req: NextRequest,
  { params }: { params: Promise<{ versionId: string }> }
) {
  // Mateix permís que /api/drive/download/[id]
  const perm = await checkPermission("drive.exportar", "VIEW");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  const { versionId } = await params;
  const version = await prisma.driveVersion.findUnique({
    where: { id: versionId },
    include: {
      node: { select: { id: true, nom: true, mimetype: true, ownerId: true, esCompartit: true, eliminat: true } },
    },
  });

  if (!version || version.node.eliminat) return errorResponse("Versió no trobada", "NOT_FOUND", 404);

  const { node } = version;
  const access = await getNodeAccess(session.user, node.id);
  if (!access.canView) {
    return access.trashed
      ? errorResponse("Versió no trobada", "NOT_FOUND", 404)
      : errorResponse("Sense permisos", "FORBIDDEN", 403);
  }
  // Etiqueta de confidencialitat (SECRET: només propietari/admin)
  if (!access.canDownload) {
    return policyBlockedResponse({
      rule: "DOWNLOAD", classificacio: access.classificacio, nodeId: node.id, user: session.user, req,
      details: { versionId, via: "version-download" },
    });
  }

  let response: Response;
  try {
    const wm = (await mustWatermark(access))
      ? sessionDelivery(session.user, req, { nodeId: node.id, versionId, via: "DOWNLOAD", nomFitxer: node.nom })
      : null;
    response = await serveMaybeWatermarked(req, {
      absPath: resolvePhysicalPath(version.rutaFisica),
      filename: `v${version.versio}_${node.nom}`,
      mime: resolveMimeType(node.mimetype, node.nom),
      disposition: "attachment",
      encryption: version,
      etagSeed: `version:${versionId}`,
    }, wm);
  } catch (err) {
    if (!(err instanceof FileNotFoundError)) console.error("[drive-version-download] Error:", err);
    return errorResponse("Fitxer físic no disponible", "NOT_FOUND", 404);
  }

  // Auditar només la petició principal (no cada tros d'una descàrrega per rangs)
  const range = req.headers.get("range");
  if (response.ok && req.method !== "HEAD" && (!range || /^\s*bytes\s*=\s*0\s*-/i.test(range))) {
    await audit({
      userId: session.user.id,
      userEmail: session.user.email,
      action: "DRIVE_FILE_DOWNLOAD",
      resource: "DriveNode",
      resourceId: node.id,
      details: { versionId, versio: version.versio },
      outcome: "SUCCESS",
      severity: "INFO",
      ipAddress: getClientIp(req),
      userAgent: getUserAgent(req),
    });
  }
  return response;
}

export { handler as GET, handler as HEAD };
