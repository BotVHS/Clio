import { esAdminOMaster } from "@/lib/roles";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";

// ─── GET /api/me/2fa/status ────────────────────────────────────────────────────
// Estat del 2FA de l'usuari autenticat, per pintar /compte/seguretat.
export async function GET() {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  const [totp, passkeys, unusedBackupCodes, user, trustedDevices] = await Promise.all([
    prisma.twoFactorCredential.findFirst({
      where: { userId: session.user.id, type: "TOTP", confirmed: true },
      select: { createdAt: true, lastUsedAt: true },
    }),
    prisma.twoFactorCredential.findMany({
      where: { userId: session.user.id, type: "WEBAUTHN" },
      select: { id: true, deviceName: true, createdAt: true, lastUsedAt: true },
      orderBy: { createdAt: "desc" },
    }),
    prisma.twoFactorBackupCode.count({ where: { userId: session.user.id, usedAt: null } }),
    prisma.user.findUnique({ where: { id: session.user.id }, select: { twoFactorEnabled: true, role: true } }),
    prisma.trustedDevice.findMany({
      where: { userId: session.user.id, revokedAt: null, expiresAt: { gt: new Date() } },
      select: { id: true, userAgent: true, createdAt: true, lastUsedAt: true, expiresAt: true },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  return NextResponse.json({
    enabled: user?.twoFactorEnabled ?? false,
    required: esAdminOMaster(user?.role),
    totp: totp ? { enabledAt: totp.createdAt, lastUsedAt: totp.lastUsedAt } : null,
    passkeys,
    unusedBackupCodes,
    trustedDevices,
  });
}
