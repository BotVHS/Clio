import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { denegaForaAmbit, requireParlamentApi } from "@/lib/parlament-espai-access";
import { clausOrgan } from "@/lib/parlament-permisos-db";
import { slugATram } from "@/lib/parlament-siap-core";
import { videosIniciativa } from "@/lib/parlament-videos-iniciatives";

type Params = { params: { slug: string; tram: string } };

/** GET /api/parlament/espais/[slug]/iniciatives/[tram]/videos — vídeos del Canal Parlament de la iniciativa. */
export async function GET(_req: NextRequest, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, "iniciatives.veure");
  if (!perm.ok) return perm.response;
  const numTram = slugATram(params.tram);
  if (!numTram) return errorResponse("Número de tramitació invàlid", "VALIDATION_ERROR", 400);
  const espaiId = perm.access.espai.id;
  const ini = await prisma.parlamentIniciativa.findFirst({ where: { espaiId, numTram }, orderBy: { legislatura: "desc" }, select: { id: true, organ: true, tipologia: true } });
  if (!ini) return errorResponse("Iniciativa no trobada", "NOT_FOUND", 404);
  const fora = await denegaForaAmbit(perm, "iniciatives.veure", { organ: await clausOrgan(espaiId, ini.organ), tipologia: ini.tipologia });
  if (fora) return fora;
  return NextResponse.json(await videosIniciativa(espaiId, ini.id));
}
