import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { peekLoginTicket } from "@/lib/two-factor-ticket";
import { buildAuthenticationOptions } from "@/lib/webauthn";

// ─── POST /api/auth/webauthn/authenticate-options ─────────────────────────────
// Segon pas del login amb passkey: a partir del tiquet emès per /api/auth/2fa/precheck
// (verificat sense consumir-lo — el consum final el fa authorize() a lib/auth.ts),
// genera el repte WebAuthn que el navegador necessita per a navigator.credentials.get().
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const ticket = typeof body.ticket === "string" ? body.ticket : "";
  if (!ticket) return errorResponse("Falta el tiquet", "VALIDATION_ERROR", 400);

  const verification = peekLoginTicket(ticket);
  if (!verification.valid || !verification.userId) {
    return errorResponse("Tiquet invàlid o caducat", "INVALID_TICKET", 400);
  }

  const credentials = await prisma.twoFactorCredential.findMany({
    where: { userId: verification.userId, type: "WEBAUTHN" },
    select: { credentialId: true, transports: true },
  });
  if (credentials.length === 0) {
    return errorResponse("Aquest usuari no té cap clau d'accés registrada", "NO_PASSKEYS", 400);
  }

  const options = await buildAuthenticationOptions(
    req,
    verification.userId,
    credentials.map((c) => ({ credentialId: c.credentialId as string, transports: c.transports }))
  );

  return NextResponse.json(options);
}
