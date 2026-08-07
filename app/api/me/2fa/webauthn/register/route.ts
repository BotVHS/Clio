import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { verifyRegistration } from "@/lib/webauthn";
import { refreshTwoFactorEnabled } from "@/lib/two-factor";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";

// ─── POST /api/me/2fa/webauthn/register ───────────────────────────────────────
export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  const body = await req.json().catch(() => ({}));
  const deviceName = typeof body.deviceName === "string" ? body.deviceName.trim().slice(0, 60) : "Dispositiu";
  if (!body.response || typeof body.response !== "object") {
    return errorResponse("Falta la resposta de registre", "VALIDATION_ERROR", 400);
  }

  const verified = await verifyRegistration(req, session.user.id, body.response);
  if (!verified) {
    return errorResponse("No s'ha pogut verificar la clau d'accés. Torna-ho a provar.", "VERIFICATION_FAILED", 400);
  }

  const created = await prisma.twoFactorCredential.create({
    data: {
      userId: session.user.id,
      type: "WEBAUTHN",
      confirmed: true,
      credentialId: verified.credentialId,
      publicKey: verified.publicKey,
      counter: verified.counter,
      transports: verified.transports,
      deviceName: deviceName || "Dispositiu",
    },
    select: { id: true, deviceName: true, createdAt: true },
  });

  await refreshTwoFactorEnabled(session.user.id);

  await audit({
    userId: session.user.id, userEmail: session.user.email, action: "TWO_FACTOR_ENABLED",
    resource: "User", resourceId: session.user.id, details: { method: "WEBAUTHN", deviceName },
    ipAddress: getClientIp(req), userAgent: getUserAgent(req), outcome: "SUCCESS", severity: "WARN",
  }).catch(() => null);

  return NextResponse.json(created);
}
