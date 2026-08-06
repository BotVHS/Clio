import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { errorResponse } from "@/lib/api-utils";
import { logger } from "@/lib/logger";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";

// GET /api/jovent/objectius — returns all territory objectives
export async function GET(_req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  const responsable = await prisma.joventResponsable.findUnique({ where: { userId: session.user.id } });
  if (!responsable && session.user.role !== "ADMIN") {
    return errorResponse("No autoritzat", "FORBIDDEN", 403);
  }

  try {
    const objectius = await prisma.joventObjectiu.findMany({
      orderBy: [{ territori: "asc" }],
    });
    return NextResponse.json(objectius);
  } catch (error) {
    logger.error({ error }, "Error fetching jovent objectius");
    return errorResponse("Error obtenint objectius", "FETCH_ERROR", 500);
  }
}

// PATCH /api/jovent/objectius — upsert a single territory objective
export async function PATCH(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  // Only admins can configure objectives
  if (session.user.role !== "ADMIN") {
    return errorResponse("Només administradors poden modificar objectius", "FORBIDDEN", 403);
  }

  try {
    const body = await req.json();
    const { territori, totalActius, moltActius, altesPerMes, maxSuperenEdat } = body;

    await audit({
      userId: session.user.id, userEmail: session.user.email,
      action: "JOVENT_OBJECTIU_UPDATE", resource: "JoventObjectiu",
      details: { territori }, outcome: "SUCCESS", severity: "INFO",
      ipAddress: getClientIp(req), userAgent: getUserAgent(req),
    });

    // Validate
    for (const [key, val] of Object.entries({ totalActius, moltActius, altesPerMes, maxSuperenEdat })) {
      if (typeof val !== "number" || val < 0 || !Number.isInteger(val)) {
        return errorResponse(`Camp "${key}" ha de ser un enter no negatiu`, "VALIDATION_ERROR", 400);
      }
    }

    const validTeritoris = ["BCN", "CENTRAL", "GIRONA", "TARRAGONA", "EBRE", "PONENT", "PIRINEU", null];
    if (!validTeritoris.includes(territori)) {
      return errorResponse("Territori invàlid", "VALIDATION_ERROR", 400);
    }

    const objectiu = await prisma.joventObjectiu.upsert({
      where:  { territori: territori ?? undefined },
      update: { totalActius, moltActius, altesPerMes, maxSuperenEdat, updatedByUserId: session.user.id },
      create: { territori: territori ?? undefined, totalActius, moltActius, altesPerMes, maxSuperenEdat, updatedByUserId: session.user.id },
    });

    return NextResponse.json(objectiu);
  } catch (error) {
    logger.error({ error }, "Error updating jovent objectiu");
    return errorResponse("Error actualitzant objectiu", "UPDATE_ERROR", 500);
  }
}
