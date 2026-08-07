import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";

// ─── DELETE /api/me/sessions/[id] ──────────────────────────────────────────────
// Revoca una sessió pròpia. Efectiva en ≤60s (revalidació periòdica a lib/auth.ts).
export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  const target = await prisma.userSession.findUnique({ where: { id: params.id } });
  if (!target || target.userId !== session.user.id) {
    return errorResponse("No trobada", "NOT_FOUND", 404);
  }
  if (target.revokedAt) {
    return NextResponse.json({ revoked: true });
  }

  await prisma.userSession.update({
    where: { id: target.id },
    data: { revokedAt: new Date(), revokedReason: "USER_REVOKED" },
  });

  await audit({
    userId: session.user.id, userEmail: session.user.email, action: "SESSION_REVOKED_SELF",
    resource: "Session", resourceId: target.id,
    details: { wasCurrent: target.id === session.user.sessionId },
    ipAddress: getClientIp(req), userAgent: getUserAgent(req), outcome: "SUCCESS", severity: "INFO",
  }).catch(() => null);

  return NextResponse.json({ revoked: true });
}
