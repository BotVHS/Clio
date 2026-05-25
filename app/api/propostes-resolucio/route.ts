import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { indexPropostaResolucio } from "@/lib/meilisearch";
import { logger } from "@/lib/logger";

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  const { searchParams } = new URL(req.url);
  const cursor = searchParams.get("cursor");
  const limit = Math.min(parseInt(searchParams.get("limit") || "20"), 50);
  const estat = searchParams.get("estat");

  const where = estat ? { estat: estat as import("@prisma/client").PropostaEstat } : {};

  const items = await prisma.propostaResolucio.findMany({
    where,
    take: limit + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    orderBy: { data: "desc" },
    select: {
      id: true,
      titol: true,
      numero: true,
      data: true,
      legislatura: true,
      resum: true,
      tags: true,
      temesPrincipals: true,
      estat: true,
      fitxerNom: true,
      embeddingAt: true,
      createdAt: true,
      autor: { select: { id: true, name: true } },
    },
  });

  const hasMore = items.length > limit;
  if (hasMore) items.pop();

  return NextResponse.json({
    items,
    nextCursor: hasMore ? items[items.length - 1].id : null,
  });
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  try {
    const body = await req.json();
    const { titol, numero, data, legislatura, resum, contingut, tags, temesPrincipals, estat, fitxerNom } = body;

    if (!titol || !data) {
      return errorResponse("Títol i data són obligatoris", "VALIDATION_ERROR", 400);
    }

    const pr = await prisma.propostaResolucio.create({
      data: {
        titol: String(titol),
        numero: numero ? String(numero) : null,
        data: new Date(data),
        legislatura: legislatura ? String(legislatura) : null,
        resum: resum ? String(resum) : null,
        contingut: contingut ? String(contingut) : null,
        tags: Array.isArray(tags) ? tags : [],
        temesPrincipals: Array.isArray(temesPrincipals) ? temesPrincipals : [],
        estat: estat || "PRESENTADA",
        fitxerNom: fitxerNom ? String(fitxerNom) : null,
        autorId: session.user.id,
      },
    });

    try {
      await indexPropostaResolucio(pr);
    } catch (e) {
      logger.warn({ err: String(e) }, "Failed to index PR in Meilisearch");
    }

    return NextResponse.json(pr, { status: 201 });
  } catch (err) {
    logger.error({ err }, "Error creant proposta de resolució");
    return errorResponse("Error creant proposta", "CREATE_ERROR", 500);
  }
}
