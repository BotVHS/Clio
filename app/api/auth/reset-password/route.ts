import { NextRequest, NextResponse } from "next/server";
import { hash } from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { verifyResetToken, consumeResetToken } from "@/lib/password-reset";
import { validatePassword } from "@/lib/password-policy";
import { clearFailedAttempts } from "@/lib/account-lockout";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";

// ─── POST /api/auth/reset-password ─────────────────────────────────────────────
// Completa el restabliment amb el token rebut per correu. Per seguretat, un cop
// consumit tanca totes les sessions actives i oblida els dispositius de
// confiança de l'usuari — un reset de contrasenya sol indicar recuperació d'un
// compte potencialment compromès.
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const token = typeof body.token === "string" ? body.token : "";
  const password = typeof body.password === "string" ? body.password : "";
  const ip = getClientIp(req);
  const ua = getUserAgent(req);

  if (!token || !password) return errorResponse("Falten dades", "VALIDATION_ERROR", 400);

  const verification = await verifyResetToken(token);
  if (!verification.valid || !verification.userId || !verification.tokenId) {
    await audit({
      action: "PASSWORD_RESET_FAILED", resource: "User", details: { reason: "INVALID_OR_EXPIRED_TOKEN" },
      outcome: "FAILURE", severity: "WARN", ipAddress: ip, userAgent: ua,
    }).catch(() => null);
    return errorResponse("Enllaç invàlid o caducat. Torna a demanar-ne un.", "INVALID_TOKEN", 400);
  }

  const user = await prisma.user.findUnique({ where: { id: verification.userId } });
  if (!user || !user.active) {
    return errorResponse("Enllaç invàlid o caducat. Torna a demanar-ne un.", "INVALID_TOKEN", 400);
  }

  const policy = validatePassword(password, { name: user.name, email: user.email });
  if (!policy.valid) {
    await audit({
      userId: user.id, userEmail: user.email, action: "PASSWORD_POLICY_REJECTED", resource: "User",
      resourceId: user.id, details: { context: "self-reset", violations: policy.errors },
      outcome: "FAILURE", severity: "WARN", ipAddress: ip, userAgent: ua,
    }).catch(() => null);
    return NextResponse.json({ error: "La contrasenya no compleix la política", code: "VALIDATION_ERROR", errors: policy.errors }, { status: 400 });
  }

  await prisma.$transaction([
    prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: await hash(password, 12), passwordChangedAt: new Date() },
    }),
    prisma.userSession.updateMany({
      where: { userId: user.id, revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: "PASSWORD_RESET" },
    }),
    prisma.trustedDevice.deleteMany({ where: { userId: user.id } }),
  ]);
  await consumeResetToken(verification.tokenId);
  clearFailedAttempts(user.email);

  await audit({
    userId: user.id, userEmail: user.email, action: "PASSWORD_RESET_COMPLETED", resource: "User",
    resourceId: user.id, details: { sessionsInvalidated: true }, outcome: "SUCCESS", severity: "WARN",
    ipAddress: ip, userAgent: ua,
  }).catch(() => null);

  return NextResponse.json({ ok: true });
}
