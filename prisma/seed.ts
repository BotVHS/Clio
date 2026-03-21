import { PrismaClient, Role } from "@prisma/client";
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
