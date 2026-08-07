/**
 * seed-diputacions.ts
 * Popula la DB amb les 4 diputacions catalanes (files fixes).
 * Executa: npx tsx scripts/seed-diputacions.ts
 */

import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const DIPUTACIONS = [
  {
    slug: "barcelona",
    nom: "Diputació de Barcelona",
    // Codi d'ens AOC (dataset compartit de pressupostos/dades obertes), NO el DIR3
    codiEns: "8000840003",
    poblacio: 5714730,
    colorPrimari: "#B0001A",
    urlTransparencia: "https://transparencia.diba.cat",
    urlDadesObertes: "https://dadesobertes.diba.cat",
    urlPscp: "https://transparencia.diba.cat/ca/perfil-de-contractant",
  },
  {
    slug: "girona",
    nom: "Diputació de Girona",
    codiEns: "8001760009",
    poblacio: 775999,
    colorPrimari: "#0F4C81",
    urlTransparencia: "https://seu-e.cat/ca/web/ddgi/govern-obert-i-transparencia",
    urlDadesObertes: "https://seu-e.cat/ca/web/ddgi/dades-obertes",
    urlPscp: "https://seu-e.cat/ca/web/ddgi/govern-obert-i-transparencia/informacio-institucional-i-organitzativa/contractes-convenis-i-subvencions/licitacions-en-tramit-perfil-de-contractant",
  },
  {
    slug: "lleida",
    nom: "Diputació de Lleida",
    codiEns: "8002550006",
    poblacio: 434506,
    colorPrimari: "#15803D",
    urlTransparencia: "https://seu-e.cat/es/web/diputaciolleida/govern-obert-i-transparencia",
    urlDadesObertes: "https://seu-e.cat/ca/web/diputaciolleida/dades-obertes",
    urlPscp: "https://seu-e.cat/es/web/diputaciolleida/govern-obert-i-transparencia",
  },
  {
    slug: "tarragona",
    nom: "Diputació de Tarragona",
    codiEns: "8004330008",
    poblacio: 823357,
    colorPrimari: "#B45309",
    urlTransparencia: "https://seu-e.cat/ca/web/dipta/govern-obert-i-transparencia",
    urlDadesObertes: "https://seu-e.cat/ca/web/dipta/dades-obertes",
    urlPscp: "https://contractaciopublica.cat/ca/perfils-contractant/detall/DIPTA",
  },
];

async function main() {
  console.log("Seeding diputacions...");
  for (const d of DIPUTACIONS) {
    await prisma.diputacio.upsert({
      where: { slug: d.slug },
      update: {
        nom: d.nom,
        codiEns: d.codiEns,
        poblacio: d.poblacio,
        colorPrimari: d.colorPrimari,
        urlTransparencia: d.urlTransparencia,
        urlDadesObertes: d.urlDadesObertes,
        urlPscp: d.urlPscp,
      },
      create: d,
    });
    console.log(`  - ${d.nom}`);
  }
  console.log("Seed de diputacions completat!");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
