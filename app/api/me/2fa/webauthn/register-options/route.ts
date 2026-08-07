import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { buildRegistrationOptions } from "@/lib/webauthn";

// ─── POST /api/me/2fa/webauthn/register-options ───────────────────────────────
export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  const existing = await prisma.twoFactorCredential.findMany({
    where: { userId: session.user.id, type: "WEBAUTHN" },
    select: { credentialId: true, transports: true },
  });

  const options = await buildRegistrationOptions(
    req,
    { id: session.user.id, email: session.user.email, name: session.user.name },
    existing.map((c) => ({ credentialId: c.credentialId as string, transports: c.transports }))
  );

  return NextResponse.json(options);
}
