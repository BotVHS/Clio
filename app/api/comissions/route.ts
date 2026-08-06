import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { comissioCreateSchema } from "@/lib/validations";
import { errorResponse, zodErrorResponse } from "@/lib/api-utils";
import { logger } from "@/lib/logger";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user) {
    return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  }

  try {
    const comissions = await prisma.comissio.findMany({
      orderBy: { nom: "asc" },
      include: { _count: { select: { intervencions: true } } },
    });

    await audit({
      userId: session.user.id, userEmail: session.user.email,
      action: "COMISSIO_LIST", resource: "Comissio",
      details: { count: comissions.length }, outcome: "SUCCESS", severity: "INFO",
      ipAddress: getClientIp(req), userAgent: getUserAgent(req),
    });

    return NextResponse.json(comissions);
  } catch (error) {
    logger.error({ error }, "Error fetching comissions");
    return errorResponse("Error obtenint comissions", "FETCH_ERROR", 500);
  }
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user || session.user.role !== "ADMIN") {
    return errorResponse("No autoritzat", "FORBIDDEN", 403);
  }

  try {
    const body = await req.json();
    const parsed = comissioCreateSchema.safeParse(body);

    if (!parsed.success) {
      return zodErrorResponse(parsed.error);
    }

    const comissio = await prisma.comissio.create({
      data: parsed.data,
    });

    await audit({ userId: session.user.id, userEmail: session.user.email, action: "COMISSIO_CREATE", resource: "Comissio", resourceId: comissio.id, details: { nom: comissio.nom }, outcome: "SUCCESS", severity: "INFO", ipAddress: getClientIp(req), userAgent: getUserAgent(req) });
    return NextResponse.json(comissio, { status: 201 });
  } catch (error) {
    logger.error({ error }, "Error creating comissio");
    await audit({ userId: session.user.id, userEmail: session.user.email, action: "COMISSIO_CREATE", resource: "Comissio", outcome: "ERROR", severity: "ERROR", ipAddress: getClientIp(req), userAgent: getUserAgent(req) });
    return errorResponse("Error creant comissió", "CREATE_ERROR", 500);
  }
}
