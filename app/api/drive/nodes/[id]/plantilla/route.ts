// PUT /api/drive/nodes/[id]/plantilla — marcar/desmarcar un fitxer com a plantilla {esPlantilla}
import { NextRequest } from "next/server";
import { checkPermission } from "@/lib/api-permissions";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { getNodeAccess } from "@/lib/drive-access";
import { plantillaKind } from "@/lib/drive-plantilles-core";

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const perm = await checkPermission("drive", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;
  const { id } = await params;

  const acc = await getNodeAccess(session.user, id);
  if (!acc.canView || acc.trashed) return errorResponse("No trobat", "NOT_FOUND", 404);
  if (!acc.canEdit) return errorResponse("Sense permisos", "FORBIDDEN", 403);

  let body: unknown;
  try { body = await req.json(); } catch { return errorResponse("Cos invàlid", "BAD_REQUEST", 400); }
  const esPlantilla = (body as { esPlantilla?: unknown } | null)?.esPlantilla;
  if (typeof esPlantilla !== "boolean") return errorResponse("esPlantilla ha de ser booleà", "VALIDATION_ERROR", 400);

  const node = await prisma.driveNode.findUnique({ where: { id }, select: { tipus: true, nom: true } });
  if (!node || node.tipus !== "FITXER") return errorResponse("Només els fitxers poden ser plantilles", "VALIDATION_ERROR", 400);
  if (esPlantilla && !plantillaKind(node.nom)) {
    return errorResponse("Només els fitxers .docx, .txt i .md poden ser plantilles", "UNSUPPORTED_TYPE", 415);
  }

  await prisma.driveNode.update({ where: { id }, data: { esPlantilla } });

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "DRIVE_NODE_UPDATE",
    resource: "DriveNode",
    resourceId: id,
    details: { action: "plantilla", esPlantilla },
    outcome: "SUCCESS",
    severity: "INFO",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });
  return Response.json({ esPlantilla });
}
