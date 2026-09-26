// GET /api/drive/nodes/[id]/marca-aigua — estat de la marca d'aigua (pròpia / heretada)
// PUT /api/drive/nodes/[id]/marca-aigua — { actiu: boolean } (propietari o administrador)
// Quan és activa (al node o a un avantpassat), cada descàrrega/preview de PDF i
// imatges és una còpia traçable. Vegeu lib/drive-watermark-server.ts
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { checkPermission } from "@/lib/api-permissions";
import { getNodeAccess } from "@/lib/drive-access";
import { getMarcaAiguaState } from "@/lib/drive-watermark-server";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, { params }: Ctx) {
  const perm = await checkPermission("drive", "VIEW");
  if (!perm.ok) return perm.response;
  const { id } = await params;
  const access = await getNodeAccess(perm.session.user, id);
  if (!access.canView) return errorResponse("No trobat", "NOT_FOUND", 404);
  const state = await getMarcaAiguaState(access.chain);
  return Response.json({ ...state, potGestionar: access.canManage });
}

export async function PUT(req: NextRequest, { params }: Ctx) {
  const perm = await checkPermission("drive", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;
  const { id } = await params;

  const body = (await req.json().catch(() => null)) as { actiu?: unknown } | null;
  if (typeof body?.actiu !== "boolean") return errorResponse("Cal { actiu: boolean }", "VALIDATION_ERROR", 400);

  const access = await getNodeAccess(session.user, id);
  if (!access.canView) return errorResponse("No trobat", "NOT_FOUND", 404);
  // Només propietari o administrador (com compartir): qui el rep no el pot desactivar
  if (!access.canManage) return errorResponse("Només el propietari o un administrador", "FORBIDDEN", 403);

  await prisma.driveNode.update({ where: { id }, data: { marcaAigua: body.actiu } });

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "DRIVE_WATERMARK_UPDATE",
    resource: "DriveNode",
    resourceId: id,
    details: { marcaAigua: body.actiu, tipus: access.node?.tipus },
    outcome: "SUCCESS",
    severity: body.actiu ? "INFO" : "WARN",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  const state = await getMarcaAiguaState(access.chain);
  return Response.json({ ...state, potGestionar: true });
}
