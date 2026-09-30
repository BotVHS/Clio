import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { errorResponse } from "@/lib/api-utils";
import { logger } from "@/lib/logger";
import { z } from "zod";
import { hash } from "bcryptjs";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { hasPermission } from "@/lib/permissions";
import { validatePassword } from "@/lib/password-policy";

const updateSchema = z.object({
  role: z.enum(["ADMIN", "ASSESSOR"]).optional(),
  name: z.string().min(1).optional(),
  active: z.boolean().optional(),
  password: z.string().min(6).optional(),
  mcpOnly: z.boolean().optional(),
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
    let target: { role: string } | null = null;
    if (!isAdmin) {
      target = await prisma.user.findUnique({ where: { id: params.id }, select: { role: true } });
      if (target?.role === "ADMIN") {
        return errorResponse("No pots modificar un compte d'administrador", "FORBIDDEN", 403);
      }
    }

    // Els comptes exclusius de municipi es gestionen des de /admin/municipis:
    // mai se'ls pot promoure a ADMIN ni tocar-los des de la gestió d'usuaris de Clio
    const municipiTarget = await prisma.user.findUnique({ where: { id: params.id }, select: { municipiOnly: true } });
    if (municipiTarget?.municipiOnly) {
      return errorResponse("Aquest compte és exclusiu de municipis: gestiona'l des d'Administració → Municipis", "FORBIDDEN", 403);
    }

    // Can't deactivate yourself
    if (params.id === session.user.id && body.active === false) {
      return errorResponse("No pots desactivar el teu propi compte", "FORBIDDEN", 403);
    }

    // "Només MCP" tanca l'accés al panell — no té sentit per a un admin, i no et
    // pots tancar l'accés a tu mateix (un altre admin ho pot desfer, però és un
    // bloqueig innecessari).
    if (body.mcpOnly === true) {
      if (params.id === session.user.id) {
        return errorResponse("No et pots restringir el teu propi accés", "FORBIDDEN", 403);
      }
      const targetRole = body.role ?? target?.role ?? (await prisma.user.findUnique({ where: { id: params.id }, select: { role: true } }))?.role;
      if (targetRole === "ADMIN") {
        return errorResponse("Un compte d'administrador no pot ser \"només MCP\"", "VALIDATION_ERROR", 400);
      }
    }

    const parsed = updateSchema.safeParse(body);
    if (!parsed.success) return errorResponse("Dades invàlides", "VALIDATION_ERROR", 400);

    const { password, ...rest } = parsed.data;

    // A.5.17 — la política de contrasenyes també s'aplica als canvis fets per un admin
    if (password) {
      const target = await prisma.user.findUnique({ where: { id: params.id }, select: { name: true, email: true } });
      const policy = validatePassword(password, target ?? {});
      if (!policy.valid) {
        await audit({ userId: session.user.id, userEmail: session.user.email, action: "PASSWORD_POLICY_REJECTED", resource: "User", resourceId: params.id, details: { context: "admin-reset", violations: policy.errors }, outcome: "FAILURE", severity: "WARN", ipAddress: getClientIp(req), userAgent: getUserAgent(req) });
        return errorResponse(`Contrasenya insegura: ${policy.errors.join(". ")}`, "VALIDATION_ERROR", 400);
      }
    }
    const updateData: Record<string, unknown> = { ...rest };
    if (password) {
      updateData.passwordHash = await hash(password, 12);
      // Tanca totes les sessions actives de l'usuari afectat
      updateData.passwordChangedAt = new Date();
    }

    const user = await prisma.user.update({
      where: { id: params.id },
      data: updateData,
      select: { id: true, name: true, email: true, role: true, active: true, createdAt: true, mcpOnly: true },
    });

    // "Només MCP" activat: es tanquen totes les sessions web actives de l'usuari
    // (si no, el JWT existent conservaria l'accés al panell fins a revalidar-se).
    // Les claus/grants MCP no es toquen.
    let sessionsRevoked = 0;
    // Contrasenya canviada per l'admin: fora sessions i dispositius de confiança
    if (password) {
      const [r] = await prisma.$transaction([
        prisma.userSession.updateMany({
          where: { userId: params.id, revokedAt: null },
          data: { revokedAt: new Date(), revokedReason: "PASSWORD_CHANGED" },
        }),
        prisma.trustedDevice.deleteMany({ where: { userId: params.id } }),
      ]);
      sessionsRevoked = r.count;
    }
    if (rest.mcpOnly === true) {
      const r = await prisma.userSession.updateMany({
        where: { userId: params.id, revokedAt: null },
        data: { revokedAt: new Date(), revokedReason: "MCP_ONLY_ENABLED" },
      });
      sessionsRevoked = r.count;
    }

    const ip = getClientIp(req);
    const ua = getUserAgent(req);
    await audit({ userId: session.user.id, userEmail: session.user.email, action: "USER_UPDATE", resource: "User", resourceId: params.id, details: { fields: Object.keys(rest), passwordChanged: !!password }, outcome: "SUCCESS", severity: "WARN", ipAddress: ip, userAgent: ua });
    if (rest.mcpOnly !== undefined) {
      await audit({ userId: session.user.id, userEmail: session.user.email, action: rest.mcpOnly ? "USER_MCP_ONLY_ENABLED" : "USER_MCP_ONLY_DISABLED", resource: "User", resourceId: params.id, details: { sessionsRevoked }, outcome: "SUCCESS", severity: "WARN", ipAddress: ip, userAgent: ua });
    }

    // Events específics d'alt valor forense (A.8.15): credencials, estat i privilegis
    if (password) {
      await audit({ userId: session.user.id, userEmail: session.user.email, action: "PASSWORD_CHANGED", resource: "User", resourceId: params.id, details: { byAdmin: true, sessionsInvalidated: true }, outcome: "SUCCESS", severity: "WARN", ipAddress: ip, userAgent: ua });
    }
    if (rest.active !== undefined) {
      await audit({ userId: session.user.id, userEmail: session.user.email, action: rest.active ? "USER_ACTIVATED" : "USER_DEACTIVATED", resource: "User", resourceId: params.id, outcome: "SUCCESS", severity: "WARN", ipAddress: ip, userAgent: ua });
    }
    if (rest.role !== undefined) {
      await audit({ userId: session.user.id, userEmail: session.user.email, action: "USER_ROLE_CHANGE", resource: "User", resourceId: params.id, details: { to: rest.role }, outcome: "SUCCESS", severity: "CRITICAL", ipAddress: ip, userAgent: ua });
    }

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
