// GET /api/share/[nodeId]/download — descàrrega pública (sense login, per token PUBLIC)
// El nodeId es verifica contra DriveShare.tipus = PUBLIC
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { readFile } from "@/lib/drive-storage";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ nodeId: string }> }
) {
  const { nodeId } = await params;

  const share = await prisma.driveShare.findFirst({
    where: { nodeId, tipus: "PUBLIC" },
    include: {
      node: {
        select: { nom: true, mimetype: true, rutaFisica: true, eliminat: true },
      },
    },
  });

  if (!share || share.node.eliminat) {
    return errorResponse("Fitxer no trobat o ja no és públic", "NOT_FOUND", 404);
  }

  if (share.expiresAt && share.expiresAt < new Date()) {
    return errorResponse("El link públic ha caducat", "GONE", 410);
  }

  if (!share.node.rutaFisica) {
    return errorResponse("Fitxer físic no disponible", "NOT_FOUND", 404);
  }

  let buffer: Buffer;
  try {
    buffer = await readFile(share.node.rutaFisica);
  } catch {
    return errorResponse("Fitxer físic no disponible", "NOT_FOUND", 404);
  }
  const mime = share.node.mimetype ?? "application/octet-stream";
  const filename = encodeURIComponent(share.node.nom);

  return new Response(new Uint8Array(buffer), {
    headers: {
      "Content-Type": mime,
      "Content-Disposition": `attachment; filename*=UTF-8''${filename}`,
      "Content-Length": buffer.length.toString(),
    },
  });
}
