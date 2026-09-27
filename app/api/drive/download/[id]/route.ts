// GET|HEAD /api/drive/download/[id] — descàrrega (attachment) amb streaming i HTTP Range
// (permet reprendre descàrregues interrompudes). Vegeu lib/drive-preview.ts
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { resolvePhysicalPath } from "@/lib/drive-storage";
import { checkPermission } from "@/lib/api-permissions";
import { resolveMimeType } from "@/lib/drive-file-types";
import { FileNotFoundError } from "@/lib/drive-preview";
import { getNodeAccess } from "@/lib/drive-access";
import { policyBlockedResponse } from "@/lib/drive-classificacio-server";
import { mustWatermark, sessionDelivery, serveMaybeWatermarked } from "@/lib/drive-watermark-server";

export const dynamic = "force-dynamic";

/** Només auditem la petició "principal": no cada tros d'una descàrrega reprès/per rangs */
function isPrimaryRequest(req: NextRequest): boolean {
  if (req.method === "HEAD") return false;
  const range = req.headers.get("range");
  return !range || /^\s*bytes\s*=\s*0\s*-/i.test(range);
}

async function handler(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const perm = await checkPermission("drive.exportar", "VIEW");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  const { id } = await params;
  const node = await prisma.driveNode.findUnique({
    where: { id },
    select: {
      id: true, nom: true, mimetype: true, mida: true, rutaFisica: true, ownerId: true, esCompartit: true, eliminat: true,
      encryptedFileKey: true, encryptionIV: true, encryptionAuthTag: true,
    },
  });

  if (!node || node.eliminat) return errorResponse("Fitxer no trobat", "NOT_FOUND", 404);
  // Regla única (lib/drive-access): propietari, admin, Espai Comú o compartició
  // USER/GRUP vigent sobre el node o un avantpassat; res sota la paperera
  const access = await getNodeAccess(session.user, id);
  if (!access.canView) {
    return access.trashed
      ? errorResponse("Fitxer no trobat", "NOT_FOUND", 404)
      : errorResponse("Sense permisos", "FORBIDDEN", 403);
  }
  // Etiqueta de confidencialitat (SECRET: només propietari/admin)
  if (!access.canDownload) {
    return policyBlockedResponse({
      rule: "DOWNLOAD", classificacio: access.classificacio, nodeId: id, user: session.user, req, details: { via: "download" },
    });
  }
  if (!node.rutaFisica) return errorResponse("Fitxer físic no disponible", "NOT_FOUND", 404);

  // PERF-012: Streaming per evitar carregar fitxers grans en memòria (evita OOM)
  let response: Response;
  try {
    const wm = (await mustWatermark(access))
      ? sessionDelivery(session.user, req, { nodeId: id, via: "DOWNLOAD", nomFitxer: node.nom })
      : null;
    response = await serveMaybeWatermarked(req, {
      absPath: resolvePhysicalPath(node.rutaFisica),
      filename: node.nom,
      mime: resolveMimeType(node.mimetype, node.nom),
      disposition: "attachment",
      encryption: node,
      etagSeed: `node:${id}`,
    }, wm);
  } catch (err) {
    if (!(err instanceof FileNotFoundError)) console.error("[drive-download] Error servint fitxer:", err);
    return errorResponse("Fitxer físic no disponible", "NOT_FOUND", 404);
  }

  if (response.ok && response.status !== 304 && isPrimaryRequest(req)) {
    await audit({
      userId: session.user.id,
      userEmail: session.user.email,
      action: "DRIVE_FILE_DOWNLOAD",
      resource: "DriveNode",
      resourceId: id,
      outcome: "SUCCESS",
      severity: "INFO",
      ipAddress: getClientIp(req),
      userAgent: getUserAgent(req),
    });
  }

  return response;
}

export { handler as GET, handler as HEAD };
