import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";

// ─── GET /api/me/sessions ──────────────────────────────────────────────────────
// Llista les sessions actives (no revocades) de l'usuari autenticat.
export async function GET() {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  const sessions = await prisma.userSession.findMany({
    where: { userId: session.user.id, revokedAt: null },
    select: { id: true, userAgent: true, ipAddress: true, createdAt: true, lastSeenAt: true },
    orderBy: { lastSeenAt: "desc" },
  });

  return NextResponse.json(
    sessions.map((s) => ({ ...s, current: s.id === session.user.sessionId }))
  );
}
