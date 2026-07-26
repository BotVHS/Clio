// GET /api/drive/download/[id] — stream de descàrrega
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { resolvePhysicalPath } from "@/lib/drive-storage";
import { createReadStream } from "fs";
import { checkPermission } from "@/lib/api-permissions";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const perm = await checkPermission("drive.exportar", "VIEW");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  const { id } = await params;
  const node = await prisma.driveNode.findUnique({
    where: { id },
    select: { id: true, nom: true, mimetype: true, mida: true, rutaFisica: true, ownerId: true, esCompartit: true, eliminat: true },
  });

  if (!node || node.eliminat) return errorResponse("Fitxer no trobat", "NOT_FOUND", 404);
  if (!node.esCompartit && node.ownerId !== session.user.id && session.user.role !== "ADMIN") {
    return errorResponse("Sense permisos", "FORBIDDEN", 403);
  }
  if (!node.rutaFisica) return errorResponse("Fitxer físic no disponible", "NOT_FOUND", 404);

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

  const mime = node.mimetype ?? "application/octet-stream";
  const filename = encodeURIComponent(node.nom);

  // PERF-012: Streaming per evitar carregar fitxers grans en memòria (evita OOM)
  try {
    const abs = resolvePhysicalPath(node.rutaFisica);
    const stream = createReadStream(abs);
    const headers: Record<string, string> = {
      "Content-Type": mime,
      "Content-Disposition": `attachment; filename*=UTF-8''${filename}`,
      "X-Content-Type-Options": "nosniff",
    };
    if (node.mida) headers["Content-Length"] = node.mida.toString();
    return new Response(stream as unknown as ReadableStream, { headers });
  } catch {
    return errorResponse("Fitxer físic no disponible", "NOT_FOUND", 404);
  }
}
