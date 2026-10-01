import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { serialitzarGrup, serialitzarRegidor } from "@/lib/municipi-grups-db";
import {
  composicioEnData, dataReferenciaPle, grupEnData, mapaDe, pleATornsEstadistics,
  type PleAnalisiIA, type PlensEstadistiquesDataset,
} from "@/lib/municipi-grups";
import { periodeEfectiu, type PleTranscripcio } from "@/lib/municipi-plens";

type Params = { params: { slug: string } };

/**
 * Dataset compacte per a la pestanya Estadístiques: tots els plens completats
 * amb els torns ja atribuïts a regidors. Els càlculs (rànquings, temps de
 * paraula per grup, evolució...) es fan al client (lib/municipi-plens-stats.ts)
 * per poder filtrar per dates o plens sense tornar a demanar res.
 */
export async function GET(_req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "plens", "VIEW");
  if (!perm.ok) return perm.response;
  const espaiId = perm.access.espai.id;

  const [grups, regidors, plens] = await Promise.all([
    prisma.municipiGrup.findMany({ where: { espaiId }, orderBy: [{ ordre: "asc" }, { nom: "asc" }] }),
    prisma.municipiRegidor.findMany({ where: { espaiId }, include: { adscripcions: true }, orderBy: [{ ordre: "asc" }, { nom: "asc" }] }),
    prisma.municipiPle.findMany({
      where: { espaiId, estat: "COMPLETAT" },
      orderBy: [{ periodeAny: "asc" }, { periodeMes: "asc" }, { dataPle: "asc" }, { createdAt: "asc" }],
      take: 1000,
      select: {
        id: true, titol: true, youtubeId: true, dataPle: true, periodeAny: true, periodeMes: true, descripcio: true, duradaSegons: true,
        transcripcio: true, parlantsRegidors: true, segmentsRegidors: true, analisi: true,
      },
    }),
  ]);

  const regidorsIds = new Set(regidors.map((r) => r.id));
  const regidorsDto = regidors.map(serialitzarRegidor);
  const perId = new Map(regidorsDto.map((r) => [r.id, r]));
  const body: PlensEstadistiquesDataset = {
    generatAt: new Date().toISOString(),
    grups: grups.map(serialitzarGrup),
    regidors: regidorsDto,
    plens: plens.flatMap((p) => {
      const t = p.transcripcio as unknown as PleTranscripcio | null;
      if (!t?.segments?.length) return [];
      // Assignacions a regidors esborrats → no identificat
      const pr = Object.fromEntries(Object.entries(mapaDe(p.parlantsRegidors)).filter(([, v]) => regidorsIds.has(v)));
      const sr = Object.fromEntries(Object.entries(mapaDe(p.segmentsRegidors)).map(([k, v]) => [k, v && !regidorsIds.has(v) ? "" : v]));
      const dataPle = p.dataPle?.toISOString() ?? null;
      const periode = periodeEfectiu({ periodeAny: p.periodeAny, periodeMes: p.periodeMes, dataPle });
      // Grup de cada regidor EL DIA DEL PLE (canvis de grup, no adscrits, relleus)
      const ref = dataReferenciaPle({ dataPle, periodeAny: periode?.any, periodeMes: periode?.mes });
      const { torns, parlantsSenseAssignar } = pleATornsEstadistics(t, pr, sr, (id) => {
        const r = perId.get(id);
        return r ? grupEnData(r, ref) : null;
      });
      const durada = p.duradaSegons ?? Math.round(t.segments[t.segments.length - 1]?.end ?? 0);
      return [{
        id: p.id,
        titol: p.titol,
        youtubeId: p.youtubeId,
        dataPle,
        periodeAny: periode?.any ?? null,
        periodeMes: periode?.mes ?? null,
        descripcio: p.descripcio,
        composicio: composicioEnData(regidorsDto, ref),
        duradaSegons: durada || null,
        idioma: t.idioma,
        diaritzat: t.diaritzat,
        parlantsSenseAssignar,
        torns,
        analisi: (p.analisi as unknown as PleAnalisiIA | null) ?? null,
      }];
    }),
  };
  return NextResponse.json(body, { headers: { "Cache-Control": "private, no-store" } });
}
