import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { decryptTotpSecret, verifyTotpCode, generateBackupCodes, refreshTwoFactorEnabled } from "@/lib/two-factor";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";

// ─── POST /api/me/2fa/totp/confirm ────────────────────────────────────────────
// Verifica el primer codi generat per l'app d'autenticació i activa el TOTP.
// Substitueix qualsevol TOTP confirmat anterior i genera codis de recuperació
// nous (es mostren un sol cop — el client els ha de guardar en aquesta resposta).
export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  const body = await req.json().catch(() => ({}));
  const code = typeof body.code === "string" ? body.code : "";
  if (!code) return errorResponse("Cal indicar el codi de verificació", "VALIDATION_ERROR", 400);

  const pending = await prisma.twoFactorCredential.findFirst({
    where: { userId: session.user.id, type: "TOTP", confirmed: false },
  });
  if (!pending?.secretEnc) {
    return errorResponse("No hi ha cap configuració de TOTP pendent. Torna a començar.", "NO_PENDING_SETUP", 400);
  }

  const valid = await verifyTotpCode(decryptTotpSecret(pending.secretEnc), code);
  if (!valid) {
    return errorResponse("Codi incorrecte. Comprova l'hora del dispositiu i torna-ho a provar.", "INVALID_CODE", 400);
  }

  const { plain: backupCodes, hashes } = await generateBackupCodes();

  await prisma.$transaction([
    // Substitueix qualsevol TOTP confirmat anterior (reconfiguració)
    prisma.twoFactorCredential.deleteMany({
      where: { userId: session.user.id, type: "TOTP", confirmed: false, id: { not: pending.id } },
    }),
    prisma.twoFactorCredential.deleteMany({
      where: { userId: session.user.id, type: "TOTP", confirmed: true },
    }),
    prisma.twoFactorCredential.update({ where: { id: pending.id }, data: { confirmed: true } }),
    prisma.twoFactorBackupCode.deleteMany({ where: { userId: session.user.id } }),
    prisma.twoFactorBackupCode.createMany({
      data: hashes.map((codeHash) => ({ userId: session.user.id, codeHash })),
    }),
  ]);

  await refreshTwoFactorEnabled(session.user.id);

  await audit({
    userId: session.user.id, userEmail: session.user.email, action: "TWO_FACTOR_ENABLED",
    resource: "User", resourceId: session.user.id, details: { method: "TOTP" },
    ipAddress: getClientIp(req), userAgent: getUserAgent(req), outcome: "SUCCESS", severity: "WARN",
  }).catch(() => null);

  return NextResponse.json({ enabled: true, backupCodes });
}
