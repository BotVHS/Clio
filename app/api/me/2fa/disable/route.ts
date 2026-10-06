import { esAdminOMaster } from "@/lib/roles";
import { NextRequest, NextResponse } from "next/server";
import { compare } from "bcryptjs";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";

// ─── POST /api/me/2fa/disable ─────────────────────────────────────────────────
// Desactiva completament el 2FA (TOTP + totes les passkeys + codis de recuperació).
// Requereix repetir la contrasenya — és una acció sensible que redueix la seguretat del compte.
export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  const body = await req.json().catch(() => ({}));
  const password = typeof body.password === "string" ? body.password : "";
  if (!password) return errorResponse("Cal confirmar la contrasenya", "VALIDATION_ERROR", 400);

  const user = await prisma.user.findUnique({ where: { id: session.user.id }, select: { passwordHash: true, role: true } });
  if (!user || !(await compare(password, user.passwordHash))) {
    return errorResponse("Contrasenya incorrecta", "INVALID_PASSWORD", 400);
  }

  await prisma.$transaction([
    prisma.twoFactorCredential.deleteMany({ where: { userId: session.user.id } }),
    prisma.twoFactorBackupCode.deleteMany({ where: { userId: session.user.id } }),
    // Els dispositius "de confiança" només tenen sentit mentre el 2FA està actiu
    prisma.trustedDevice.deleteMany({ where: { userId: session.user.id } }),
    prisma.user.update({ where: { id: session.user.id }, data: { twoFactorEnabled: false } }),
  ]);

  await audit({
    userId: session.user.id, userEmail: session.user.email, action: "TWO_FACTOR_DISABLED",
    resource: "User", resourceId: session.user.id,
    details: esAdminOMaster(user.role) ? { warning: "ADMIN sense 2FA — obligatori, es mostrarà l'avís en tornar a entrar" } : undefined,
    ipAddress: getClientIp(req), userAgent: getUserAgent(req), outcome: "SUCCESS", severity: "WARN",
  }).catch(() => null);

  return NextResponse.json({ enabled: false });
}
