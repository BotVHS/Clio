import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { errorResponse } from "@/lib/api-utils";
import { logger } from "@/lib/logger";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";

// GET /api/jovent/permisos — list all jovent responsables
export async function GET(_req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  try {
    const responsable = await prisma.joventResponsable.findUnique({ where: { userId: session.user.id } });
    if (session.user.role !== "ADMIN" && responsable?.rol !== "ASSESSOR_GENERAL") {
      return errorResponse("No autoritzat", "FORBIDDEN", 403);
    }

    const list = await prisma.joventResponsable.findMany({
      include: { user: { select: { name: true, email: true } } },
      orderBy: [{ rol: "asc" }, { createdAt: "asc" }],
    });

    return NextResponse.json(list);
  } catch (error) {
    logger.error({ error }, "Error fetching jovent permisos");
    return errorResponse("Error obtenint permisos", "FETCH_ERROR", 500);
  }
}

// POST /api/jovent/permisos — assign a user as jovent responsable
export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  try {
    const myResponsable = await prisma.joventResponsable.findUnique({ where: { userId: session.user.id } });
    const isAdmin = session.user.role === "ADMIN";
    const isAssessorGeneral = myResponsable?.rol === "ASSESSOR_GENERAL";

    if (!isAdmin && !isAssessorGeneral) {
      return errorResponse("No autoritzat", "FORBIDDEN", 403);
    }

    const { userId, rol, territori } = await req.json();
    if (!userId || !rol) return errorResponse("userId i rol són obligatoris", "VALIDATION_ERROR", 400);

    const VALID_ROLS = ["ASSESSOR_GENERAL", "CAP_TERRITORIAL"];
    if (!VALID_ROLS.includes(rol)) {
      return errorResponse(`Rol no vàlid: "${rol}"`, "VALIDATION_ERROR", 400);
    }

    if (rol === "CAP_TERRITORIAL" && !territori) {
      return errorResponse("El camp territori és obligatori per al rol CAP_TERRITORIAL", "VALIDATION_ERROR", 400);
    }

    // Only ADMIN can assign ASSESSOR_GENERAL
    if (rol === "ASSESSOR_GENERAL" && !isAdmin) {
      return errorResponse("Només un administrador pot assignar el rol d'assessor general", "FORBIDDEN", 403);
    }

    const existing = await prisma.joventResponsable.findUnique({ where: { userId } });
    if (existing) return errorResponse("Aquest usuari ja és responsable de Jovent", "CONFLICT", 409);

    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) return errorResponse("Usuari no trobat", "NOT_FOUND", 404);

    const result = await prisma.joventResponsable.create({
      data: { userId, rol, territori: territori ?? null },
    });

    await audit({
      userId: session.user.id,
      userEmail: session.user.email,
      action: "JOVENT_PERMIS_ASSIGN",
      resource: "JoventResponsable",
      resourceId: userId,
      details: { rol, territori: territori ?? null },
      outcome: "SUCCESS",
      severity: "WARN",
      ipAddress: getClientIp(req),
      userAgent: getUserAgent(req),
    });

    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    logger.error({ error }, "Error creating jovent permis");
    return errorResponse("Error assignant permís", "CREATE_ERROR", 500);
  }
}

// DELETE /api/jovent/permisos?userId=xxx
export async function DELETE(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  try {
    const myResponsable = await prisma.joventResponsable.findUnique({ where: { userId: session.user.id } });
    const isAdmin = session.user.role === "ADMIN";
    const isAssessorGeneral = myResponsable?.rol === "ASSESSOR_GENERAL";

    if (!isAdmin && !isAssessorGeneral) {
      return errorResponse("No autoritzat", "FORBIDDEN", 403);
    }

    const { searchParams } = new URL(req.url);
    const userId = searchParams.get("userId");
    if (!userId) return errorResponse("userId és obligatori", "VALIDATION_ERROR", 400);

    // Only ADMIN can revoke an ASSESSOR_GENERAL
    const target = await prisma.joventResponsable.findUnique({ where: { userId } });
    if (target?.rol === "ASSESSOR_GENERAL" && !isAdmin) {
      return errorResponse("Només un administrador pot revocar el rol d'assessor general", "FORBIDDEN", 403);
    }

    await prisma.joventResponsable.delete({ where: { userId } });

    await audit({
      userId: session.user.id,
      userEmail: session.user.email,
      action: "JOVENT_PERMIS_REVOKE",
      resource: "JoventResponsable",
      resourceId: userId,
      details: { revokedRol: target?.rol ?? null, territori: target?.territori ?? null },
      outcome: "SUCCESS",
      severity: "WARN",
      ipAddress: getClientIp(req),
      userAgent: getUserAgent(req),
    });

    return new NextResponse(null, { status: 204 });
  } catch (error) {
    logger.error({ error }, "Error deleting jovent permis");
    return errorResponse("Error eliminant permís", "DELETE_ERROR", 500);
  }
}
