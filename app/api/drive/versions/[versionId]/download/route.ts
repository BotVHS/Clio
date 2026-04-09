// GET /api/drive/versions/[versionId]/download — descarregar versió anterior
import { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { readFile } from "@/lib/drive-storage";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ versionId: string }> }
) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  const { versionId } = await params;
  const version = await prisma.driveVersion.findUnique({
    where: { id: versionId },
    include: {
      node: { select: { nom: true, mimetype: true, ownerId: true, esCompartit: true } },
    },
  });

  if (!version) return errorResponse("Versió no trobada", "NOT_FOUND", 404);

  const { node } = version;
  if (!node.esCompartit && node.ownerId !== session.user.id && session.user.role !== "ADMIN") {
    return errorResponse("Sense permisos", "FORBIDDEN", 403);
  }

  const buffer = await readFile(version.rutaFisica);
  const mime = node.mimetype ?? "application/octet-stream";
  const filename = encodeURIComponent(`v${version.versio}_${node.nom}`);

  return new Response(new Uint8Array(buffer), {
    headers: {
      "Content-Type": mime,
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Content-Length": buffer.length.toString(),
    },
  });
}
