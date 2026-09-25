// POST /api/drive/download-zip — descarregar múltiples fitxers com a ZIP
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { buildZipResponse } from "@/lib/drive-zip";
import { checkPermission } from "@/lib/api-permissions";

export async function POST(req: NextRequest) {
  const perm = await checkPermission("drive.exportar", "VIEW");
  if (!perm.ok) return perm.response;
  const session = perm.session;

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

  const nodes = await prisma.driveNode.findMany({
    where: {
      id: { in: nodeIds },
      eliminat: false,
      tipus: "FITXER",
      OR: [
        { ownerId: session.user.id },
        { esCompartit: true },
      ],
    },
    select: { id: true, nom: true, rutaFisica: true, mimetype: true },
  });

  if (!nodes.length) return errorResponse("Cap fitxer accessible", "NOT_FOUND", 404);

  const filename =
    nodes.length === 1 ? `${nodes[0].nom}.zip` : `clio-arxius-${Date.now()}.zip`;

  // ZIP en streaming (sense carregar els fitxers en memòria), amb noms únics i sanititzats
  return buildZipResponse(
    nodes
      .filter((n) => n.rutaFisica)
      .map((n) => ({ path: n.nom, rutaFisica: n.rutaFisica! })),
    filename
  );
}
