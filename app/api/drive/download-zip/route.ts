// POST /api/drive/download-zip — descarregar múltiples fitxers com a ZIP
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { filterViewableIds } from "@/lib/drive-access";
import { buildZipResponse } from "@/lib/drive-zip";
import { checkPermission } from "@/lib/api-permissions";
import { checkRateLimit } from "@/lib/rate-limit";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import {
  watermarkedNodeIds, zipEntryTransform, checkZipWatermarkable, sessionDelivery,
} from "@/lib/drive-watermark-server";

export async function POST(req: NextRequest) {
  const perm = await checkPermission("drive.exportar", "VIEW");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  const rl = checkRateLimit(`drive-zip:${session.user.id}`, 20, 10 * 60 * 1000);
  if (!rl.allowed) return errorResponse("Massa descàrregues ZIP. Torna-ho a provar d'aquí a uns minuts.", "RATE_LIMITED", 429);

  let body: { nodeIds?: unknown };
  try {
    body = await req.json();
  } catch {
    return errorResponse("Cos invàlid", "BAD_REQUEST", 400);
  }

  const nodeIds = body?.nodeIds;
  if (!Array.isArray(nodeIds) || !nodeIds.length || nodeIds.length > 50 || !nodeIds.every((n) => typeof n === "string")) {
    return errorResponse("Entre 1 i 50 fitxers", "BAD_REQUEST", 400);
  }

  // Regla única (lib/drive-access): només els fitxers que l'usuari pot veure
  // (propietari, admin, Espai Comú o compartició USER/GRUP, també heretada;
  // res que sigui a la paperera, ni per un avantpassat).
  const viewable = await filterViewableIds(session.user, nodeIds as string[]);
  const nodes = viewable.length
    ? await prisma.driveNode.findMany({
        where: { id: { in: viewable }, eliminat: false, tipus: "FITXER" },
        select: {
          id: true, nom: true, rutaFisica: true, mimetype: true,
          encryptedFileKey: true, encryptionIV: true, encryptionAuthTag: true,
        },
      })
    : [];

  if (!nodes.length) return errorResponse("Cap fitxer accessible", "NOT_FOUND", 404);

  // Marca d'aigua: cada fitxer marcat del ZIP és una còpia traçable (DriveEntrega via ZIP)
  const wmIds = await watermarkedNodeIds(nodes.map((n) => n.id));
  const wmNodes = nodes.filter((n) => wmIds.has(n.id) && n.rutaFisica);
  if (wmNodes.length) {
    const refusal = await checkZipWatermarkable(wmNodes.map((n) => ({
      node: { id: n.id, nom: n.nom, mimetype: n.mimetype, encryption: n },
      rutaFisica: n.rutaFisica!,
    })));
    if (refusal) return refusal;
  }
  const delivery = sessionDelivery(session.user, req, { nodeId: "", via: "ZIP" });

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "DRIVE_FILE_DOWNLOAD",
    resource: "DriveNode",
    details: { zip: true, count: nodes.length, nodeIds: nodes.map((n) => n.id) },
    outcome: "SUCCESS",
    severity: "INFO",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  }).catch(() => null);

  const filename =
    nodes.length === 1 ? `${nodes[0].nom}.zip` : `clio-arxius-${Date.now()}.zip`;

  // ZIP en streaming (sense carregar els fitxers en memòria), amb noms únics i sanititzats
  return buildZipResponse(
    nodes
      .filter((n) => n.rutaFisica)
      .map((n) => ({
        path: n.nom,
        rutaFisica: n.rutaFisica!,
        transform: wmIds.has(n.id)
          ? zipEntryTransform({ id: n.id, nom: n.nom, mimetype: n.mimetype, encryption: n }, delivery) ?? undefined
          : undefined,
      })),
    filename
  );
}
