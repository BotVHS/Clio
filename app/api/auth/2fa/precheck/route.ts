import { NextRequest, NextResponse } from "next/server";
import { compare } from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { checkRateLimit } from "@/lib/rate-limit";
import { isLockedOut, registerFailedAttempt } from "@/lib/account-lockout";
import { createLoginTicket } from "@/lib/two-factor-ticket";
import { verifyTrustedDevice, REMEMBER_DEVICE_COOKIE } from "@/lib/trusted-device";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";

// ─── POST /api/auth/2fa/precheck ──────────────────────────────────────────────
// Primer pas del login: valida email+contrasenya (sense crear cap sessió). Si
// l'usuari té 2FA activat, emet un tiquet de curta durada perquè el segon pas
// (POST /api/auth/callback/credentials amb `ticket` + `totp`/`webauthnResponse`)
// no hagi de reenviar la contrasenya. Muntat sota /api/auth/ perquè el
// middleware (matcher exclou api/auth) no li apliqui el check de sessió/CSRF —
// mateix motiu pel qual hi viuen les rutes internes de NextAuth.
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const emailRaw = typeof body.email === "string" ? body.email : "";
  const password = typeof body.password === "string" ? body.password : "";
  if (!emailRaw || !password) {
    return errorResponse("Falten credencials", "VALIDATION_ERROR", 400);
  }
  const email = emailRaw.toLowerCase().trim();

  const lockout = isLockedOut(email);
  if (lockout.locked) {
    await audit({
      userEmail: email, action: "AUTH_LOGIN_FAILED", resource: "User",
      details: { reason: "ACCOUNT_LOCKED" }, outcome: "FAILURE", severity: "WARN",
      ipAddress: getClientIp(req), userAgent: getUserAgent(req),
    }).catch(() => null);
    return errorResponse("Compte bloquejat temporalment. Torna-ho a provar més tard.", "ACCOUNT_LOCKED", 429);
  }

  if (process.env.NODE_ENV === "production") {
    const rl = checkRateLimit(`login:${email}`, 5, 15 * 60 * 1000);
    if (!rl.allowed) {
      await audit({
        userEmail: email, action: "AUTH_LOGIN_RATE_LIMITED", resource: "User",
        outcome: "FAILURE", severity: "WARN", ipAddress: getClientIp(req), userAgent: getUserAgent(req),
      }).catch(() => null);
      return errorResponse("Massa intents. Torna-ho a provar més tard.", "RATE_LIMITED", 429);
    }
  }

  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || !user.active || !(await compare(password, user.passwordHash))) {
    await registerFailedAttempt(email, { ipAddress: getClientIp(req), userAgent: getUserAgent(req) });
    // Resposta genèrica — no revelem si l'usuari existeix o no.
    return NextResponse.json({ requires2FA: false, credentialsValid: false });
  }

  if (!user.twoFactorEnabled) {
    return NextResponse.json({ requires2FA: false, credentialsValid: true });
  }

  // Dispositiu marcat com "de confiança" en un login anterior: es pot saltar el 2FA.
  const trusted = await verifyTrustedDevice(req.cookies.get(REMEMBER_DEVICE_COOKIE)?.value ?? null, user.id);
  if (trusted) {
    return NextResponse.json({ requires2FA: false, credentialsValid: true });
  }

  const [totpCred, webauthnCreds] = await Promise.all([
    prisma.twoFactorCredential.findFirst({ where: { userId: user.id, type: "TOTP", confirmed: true } }),
    prisma.twoFactorCredential.findMany({ where: { userId: user.id, type: "WEBAUTHN" } }),
  ]);

  const methods: string[] = [];
  if (totpCred) methods.push("TOTP");
  if (webauthnCreds.length > 0) methods.push("WEBAUTHN");

  const ticket = createLoginTicket(user.id);
  return NextResponse.json({ requires2FA: true, credentialsValid: true, ticket, methods });
}
