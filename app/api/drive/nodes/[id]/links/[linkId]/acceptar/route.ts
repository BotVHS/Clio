// POST /api/drive/nodes/[id]/links/[linkId]/acceptar — acceptar un vincle suggerit
// (referències parlamentàries, lib/drive-parlament.ts). Rebutjar-lo = DELETE del vincle.
import { NextRequest } from "next/server";
import { checkPermission } from "@/lib/api-permissions";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { getNodeAccess } from "@/lib/drive-access";
import { canAccessEnllacTipus } from "@/lib/drive-enllacos";

/** Mateixos requisits que crear un vincle: drive EDIT, canView sobre el node i accés al mòdul de l'entitat. */
export async function POST(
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
    select: { id: true, entitatTipus: true, entitatId: true, suggerit: true },
  });
  if (!link || !(await canAccessEnllacTipus(session.user, link.entitatTipus))) {
    return errorResponse("Vincle no trobat", "NOT_FOUND", 404);
  }
  if (!link.suggerit) return Response.json({ ok: true });

  await prisma.driveEnllac.update({
    where: { id: link.id },
    data: { suggerit: false, creatPerId: session.user.id },
  });

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "DRIVE_LINK_CREATE",
    resource: "DriveEnllac",
    resourceId: link.id,
    details: { nodeId: id, entitatTipus: link.entitatTipus, entitatId: link.entitatId, acceptatSuggeriment: true },
    outcome: "SUCCESS",
    severity: "INFO",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  return Response.json({ ok: true });
}
