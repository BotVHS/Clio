/**
 * Seed de periòdics de Catalunya.
 * Executa: npx tsx prisma/seed-periodics.ts
 *
 * Font: Elaboració pròpia (abril 2026)
 */

import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const PERIODICS = [
  // ── Diaris d'àmbit català (en català) ─────────────────────────────────────
  { nom: "Ara", zona: "Nacional (Catalunya)", url: "https://www.ara.cat", rssUrl: "https://www.ara.cat/rss.html", idioma: "ca", categoria: "general" },
  { nom: "El Punt Avui", zona: "Nacional (Catalunya)", url: "https://www.elpuntavui.cat", rssUrl: null, idioma: "ca", categoria: "general" },
  { nom: "VilaWeb", zona: "Nacional (Catalunya)", url: "https://www.vilaweb.cat", rssUrl: "https://www.vilaweb.cat/feed", idioma: "ca", categoria: "general" },
  { nom: "Nació Digital", zona: "Nacional (Catalunya)", url: "https://www.naciodigital.cat", rssUrl: "https://www.naciodigital.cat/feed", idioma: "ca", categoria: "general" },
  { nom: "El Món", zona: "Nacional (Catalunya)", url: "https://elmon.cat", rssUrl: null, idioma: "ca", categoria: "general" },
  { nom: "ElNacional.cat", zona: "Nacional (Catalunya)", url: "https://www.elnacional.cat", rssUrl: "https://www.elnacional.cat/ca/feed", idioma: "ca", categoria: "general" },
  { nom: "El Singular.cat", zona: "Nacional (Catalunya)", url: "https://www.elsingular.cat", rssUrl: null, idioma: "ca", categoria: "general" },
  { nom: "Comunicació21", zona: "Nacional (Catalunya)", url: "https://comunicacio21.cat", rssUrl: null, idioma: "ca", categoria: "general" },
  { nom: "Directa", zona: "Nacional (Catalunya)", url: "https://directa.cat", rssUrl: "https://directa.cat/feed", idioma: "ca", categoria: "general" },
  { nom: "ACN (Agència Catalana de Notícies)", zona: "Nacional (Catalunya)", url: "https://acn.cat", rssUrl: null, idioma: "ca", categoria: "general" },

  // ── Diaris d'àmbit català (en castellà o bilingües) ────────────────────────
  { nom: "La Vanguardia", zona: "Nacional (Catalunya)", url: "https://www.lavanguardia.com", rssUrl: "https://www.lavanguardia.com/rss/home.xml", idioma: "es", categoria: "general" },
  { nom: "El Periódico de Catalunya", zona: "Nacional (Catalunya)", url: "https://www.elperiodico.cat", rssUrl: "https://www.elperiodico.cat/ca/rss/portada_rss.shtml", idioma: "ca", categoria: "general" },
  { nom: "El Catalán", zona: "Nacional (Catalunya)", url: "https://www.elcatalan.es", rssUrl: null, idioma: "es", categoria: "general" },
  { nom: "El Triangle", zona: "Nacional (Catalunya)", url: "https://www.eltriangle.eu", rssUrl: null, idioma: "es", categoria: "general" },
  { nom: "El Crític", zona: "Nacional (Catalunya)", url: "https://www.elcritic.cat", rssUrl: "https://www.elcritic.cat/feed", idioma: "ca", categoria: "general" },
  { nom: "Catalunyapress", zona: "Nacional (Catalunya)", url: "https://www.catalunyapress.cat", rssUrl: null, idioma: "es", categoria: "general" },
  { nom: "Catalunya Diari", zona: "Nacional (Catalunya)", url: "https://catalunyadiari.com", rssUrl: "https://catalunyadiari.com/es/rss/last-posts", idioma: "ca", categoria: "general" },
  { nom: "E-Notícies", zona: "Nacional (Catalunya)", url: "https://e-noticies.cat", rssUrl: "https://e-noticies.cat/rss", idioma: "ca", categoria: "general" },
  { nom: "CatNotícies", zona: "Nacional (Catalunya)", url: "https://www.catnoticias.es", rssUrl: "https://www.catnoticias.es/ca/rss/", idioma: "ca", categoria: "general" },
  { nom: "Esadir", zona: "Nacional (Catalunya)", url: "https://esadir.cat", rssUrl: "https://esadir.cat/actualitat/feed", idioma: "ca", categoria: "general" },
  { nom: "Modern et Digital", zona: "Nacional (Catalunya)", url: "https://www.modernetdigital.cat", rssUrl: "https://www.modernetdigital.cat/rss/listado/", idioma: "ca", categoria: "general" },
  { nom: "Territoris", zona: "Nacional (Catalunya)", url: "https://www.territoris.cat", rssUrl: "https://www.territoris.cat/rss/listado/", idioma: "ca", categoria: "general" },
  { nom: "Economía Digital", zona: "Nacional (Catalunya)", url: "https://www.economiadigital.es", rssUrl: null, idioma: "es", categoria: "economic" },
  { nom: "Diario de Barcelona", zona: "Barcelona", url: "https://www.diariobarcelona.com", rssUrl: null, idioma: "es", categoria: "general" },

  // ── Diaris nacionals espanyols ─────────────────────────────────────────────
  { nom: "El País", zona: "Estatal (Espanya)", url: "https://elpais.com", rssUrl: "https://elpais.com/info/rss/", idioma: "es", categoria: "estatal" },
  { nom: "El Mundo", zona: "Estatal (Espanya)", url: "https://www.elmundo.es", rssUrl: "https://www.elmundo.es/rss/portada.xml", idioma: "es", categoria: "estatal" },
  { nom: "ABC", zona: "Estatal (Espanya)", url: "https://www.abc.es", rssUrl: "https://www.abc.es/rss/feeds/abcPortada.xml", idioma: "es", categoria: "estatal" },
  { nom: "La Razón", zona: "Estatal (Espanya)", url: "https://www.larazon.es", rssUrl: null, idioma: "es", categoria: "estatal" },
  { nom: "El Español", zona: "Estatal (Espanya)", url: "https://www.elespanol.com", rssUrl: "https://www.elespanol.com/rss/", idioma: "es", categoria: "estatal" },
  { nom: "elDiario.es Catalunya", zona: "Estatal / Catalunya", url: "https://www.eldiario.es/catalunya", rssUrl: "https://www.eldiario.es/rss/", idioma: "es", categoria: "estatal" },
  { nom: "El Confidencial", zona: "Estatal (Espanya)", url: "https://www.elconfidencial.com", rssUrl: "https://rss.elconfidencial.com/espana/", idioma: "es", categoria: "estatal" },
  { nom: "Público", zona: "Estatal (Espanya)", url: "https://www.publico.es", rssUrl: null, idioma: "es", categoria: "estatal" },
  { nom: "El Salto", zona: "Estatal (Espanya)", url: "https://www.elsaltodiario.com", rssUrl: null, idioma: "es", categoria: "estatal" },
  { nom: "20 Minutos Barcelona", zona: "Barcelona", url: "https://www.20minutos.es/barcelona", rssUrl: "https://www.20minutos.es/rss/", idioma: "es", categoria: "general" },

  // ── Premsa comarcal — Barcelona ────────────────────────────────────────────
  { nom: "Regió7", zona: "Catalunya Central (Manresa)", url: "https://www.regio7.cat", rssUrl: "https://www.regio7.cat/rss.html", idioma: "ca", categoria: "comarcal" },
  { nom: "Diari de Manresa", zona: "Manresa i Bages", url: "https://www.diaridemanresa.cat", rssUrl: null, idioma: "ca", categoria: "comarcal" },
  { nom: "Diari de Sabadell", zona: "Sabadell i Vallès Occidental", url: "https://www.diarisabadell.com", rssUrl: null, idioma: "ca", categoria: "comarcal" },
  { nom: "Terrassa Digital", zona: "Terrassa i Vallès Occidental", url: "https://terrassadigital.cat", rssUrl: null, idioma: "ca", categoria: "comarcal" },
  { nom: "El 9 Nou", zona: "Osona, Ripollès, Vallès Oriental", url: "https://www.el9nou.cat", rssUrl: null, idioma: "ca", categoria: "comarcal" },
  { nom: "Diari Maresme", zona: "Maresme", url: "https://diarimaresme.com", rssUrl: null, idioma: "ca", categoria: "comarcal" },
  { nom: "El Tot Mataró", zona: "Mataró i Maresme", url: "https://www.totmataro.cat", rssUrl: null, idioma: "ca", categoria: "comarcal" },
  { nom: "El Llobregat", zona: "Baix Llobregat", url: "https://www.elllobregat.com", rssUrl: null, idioma: "ca", categoria: "comarcal" },
  { nom: "Tot Sant Cugat", zona: "Sant Cugat del Vallès", url: "https://www.totsantcugat.cat", rssUrl: null, idioma: "ca", categoria: "comarcal" },
  { nom: "ISabadell", zona: "Sabadell", url: "https://www.isabadell.cat", rssUrl: null, idioma: "ca", categoria: "comarcal" },
  { nom: "L'Actual", zona: "Vallès Occidental", url: "https://www.lactual.cat", rssUrl: null, idioma: "ca", categoria: "comarcal" },
  { nom: "Anoia Diari", zona: "Anoia (Igualada)", url: "https://anoiadiari.cat", rssUrl: null, idioma: "ca", categoria: "comarcal" },
  { nom: "Aquí Berguedà", zona: "Berguedà", url: "https://www.aquibergueda.cat", rssUrl: null, idioma: "ca", categoria: "comarcal" },
  { nom: "Àrea Badalona", zona: "Badalona", url: "https://www.areabadalona.com", rssUrl: null, idioma: "ca", categoria: "comarcal" },
  { nom: "El Digital Barcelona", zona: "Barcelona", url: "https://eldigital.bcn.cat", rssUrl: null, idioma: "ca", categoria: "comarcal" },
  { nom: "Més Osona", zona: "Osona", url: "https://www.mesosona.cat", rssUrl: null, idioma: "ca", categoria: "comarcal" },
  { nom: "Capgrós", zona: "Mataró i Maresme", url: "https://www.capgros.com", rssUrl: null, idioma: "ca", categoria: "comarcal" },
  { nom: "L'H Digital", zona: "L'Hospitalet de Llobregat", url: "https://lhdigital.cat", rssUrl: null, idioma: "ca", categoria: "comarcal" },

  // ── Premsa comarcal — Girona ───────────────────────────────────────────────
  { nom: "Diari de Girona", zona: "Girona i comarques gironines", url: "https://www.diaridegirona.cat", rssUrl: "https://www.diaridegirona.cat/rss.html", idioma: "ca", categoria: "comarcal" },
  { nom: "Empordà", zona: "Alt i Baix Empordà", url: "https://www.emporda.info", rssUrl: "https://www.emporda.info/rss.html", idioma: "ca", categoria: "comarcal" },
  { nom: "Girona Notícies", zona: "Girona", url: "https://gironanoticies.com", rssUrl: null, idioma: "ca", categoria: "comarcal" },

  // ── Premsa comarcal — Tarragona ────────────────────────────────────────────
  { nom: "Diari de Tarragona", zona: "Tarragona i Camp de Tarragona", url: "https://www.diaridetarragona.com", rssUrl: null, idioma: "es", categoria: "comarcal" },
  { nom: "Diari Més", zona: "Camp de Tarragona", url: "https://www.diarimes.com", rssUrl: null, idioma: "ca", categoria: "comarcal" },
  { nom: "Diari Més Ebre", zona: "Terres de l'Ebre", url: "https://www.mesebre.cat", rssUrl: null, idioma: "ca", categoria: "comarcal" },
  { nom: "EbreDigital", zona: "Terres de l'Ebre", url: "https://www.ebredigital.cat", rssUrl: null, idioma: "ca", categoria: "comarcal" },
  { nom: "El 3 de Vuit", zona: "Penedès i Garraf", url: "https://www.el3devuit.cat", rssUrl: null, idioma: "ca", categoria: "comarcal" },
  { nom: "El Vallençà", zona: "Valls i Alt Camp", url: "https://www.elvallenc.cat", rssUrl: null, idioma: "ca", categoria: "comarcal" },
  { nom: "Eix Diari", zona: "Penedès", url: "https://www.eixdiari.cat", rssUrl: null, idioma: "ca", categoria: "comarcal" },
  { nom: "Notícies TGN", zona: "Tarragona", url: "https://www.noticiestgn.cat", rssUrl: null, idioma: "ca", categoria: "comarcal" },
  { nom: "Reus Diari", zona: "Reus i Baix Camp", url: "https://reusdigital.cat", rssUrl: null, idioma: "ca", categoria: "comarcal" },

  // ── Premsa comarcal — Lleida ───────────────────────────────────────────────
  { nom: "Ràdio Seu d'Urgell", zona: "Alt Urgell i Cerdanya", url: "https://www.radioseu.cat", rssUrl: "https://www.radioseu.cat/noticies/noticies/RSS", idioma: "ca", categoria: "comarcal" },
  { nom: "Segre", zona: "Lleida i comarques de ponent", url: "https://www.segre.com", rssUrl: null, idioma: "ca", categoria: "comarcal" },
  { nom: "La Mañana", zona: "Lleida", url: "https://www.lamanyana.es", rssUrl: null, idioma: "es", categoria: "comarcal" },
  { nom: "Bondia", zona: "Lleida", url: "https://www.bondia.cat", rssUrl: null, idioma: "ca", categoria: "comarcal" },
  { nom: "Tot Lleida", zona: "Lleida", url: "https://www.totlleida.cat", rssUrl: null, idioma: "ca", categoria: "comarcal" },
  { nom: "Viure als Pirineus", zona: "Pirineu lleidatà", url: "https://www.viurealspirineus.cat", rssUrl: null, idioma: "ca", categoria: "comarcal" },

  // ── Premsa esportiva ───────────────────────────────────────────────────────
  { nom: "Sport", zona: "Nacional (Catalunya)", url: "https://www.sport.es", rssUrl: null, idioma: "es", categoria: "esportiu" },
  { nom: "Mundo Deportivo", zona: "Nacional (Catalunya)", url: "https://www.mundodeportivo.com", rssUrl: "https://www.mundodeportivo.com/rss/home.xml", idioma: "es", categoria: "esportiu" },
  { nom: "L'Esportiu de Catalunya", zona: "Nacional (Catalunya)", url: "https://www.lesportiudecatalunya.cat", rssUrl: null, idioma: "ca", categoria: "esportiu" },
  { nom: "Marca", zona: "Estatal", url: "https://www.marca.com", rssUrl: "https://e00-marca.uecdn.es/rss/portada.xml", idioma: "es", categoria: "esportiu" },
  { nom: "AS", zona: "Estatal", url: "https://as.com", rssUrl: null, idioma: "es", categoria: "esportiu" },

  // ── Premsa econòmica ───────────────────────────────────────────────────────
  { nom: "Expansión", zona: "Estatal", url: "https://www.expansion.com", rssUrl: "https://e00-expansion.uecdn.es/rss/portada.xml", idioma: "es", categoria: "economic" },
  { nom: "Cinco Días", zona: "Estatal", url: "https://cincodias.elpais.com", rssUrl: null, idioma: "es", categoria: "economic" },
  { nom: "El Economista", zona: "Estatal", url: "https://www.eleconomista.es", rssUrl: null, idioma: "es", categoria: "economic" },

  // ── Altres mitjans digitals ────────────────────────────────────────────────
  { nom: "324.cat (TV3)", zona: "Nacional (Catalunya)", url: "https://www.ccma.cat/324", rssUrl: null, idioma: "ca", categoria: "general" },
  { nom: "Llibertat.cat", zona: "Nacional (Catalunya)", url: "https://www.llibertat.cat", rssUrl: null, idioma: "ca", categoria: "general" },
  { nom: "Tribuna.cat", zona: "Nacional (Catalunya)", url: "https://www.tribuna.cat", rssUrl: null, idioma: "ca", categoria: "general" },
  { nom: "ElDiari.cat", zona: "Nacional (Catalunya)", url: "https://www.eldiari.cat", rssUrl: null, idioma: "ca", categoria: "general" },
  { nom: "Corrent Roig", zona: "Nacional (Catalunya)", url: "https://www.correntroig.org", rssUrl: null, idioma: "ca", categoria: "general" },
] as const;

async function main() {
  console.log(`Sembrant ${PERIODICS.length} periòdics...`);

  let created = 0;
  let updated = 0;

  for (const p of PERIODICS) {
    // Match by nom (more reliable than url which can change domain)
    const existing = await prisma.periodic.findFirst({
      where: { nom: p.nom },
      select: { id: true, rssUrl: true, url: true },
    });

    if (existing) {
      // Always update url and rssUrl to keep them in sync with the seed
      await prisma.periodic.update({
        where: { id: existing.id },
        data: {
          url: p.url,
          rssUrl: p.rssUrl ?? null,
          zona: p.zona,
          idioma: p.idioma,
          categoria: p.categoria,
        },
      });
      updated++;
      continue;
    }

    await prisma.periodic.create({
      data: {
        nom: p.nom,
        zona: p.zona,
        url: p.url,
        rssUrl: p.rssUrl ?? null,
        idioma: p.idioma,
        categoria: p.categoria,
        actiu: true,
        status: "PENDENT",
      },
    });
    created++;
  }

  console.log(`✓ ${created} periòdics creats, ${updated} actualitzats.`);
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
