// POST /api/drive/restore/[id] — restaurar de paperera
import { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { indexDriveNode } from "@/lib/drive-search";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  const { id } = await params;
  const node = await prisma.driveNode.findUnique({
    where: { id },
    select: { ownerId: true, esCompartit: true, eliminat: true },
  });

  if (!node || !node.eliminat) return errorResponse("Node no trobat a la paperera", "NOT_FOUND", 404);
  if (!node.esCompartit && node.ownerId !== session.user.id && session.user.role !== "ADMIN") {
    return errorResponse("Sense permisos", "FORBIDDEN", 403);
  }

  await prisma.driveNode.update({
    where: { id },
    data: { eliminat: false, eliminatAt: null },
  });

  indexDriveNode(id).catch(() => null);

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "DRIVE_NODE_RESTORE",
    resource: "DriveNode",
    resourceId: id,
    outcome: "SUCCESS",
    severity: "INFO",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  return Response.json({ success: true });
}
