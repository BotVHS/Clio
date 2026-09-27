// GET|HEAD /api/drive/preview/[id] — previsualització inline
//
// - Imatge / PDF / vídeo / àudio → bytes inline amb streaming + HTTP Range (seek) + ETag
// - DOCX/ODT → { type: "html" }, XLSX → { type: "xlsx" }, PPTX → { type: "slides" },
//   ZIP → { type: "zip" }, text/codi/CSV/markdown → { type: "text", truncated } (màx. 1 MB)
// - ?mode=edit → contingut complet per als editors (mai truncat)
// - ?thumb=1&w=320 → miniatura JPEG (imatges i PDF)
// - ?raw=1 → bytes crus inline (tipus actius com HTML/SVG servits amb CSP sandbox)
// Vegeu lib/drive-preview-route.ts
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { resolvePhysicalPath } from "@/lib/drive-storage";
import { checkPermission } from "@/lib/api-permissions";
import { handlePreview } from "@/lib/drive-preview-route";
import { getNodeAccess } from "@/lib/drive-access";
import { getDriveLockInfo } from "@/lib/drive-lock";
import { policyBlockedResponse } from "@/lib/drive-classificacio-server";
import { mustWatermark, sessionDelivery } from "@/lib/drive-watermark-server";

export const dynamic = "force-dynamic";

async function handler(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const perm = await checkPermission("drive", "VIEW");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  // ?raw=1 retorna els bytes complets de qualsevol tipus (equivalent a una descàrrega):
  // exigeix el mateix permís que /api/drive/download/[id]
  if (req.nextUrl.searchParams.get("raw") === "1") {
    const exp = await checkPermission("drive.exportar", "VIEW");
    if (!exp.ok) return exp.response;
  }

  const { id } = await params;
  const node = await prisma.driveNode.findUnique({
    where: { id },
    select: {
      nom: true, mimetype: true, rutaFisica: true, ownerId: true, esCompartit: true, eliminat: true, tipus: true,
      encryptedFileKey: true, encryptionIV: true, encryptionAuthTag: true, updatedAt: true,
    },
  });

  if (!node || node.eliminat) return errorResponse("Fitxer no trobat", "NOT_FOUND", 404);
  // Regla única (lib/drive-access): inclou comparticions GRUP, heretades d'una
  // carpeta avantpassada i la caducitat; res sota la paperera
  const access = await getNodeAccess(session.user, id);
  if (!access.canView) {
    return access.trashed
      ? errorResponse("Fitxer no trobat", "NOT_FOUND", 404)
      : errorResponse("Sense permisos", "FORBIDDEN", 403);
  }
  if (node.tipus !== "FITXER" || !node.rutaFisica) return errorResponse("Fitxer físic no disponible", "NOT_FOUND", 404);
  // Etiqueta de confidencialitat: ?raw=1 són els bytes complets (com una descàrrega)
  if (req.nextUrl.searchParams.get("raw") === "1" && !access.canDownload) {
    return policyBlockedResponse({
      rule: "DOWNLOAD", classificacio: access.classificacio, nodeId: id, user: session.user, req, details: { via: "preview-raw" },
    });
  }

  let absPath: string;
  try {
    absPath = resolvePhysicalPath(node.rutaFisica);
  } catch {
    return errorResponse("Fitxer físic no disponible", "NOT_FOUND", 404);
  }

  return handlePreview(req, {
    absPath,
    nom: node.nom,
    mimetype: node.mimetype,
    encryption: node,
    cacheKey: `node:${id}`,
    // ?mode=edit (contingut complet per a l'editor) només amb permís d'edició
    allowEdit: access.canEdit,
    // L'editor detecta conflictes amb updatedAt (baseUpdatedAt en desar) i mostra qui l'edita
    editMeta: async () => ({ updatedAt: node.updatedAt.toISOString(), bloqueig: await getDriveLockInfo(id) }),
    watermark: (await mustWatermark(access))
      ? sessionDelivery(session.user, req, { nodeId: id, via: "PREVIEW", nomFitxer: node.nom })
      : null,
  });
}

export { handler as GET, handler as HEAD };
