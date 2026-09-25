// GET /api/drive/nodes/[id]/access-log — historial d'accés d'un node
// Requereix ser propietari del node o admin
import { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  const { id } = await params;

  // Verificar que l'usuari és propietari o admin
  if (session.user.role !== "ADMIN") {
    const node = await prisma.driveNode.findUnique({
      where: { id },
      select: { ownerId: true },
    });
    if (!node) return errorResponse("Node no trobat", "NOT_FOUND", 404);
    if (node.ownerId !== session.user.id) {
      return errorResponse("Sense permisos", "FORBIDDEN", 403);
    }
  }

  const entries = await prisma.auditLog.findMany({
    where: {
      resource: "DriveNode",
      resourceId: id,
      // Noms d'acció reals registrats per download/preview/share (els antics
      // "DRIVE_DOWNLOAD"/"DRIVE_PREVIEW"/"DRIVE_VIEW" no existeixen → llista sempre buida)
      action: { in: ["DRIVE_FILE_DOWNLOAD", "DRIVE_NODE_VIEW", "DRIVE_SHARE_ACCESS"] },
    },
    orderBy: { timestamp: "desc" },
    take: 50,
    select: {
      id: true,
      timestamp: true,
      userEmail: true,
      action: true,
      ipAddress: true,
    },
  });

  return Response.json(entries);
}
