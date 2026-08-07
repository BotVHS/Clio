import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { errorResponse } from "@/lib/api-utils";
import { createTrustedDevice, REMEMBER_DEVICE_COOKIE, REMEMBER_DEVICE_DAYS } from "@/lib/trusted-device";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";

// ─── POST /api/auth/2fa/remember-device ────────────────────────────────────────
// Cridat pel client just després d'un login amb 2FA correcte, si l'usuari ha
// marcat "Recorda aquest dispositiu". Requereix sessió (ja s'ha completat el
// login) — no forma part del flux de tiquet en si.
export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  const { cookieValue, expiresAt } = await createTrustedDevice(session.user.id, {
    userAgent: getUserAgent(req),
    ipAddress: getClientIp(req),
  });

  await audit({
    userId: session.user.id, userEmail: session.user.email, action: "TWO_FACTOR_DEVICE_REMEMBERED",
    resource: "User", resourceId: session.user.id, details: { expiresAt: expiresAt.toISOString() },
    ipAddress: getClientIp(req), userAgent: getUserAgent(req), outcome: "SUCCESS", severity: "INFO",
  }).catch(() => null);

  const res = NextResponse.json({ ok: true });
  res.cookies.set(REMEMBER_DEVICE_COOKIE, cookieValue, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: REMEMBER_DEVICE_DAYS * 24 * 60 * 60,
  });
  return res;
}
