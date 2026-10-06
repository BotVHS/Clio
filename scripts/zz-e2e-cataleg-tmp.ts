import { prisma } from "@/lib/prisma";
import { executaComposicio } from "@/lib/parlament-sync-composicio";
import { executaAdscripcions, historialPersona, composicioOrgansDesDeApi } from "@/lib/parlament-siap-api";
import { executaIniciatives } from "@/lib/parlament-iniciatives-sync";
import { executaVideosIniciatives, videosIniciativa } from "@/lib/parlament-videos-iniciatives";
import { carregaIniciativa } from "@/lib/parlament-iniciatives-server";

async function main() {
  const fase = process.argv[2] ?? "tot";
  let espai = await prisma.espaiParlamentari.findFirst({ where: { slug: "prova-cataleg" } });
  espai ??= await prisma.espaiParlamentari.create({ data: { slug: "prova-cataleg", nom: "Prova", legislatura: "XV", grupPropi: "Grup Parlamentari d'Esquerra Republicana de Catalunya" } });
  const ctx = { espaiId: espai.id, legislatura: "15", log: (m: string) => console.log("  ·", m) };
  const t = (l: string, t0: number) => console.log(`[${l}] ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  if (fase === "tot" || fase === "comp") {
    let t0 = Date.now();
    const r = await executaComposicio(ctx);
    t("composicio", t0);
    console.log("composicio", r.creats, r.actualitzats, r.errors.slice(0, 5), JSON.stringify(r.detalls));
    t0 = Date.now();
    const r2 = await executaComposicio(ctx);
    t("composicio 2 (idempotent)", t0);
    console.log("composicio 2", r2.creats, r2.actualitzats, JSON.stringify({ ...r2.detalls, avisos: undefined }));
  }
  if (fase === "tot" || fase === "adsc") {
    const t0 = Date.now();
    const r = await executaAdscripcions(ctx, { totes: true });
    t("adscripcions", t0);
    console.log("adscripcions", r.creats, r.actualitzats, r.errors.slice(0, 5), JSON.stringify(r.detalls));
    const motius = await prisma.parlamentAdscripcio.count({ where: { legislatura: 15, OR: [{ motiuAlta: { not: null } }, { motiuBaixa: { not: null } }] } });
    const xv = await prisma.parlamentAdscripcio.count({ where: { legislatura: 15 } });
    const personal = await prisma.parlamentAdscripcio.count({ where: { legislatura: 15, personal: true } });
    const nomesCerca = await prisma.parlamentAdscripcio.count({ where: { legislatura: 15, deApi: false } });
    console.log({ xv, motius, personal, nomesCerca });
  }
  if (fase === "tot" || fase === "organs") {
    // òrgans mínims com els crearia la font «organs»
    for (const [codi, nom] of [["46", "Ple del Parlament"], ["53", "Mesa del Parlament"], ["54", "Junta de Portaveus"], ["474", "Comissió d'Afers Institucionals"], ["1320", "Comissió de Drets Socials i Inclusió"]]) {
      await prisma.parlamentOrgan.upsert({ where: { espaiId_legislatura_codi: { espaiId: espai.id, legislatura: "15", codi } }, create: { espaiId: espai.id, legislatura: "15", codi, nom }, update: {} });
    }
    const organs = await prisma.parlamentOrgan.findMany({ where: { espaiId: espai.id, legislatura: "15" }, select: { id: true, codi: true, nom: true } });
    const r = await composicioOrgansDesDeApi(espai.id, "15", organs);
    console.log("organs coberts", Array.from(r.coberts), r.membres);
    for (const o of organs) {
      const m = await prisma.parlamentOrganMembre.groupBy({ by: ["carrec", "actiu"], where: { organId: o.id }, _count: { _all: true } });
      console.log(o.codi, JSON.stringify(m.map((x) => `${x.carrec}${x.actiu ? "" : "(baixa)"}:${x._count._all}`)));
    }
  }
  if (fase === "tot" || fase === "hist") {
    const d = await prisma.parlamentDiputat.findFirst({ where: { espaiId: espai.id, actiu: true, carrecGrup: "Portaveu" } });
    const h = await historialPersona(d!.codi);
    console.log("historial", d!.nomComplet, h.cronologia.length, JSON.stringify(h.cronologia.slice(0, 4)), "personal:", JSON.stringify(h.personal.slice(0, 2)));
    const baixa = await prisma.parlamentDiputat.findFirst({ where: { espaiId: espai.id, actiu: false } });
    if (baixa) console.log("baixa", baixa.nomComplet, baixa.dataBaixa, JSON.stringify((await historialPersona(baixa.codi, { legislatura: 15 })).cronologia.slice(0, 3)));
    const g = await prisma.parlamentGrup.findMany({ where: { espaiId: espai.id }, select: { codi: true, sigles: true, nDiputats: true, propi: true } });
    console.log("grups", JSON.stringify(g));
    console.log("diputats", await prisma.parlamentDiputat.count({ where: { espaiId: espai.id, actiu: true } }), "amb foto", await prisma.parlamentDiputat.count({ where: { espaiId: espai.id, foto: { not: null } } }));
  }
  if (fase === "tot" || fase === "videos") {
    await executaIniciatives(ctx, { maxPaginesIncremental: 1, maxPaginesBackfill: 0, pagina: 50, maxApi: 0, maxTramits: 0, tramitsCadaMs: 0 } as never);
    for (const [numTram, tip] of [["200-00012/15", "200"], ["250-00700/15", "250"], ["302-00293/15", "302"]]) {
      await prisma.parlamentIniciativa.upsert({
        where: { espaiId_legislatura_numTram: { espaiId: espai.id, legislatura: "15", numTram } },
        create: { espaiId: espai.id, legislatura: "15", numTram, tipologia: tip, titol: numTram, seguida: true },
        update: { seguida: true },
      });
    }
    const t0 = Date.now();
    const r = await executaVideosIniciatives(ctx, { maxCerques: 30 });
    t("videos", t0);
    console.log("videos", r.creats, r.errors.slice(0, 5), JSON.stringify(r.detalls));
    const ini = await prisma.parlamentIniciativa.findFirst({ where: { espaiId: espai.id, numTram: "200-00012/15" } });
    const v = await videosIniciativa(espai.id, ini!.id);
    console.log(JSON.stringify(v.videos.map((x) => ({ id: x.videoId, t: x.titol, hls: !!x.urlHls, w: x.urlWatchity, ini: x.iniciSeg }))));
    const tots = await prisma.parlamentIniciativa.count({ where: { espaiId: espai.id, videosAt: { not: null } } });
    const amb = await prisma.parlamentIniciativa.count({ where: { espaiId: espai.id, videos: { some: {} } } });
    console.log({ consultades: tots, ambVideo: amb });
    const det = await carregaIniciativa(espai, "302-00293/15", { id: "x", role: "ADMIN" as never });
    console.log("proponents", det?.proponents, JSON.stringify(det?.proponentsResolts.diputats));
  }
  await prisma.$disconnect();
}
main().catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
