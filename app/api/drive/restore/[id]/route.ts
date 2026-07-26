// POST /api/drive/restore/[id] — restaurar de paperera
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { indexDriveNode } from "@/lib/drive-search";
import { checkPermission } from "@/lib/api-permissions";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const perm = await checkPermission("drive.eliminar", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;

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
