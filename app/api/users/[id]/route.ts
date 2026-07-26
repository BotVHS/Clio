import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { errorResponse } from "@/lib/api-utils";
import { logger } from "@/lib/logger";
import { z } from "zod";
import { hash } from "bcryptjs";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { hasPermission } from "@/lib/permissions";

const updateSchema = z.object({
  role: z.enum(["ADMIN", "ASSESSOR"]).optional(),
  name: z.string().min(1).optional(),
  active: z.boolean().optional(),
  password: z.string().min(6).optional(),
});

export async function PUT(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  const isAdmin = session.user.role === "ADMIN";
  if (!isAdmin && !(await hasPermission(session.user.id, session.user.role, "admin.usuaris", "EDIT"))) {
    return errorResponse("No autoritzat", "FORBIDDEN", 403);
  }

  try {
    const body = await req.json().catch(() => ({}));

    // Els canvis de rol i de contrasenya continuen sent exclusius dels admins
    if (!isAdmin && (body.role !== undefined || body.password !== undefined)) {
      return errorResponse("Només els admins poden canviar rols o contrasenyes", "FORBIDDEN", 403);
    }

    // Un delegat no pot modificar comptes d'admins
    if (!isAdmin) {
      const target = await prisma.user.findUnique({ where: { id: params.id }, select: { role: true } });
      if (target?.role === "ADMIN") {
        return errorResponse("No pots modificar un compte d'administrador", "FORBIDDEN", 403);
      }
    }

    // Can't deactivate yourself
    if (params.id === session.user.id && body.active === false) {
      return errorResponse("No pots desactivar el teu propi compte", "FORBIDDEN", 403);
    }
    const parsed = updateSchema.safeParse(body);
    if (!parsed.success) return errorResponse("Dades invàlides", "VALIDATION_ERROR", 400);

    const { password, ...rest } = parsed.data;
    const updateData: Record<string, unknown> = { ...rest };
    if (password) {
      updateData.passwordHash = await hash(password, 12);
    }

    const user = await prisma.user.update({
      where: { id: params.id },
      data: updateData,
      select: { id: true, name: true, email: true, role: true, active: true, createdAt: true },
    });

    await audit({ userId: session.user.id, userEmail: session.user.email, action: "USER_UPDATE", resource: "User", resourceId: params.id, details: { fields: Object.keys(rest), passwordChanged: !!password }, outcome: "SUCCESS", severity: "WARN", ipAddress: getClientIp(req), userAgent: getUserAgent(req) });
    return NextResponse.json(user);
  } catch (error) {
    logger.error({ error }, "Error updating user");
    await audit({ userId: session.user.id, userEmail: session.user.email, action: "USER_UPDATE", resource: "User", resourceId: params.id, outcome: "ERROR", severity: "ERROR", ipAddress: getClientIp(req), userAgent: getUserAgent(req) });
    return errorResponse("Error actualitzant usuari", "UPDATE_ERROR", 500);
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  if (session.user.role !== "ADMIN") return errorResponse("No autoritzat", "FORBIDDEN", 403);
  if (params.id === session.user.id) return errorResponse("No pots eliminar el teu propi compte", "FORBIDDEN", 403);

  try {
    const target = await prisma.user.findUnique({ where: { id: params.id }, select: { email: true } });
    await prisma.user.delete({ where: { id: params.id } });
    await audit({ userId: session.user.id, userEmail: session.user.email, action: "USER_DELETE", resource: "User", resourceId: params.id, details: { targetEmail: target?.email }, outcome: "SUCCESS", severity: "CRITICAL", ipAddress: getClientIp(req), userAgent: getUserAgent(req) });
    return NextResponse.json({ success: true });
  } catch (error) {
    logger.error({ error }, "Error deleting user");
    await audit({ userId: session.user.id, userEmail: session.user.email, action: "USER_DELETE", resource: "User", resourceId: params.id, outcome: "ERROR", severity: "ERROR", ipAddress: getClientIp(req), userAgent: getUserAgent(req) });
    return errorResponse("Error eliminant usuari", "DELETE_ERROR", 500);
  }
}
