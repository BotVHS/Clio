import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { indexPropostaResolucio } from "@/lib/meilisearch";
import { logger } from "@/lib/logger";
import { checkPermission } from "@/lib/api-permissions";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";

export async function GET(req: NextRequest) {
  const perm = await checkPermission("propostes-resolucio", "VIEW");
  if (!perm.ok) return perm.response;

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
      grupId: true,
      grupTitol: true,
      grupOrdre: true,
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
  const perm = await checkPermission("propostes-resolucio", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;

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

    await audit({
      userId: session.user.id, userEmail: session.user.email,
      action: "PROPOSTA_CREATE", resource: "PropostaResolucio", resourceId: pr.id,
      outcome: "SUCCESS", severity: "INFO",
      ipAddress: getClientIp(req), userAgent: getUserAgent(req),
    });

    return NextResponse.json(pr, { status: 201 });
  } catch (err) {
    logger.error({ err }, "Error creant proposta de resolució");
    return errorResponse("Error creant proposta", "CREATE_ERROR", 500);
  }
}
