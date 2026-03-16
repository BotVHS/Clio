import {
  PrismaClient,
  TipusPunt,
  TipusIntervencio,
  TipusSessio,
  Votacio,
  Role,
  Tonalitat,
} from "@prisma/client";
import { hash } from "bcryptjs";
import { MeiliSearch } from "meilisearch";

const prisma = new PrismaClient();

const meili = new MeiliSearch({
  host: process.env.MEILISEARCH_HOST || "http://localhost:7700",
  apiKey: process.env.MEILISEARCH_API_KEY || "dev-meilisearch-key",
});

async function main() {
  console.log("Seeding database...");

  // Users
  const adminHash = await hash("admin123", 12);
  const assessorHash = await hash("assessor123", 12);

  const admin = await prisma.user.upsert({
    where: { email: "admin@clio.cat" },
    update: {},
    create: {
      email: "admin@clio.cat",
      name: "Anna Puig",
      passwordHash: adminHash,
      role: Role.ADMIN,
    },
  });

  const assessor = await prisma.user.upsert({
    where: { email: "assessor@clio.cat" },
    update: {},
    create: {
      email: "assessor@clio.cat",
      name: "Marc Serra",
      passwordHash: assessorHash,
      role: Role.ASSESSOR,
    },
  });

  // Comissions
  const comissioData = [
    { nom: "Afers Institucionals", color: "#2563EB" },
    { nom: "Economia i Hisenda", color: "#D97706" },
    { nom: "Educació", color: "#16A34A" },
    { nom: "Medi Ambient i Sostenibilitat", color: "#059669" },
    { nom: "Salut", color: "#DC2626" },
    { nom: "Cultura i Llengua", color: "#7C3AED" },
    { nom: "Justícia i Drets Humans", color: "#0891B2" },
    { nom: "Habitatge i Territori", color: "#EA580C" },
    { nom: "Treball, Afers Socials i Famílies", color: "#BE185D" },
    { nom: "Empresa i Coneixement", color: "#1D4ED8" },
    { nom: "Acció Climàtica, Alimentació i Agenda Rural", color: "#15803D" },
    { nom: "Igualtat i Feminisme", color: "#9333EA" },
    { nom: "Mobilitat i Infraestructures", color: "#B45309" },
    { nom: "Interior", color: "#374151" },
    { nom: "Presidència", color: "#1E3A5F" },
  ];

  const comissions = await Promise.all(
    comissioData.map(({ nom, color }) =>
      prisma.comissio.upsert({
        where: { nom },
        update: {},
        create: { nom, color },
      })
    )
  );

  const afersInstitucionals = comissions[0];
  const economia = comissions[1];
  const educacio = comissions[2];
  const mediAmbient = comissions[3];

  const now = new Date();

  // --- PLE (exemple de ple ordinari) ---
  const ple = await prisma.sessio.create({
    data: {
      comissioId: afersInstitucionals.id,
      tipusSessio: TipusSessio.PLE,
      numero: "41",
      data: new Date(now.getFullYear(), now.getMonth() - 1, 12),
      hora: "10:00",
      descripcio: "Ple ordinari del Parlament",
    },
  });

  // Bloc de preguntes al President
  const puntPreguntesPresident = await prisma.puntOrdre.create({
    data: {
      sessioId: ple.id,
      tipusPunt: TipusPunt.PREGUNTA_PRESIDENT,
      tema: "Preguntes al President",
      ordre: 1,
    },
  });

  await prisma.intervencio.createMany({
    data: [
      {
        sessioId: ple.id,
        puntOrdreId: puntPreguntesPresident.id,
        comissioId: afersInstitucionals.id,
        autorId: assessor.id,
        politic: "Mònica Sales de la Cruz",
        grup: "Junts",
        tramit: "317-00232/15",
        tipusSessio: TipusSessio.PLE,
        tipusIntervencio: TipusIntervencio.PREGUNTA_PRESIDENT,
        ordre: 1,
        textComplet:
          "President, mentre vostè i els seus socis es barallen pels pressupostos, aboquen el país a la inestabilitat. Quin missatge envia el Govern als mercats i als inversors davant la incapacitat de presentar uns comptes clars?",
        textResum:
          "Crítica a la manca de pressupostos i gestió del Govern davant la crisi internacional",
        paginesPDF: "6-8",
        temesPrincipals: ["pressupostos", "estabilitat", "governança"],
        tonalitat: Tonalitat.CRITICA,
        tags: ["pressupostos", "govern"],
        valoracio: 4,
        data: new Date(now.getFullYear(), now.getMonth() - 1, 12),
      },
      {
        sessioId: ple.id,
        puntOrdreId: puntPreguntesPresident.id,
        comissioId: afersInstitucionals.id,
        autorId: assessor.id,
        politic: "Sílvia Orriols Serra",
        grup: "Grup Mixt",
        tramit: "317-00225/15",
        tipusSessio: TipusSessio.PLE,
        tipusIntervencio: TipusIntervencio.PREGUNTA_PRESIDENT,
        ordre: 7,
        textComplet:
          "Dos-cents mil, és la xifra aproximada d'immigrants irregulars que s'han establert il·legalment damunt Catalunya. Quines mesures concretes té previst el Govern per garantir la seguretat de la ciutadania?",
        textResum:
          "Qüestiona els plans del Govern en matèria d'immigració irregular i seguretat",
        paginesPDF: "23-25",
        temesPrincipals: ["immigració", "seguretat", "irregularitat"],
        tonalitat: Tonalitat.CRITICA,
        tags: ["immigració", "seguretat"],
        valoracio: 3,
        data: new Date(now.getFullYear(), now.getMonth() - 1, 12),
      },
    ],
  });

  // Bloc de preguntes al Govern
  const puntPreguntesGovern = await prisma.puntOrdre.create({
    data: {
      sessioId: ple.id,
      tipusPunt: TipusPunt.PREGUNTA_GOVERN,
      tema: "Preguntes al Govern",
      ordre: 2,
    },
  });

  await prisma.intervencio.createMany({
    data: [
      {
        sessioId: ple.id,
        puntOrdreId: puntPreguntesGovern.id,
        comissioId: afersInstitucionals.id,
        autorId: assessor.id,
        politic: "Gisela Navarro Fuster",
        grup: "Socialistes",
        tramit: "310-00372/15",
        tipusSessio: TipusSessio.PLE,
        tipusIntervencio: TipusIntervencio.PREGUNTA_GOVERN,
        ordre: 1,
        conseilerRespon: "Albert Dalmau Miranda",
        textPregunta:
          "Conseller Dalmau, vostè que es troba fent avui les tasques de conseller d'Educació, com valora l'estat actual del sistema d'avaluació de l'alumnat?",
        textResposta:
          "La veritat és que avui em fa especial il·lusió que puguem comparèixer en aquesta cambra per parlar dels avenços en el sistema d'avaluació educativa.",
        paginesPDF: "27-29",
        temesPrincipals: ["educació", "avaluació", "alumnat"],
        tonalitat: Tonalitat.INFORMATIVA,
        tags: ["educació", "avaluació"],
        valoracio: 3,
        data: new Date(now.getFullYear(), now.getMonth() - 1, 12),
      },
    ],
  });

  // Bloc de debat d'una proposició de llei
  const puntDebatLlei = await prisma.puntOrdre.create({
    data: {
      sessioId: ple.id,
      tipusPunt: TipusPunt.DEBAT_PROPOSICIO_LLEI,
      tramit: "202-00061/15",
      tema: "Proposició de llei de transport de vehicles de fins a 9 places",
      ordre: 3,
    },
  });

  await prisma.intervencio.createMany({
    data: [
      {
        sessioId: ple.id,
        puntOrdreId: puntDebatLlei.id,
        comissioId: afersInstitucionals.id,
        autorId: assessor.id,
        politic: "José Ignacio Aparicio Ciria",
        grup: "Socialistes",
        tipusSessio: TipusSessio.PLE,
        tipusIntervencio: TipusIntervencio.DEFENSA_PROPOSICIO,
        ordre: 1,
        textComplet:
          "Gràcies, president. Consellera, representants del sector que ens acompanyeu avui en aquesta cambra. Presentem aquesta proposició per modernitzar la regulació del transport de viatgers.",
        textResum: "Defensa la necessitat de modernitzar la regulació del VTC",
        paginesPDF: "65-67",
        temesPrincipals: ["transport", "VTC", "regulació"],
        tonalitat: Tonalitat.PROPOSITIVA,
        tags: ["transport", "VTC"],
        valoracio: 4,
        votacio: Votacio.APROVAT,
        data: new Date(now.getFullYear(), now.getMonth() - 1, 12),
      },
      {
        sessioId: ple.id,
        puntOrdreId: puntDebatLlei.id,
        comissioId: afersInstitucionals.id,
        autorId: assessor.id,
        politic: "Montse Ortiz i Martí",
        grup: "Junts",
        tipusSessio: TipusSessio.PLE,
        tipusIntervencio: TipusIntervencio.DEFENSA_CRITICA,
        ordre: 2,
        textComplet:
          "Gràcies, president. Bon dia, conselleres, diputats, diputades, públic assistent. El nostre grup no pot donar suport a aquesta proposició en els termes actuals per les raons que tot seguit explicitarem.",
        textResum:
          "Critica aspectes de la proposició relatius a la competència amb el taxi",
        paginesPDF: "68-70",
        temesPrincipals: ["transport", "taxi", "competència"],
        tonalitat: Tonalitat.CRITICA,
        tags: ["transport", "taxi"],
        valoracio: 3,
        data: new Date(now.getFullYear(), now.getMonth() - 1, 12),
      },
      {
        sessioId: ple.id,
        puntOrdreId: puntDebatLlei.id,
        comissioId: afersInstitucionals.id,
        autorId: assessor.id,
        politic: "Sílvia Orriols Serra",
        grup: "Grup Mixt",
        tipusSessio: TipusSessio.PLE,
        tipusIntervencio: TipusIntervencio.POSICIONAMENT,
        ordre: 3,
        textComplet:
          "La mobilitat a Catalunya penja d'un fil. I no parlem només del sistema ferroviari, sinó de tot el model de transport que no s'ha actualitzat en dècades.",
        textResum: "Posicionament crític sobre el model de mobilitat general",
        paginesPDF: "85-88",
        temesPrincipals: ["mobilitat", "transport públic", "infraestructures"],
        tonalitat: Tonalitat.CRITICA,
        tags: ["mobilitat", "transport"],
        valoracio: 3,
        data: new Date(now.getFullYear(), now.getMonth() - 1, 12),
      },
    ],
  });

  // --- COMISSIÓ (exemple de compareixença) ---
  const comissio = await prisma.sessio.create({
    data: {
      comissioId: afersInstitucionals.id,
      tipusSessio: TipusSessio.COMISSIO,
      numero: "21",
      data: new Date(now.getFullYear(), now.getMonth(), 5),
      hora: "09:30",
      descripcio: "Compareixences sobre la convocatòria 824",
    },
  });

  const puntCompareixenca = await prisma.puntOrdre.create({
    data: {
      sessioId: comissio.id,
      tipusPunt: TipusPunt.COMPAREIXENCA,
      tramit: "357-00664/15",
      tema: "Compareixences sobre la convocatòria 824 de la funció pública",
      ordre: 1,
    },
  });

  // Compareixent 1
  const compareixenca1 = await prisma.intervencio.create({
    data: {
      sessioId: comissio.id,
      puntOrdreId: puntCompareixenca.id,
      comissioId: afersInstitucionals.id,
      autorId: assessor.id,
      politic: "Joan Albert Fabra Barrios",
      tipusSessio: TipusSessio.COMISSIO,
      tipusIntervencio: TipusIntervencio.COMPAREIXENCA_EXPOSICIO,
      compareixent: "Joan Albert Fabra Barrios",
      entitat: "Plataforma Afectats Convocatòria 824",
      tramit: "357-00664/15",
      ordre: 1,
      textExposicio:
        "Presidenta, primer de tot, un punt d'ordre que hem comentat. Representem les mil dues-centes persones afectades per les irregularitats en la convocatòria 824 de funcionaris de l'Administració de la Generalitat.",
      textResum:
        "Exposa la cronologia dels problemes de la convocatòria 824 i proposa millores",
      paginesPDF: "5-14",
      temesPrincipals: ["funció pública", "oposicions", "convocatòria 824"],
      tonalitat: Tonalitat.CRITICA,
      tags: ["funció pública", "oposicions"],
      valoracio: 5,
      data: new Date(now.getFullYear(), now.getMonth(), 5),
    },
  });

  // Compareixent 2
  await prisma.intervencio.create({
    data: {
      sessioId: comissio.id,
      puntOrdreId: puntCompareixenca.id,
      comissioId: afersInstitucionals.id,
      autorId: assessor.id,
      politic: "Sara Villarejo Torres",
      tipusSessio: TipusSessio.COMISSIO,
      tipusIntervencio: TipusIntervencio.COMPAREIXENCA_EXPOSICIO,
      compareixent: "Sara Villarejo Torres",
      entitat: "CSIF Catalunya",
      tramit: "357-00667/15",
      ordre: 2,
      textExposicio:
        "Hola, bon dia a tots els grups parlamentaris. Sóc Sara Villarejo, responsable de la secció sindical del CSIF a Catalunya. Denunciem els problemes de temporalitat i maltractament al personal de l'Administració.",
      textResum:
        "Denúncia els problemes de temporalitat i maltractament al personal de l'Administració",
      paginesPDF: "14-19",
      temesPrincipals: ["temporalitat", "funcionaris", "sindicat"],
      tonalitat: Tonalitat.CRITICA,
      tags: ["funció pública", "temporalitat", "CSIF"],
      valoracio: 4,
      data: new Date(now.getFullYear(), now.getMonth(), 5),
    },
  });

  // Diputats preguntant al compareixent
  await prisma.intervencio.createMany({
    data: [
      {
        sessioId: comissio.id,
        puntOrdreId: puntCompareixenca.id,
        comissioId: afersInstitucionals.id,
        autorId: assessor.id,
        politic: "Agustí Colomines i Companys",
        grup: "Junts",
        tipusSessio: TipusSessio.COMISSIO,
        tipusIntervencio: TipusIntervencio.DIPUTAT_PREGUNTA,
        ordre: 3,
        textPregunta:
          "Molt bé, bon dia. La meva pregunta concreta en aquests moments és si les mil dues-centes persones afectades disposen de recursos legals vigents o si el termini per reclamar ja ha caducat.",
        textRespostaCompareixent:
          "Sí, doncs les mil dues-centes persones que estaven en les llistes d'espera encara estan en termini per presentar recurs contenciós administratiu fins al pròxim mes.",
        paginesPDF: "19-22",
        temesPrincipals: ["recursos legals", "terminis", "contenciós"],
        tonalitat: Tonalitat.INFORMATIVA,
        tags: ["recursos", "dret administratiu"],
        valoracio: 3,
        data: new Date(now.getFullYear(), now.getMonth(), 5),
      },
      {
        sessioId: comissio.id,
        puntOrdreId: puntCompareixenca.id,
        comissioId: afersInstitucionals.id,
        autorId: assessor.id,
        politic: "Jordi Albert i Caballero",
        grup: "Esquerra Republicana",
        tipusSessio: TipusSessio.COMISSIO,
        tipusIntervencio: TipusIntervencio.DIPUTAT_PREGUNTA,
        ordre: 4,
        textPregunta:
          "Bé, gràcies, presidenta. Respecte a la qüestió del quinze per cent de places reservades, el sindicat té dades de quantes han estat cobertes efectivament?",
        textRespostaCompareixent:
          "No. De fet, a l'anterior mesa sectorial ens van dir que no podien facilitar aquesta informació desagregada.",
        paginesPDF: "22-23",
        temesPrincipals: ["places reservades", "transparència", "sindicat"],
        tonalitat: Tonalitat.CRITICA,
        tags: ["funció pública", "transparència"],
        valoracio: 3,
        data: new Date(now.getFullYear(), now.getMonth(), 5),
      },
    ],
  });

  // Sessions addicionals per altres comissions
  const sessioEconomia = await prisma.sessio.create({
    data: {
      comissioId: economia.id,
      tipusSessio: TipusSessio.COMISSIO,
      numero: "15",
      data: new Date(now.getFullYear(), now.getMonth(), 20),
      hora: "10:30",
      descripcio: "Pressupostos sectorials 2026",
    },
  });

  const puntPressupostos = await prisma.puntOrdre.create({
    data: {
      sessioId: sessioEconomia.id,
      tipusPunt: TipusPunt.DEBAT_GENERAL,
      tema: "Debat sobre els pressupostos sectorials d'Economia per a 2026",
      ordre: 1,
    },
  });

  await prisma.intervencio.create({
    data: {
      sessioId: sessioEconomia.id,
      puntOrdreId: puntPressupostos.id,
      comissioId: economia.id,
      autorId: assessor.id,
      politic: "Pere Aragonès",
      grup: "Esquerra Republicana",
      tipusSessio: TipusSessio.COMISSIO,
      tipusIntervencio: TipusIntervencio.POSICIONAMENT,
      ordre: 1,
      textComplet:
        "Les dades macroeconòmiques de Catalunya mostren una resiliència notable davant les turbulències internacionals. No obstant, les PIMES i els autònoms necessiten mesures urgents de suport.",
      textResum:
        "Posicionament sobre la necessitat de suport a les PIMES en el marc pressupostari 2026",
      temesPrincipals: ["pressupostos", "PIMES", "macroeconomia"],
      tonalitat: Tonalitat.PROPOSITIVA,
      tags: ["pressupostos", "PIMES", "economia"],
      valoracio: 4,
      data: new Date(now.getFullYear(), now.getMonth(), 20),
    },
  });

  // Sync with Meilisearch
  console.log("Syncing with Meilisearch...");
  try {
    const index = meili.index("intervencions");

    await index.updateSettings({
      searchableAttributes: [
        "politic",
        "grup",
        "tramit",
        "textComplet",
        "textPregunta",
        "textResposta",
        "textExposicio",
        "resum",
        "temesPrincipals",
        "tags",
        "compareixent",
        "entitat",
      ],
      filterableAttributes: [
        "comissio",
        "tipusIntervencio",
        "tipusSessio",
        "votacio",
        "tonalitat",
        "valoracio",
        "grup",
      ],
      sortableAttributes: ["data", "valoracio", "ordre"],
      rankingRules: [
        "words",
        "typo",
        "proximity",
        "attribute",
        "sort",
        "exactness",
      ],
      typoTolerance: {
        enabled: true,
        minWordSizeForTypos: { oneTypo: 4, twoTypos: 8 },
      },
    });

    const intervencions = await prisma.intervencio.findMany({
      include: { comissio: true },
    });

    const documents = intervencions.map((i) => ({
      id: i.id,
      politic: i.politic,
      grup: i.grup || "",
      tramit: i.tramit || "",
      textComplet: i.textComplet || "",
      textPregunta: i.textPregunta || "",
      textResposta: i.textResposta || "",
      textExposicio: i.textExposicio || "",
      resum: i.resum || "",
      temesPrincipals: i.temesPrincipals,
      tags: i.tags,
      compareixent: i.compareixent || "",
      entitat: i.entitat || "",
      comissio: i.comissio.nom,
      tipusIntervencio: i.tipusIntervencio,
      tipusSessio: i.tipusSessio || null,
      votacio: i.votacio || "",
      tonalitat: i.tonalitat || null,
      valoracio: i.valoracio || 0,
      data: Math.floor(i.data.getTime() / 1000),
      ordre: i.ordre || 0,
    }));

    await index.addDocuments(documents);
    console.log(`Indexed ${documents.length} intervencions in Meilisearch`);
  } catch (error) {
    console.warn(
      "Could not sync with Meilisearch (is it running?):",
      error instanceof Error ? error.message : error
    );
  }

  const totalIntervencions = await prisma.intervencio.count();
  const totalSessions = await prisma.sessio.count();

  console.log("Seed completed!");
  console.log(`  - 2 users`);
  console.log(`  - ${comissions.length} comissions`);
  console.log(`  - ${totalSessions} sessions (plens + comissions)`);
  console.log(`  - ${totalIntervencions} intervencions`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
