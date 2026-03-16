import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { puntOrdreUpdateSchema } from "@/lib/validations";
import { errorResponse, zodErrorResponse } from "@/lib/api-utils";
import { logger } from "@/lib/logger";

export async function GET(
  _req: NextRequest,
  { params }: { params: { id: string } }
) {
  const session = await auth();
  if (!session?.user) {
    return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  }

  try {
    const punt = await prisma.puntOrdre.findUnique({
      where: { id: params.id },
      include: {
        sessio: { include: { comissio: true } },
        intervencions: {
          orderBy: { ordre: "asc" },
          include: {
            comissio: true,
            autor: { select: { id: true, name: true } },
          },
        },
      },
    });

    if (!punt) {
      return errorResponse("Punt d'ordre no trobat", "NOT_FOUND", 404);
    }

    return NextResponse.json(punt);
  } catch (error) {
    logger.error({ error }, "Error fetching punt d'ordre");
    return errorResponse("Error obtenint punt d'ordre", "FETCH_ERROR", 500);
  }
}

export async function PUT(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const session = await auth();
  if (!session?.user) {
    return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  }

  try {
    const body = await req.json();
    const parsed = puntOrdreUpdateSchema.safeParse(body);

    if (!parsed.success) {
      return zodErrorResponse(parsed.error);
    }

    const punt = await prisma.puntOrdre.update({
      where: { id: params.id },
      data: parsed.data,
      include: { sessio: true },
    });

    return NextResponse.json(punt);
  } catch (error) {
    logger.error({ error }, "Error updating punt d'ordre");
    return errorResponse("Error actualitzant punt d'ordre", "UPDATE_ERROR", 500);
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: { id: string } }
) {
  const session = await auth();
  if (!session?.user) {
    return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  }

  try {
    await prisma.puntOrdre.delete({ where: { id: params.id } });
    return NextResponse.json({ success: true });
  } catch (error) {
    logger.error({ error }, "Error deleting punt d'ordre");
    return errorResponse("Error eliminant punt d'ordre", "DELETE_ERROR", 500);
  }
}
