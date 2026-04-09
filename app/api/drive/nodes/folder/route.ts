// POST /api/drive/nodes/folder — crear carpeta
import { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  let body: unknown;
  try { body = await req.json(); } catch { return errorResponse("Cos invàlid", "BAD_REQUEST", 400); }

  const { nom, parentId, esCompartit } = body as { nom?: string; parentId?: string | null; esCompartit?: boolean };

  if (!nom?.trim()) return errorResponse("El nom és obligatori", "VALIDATION_ERROR", 400);

  // Verificar accés al pare
  if (parentId) {
    const parent = await prisma.driveNode.findUnique({ where: { id: parentId }, select: { ownerId: true, esCompartit: true } });
    if (!parent) return errorResponse("Carpeta pare no trobada", "NOT_FOUND", 404);
    if (!parent.esCompartit && parent.ownerId !== session.user.id && session.user.role !== "ADMIN") {
      return errorResponse("Sense permisos", "FORBIDDEN", 403);
    }
  }

  // Espai Comú: només admin
  if (esCompartit && !parentId && session.user.role !== "ADMIN") {
    return errorResponse("Sense permisos per crear a l'Espai Comú arrel", "FORBIDDEN", 403);
  }

  const node = await prisma.driveNode.create({
    data: {
      nom: nom.trim(),
      tipus: "CARPETA",
      ownerId: esCompartit ? null : session.user.id,
      esCompartit: esCompartit ?? false,
      parentId: parentId ?? null,
    },
  });

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "DRIVE_FOLDER_CREATE",
    resource: "DriveNode",
    resourceId: node.id,
    details: { nom, parentId, esCompartit },
    outcome: "SUCCESS",
    severity: "INFO",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  return Response.json(node, { status: 201 });
}
