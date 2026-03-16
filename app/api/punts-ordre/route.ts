import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { puntOrdreCreateSchema } from "@/lib/validations";
import { errorResponse, zodErrorResponse } from "@/lib/api-utils";
import { logger } from "@/lib/logger";

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user) {
    return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  }

  const { searchParams } = new URL(req.url);
  const sessioId = searchParams.get("sessioId");

  if (!sessioId) {
    return errorResponse("Cal indicar sessioId", "BAD_REQUEST", 400);
  }

  try {
    const punts = await prisma.puntOrdre.findMany({
      where: { sessioId },
      orderBy: { ordre: "asc" },
      include: {
        intervencions: {
          orderBy: { ordre: "asc" },
          include: { comissio: true },
        },
      },
    });

    return NextResponse.json(punts);
  } catch (error) {
    logger.error({ error }, "Error fetching punts d'ordre");
    return errorResponse("Error obtenint punts d'ordre", "FETCH_ERROR", 500);
  }
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) {
    return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  }

  try {
    const body = await req.json();
    const parsed = puntOrdreCreateSchema.safeParse(body);

    if (!parsed.success) {
      return zodErrorResponse(parsed.error);
    }

    const punt = await prisma.puntOrdre.create({
      data: {
        sessioId: parsed.data.sessioId,
        tipusPunt: parsed.data.tipusPunt,
        tramit: parsed.data.tramit || null,
        tema: parsed.data.tema || null,
        ordre: parsed.data.ordre || null,
      },
      include: { sessio: true },
    });

    return NextResponse.json(punt, { status: 201 });
  } catch (error) {
    logger.error({ error }, "Error creating punt d'ordre");
    return errorResponse("Error creant punt d'ordre", "CREATE_ERROR", 500);
  }
}
