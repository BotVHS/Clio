// DELETE /api/drive/nodes/[id]/links/[linkId] — treure un vincle
import { NextRequest } from "next/server";
import { checkPermission } from "@/lib/api-permissions";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { getNodeAccess } from "@/lib/drive-access";
import { canAccessEnllacTipus } from "@/lib/drive-enllacos";

/** Mateixos requisits que crear-lo: drive EDIT, canView sobre el node i accés al mòdul de l'entitat. */
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; linkId: string }> }
) {
  const perm = await checkPermission("drive", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  const { id, linkId } = await params;
  if (!(await getNodeAccess(session.user, id)).canView) {
    return errorResponse("No trobat", "NOT_FOUND", 404);
  }

  const link = await prisma.driveEnllac.findFirst({
    where: { id: linkId, nodeId: id },
    select: { id: true, entitatTipus: true, entitatId: true },
  });
  if (!link) return errorResponse("Vincle no trobat", "NOT_FOUND", 404);

  if (!(await canAccessEnllacTipus(session.user, link.entitatTipus))) {
    return errorResponse("Vincle no trobat", "NOT_FOUND", 404);
  }

  await prisma.driveEnllac.delete({ where: { id: link.id } });

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "DRIVE_LINK_DELETE",
    resource: "DriveEnllac",
    resourceId: link.id,
    details: { nodeId: id, entitatTipus: link.entitatTipus, entitatId: link.entitatId },
    outcome: "SUCCESS",
    severity: "INFO",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  return Response.json({ ok: true });
}
