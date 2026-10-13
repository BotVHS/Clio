"use strict";
/**
 * seed-atles.js — Catàlegs per defecte de l'Atles (estatuts d'Aliança Catalana + LOREG).
 *
 * Font: prisma/data/atles-defaults.json (tipus d'òrgan, tipus de càrrec, quadres mínims,
 * estats d'implantació, flux de candidatures, regles d'alerta, paràmetres i eleccions).
 *
 * Són CATÀLEGS EDITABLES ("personalitzables, no personalitzats"): aquest seed
 *  - només actua quan la versió del fitxer és superior a la desada a
 *    AtlesParametre["seed.versio"] (si l'usuari esborra o desactiva un element, no es
 *    torna a crear a la següent arrencada);
 *  - només INSEREIX els elements nous d'aquella versió (camp `des`, per defecte 1) i
 *    mai sobreescriu els existents (createMany + skipDuplicates per clau).
 *
 * Executa: node scripts/seed-atles.js
 */
const fs = require("fs");
const path = require("path");

const DEFAULTS_PATH = path.join(__dirname, "..", "prisma", "data", "atles-defaults.json");

function carregaDefaults() {
  return JSON.parse(fs.readFileSync(DEFAULTS_PATH, "utf8"));
}

/** Elements d'una llista que s'han d'inserir en passar de `versioActual` a la del fitxer. */
function nous(llista, versioActual) {
  return (llista || []).filter((x) => (x.des || 1) > versioActual).map((x) => {
    const { des: _des, ...resta } = x;
    return resta;
  });
}

/** Pla del seed (PUR, testejat a __tests__/atles-defaults.test.ts). */
function planificaSeedAtles(defaults, versioActual) {
  if (versioActual >= defaults.versio) return null;
  return {
    versio: defaults.versio,
    tipusOrgan: nous(defaults.tipusOrgan, versioActual).map((o) => ({ ...o, sistema: true })),
    tipusCarrec: nous(defaults.tipusCarrec, versioActual).map((c) => ({ ...c, sistema: true })),
    quadreMinim: nous(defaults.quadreMinim, versioActual),
    estatsImplantacio: nous(defaults.estatsImplantacio, versioActual).map((e) => ({ ...e, sistema: true })),
    estatsCandidatura: nous(defaults.estatsCandidatura, versioActual).map((e) => ({ ...e, sistema: true })),
    reglesAlerta: nous(defaults.reglesAlerta, versioActual).map((r) => ({ ...r, sistema: true })),
    parametres: nous(defaults.parametres, versioActual),
    eleccions: nous(defaults.eleccions, versioActual),
  };
}

async function main() {
  const { PrismaClient } = require("@prisma/client");
  const prisma = new PrismaClient();
  try {
    const defaults = carregaDefaults();
    const fila = await prisma.atlesParametre.findUnique({ where: { clau: "seed.versio" } });
    const actual = fila ? Number(fila.valor) || 0 : 0;
    const pla = planificaSeedAtles(defaults, actual);
    if (!pla) {
      console.log(`[seed-atles] Catàlegs al dia (versió ${actual}).`);
      return;
    }
    const r = {};
    r.tipusOrgan = (await prisma.atlesTipusOrgan.createMany({ data: pla.tipusOrgan, skipDuplicates: true })).count;
    r.tipusCarrec = (await prisma.atlesTipusCarrec.createMany({ data: pla.tipusCarrec, skipDuplicates: true })).count;
    const orgs = new Map((await prisma.atlesTipusOrgan.findMany({ select: { id: true, clau: true } })).map((x) => [x.clau, x.id]));
    const cars = new Map((await prisma.atlesTipusCarrec.findMany({ select: { id: true, clau: true } })).map((x) => [x.clau, x.id]));
    const quadre = pla.quadreMinim
      .filter((q) => orgs.has(q.tipusOrgan) && cars.has(q.tipusCarrec))
      .map((q) => ({
        tipusOrganId: orgs.get(q.tipusOrgan),
        tipusCarrecId: cars.get(q.tipusCarrec),
        obligatori: !!q.obligatori,
        minim: q.minim || 0,
        maxim: q.maxim == null ? null : q.maxim,
        ordre: q.ordre || 0,
      }));
    r.quadreMinim = (await prisma.atlesQuadreMinim.createMany({ data: quadre, skipDuplicates: true })).count;
    r.estatsImplantacio = (await prisma.atlesEstatImplantacio.createMany({ data: pla.estatsImplantacio, skipDuplicates: true })).count;
    r.estatsCandidatura = (await prisma.atlesEstatCandidatura.createMany({ data: pla.estatsCandidatura, skipDuplicates: true })).count;
    r.reglesAlerta = (await prisma.atlesReglaAlerta.createMany({ data: pla.reglesAlerta, skipDuplicates: true })).count;
    r.parametres = (await prisma.atlesParametre.createMany({ data: pla.parametres, skipDuplicates: true })).count;
    let eleccions = 0;
    for (const e of pla.eleccions) {
      const existent = await prisma.atlesEleccio.findFirst({ where: { nom: e.nom } });
      if (existent) continue;
      await prisma.atlesEleccio.create({ data: { tipus: e.tipus, nom: e.nom, data: new Date(`${e.data}T00:00:00Z`), activa: !!e.activa, notes: e.notes || null } });
      eleccions++;
    }
    r.eleccions = eleccions;
    await prisma.atlesParametre.upsert({
      where: { clau: "seed.versio" },
      update: { valor: pla.versio },
      create: { clau: "seed.versio", valor: pla.versio, descripcio: "Versió dels valors per defecte aplicada (scripts/seed-atles.js)" },
    });
    console.log(`[seed-atles] Versió ${actual} → ${pla.versio}: ${Object.entries(r).map(([k, v]) => `${k} ${v}`).join(", ")}`);
  } finally {
    await prisma.$disconnect();
  }
}

module.exports = { carregaDefaults, planificaSeedAtles };

if (require.main === module) {
  main().catch((e) => {
    console.error("[seed-atles] Error:", e);
    process.exit(1);
  });
}
