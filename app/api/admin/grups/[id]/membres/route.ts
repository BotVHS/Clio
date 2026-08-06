// POST   /api/admin/grups/[id]/membres         — afegeix membre al grup
// DELETE /api/admin/grups/[id]/membres?userId= — elimina membre del grup
import { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { hasPermission } from "@/lib/permissions";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  if (session.user.role !== "ADMIN" && !(await hasPermission(session.user.id, session.user.role, "admin.grups", "EDIT"))) return errorResponse("Sense permisos", "FORBIDDEN", 403);

  const { id: grupId } = await params;
  let body: { userId?: string };
  try { body = await req.json(); } catch { return errorResponse("Cos invàlid", "BAD_REQUEST", 400); }

  if (!body.userId) return errorResponse("Cal indicar userId", "VALIDATION_ERROR", 400);

  const user = await prisma.user.findUnique({ where: { id: body.userId }, select: { id: true } });
  if (!user) return errorResponse("Usuari no trobat", "NOT_FOUND", 404);

  const membre = await prisma.grupMembre.upsert({
    where: { grupId_userId: { grupId, userId: body.userId } },
    update: {},
    create: { grupId, userId: body.userId },
    include: { user: { select: { id: true, name: true, email: true } } },
  });

  await audit({
    userId: session.user.id, userEmail: session.user.email,
    action: "GRUP_MEMBRE_ADD", resource: "Grup", resourceId: grupId,
    details: { targetUserId: body.userId }, outcome: "SUCCESS", severity: "WARN",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });

  return Response.json(membre, { status: 201 });
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  if (session.user.role !== "ADMIN" && !(await hasPermission(session.user.id, session.user.role, "admin.grups", "EDIT"))) return errorResponse("Sense permisos", "FORBIDDEN", 403);

  const { id: grupId } = await params;
  const userId = new URL(req.url).searchParams.get("userId");
  if (!userId) return errorResponse("Cal indicar userId", "VALIDATION_ERROR", 400);

  await prisma.grupMembre.deleteMany({ where: { grupId, userId } });
  await audit({
    userId: session.user.id, userEmail: session.user.email,
    action: "GRUP_MEMBRE_REMOVE", resource: "Grup", resourceId: grupId,
    details: { targetUserId: userId }, outcome: "SUCCESS", severity: "WARN",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });
  return Response.json({ success: true });
}
