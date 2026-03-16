import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { sessioCreateSchema } from "@/lib/validations";
import { errorResponse, zodErrorResponse } from "@/lib/api-utils";
import { logger } from "@/lib/logger";

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user) {
    return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  }

  const { searchParams } = new URL(req.url);
  const year = parseInt(searchParams.get("year") || new Date().getFullYear().toString());
  const month = parseInt(searchParams.get("month") || (new Date().getMonth() + 1).toString());

  const startDate = new Date(year, month - 1, 1);
  const endDate = new Date(year, month, 0, 23, 59, 59);

  try {
    const sessions = await prisma.sessio.findMany({
      where: {
        data: { gte: startDate, lte: endDate },
      },
      include: {
        comissio: true,
        _count: { select: { intervencions: true } },
      },
      orderBy: { data: "asc" },
    });

    return NextResponse.json(sessions);
  } catch (error) {
    logger.error({ error }, "Error fetching sessions");
    return errorResponse("Error obtenint sessions", "FETCH_ERROR", 500);
  }
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) {
    return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  }

  try {
    const body = await req.json();
    const parsed = sessioCreateSchema.safeParse(body);

    if (!parsed.success) {
      return zodErrorResponse(parsed.error);
    }

    const sessio = await prisma.sessio.create({
      data: {
        ...parsed.data,
        comissioId: parsed.data.comissioId || null,
        data: new Date(parsed.data.data),
      },
      include: { comissio: true },
    });

    return NextResponse.json(sessio, { status: 201 });
  } catch (error) {
    logger.error({ error }, "Error creating sessio");
    return errorResponse("Error creant sessió", "CREATE_ERROR", 500);
  }
}
