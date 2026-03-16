import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { intervencioCreateSchema } from "@/lib/validations";
import { indexIntervencio } from "@/lib/meilisearch";
import { errorResponse, zodErrorResponse } from "@/lib/api-utils";
import { logger } from "@/lib/logger";

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user) {
    return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  }

  const { searchParams } = new URL(req.url);
  const cursor = searchParams.get("cursor");
  const limit = Math.min(parseInt(searchParams.get("limit") || "20"), 100);
  const comissioId = searchParams.get("comissioId");
  const sessioId = searchParams.get("sessioId");
  const puntOrdreId = searchParams.get("puntOrdreId");

  try {
    const where: Record<string, unknown> = {};
    if (comissioId) where.comissioId = comissioId;
    if (sessioId) where.sessioId = sessioId;
    if (puntOrdreId) where.puntOrdreId = puntOrdreId;

    const intervencions = await prisma.intervencio.findMany({
      where,
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      orderBy: [{ data: "desc" }, { ordre: "asc" }],
      include: {
        comissio: true,
        autor: { select: { id: true, name: true } },
        sessio: { select: { id: true, descripcio: true, numero: true } },
        puntOrdre: { select: { id: true, tema: true, tipusPunt: true } },
      },
    });

    const hasMore = intervencions.length > limit;
    const items = hasMore ? intervencions.slice(0, -1) : intervencions;
    const nextCursor = hasMore ? items[items.length - 1].id : null;

    return NextResponse.json({ items, nextCursor });
  } catch (error) {
    logger.error({ error }, "Error fetching intervencions");
    return errorResponse("Error obtenint intervencions", "FETCH_ERROR", 500);
  }
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) {
    return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  }

  try {
    const body = await req.json();
    const parsed = intervencioCreateSchema.safeParse(body);

    if (!parsed.success) {
      return zodErrorResponse(parsed.error);
    }

    const { data: input } = parsed;

    const intervencio = await prisma.intervencio.create({
      data: {
        comissioId: input.comissioId,
        data: new Date(input.data),
        sessioId: input.sessioId || null,
        puntOrdreId: input.puntOrdreId || null,
        autorId: session.user.id,

        politic: input.politic,
        grup: input.grup || null,
        tramit: input.tramit || null,

        textComplet: input.textComplet || null,
        textResum: input.textResum || null,
        paginesPDF: input.paginesPDF || null,

        conseilerRespon: input.conseilerRespon || null,
        textPregunta: input.textPregunta || null,
        textResposta: input.textResposta || null,

        compareixent: input.compareixent || null,
        entitat: input.entitat || null,
        textExposicio: input.textExposicio || null,
        textRespostaCompareixent: input.textRespostaCompareixent || null,

        tipusSessio: input.tipusSessio || null,
        tipusIntervencio: input.tipusIntervencio,
        momentIntervencio: input.momentIntervencio || null,
        ordre: input.ordre || null,
        votacio: input.votacio || null,

        resum: input.resum || null,
        temesPrincipals: input.temesPrincipals,
        tonalitat: input.tonalitat || null,

        linkVideo: input.linkVideo || null,
        tags: input.tags,
        valoracio: input.valoracio || null,
        notesPrivades: input.notesPrivades || null,
      },
      include: { comissio: true },
    });

    try {
      await indexIntervencio(intervencio);
    } catch (searchError) {
      logger.warn({ searchError }, "Failed to index in Meilisearch");
    }

    return NextResponse.json(intervencio, { status: 201 });
  } catch (error) {
    logger.error({ error }, "Error creating intervencio");
    return errorResponse("Error creant intervenció", "CREATE_ERROR", 500);
  }
}
