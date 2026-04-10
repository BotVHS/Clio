// GET /api/drive/versions/[versionId]/preview — previsualitzar una versió anterior
import { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { resolvePhysicalPath, readFile } from "@/lib/drive-storage";
import { stat } from "fs/promises";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ versionId: string }> }
) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  const { versionId } = await params;
  const version = await prisma.driveVersion.findUnique({
    where: { id: versionId },
    include: { node: { select: { ownerId: true, esCompartit: true, eliminat: true, mimetype: true, nom: true } } },
  });

  if (!version || version.node.eliminat) return errorResponse("No trobat", "NOT_FOUND", 404);
  if (!version.node.esCompartit && version.node.ownerId !== session.user.id && session.user.role !== "ADMIN") {
    return errorResponse("Sense permisos", "FORBIDDEN", 403);
  }

  const absPath = resolvePhysicalPath(version.rutaFisica);
  const mime = version.node.mimetype ?? "application/octet-stream";

  try {
    const fileStat = await stat(absPath);
    // For text/readable types, return content as JSON
    if (
      mime.startsWith("text/") ||
      mime.includes("json") ||
      mime.includes("xml") ||
      mime.includes("csv") ||
      mime.includes("javascript") ||
      mime.includes("typescript")
    ) {
      const buffer = await readFile(version.rutaFisica);
      return new Response(JSON.stringify({ type: "text", content: buffer.toString("utf-8") }), {
        headers: { "Content-Type": "application/json" },
      });
    }
    // For inline types (image, pdf), stream directly
    if (mime.startsWith("image/") || mime === "application/pdf") {
      const buffer = await readFile(version.rutaFisica);
      return new Response(new Uint8Array(buffer), {
        headers: {
          "Content-Type": mime,
          "Content-Disposition": "inline",
          "Content-Length": fileStat.size.toString(),
        },
      });
    }
    // Default: offer download
    return new Response(null, {
      status: 302,
      headers: { Location: `/api/drive/versions/${versionId}/download` },
    });
  } catch {
    return errorResponse("Fitxer físic no trobat", "NOT_FOUND", 404);
  }
}
