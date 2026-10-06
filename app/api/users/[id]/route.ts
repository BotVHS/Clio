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
import { esAdminOMaster, esMaster, potGestionarCompte, rolVisiblePer } from "@/lib/roles";

const updateSchema = z.object({
  // MASTER només el pot concedir un MASTER (es comprova a sota)
  role: z.enum(["MASTER", "ADMIN", "ASSESSOR"]).optional(),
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

  // Mai mentre un MASTER impersona (el middleware ja ho bloqueja; defensa en profunditat)
  if (session.user.impersonador) {
    return errorResponse("Acció no permesa mentre impersones un usuari", "FORBIDDEN", 403);
  }
  const actorMaster = !!session.user.master;

  try {
    const body = await req.json().catch(() => ({}));

    // Categoria MASTER: només un MASTER pot tocar un compte MASTER o concedir-la,
    // i un MASTER no es pot treure la categoria a si mateix (evita quedar-se'n sense)
    const targetRow = await prisma.user.findUnique({ where: { id: params.id }, select: { role: true } });
    const bloqueigMaster = !potGestionarCompte(actorMaster, targetRow?.role)
      ? "Només un MASTER pot modificar un compte MASTER"
      : body.role === "MASTER" && !actorMaster
        ? "Només un MASTER pot concedir la categoria MASTER"
        : body.role !== undefined && params.id === session.user.id && esMaster(targetRow?.role) && body.role !== "MASTER"
          ? "No et pots treure la categoria MASTER a tu mateix"
          : null;
    if (bloqueigMaster) {
      await audit({ userId: session.user.id, userEmail: session.user.email, action: "PRIVILEGE_ESCALATION_BLOCKED", resource: "User", resourceId: params.id, details: { context: "master-role", requestedRole: body.role ?? null }, outcome: "FAILURE", severity: "CRITICAL", ipAddress: getClientIp(req), userAgent: getUserAgent(req) });
      // Un no-MASTER no ha de saber que el compte és MASTER: resposta genèrica d'admin
      return errorResponse(actorMaster ? bloqueigMaster : "No pots modificar aquest compte", "FORBIDDEN", 403);
    }

    // Els canvis de rol i de contrasenya continuen sent exclusius dels admins
    if (!isAdmin && (body.role !== undefined || body.password !== undefined)) {
      return errorResponse("Només els admins poden canviar rols o contrasenyes", "FORBIDDEN", 403);
    }

    // Un delegat no pot modificar comptes d'admins
    let target: { role: string } | null = null;
    if (!isAdmin) {
      target = await prisma.user.findUnique({ where: { id: params.id }, select: { role: true } });
      if (esAdminOMaster(target?.role)) {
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
      if (esAdminOMaster(targetRole)) {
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
    // Un MASTER té accés a tot: mai "només MCP"
    if (rest.role === "MASTER") updateData.mcpOnly = false;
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

    return NextResponse.json({ ...user, role: rolVisiblePer(user.role, actorMaster) });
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
  if (session.user.impersonador) return errorResponse("Acció no permesa mentre impersones un usuari", "FORBIDDEN", 403);
  const targetRole = (await prisma.user.findUnique({ where: { id: params.id }, select: { role: true } }))?.role;
  if (!potGestionarCompte(!!session.user.master, targetRole)) {
    await audit({ userId: session.user.id, userEmail: session.user.email, action: "PRIVILEGE_ESCALATION_BLOCKED", resource: "User", resourceId: params.id, details: { context: "master-delete" }, outcome: "FAILURE", severity: "CRITICAL", ipAddress: getClientIp(req), userAgent: getUserAgent(req) });
    return errorResponse("No pots eliminar aquest compte", "FORBIDDEN", 403);
  }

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
