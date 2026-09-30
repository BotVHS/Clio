import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse, getTrustedOrigin } from "@/lib/api-utils";
import { checkRateLimit } from "@/lib/rate-limit";
import { createResetToken, hasReachedMonthlyLimit } from "@/lib/password-reset";
import { sendPasswordResetEmail } from "@/lib/mailer";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";

const GENERIC_MESSAGE =
  "Si l'adreça existeix al sistema, rebràs un correu amb les instruccions en pocs minuts.";

// ─── POST /api/auth/forgot-password ────────────────────────────────────────────
// Sempre respon amb el mateix missatge genèric (evita revelar si un email
// existeix). Limitat a 3 sol·licituds per usuari i mes natural — vegeu
// lib/password-reset.ts. Muntat sota /api/auth/ (fora del middleware, com la
// resta del flux d'autenticació).
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const emailRaw = typeof body.email === "string" ? body.email : "";
  const ip = getClientIp(req);
  const ua = getUserAgent(req);

  if (!emailRaw) return errorResponse("Cal indicar un email", "VALIDATION_ERROR", 400);
  const email = emailRaw.toLowerCase().trim();

  // Protecció contra abús per IP, independent del límit mensual per usuari
  const rl = checkRateLimit(`forgot-password:${ip ?? "unknown"}`, 10, 15 * 60 * 1000);
  if (!rl.allowed) {
    return errorResponse("Massa sol·licituds. Torna-ho a provar més tard.", "RATE_LIMITED", 429);
  }

  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || !user.active) {
    return NextResponse.json({ ok: true, message: GENERIC_MESSAGE });
  }

  if (await hasReachedMonthlyLimit(user.id)) {
    await audit({
      userId: user.id, userEmail: user.email, action: "PASSWORD_RESET_LIMIT_REACHED",
      resource: "User", resourceId: user.id, outcome: "FAILURE", severity: "WARN",
      ipAddress: ip, userAgent: ua,
    }).catch(() => null);
    return NextResponse.json({ ok: true, message: GENERIC_MESSAGE });
  }

  const rawToken = await createResetToken(user.id, ip);
  const resetUrl = `${getTrustedOrigin(req)}/reset-password?token=${rawToken}`;
  const sent = await sendPasswordResetEmail(user.email, user.name, resetUrl);

  await audit({
    userId: user.id, userEmail: user.email, action: "PASSWORD_RESET_REQUESTED",
    resource: "User", resourceId: user.id, details: { emailSent: sent },
    outcome: sent ? "SUCCESS" : "FAILURE", severity: "INFO",
    ipAddress: ip, userAgent: ua,
  }).catch(() => null);

  return NextResponse.json({ ok: true, message: GENERIC_MESSAGE });
}
