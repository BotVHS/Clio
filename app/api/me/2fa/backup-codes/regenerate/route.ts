import { NextRequest, NextResponse } from "next/server";
import { compare } from "bcryptjs";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { generateBackupCodes } from "@/lib/two-factor";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";

// ─── POST /api/me/2fa/backup-codes/regenerate ─────────────────────────────────
// Invalida tots els codis de recuperació anteriors i en genera 10 de nous.
// Requereix contrasenya — un atacant amb la sessió oberta no hauria de poder
// generar-se codis de reserva silenciosament.
export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  const body = await req.json().catch(() => ({}));
  const password = typeof body.password === "string" ? body.password : "";
  if (!password) return errorResponse("Cal confirmar la contrasenya", "VALIDATION_ERROR", 400);

  const user = await prisma.user.findUnique({ where: { id: session.user.id }, select: { passwordHash: true, twoFactorEnabled: true } });
  if (!user || !(await compare(password, user.passwordHash))) {
    return errorResponse("Contrasenya incorrecta", "INVALID_PASSWORD", 400);
  }
  if (!user.twoFactorEnabled) {
    return errorResponse("El 2FA no està activat", "NOT_ENABLED", 400);
  }

  const { plain: backupCodes, hashes } = await generateBackupCodes();

  await prisma.$transaction([
    prisma.twoFactorBackupCode.deleteMany({ where: { userId: session.user.id } }),
    prisma.twoFactorBackupCode.createMany({ data: hashes.map((codeHash) => ({ userId: session.user.id, codeHash })) }),
  ]);

  await audit({
    userId: session.user.id, userEmail: session.user.email, action: "TWO_FACTOR_BACKUP_CODES_REGENERATED",
    resource: "User", resourceId: session.user.id,
    ipAddress: getClientIp(req), userAgent: getUserAgent(req), outcome: "SUCCESS", severity: "WARN",
  }).catch(() => null);

  return NextResponse.json({ backupCodes });
}
