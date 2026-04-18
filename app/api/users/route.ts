import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { errorResponse } from "@/lib/api-utils";
import { logger } from "@/lib/logger";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  if (session.user.role !== "ADMIN") {
    await audit({ userId: session.user.id, userEmail: session.user.email, action: "USER_LIST", resource: "User", outcome: "FAILURE", severity: "WARN", details: { reason: "FORBIDDEN" }, ipAddress: getClientIp(req), userAgent: getUserAgent(req) });
    return errorResponse("No autoritzat", "FORBIDDEN", 403);
  }

  try {
    const users = await prisma.user.findMany({
      select: {
        id: true, name: true, email: true, role: true, active: true, createdAt: true,
        joventResponsable: { select: { rol: true, territori: true } },
      },
      orderBy: { createdAt: "asc" },
    });
    await audit({ userId: session.user.id, userEmail: session.user.email, action: "USER_LIST", resource: "User", outcome: "SUCCESS", severity: "INFO", ipAddress: getClientIp(req), userAgent: getUserAgent(req) });
    return NextResponse.json(users);
  } catch (error) {
    logger.error({ error }, "Error fetching users");
    await audit({ userId: session.user.id, userEmail: session.user.email, action: "USER_LIST", resource: "User", outcome: "ERROR", severity: "ERROR", ipAddress: getClientIp(req), userAgent: getUserAgent(req) });
    return errorResponse("Error obtenint usuaris", "FETCH_ERROR", 500);
  }
}
