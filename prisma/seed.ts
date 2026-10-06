import { PrismaClient, Role, MilitantEstat, NivellActivitat, PotencialPolitic, RolJovent, TerritoriJovent } from "@prisma/client";
import { hash } from "bcryptjs";
import { MeiliSearch } from "meilisearch";

const prisma = new PrismaClient();

const meili = new MeiliSearch({
  host: process.env.MEILISEARCH_HOST || "http://localhost:7700",
  apiKey: process.env.MEILISEARCH_API_KEY || "dev-meilisearch-key",
});

async function main() {
  console.log("Seeding database...");

  // ── Users ──────────────────────────────────────────────────────────────────
  const adminHash = await hash("admin123", 12);
  const assessorHash = await hash("assessor123", 12);

  await prisma.user.upsert({
    where: { email: "admin@clio.cat" },
    update: {},
    create: {
      email: "admin@clio.cat",
      name: "Administrador",
      passwordHash: adminHash,
      role: Role.ADMIN,
    },
  });

  await prisma.user.upsert({
    where: { email: "assessor@clio.cat" },
    update: {},
    create: {
      email: "assessor@clio.cat",
      name: "Assessor",
      passwordHash: assessorHash,
      role: Role.ASSESSOR,
    },
  });

  // ── Comissions ─────────────────────────────────────────────────────────────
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
    { nom: "Presidència", color: "#B0001A" },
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

  // ── Meilisearch index settings ─────────────────────────────────────────────
  console.log("Configurant Meilisearch...");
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
    console.log("Meilisearch configurat correctament");
  } catch (error) {
    console.warn(
      "No s'ha pogut connectar a Meilisearch (és en marxa?):",
      error instanceof Error ? error.message : error
    );
  }

  // ── Jovent: responsable (assessor general = admin user) ───────────────────
  const adminUser = await prisma.user.findUnique({ where: { email: "admin@clio.cat" } });
  if (adminUser) {
    await prisma.joventResponsable.upsert({
      where: { userId: adminUser.id },
      update: {},
      create: { userId: adminUser.id, rol: RolJovent.ASSESSOR_GENERAL, actiu: true },
    });
  }

  // ── Jovent: militants (deterministic mock) ─────────────────────────────────
  // Simple LCG PRNG seeded at 42 for determinism
  let rng = 42;
  const next = () => { rng = (rng * 1664525 + 1013904223) & 0xffffffff; return (rng >>> 0) / 0x100000000; };
  const pick = <T,>(arr: T[]): T => arr[Math.floor(next() * arr.length)];

  const NOMS = ["Pau", "Laia", "Marc", "Júlia", "Nil", "Clàudia", "Arnau", "Marta", "Ferran", "Aina",
                "Oriol", "Neus", "Biel", "Ariadna", "Jan", "Mireia", "Guillem", "Núria", "Aleix", "Carla"];
  const COGNOMS = ["Garcia", "Martínez", "López", "Sànchez", "Puig", "Mas", "Vila", "Font", "Soler", "Roca",
                   "Ferrer", "Bosch", "Vidal", "Serra", "Domènech", "Esteve", "Prat", "Sala", "Palau", "Coma"];

  const DATA: Array<{ territori: TerritoriJovent; comarca: string; municipi: string }> = [
    { territori: TerritoriJovent.BCN,       comarca: "Barcelonès",    municipi: "Barcelona"    },
    { territori: TerritoriJovent.BCN,       comarca: "Barcelonès",    municipi: "Badalona"     },
    { territori: TerritoriJovent.BCN,       comarca: "Maresme",       municipi: "Mataró"       },
    { territori: TerritoriJovent.BCN,       comarca: "Vallès Occ.",   municipi: "Sabadell"     },
    { territori: TerritoriJovent.BCN,       comarca: "Baix Llobregat",municipi: "Cornellà"     },
    { territori: TerritoriJovent.CENTRAL,   comarca: "Bages",         municipi: "Manresa"      },
    { territori: TerritoriJovent.CENTRAL,   comarca: "Osona",         municipi: "Vic"          },
    { territori: TerritoriJovent.GIRONA,    comarca: "Gironès",       municipi: "Girona"       },
    { territori: TerritoriJovent.GIRONA,    comarca: "Selva",         municipi: "Blanes"       },
    { territori: TerritoriJovent.TARRAGONA, comarca: "Tarragonès",    municipi: "Tarragona"    },
    { territori: TerritoriJovent.TARRAGONA, comarca: "Baix Camp",     municipi: "Reus"         },
    { territori: TerritoriJovent.EBRE,      comarca: "Baix Ebre",     municipi: "Tortosa"      },
    { territori: TerritoriJovent.PONENT,    comarca: "Segrià",        municipi: "Lleida"       },
    { territori: TerritoriJovent.PONENT,    comarca: "Noguera",       municipi: "Balaguer"     },
    { territori: TerritoriJovent.PIRINEU,   comarca: "Alt Urgell",    municipi: "la Seu d'Urgell" },
  ];

  const ESTATS: MilitantEstat[]       = [MilitantEstat.ACTIU, MilitantEstat.ACTIU, MilitantEstat.ACTIU, MilitantEstat.BAIXA, MilitantEstat.SUSPES];
  const ACTIVITATS: NivellActivitat[] = [NivellActivitat.MOLT_ACTIU, NivellActivitat.ACTIU, NivellActivitat.ACTIU, NivellActivitat.POC_ACTIU, NivellActivitat.INACTIU];
  const POTENCIALS: PotencialPolitic[] = [PotencialPolitic.ALT, PotencialPolitic.MIG, PotencialPolitic.MIG, PotencialPolitic.BAIX, PotencialPolitic.NO_VALORAT];

  const existingCount = await prisma.militantJove.count();
  if (existingCount === 0) {
    for (let i = 0; i < 120; i++) {
      const loc = pick(DATA);
      const nom = `${pick(NOMS)} ${pick(COGNOMS)} ${pick(COGNOMS)}`;
      const anyNaix = 1998 + Math.floor(next() * 14); // 18–31 anys
      const mesNaix = Math.floor(next() * 12);
      const diaNaix = 1 + Math.floor(next() * 28);
      const anyAlta = 2021 + Math.floor(next() * 5);
      const mesAlta = Math.floor(next() * 12);
      const diaAlta = 1 + Math.floor(next() * 28);
      await prisma.militantJove.create({
        data: {
          nom,
          dataNaix:  new Date(anyNaix, mesNaix, diaNaix),
          municipi:  loc.municipi,
          comarca:   loc.comarca,
          territori: loc.territori,
          dataAlta:  new Date(anyAlta, mesAlta, diaAlta),
          estat:     pick(ESTATS),
          activitat: pick(ACTIVITATS),
          potencial: pick(POTENCIALS),
          etiquetes: [],
          creatPer:  "seed",
        },
      });
    }
    console.log("  - 120 militants joves (mock)");
  } else {
    console.log(`  - Militants joves ja existeixen (${existingCount}), seed omès`);
  }

  // Categoria MASTER (vegeu lib/roles.ts): idempotent, si el compte no existeix no fa res.
  // Mateixa regla que la migració 20261021100100_master_bootstrap + MASTER_EMAILS opcional.
  const masterEmails = Array.from(new Set(["xlbert@proton.me", ...(process.env.MASTER_EMAILS ?? "").split(/[,;\s]+/)]))
    .map((e) => e.trim().toLowerCase())
    .filter((e) => e.includes("@"));
  const masters = await prisma.user.updateMany({
    where: { OR: masterEmails.map((email) => ({ email: { equals: email, mode: "insensitive" as const } })), role: { not: Role.MASTER } },
    data: { role: Role.MASTER, mcpOnly: false, municipiOnly: false },
  });
  if (masters.count) console.log(`  - ${masters.count} compte(s) promogut(s) a MASTER`);

  console.log("Seed completat!");
  console.log(`  - 2 usuaris (admin + assessor)`);
  console.log(`  - ${comissions.length} comissions`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
