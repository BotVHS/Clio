import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";

// ─── DELETE /api/me/2fa/trusted-devices/[id] ───────────────────────────────────
export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  const device = await prisma.trustedDevice.findUnique({ where: { id: params.id } });
  if (!device || device.userId !== session.user.id) {
    return errorResponse("No trobat", "NOT_FOUND", 404);
  }

  await prisma.trustedDevice.update({ where: { id: device.id }, data: { revokedAt: new Date() } });

  await audit({
    userId: session.user.id, userEmail: session.user.email, action: "TWO_FACTOR_TRUSTED_DEVICE_REVOKED",
    resource: "User", resourceId: session.user.id,
    ipAddress: getClientIp(req), userAgent: getUserAgent(req), outcome: "SUCCESS", severity: "INFO",
  }).catch(() => null);

  return NextResponse.json({ revoked: true });
}
