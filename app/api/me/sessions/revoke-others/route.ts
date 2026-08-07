import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";

// ─── POST /api/me/sessions/revoke-others ───────────────────────────────────────
// Revoca totes les sessions de l'usuari excepte l'actual.
export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  if (!session.user.sessionId) return errorResponse("Sessió actual no identificable", "INTERNAL_ERROR", 500);

  const result = await prisma.userSession.updateMany({
    where: { userId: session.user.id, revokedAt: null, id: { not: session.user.sessionId } },
    data: { revokedAt: new Date(), revokedReason: "USER_REVOKED_OTHERS" },
  });

  await audit({
    userId: session.user.id, userEmail: session.user.email, action: "SESSION_REVOKED_SELF",
    resource: "Session", details: { revokedCount: result.count, scope: "OTHERS" },
    ipAddress: getClientIp(req), userAgent: getUserAgent(req), outcome: "SUCCESS", severity: "INFO",
  }).catch(() => null);

  return NextResponse.json({ revokedCount: result.count });
}
