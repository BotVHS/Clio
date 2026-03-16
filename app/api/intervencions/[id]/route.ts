import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { intervencioUpdateSchema } from "@/lib/validations";
import { indexIntervencio, removeIntervencio } from "@/lib/meilisearch";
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
    const intervencio = await prisma.intervencio.findUnique({
      where: { id: params.id },
      include: {
        comissio: true,
        autor: { select: { id: true, name: true } },
        sessio: true,
      },
    });

    if (!intervencio) {
      return errorResponse("Intervenció no trobada", "NOT_FOUND", 404);
    }

    return NextResponse.json(intervencio);
  } catch (error) {
    logger.error({ error }, "Error fetching intervencio");
    return errorResponse("Error obtenint intervenció", "FETCH_ERROR", 500);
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
    const existing = await prisma.intervencio.findUnique({
      where: { id: params.id },
      select: { autorId: true },
    });

    if (!existing) {
      return errorResponse("Intervenció no trobada", "NOT_FOUND", 404);
    }

    if (existing.autorId !== session.user.id && session.user.role !== "ADMIN") {
      return errorResponse("No autoritzat", "FORBIDDEN", 403);
    }

    const body = await req.json();
    const parsed = intervencioUpdateSchema.safeParse(body);

    if (!parsed.success) {
      return zodErrorResponse(parsed.error);
    }

    const { data: input } = parsed;
    const updateData: Record<string, unknown> = { ...input };
    if (input.data) updateData.data = new Date(input.data);
    if (input.linkVideo === "") updateData.linkVideo = null;

    const intervencio = await prisma.intervencio.update({
      where: { id: params.id },
      data: updateData,
      include: { comissio: true },
    });

    try {
      await indexIntervencio(intervencio);
    } catch (searchError) {
      logger.warn({ searchError }, "Failed to update Meilisearch index");
    }

    return NextResponse.json(intervencio);
  } catch (error) {
    logger.error({ error }, "Error updating intervencio");
    return errorResponse("Error actualitzant intervenció", "UPDATE_ERROR", 500);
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
    const existing = await prisma.intervencio.findUnique({
      where: { id: params.id },
      select: { autorId: true },
    });

    if (!existing) {
      return errorResponse("Intervenció no trobada", "NOT_FOUND", 404);
    }

    if (existing.autorId !== session.user.id && session.user.role !== "ADMIN") {
      return errorResponse("No autoritzat", "FORBIDDEN", 403);
    }

    await prisma.intervencio.delete({ where: { id: params.id } });

    try {
      await removeIntervencio(params.id);
    } catch (searchError) {
      logger.warn({ searchError }, "Failed to remove from Meilisearch");
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    logger.error({ error }, "Error deleting intervencio");
    return errorResponse("Error eliminant intervenció", "DELETE_ERROR", 500);
  }
}
