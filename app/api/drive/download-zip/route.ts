// POST /api/drive/download-zip — descarregar múltiples fitxers com a ZIP
import { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { resolvePhysicalPath } from "@/lib/drive-storage";
import { readFile } from "fs/promises";

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  let body: { nodeIds: string[] };
  try {
    body = await req.json();
  } catch {
    return errorResponse("Cos invàlid", "BAD_REQUEST", 400);
  }

  const { nodeIds } = body;
  if (!nodeIds?.length || nodeIds.length > 50) {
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

  const JSZip = (await import("jszip")).default;
  const zip = new JSZip();

  for (const node of nodes) {
    if (!node.rutaFisica) continue;
    try {
      const absPath = resolvePhysicalPath(node.rutaFisica);
      const buffer = await readFile(absPath);
      zip.file(node.nom, buffer);
    } catch {
      // Skip inaccessible files
    }
  }

  const zipBuffer = await zip.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  });

  const filename =
    nodes.length === 1 ? `${nodes[0].nom}.zip` : `clio-arxius-${Date.now()}.zip`;

  return new Response(new Uint8Array(zipBuffer), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${encodeURIComponent(filename)}"`,
      "Content-Length": zipBuffer.length.toString(),
    },
  });
}
