import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { sessioCreateSchema } from "@/lib/validations";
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
    const sessio = await prisma.sessio.findUnique({
      where: { id: params.id },
      include: {
        comissio: true,
        puntsOrdre: {
          orderBy: { ordre: "asc" },
          include: {
            intervencions: {
              orderBy: { ordre: "asc" },
              include: {
                comissio: true,
                autor: { select: { id: true, name: true } },
              },
            },
          },
        },
        intervencions: {
          where: { puntOrdreId: null },
          orderBy: { ordre: "asc" },
          include: { comissio: true },
        },
      },
    });

    if (!sessio) {
      return errorResponse("Sessió no trobada", "NOT_FOUND", 404);
    }

    return NextResponse.json(sessio);
  } catch (error) {
    logger.error({ error }, "Error fetching sessio");
    return errorResponse("Error obtenint sessió", "FETCH_ERROR", 500);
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
    const parsed = sessioCreateSchema.partial().safeParse(body);

    if (!parsed.success) {
      return zodErrorResponse(parsed.error);
    }

    const updateData: Record<string, unknown> = { ...parsed.data };
    if (parsed.data.data) updateData.data = new Date(parsed.data.data);

    const sessio = await prisma.sessio.update({
      where: { id: params.id },
      data: updateData,
      include: { comissio: true },
    });

    return NextResponse.json(sessio);
  } catch (error) {
    logger.error({ error }, "Error updating sessio");
    return errorResponse("Error actualitzant sessió", "UPDATE_ERROR", 500);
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
    await prisma.sessio.delete({ where: { id: params.id } });
    return NextResponse.json({ success: true });
  } catch (error) {
    logger.error({ error }, "Error deleting sessio");
    return errorResponse("Error eliminant sessió", "DELETE_ERROR", 500);
  }
}
