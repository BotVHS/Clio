// DELETE /api/drive/lectures/[id] — anul·la una lectura obligatòria (i els seus recordatoris).
// Qui l'ha creada o qui gestiona el document (propietari/admin).
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { checkPermission } from "@/lib/api-permissions";
import { getNodeAccess } from "@/lib/drive-access";

type Params = { params: Promise<{ id: string }> };

export async function DELETE(req: NextRequest, { params }: Params) {
  const perm = await checkPermission("drive", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;
  const { id } = await params;

  const l = await prisma.lecturaObligatoria.findUnique({ where: { id }, select: { id: true, nodeId: true, creatPerId: true } });
  if (!l) return errorResponse("No trobat", "NOT_FOUND", 404);
  const acc = await getNodeAccess(session.user, l.nodeId);
  if (!acc.canView) return errorResponse("No trobat", "NOT_FOUND", 404);
  if (!acc.canManage && l.creatPerId !== session.user.id) return errorResponse("Sense permisos", "FORBIDDEN", 403);

  await prisma.lecturaObligatoria.delete({ where: { id } });
  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "DRIVE_LECTURA_DELETE",
    resource: "LecturaObligatoria",
    resourceId: id,
    details: { nodeId: l.nodeId },
    outcome: "SUCCESS",
    severity: "INFO",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });
  return Response.json({ success: true });
}
