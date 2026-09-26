// GET|HEAD /api/drive/versions/[versionId]/preview — previsualitzar una versió anterior
// Mateix contracte que /api/drive/preview/[id] (vegeu lib/drive-preview-route.ts), sense ?mode=edit:
//   imatge/PDF/vídeo/àudio → bytes inline amb Range; text/DOCX/XLSX/… → JSON; ?thumb=1 → miniatura
import { NextRequest } from "next/server";
import { checkPermission } from "@/lib/api-permissions";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { resolvePhysicalPath } from "@/lib/drive-storage";
import { handlePreview } from "@/lib/drive-preview-route";
import { policyBlockedResponse } from "@/lib/drive-classificacio-server";
import { getNodeAccess } from "@/lib/drive-access";
import { mustWatermark, sessionDelivery } from "@/lib/drive-watermark-server";

export const dynamic = "force-dynamic";

async function handler(
  req: NextRequest,
  { params }: { params: Promise<{ versionId: string }> }
) {
  // Mateix permís que /api/drive/preview/[id]
  const perm = await checkPermission("drive", "VIEW");
  if (!perm.ok) return perm.response;
  const session = perm.session;
  if (req.nextUrl.searchParams.get("raw") === "1") {
    const exp = await checkPermission("drive.exportar", "VIEW");
    if (!exp.ok) return exp.response;
  }

  const { versionId } = await params;
  const version = await prisma.driveVersion.findUnique({
    where: { id: versionId },
    include: { node: { select: { ownerId: true, esCompartit: true, eliminat: true, mimetype: true, nom: true } } },
  });

  if (!version || version.node.eliminat) return errorResponse("No trobat", "NOT_FOUND", 404);
  const access = await getNodeAccess(session.user, version.nodeId);
  if (!access.canView) {
    return access.trashed
      ? errorResponse("No trobat", "NOT_FOUND", 404)
      : errorResponse("Sense permisos", "FORBIDDEN", 403);
  }
  // Etiqueta de confidencialitat: ?raw=1 són els bytes complets (com una descàrrega)
  if (req.nextUrl.searchParams.get("raw") === "1" && !access.canDownload) {
    return policyBlockedResponse({
      rule: "DOWNLOAD", classificacio: access.classificacio, nodeId: version.nodeId, user: session.user, req,
      details: { versionId, via: "version-preview-raw" },
    });
  }

  let absPath: string;
  try {
    absPath = resolvePhysicalPath(version.rutaFisica);
  } catch {
    return errorResponse("Fitxer físic no trobat", "NOT_FOUND", 404);
  }

  return handlePreview(req, {
    absPath,
    nom: version.node.nom,
    mimetype: version.node.mimetype,
    encryption: version,
    cacheKey: `version:${versionId}`,
    allowEdit: false,
    watermark: (await mustWatermark(access))
      ? sessionDelivery(session.user, req, { nodeId: version.nodeId, versionId, via: "PREVIEW", nomFitxer: version.node.nom })
      : null,
  });
}

export { handler as GET, handler as HEAD };
