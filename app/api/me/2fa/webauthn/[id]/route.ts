import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { refreshTwoFactorEnabled } from "@/lib/two-factor";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";

// ─── DELETE /api/me/2fa/webauthn/[id] ─────────────────────────────────────────
export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  const cred = await prisma.twoFactorCredential.findUnique({ where: { id: params.id } });
  if (!cred || cred.userId !== session.user.id || cred.type !== "WEBAUTHN") {
    return errorResponse("No trobat", "NOT_FOUND", 404);
  }

  await prisma.twoFactorCredential.delete({ where: { id: cred.id } });
  await refreshTwoFactorEnabled(session.user.id);

  await audit({
    userId: session.user.id, userEmail: session.user.email, action: "TWO_FACTOR_WEBAUTHN_REMOVED",
    resource: "User", resourceId: session.user.id, details: { deviceName: cred.deviceName },
    ipAddress: getClientIp(req), userAgent: getUserAgent(req), outcome: "SUCCESS", severity: "WARN",
  }).catch(() => null);

  return NextResponse.json({ deleted: true });
}
