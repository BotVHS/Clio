import { NextRequest, NextResponse } from "next/server";
import { compare, hash } from "bcryptjs";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { validatePassword } from "@/lib/password-policy";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";

// ─── POST /api/me/password ─────────────────────────────────────────────────────
// Canvi de contrasenya autoservei (des de /compte). Requereix la contrasenya
// actual. En canviar-la, `passwordChangedAt` invalida totes les sessions —
// incloent-hi l'actual — així que el client ha de tornar a iniciar sessió
// (vegeu app/(app)/compte/page.tsx).
export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  const body = await req.json().catch(() => ({}));
  const currentPassword = typeof body.currentPassword === "string" ? body.currentPassword : "";
  const newPassword = typeof body.newPassword === "string" ? body.newPassword : "";
  if (!currentPassword || !newPassword) {
    return errorResponse("Falten dades", "VALIDATION_ERROR", 400);
  }

  const user = await prisma.user.findUnique({ where: { id: session.user.id } });
  if (!user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  if (!(await compare(currentPassword, user.passwordHash))) {
    return errorResponse("La contrasenya actual no és correcta", "INVALID_PASSWORD", 400);
  }

  const policy = validatePassword(newPassword, { name: user.name, email: user.email });
  if (!policy.valid) {
    await audit({
      userId: user.id, userEmail: user.email, action: "PASSWORD_POLICY_REJECTED", resource: "User",
      resourceId: user.id, details: { context: "self-service", violations: policy.errors },
      outcome: "FAILURE", severity: "WARN", ipAddress: getClientIp(req), userAgent: getUserAgent(req),
    }).catch(() => null);
    return NextResponse.json({ error: "La contrasenya no compleix la política", code: "VALIDATION_ERROR", errors: policy.errors }, { status: 400 });
  }

  // A banda de passwordChangedAt, es revoquen explícitament les sessions i els
  // dispositius de confiança: una cookie robada no ha de sobreviure al canvi.
  const ara = new Date();
  await prisma.$transaction([
    prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: await hash(newPassword, 12), passwordChangedAt: ara },
    }),
    prisma.userSession.updateMany({
      where: { userId: user.id, revokedAt: null },
      data: { revokedAt: ara, revokedReason: "PASSWORD_CHANGED" },
    }),
    prisma.trustedDevice.deleteMany({ where: { userId: user.id } }),
  ]);

  await audit({
    userId: user.id, userEmail: user.email, action: "PASSWORD_CHANGED", resource: "User",
    resourceId: user.id, details: { byAdmin: false, sessionsInvalidated: true },
    outcome: "SUCCESS", severity: "WARN", ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  }).catch(() => null);

  return NextResponse.json({ ok: true });
}
