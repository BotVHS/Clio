import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { requireAltaveuApi, potVeurePlens } from "@/lib/altaveu/acces";
import { ID_RE, type FontPleResum } from "@/lib/altaveu/api";
import { espaiPerSlug } from "@/lib/altaveu/db";
import { mapaDe, tornsEfectius } from "@/lib/municipi-grups";
import type { PleTranscripcio } from "@/lib/municipi-plens";
import { carregarConsistori, dataPleDe, grupDelRegidor, titolPle } from "@/lib/altaveu/fonts/ple-municipal";

import type { TornFont } from "@/components/altaveu/mitjans/tipus";

export const dynamic = "force-dynamic";


/**
 * GET /api/altaveu/fonts/plens?slug=&q=           → { plens: FontPleResum[] }
 * GET /api/altaveu/fonts/plens?slug=&pleId=       → { ple: FontPleResum, torns: TornFont[] }
 * Plens amb vídeo dels espais on l'usuari té Altaveu (només EDIT pot importar-ne).
 */
export async function GET(req: NextRequest) {
  const r = await requireAltaveuApi("VIEW");
  if (!r.ok) return r.response;
  const { ctx } = r;
  const sp = req.nextUrl.searchParams;
  const slug = sp.get("slug");
  const espais = new Map(Array.from(ctx.espais.entries()).map(([id, e]) => [id, e.slug]));
  // Seguretat (S12): només els espais on també es poden veure els plens (permís municipal `plens`)
  let ids = Array.from(espais.keys()).filter((id) => potVeurePlens(ctx, id));
  if (slug) {
    const id = espaiPerSlug(ctx, slug);
    if (!id || !potVeurePlens(ctx, id)) return errorResponse("Espai no trobat", "NOT_FOUND", 404);
    ids = [id];
  }
  if (!ids.length) return NextResponse.json({ plens: [] });

  const pleId = sp.get("pleId");
  if (pleId) {
    if (!ID_RE.test(pleId)) return errorResponse("Ple no trobat", "NOT_FOUND", 404);
    const ple = await prisma.municipiPle.findFirst({
      where: { id: pleId, espaiId: { in: ids } },
      select: { id: true, espaiId: true, titol: true, dataPle: true, periodeAny: true, periodeMes: true, duradaSegons: true, youtubeId: true, transcripcio: true, parlantsRegidors: true, segmentsRegidors: true, parlants: true },
    });
    if (!ple) return errorResponse("Ple no trobat", "NOT_FOUND", 404);
    const t = ple.transcripcio as PleTranscripcio | null;
    const consistori = await carregarConsistori(ple.espaiId);
    const data = dataPleDe(ple);
    const noms = mapaDe(ple.parlants);
    const torns: TornFont[] = tornsEfectius(t?.segments ?? [], mapaDe(ple.parlantsRegidors), mapaDe(ple.segmentsRegidors)).map((x, idx) => {
      const reg = x.regidorId ? consistori.regidors.get(x.regidorId) : undefined;
      const g = x.regidorId ? grupDelRegidor(consistori, x.regidorId, data) : null;
      return {
        idx,
        inici: x.start,
        fi: x.end,
        regidorId: reg ? reg.id : null,
        nom: reg?.nom ?? (x.speaker ? noms[x.speaker] || x.speaker : "Sense identificar"),
        grup: g ? g.sigles || g.nom : null,
        color: g?.color ?? null,
        text: x.text.length > 400 ? `${x.text.slice(0, 400)}…` : x.text,
      };
    });
    return NextResponse.json({
      ple: { slug: espais.get(ple.espaiId)!, pleId: ple.id, titol: titolPle(ple), dataPle: ple.dataPle?.toISOString() ?? null, durada: ple.duradaSegons, youtubeId: ple.youtubeId } satisfies FontPleResum,
      torns,
    });
  }

  const q = (sp.get("q") ?? "").trim().slice(0, 120);
  const where: Prisma.MunicipiPleWhereInput = { espaiId: { in: ids }, youtubeId: { not: "" } };
  if (q) where.titol = { contains: q, mode: "insensitive" };
  const plens = await prisma.municipiPle.findMany({
    where,
    select: { id: true, espaiId: true, titol: true, dataPle: true, periodeAny: true, periodeMes: true, duradaSegons: true, youtubeId: true },
    orderBy: [{ dataPle: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }],
    take: 40,
  });
  return NextResponse.json({
    plens: plens.map((p) => ({ slug: espais.get(p.espaiId)!, pleId: p.id, titol: titolPle(p), dataPle: p.dataPle?.toISOString() ?? null, durada: p.duradaSegons, youtubeId: p.youtubeId }) satisfies FontPleResum),
  });
}
