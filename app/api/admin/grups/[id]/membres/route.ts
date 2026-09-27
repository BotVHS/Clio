// POST   /api/admin/grups/[id]/membres         — afegeix membre al grup
// DELETE /api/admin/grups/[id]/membres?userId= — elimina membre del grup
// GET    /api/admin/grups/[id]/membres         — membres amb el seu rol de grup
// PATCH  /api/admin/grups/[id]/membres         — { userId, rol } canvia el rol de grup
// Admins (o admin.grups EDIT) i també l'ADMIN_GRUP del grup (lib/grup-membres-authz.ts).
import { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { authorizeGrup, guardLastGrupAdmin, rolFromBody, grupMembresGET, grupMembrePATCH } from "@/lib/grup-membres-authz";

type Ctx = { params: Promise<{ id: string }> };
export async function GET(req: NextRequest, ctx: Ctx) { return grupMembresGET(req, ctx); }
export async function PATCH(req: NextRequest, ctx: Ctx) { return grupMembrePATCH(req, ctx); }

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  const { id: grupId } = await params;
  const authz = await authorizeGrup(session.user, grupId);
  if (!authz.ok) return errorResponse("Sense permisos", "FORBIDDEN", 403);
  let body: { userId?: string; rol?: unknown };
  try { body = await req.json(); } catch { return errorResponse("Cos invàlid", "BAD_REQUEST", 400); }

  if (!body.userId) return errorResponse("Cal indicar userId", "VALIDATION_ERROR", 400);
  const rol = rolFromBody(body.rol);

  const user = await prisma.user.findUnique({ where: { id: body.userId }, select: { id: true } });
  if (!user) return errorResponse("Usuari no trobat", "NOT_FOUND", 404);

  const membre = await prisma.grupMembre.upsert({
    where: { grupId_userId: { grupId, userId: body.userId } },
    update: rol ? { rol } : {},
    create: { grupId, userId: body.userId, ...(rol ? { rol } : {}) },
    include: { user: { select: { id: true, name: true, email: true } } },
  });

  await audit({
    userId: session.user.id, userEmail: session.user.email,
    action: "GRUP_MEMBRE_ADD", resource: "Grup", resourceId: grupId,
    details: { targetUserId: body.userId, rol: rol ?? undefined, viaAdminGrup: !authz.global }, outcome: "SUCCESS", severity: "WARN",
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
  const { id: grupId } = await params;
  const authz = await authorizeGrup(session.user, grupId);
  if (!authz.ok) return errorResponse("Sense permisos", "FORBIDDEN", 403);
  const userId = new URL(req.url).searchParams.get("userId");
  if (!userId) return errorResponse("Cal indicar userId", "VALIDATION_ERROR", 400);
  if (!authz.global && (await guardLastGrupAdmin(grupId, userId, { remove: true }))) {
    return errorResponse("El grup no pot quedar sense cap administrador", "CONFLICT", 409);
  }

  await prisma.grupMembre.deleteMany({ where: { grupId, userId } });
  await audit({
    userId: session.user.id, userEmail: session.user.email,
    action: "GRUP_MEMBRE_REMOVE", resource: "Grup", resourceId: grupId,
    details: { targetUserId: userId }, outcome: "SUCCESS", severity: "WARN",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });
  return Response.json({ success: true });
}
