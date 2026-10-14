"use strict";
/**
 * seed-territori.js — Territori oficial de Catalunya a la BD (Atles + Jovent).
 *
 * Substitueix scripts/seed-comarques.js a docker-entrypoint.sh: el seed antic tenia
 * errors greus (només 816 de 962 entrades correctes, 120 municipis absents, comarques
 * errònies…) i, com que s'executava a cada arrencada, les tornava a crear.
 *
 * Font: prisma/data/territori-catalunya.json (scripts/atles/build-atles.mjs).
 * Idempotent i conservador, per no trencar el Jovent (MilitantJove guarda la comarca i
 * el municipi com a TEXT i la vista de territori els compara amb Comarca.nom/Municipi.nom):
 *
 *  1. Comarques (43): es casen per codi o per nom normalitzat ("La Selva" = "Selva").
 *     Les existents conserven el NOM i el TERRITORI (abast del Jovent); s'hi afegeix codi,
 *     vegueria, capital i oficial = true. Les noves es creen amb el nom oficial i el
 *     territori del Jovent per defecte (vegueria → territori; Penedès → BCN, Aran → PIRINEU,
 *     amb les excepcions històriques de lib/atles-ambits.ts).
 *  2. Municipis (947): es casen per INE o per nom normalitzat (preferint la comarca correcta).
 *     Les files existents conserven el NOM (text que fan servir els militants) i es mouen a
 *     la comarca correcta; s'hi posa INE, Idescat, població, superfície i oficial = true.
 *     Els absents es creen amb el nom oficial.
 *  3. Files sobrants (duplicats, nuclis, noms antics): si es poden resoldre a un municipi
 *     oficial i NO estan referenciades (DriveEnllac MUNICIPI o militants amb aquell text
 *     exacte), el seu nom passa a MunicipiSinonim del municipi oficial (i s'hi traslladen
 *     els seus sinònims) i s'esborren. Si no, es conserven amb oficial = false.
 *  4. Àmbits de l'Atles (AtlesAmbit, 1.084): es creen o s'actualitzen; mai s'esborren
 *     (els oficials que desapareguin es desactiven).
 *  5. Backfill de MilitantJove.municipiIne i EspaiMunicipal.municipiIne quan la
 *     resolució del nom és segura (lib/atles-noms.ts); la resta, a la conciliació manual.
 *
 * Executa: node scripts/seed-territori.js  [--sec] (--sec = només informe, sense escriure)
 */
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const REF_PATH = path.join(ROOT, "prisma", "data", "territori-catalunya.json");
const SIN_PATH = path.join(ROOT, "prisma", "data", "atles-sinonims.json");

// ─── Normalització (idèntica a lib/atles-noms.ts; ho comprova el test) ──────
const ARTICLES = "el|la|els|les|l'|es|lo|sa|ses";
function normalitza(nom) {
  let s = String(nom == null ? "" : nom).trim().replace(/[’`´ʼ]/g, "'").replace(/\s+/g, " ");
  const post = s.match(new RegExp(`^(.*?)\\s*\\((${ARTICLES})\\)$`, "i"));
  if (post) s = `${post[2]}${post[2].endsWith("'") ? "" : " "}${post[1].trim()}`;
  else {
    const inv = s.match(/^(.*?)\s*\(([^()]+)\)$/);
    if (inv && /\b(de|d'|del|dels)$/i.test(inv[2].trim())) {
      const pre = inv[2].trim();
      s = `${pre}${pre.endsWith("'") ? "" : " "}${inv[1].trim()}`;
    }
  }
  s = s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  s = s.replace(/·/g, ".").replace(/l\.l/g, "ll");
  s = s.replace(/^(el|la|els|les|es|lo|sa|ses)\s+/, "").replace(/^l'/, "");
  return s.replace(/[,]/g, " ").replace(/[-\s]+/g, " ").trim();
}

/** Comarques: el nom de la comarca també es pot escriure amb article ("La Selva"). */
const ALIES_COMARCA = { aran: "39", "val d'aran": "39", "vall d'aran": "39" };

// Territori del Jovent per defecte (lib/atles-ambits.ts)
const TERRITORI_JOVENT_PER_VEGUERIA = { "00": "PIRINEU", "01": "BCN", "02": "GIRONA", "03": "PONENT", "04": "TARRAGONA", "05": "EBRE", "06": "PIRINEU", "07": "CENTRAL", "08": "BCN" };
const TERRITORI_JOVENT_EXCEPCIONS = { "04": "PONENT", "06": "CENTRAL", "12": "TARRAGONA", "15": "GIRONA" };
const TERRITORIS_JOVENT = ["BCN", "CENTRAL", "GIRONA", "TARRAGONA", "EBRE", "PONENT", "PIRINEU"];
function territoriJoventDeComarca(comarcaCodi, vegueriaCodi, perVegueria) {
  const mapa = perVegueria || TERRITORI_JOVENT_PER_VEGUERIA;
  const t = TERRITORI_JOVENT_EXCEPCIONS[comarcaCodi] || mapa[vegueriaCodi] || TERRITORI_JOVENT_PER_VEGUERIA[vegueriaCodi];
  return TERRITORIS_JOVENT.includes(t) ? t : "BCN";
}

function carregaReferencia() {
  return JSON.parse(fs.readFileSync(REF_PATH, "utf8"));
}
function carregaSinonims() {
  return JSON.parse(fs.readFileSync(SIN_PATH, "utf8")).sinonims;
}

function vegueriaPrincipal(ref, comarcaCodi) {
  const c = ref.comarques.find((x) => x.codi === comarcaCodi);
  if (!c) return null;
  if (c.vegueries.length === 1) return c.vegueries[0];
  const pes = new Map();
  for (const m of ref.municipis) if (m.comarca === comarcaCodi) pes.set(m.vegueria, (pes.get(m.vegueria) || 0) + (m.pob || 0));
  const ord = [...pes].sort((a, b) => b[1] - a[1]);
  return ord.length ? ord[0][0] : c.vegueries[0];
}

/** Any de la població (de la font: "… (anualitat 2025)"). */
function anyPoblacio(ref) {
  const m = String((ref.fonts && ref.fonts.poblacio) || "").match(/(\d{4})/);
  return m ? Number(m[1]) : null;
}

/** Àmbits oficials (mateixa llista que lib/atles-territori.ts → ambitsOficials()). */
function ambitsOficials(ref) {
  const out = [];
  const suma = (f) => ref.municipis.filter(f).reduce((s, m) => s + (m.pob || 0), 0);
  out.push({ id: "CAT", tipus: "CATALUNYA", codi: "CAT", nom: "Catalunya", parentId: null, municipiIne: null, comarcaCodi: null, vegueriaCodi: null, poblacio: suma(() => true), ordre: 0 });
  for (const v of ref.vegueries) {
    out.push({ id: `V${v.codi}`, tipus: "VEGUERIA", codi: v.codi, nom: v.nom, parentId: "CAT", municipiIne: null, comarcaCodi: null, vegueriaCodi: v.codi, poblacio: suma((m) => m.vegueria === v.codi), ordre: Number(v.codi) });
  }
  for (const d of ref.demarcacions) {
    const vp = d.codi === "BCN" ? "01" : vegueriaPrincipal(ref, d.comarcaOficial) || "01";
    out.push({ id: `D${d.codi}`, tipus: "DEMARCACIO", codi: d.codi, nom: d.nom, parentId: `V${vp}`, municipiIne: null, comarcaCodi: d.comarcaOficial, vegueriaCodi: vp, poblacio: suma((m) => m.demarcacio === d.codi), ordre: d.codi === "BCN" ? 0 : Number(d.codi) });
  }
  for (const m of ref.municipis) {
    out.push({ id: `M${m.ine}`, tipus: "MUNICIPI", codi: m.ine, nom: m.nom, parentId: `D${m.demarcacio}`, municipiIne: m.ine, comarcaCodi: m.comarca, vegueriaCodi: m.vegueria, poblacio: m.pob == null ? null : m.pob, ordre: 0 });
  }
  const bcn = ref.barcelona;
  if (bcn) {
    for (const d of bcn.districtes) {
      out.push({ id: `M${bcn.municipi}-D${d.codi}`, tipus: "DISTRICTE", codi: d.codi, nom: d.nom, parentId: `M${bcn.municipi}`, municipiIne: bcn.municipi, comarcaCodi: "13", vegueriaCodi: "01", poblacio: null, ordre: Number(d.codi) });
    }
    for (const b of bcn.barris) {
      out.push({ id: `M${bcn.municipi}-B${b.codi}`, tipus: "BARRI", codi: b.codi, nom: b.nom, parentId: `M${bcn.municipi}-D${b.districte}`, municipiIne: bcn.municipi, comarcaCodi: "13", vegueriaCodi: "01", poblacio: null, ordre: Number(b.codi) });
    }
  }
  return out;
}

/**
 * Pla de canvis (PUR, testejat a __tests__/atles-seed-territori.test.ts).
 *
 * @param {object} p
 * @param {object} p.ref                 territori-catalunya.json
 * @param {Array}  p.sinonimsOficials    atles-sinonims.json → sinonims
 * @param {Array}  p.comarques           [{ id, nom, territori, codi, vegueriaCodi, capital, oficial }]
 * @param {Array}  p.municipis           [{ id, nom, comarcaId, ine, idescat, vegueriaCodi, poblacio, poblacioAny, superficieKm2, oficial }]
 * @param {Array}  p.municipiSinonims    [{ id, nom, municipiId }]
 * @param {Set}    p.municipisReferenciats ids de Municipi amb DriveEnllac
 * @param {Set}    p.textosMilitants     textos exactes de MilitantJove.municipi
 * @param {object} [p.territoriPerVegueria] AtlesParametre "territori.joventPerVegueria"
 */
function planificaTerritori(p) {
  const { ref } = p;
  const pobAny = anyPoblacio(ref);
  const informe = { comarquesCasades: 0, comarquesCreades: 0, comarquesNoOficials: 0, municipisCasats: 0, municipisMoguts: 0, municipisCreats: 0, sobrantsEsborrats: 0, sobrantsConservats: 0, sinonimsCreats: 0, noResolts: [] };

  // ── 1. Comarques ───────────────────────────────────────────────────────────
  const normCom = (n) => {
    const k = normalitza(n);
    return ALIES_COMARCA[k] ? `#${ALIES_COMARCA[k]}` : k;
  };
  const comarcaUpdates = [];
  const comarcaCreates = [];
  const comarcaIdPerCodi = new Map(); // codi → id existent o "nova:<codi>"
  const usades = new Set();
  for (const c of ref.comarques) {
    const vp = vegueriaPrincipal(ref, c.codi);
    let fila = p.comarques.find((x) => x.codi === c.codi);
    if (!fila) {
      const k = normCom(c.nom);
      fila = p.comarques.find((x) => !usades.has(x.id) && !x.codi && (normCom(x.nom) === k || normCom(x.nom) === `#${c.codi}`));
    }
    if (fila) {
      usades.add(fila.id);
      comarcaIdPerCodi.set(c.codi, fila.id);
      informe.comarquesCasades++;
      const data = {};
      if (fila.codi !== c.codi) data.codi = c.codi;
      if (fila.vegueriaCodi !== vp) data.vegueriaCodi = vp;
      if (fila.capital !== c.capital) data.capital = c.capital;
      if (fila.oficial !== true) data.oficial = true;
      if (Object.keys(data).length) comarcaUpdates.push({ id: fila.id, data });
    } else {
      comarcaIdPerCodi.set(c.codi, `nova:${c.codi}`);
      informe.comarquesCreades++;
      comarcaCreates.push({ codi: c.codi, nom: c.nom, territori: territoriJoventDeComarca(c.codi, vp, p.territoriPerVegueria), vegueriaCodi: vp, capital: c.capital, oficial: true });
    }
  }
  for (const x of p.comarques) {
    if (!usades.has(x.id)) {
      informe.comarquesNoOficials++;
      if (x.oficial !== false || x.codi) comarcaUpdates.push({ id: x.id, data: { oficial: false, ...(x.codi ? { codi: null } : {}) } });
    }
  }

  // ── 2. Municipis oficials ──────────────────────────────────────────────────
  const perIneOficial = new Map(ref.municipis.map((m) => [m.ine, m]));
  const perNomOficial = new Map(ref.municipis.map((m) => [normalitza(m.nom), m]));
  const sinonimIne = new Map();
  for (const s of p.sinonimsOficials || []) {
    const o = perNomOficial.get(normalitza(s.oficial));
    if (o) sinonimIne.set(normalitza(s.nom), o.ine);
  }
  const files = p.municipis.map((r) => ({ ...r }));
  const assignada = new Map(); // ine → fila
  for (const r of files) if (r.ine && perIneOficial.has(r.ine) && !assignada.has(r.ine)) assignada.set(r.ine, r);
  const filaPerIne = new Map();
  const municipiUpdates = [];
  const municipiCreates = [];
  // clau única (nom, comarcaId) ocupada → per no violar @@unique en moure files
  const ocupat = new Set(files.map((r) => `${r.nom}|${r.comarcaId}`));
  for (const m of ref.municipis) {
    const comarcaDesti = comarcaIdPerCodi.get(m.comarca);
    let fila = assignada.get(m.ine);
    if (!fila) {
      const k = normalitza(m.nom);
      const cands = files.filter((r) => !r.ine && !r._assignada && normalitza(r.nom) === k);
      fila = cands.find((r) => r.comarcaId === comarcaDesti) || cands[0];
    }
    const dades = {
      ine: m.ine,
      idescat: m.idescat || null,
      vegueriaCodi: m.vegueria,
      poblacio: m.pob == null ? null : m.pob,
      poblacioAny: pobAny,
      superficieKm2: m.km2 == null ? null : m.km2,
      oficial: true,
    };
    if (fila) {
      fila._assignada = true;
      filaPerIne.set(m.ine, fila);
      informe.municipisCasats++;
      const data = {};
      for (const [k, v] of Object.entries(dades)) if (fila[k] !== v) data[k] = v;
      fila.ine = m.ine;
      if (fila.comarcaId !== comarcaDesti && !ocupat.has(`${fila.nom}|${comarcaDesti}`)) {
        ocupat.delete(`${fila.nom}|${fila.comarcaId}`);
        ocupat.add(`${fila.nom}|${comarcaDesti}`);
        data.comarcaId = comarcaDesti;
        fila.comarcaId = comarcaDesti;
        informe.municipisMoguts++;
      }
      if (Object.keys(data).length) municipiUpdates.push({ id: fila.id, data });
    } else {
      informe.municipisCreats++;
      ocupat.add(`${m.nom}|${comarcaDesti}`);
      const nova = { id: `nou:${m.ine}`, nom: m.nom, comarcaId: comarcaDesti, ...dades, _assignada: true };
      filaPerIne.set(m.ine, nova);
      municipiCreates.push({ nom: m.nom, comarcaId: comarcaDesti, ...dades });
    }
  }

  // ── 3. Files sobrants ──────────────────────────────────────────────────────
  const esborrar = [];
  const sinonimsCrear = []; // { nom, ine }
  const sinonimsMoure = []; // { id, ine }
  const nomsSinonimExistents = new Set((p.municipiSinonims || []).map((s) => s.nom));
  const textos = p.textosMilitants || new Set();
  const referenciats = p.municipisReferenciats || new Set();
  for (const r of files) {
    if (r._assignada) continue;
    const k = normalitza(r.nom);
    const ine = (perNomOficial.get(k) && perNomOficial.get(k).ine) || sinonimIne.get(k) || null;
    const desti = ine ? filaPerIne.get(ine) : null;
    const nomOficialIgual = desti && desti.nom === r.nom;
    const referenciada = referenciats.has(r.id) || (textos.has(r.nom) && !nomOficialIgual);
    if (!ine || !desti || referenciada) {
      informe.sobrantsConservats++;
      if (!ine) informe.noResolts.push(r.nom);
      const data = {};
      if (r.oficial !== false) data.oficial = false;
      if (r.ine) data.ine = null;
      if (Object.keys(data).length) municipiUpdates.push({ id: r.id, data });
      continue;
    }
    for (const s of p.municipiSinonims || []) if (s.municipiId === r.id) sinonimsMoure.push({ id: s.id, ine });
    if (!nomOficialIgual && normalitza(r.nom) !== normalitza(desti.nom) && !nomsSinonimExistents.has(r.nom)) {
      sinonimsCrear.push({ nom: r.nom, ine });
      nomsSinonimExistents.add(r.nom);
      informe.sinonimsCreats++;
    }
    esborrar.push(r.id);
    informe.sobrantsEsborrats++;
  }

  return { comarcaUpdates, comarcaCreates, municipiUpdates, municipiCreates, esborrar, sinonimsCrear, sinonimsMoure, informe };
}

// ─── Execució ────────────────────────────────────────────────────────────────
async function main() {
  const sec = process.argv.includes("--sec");
  const { PrismaClient } = require("@prisma/client");
  const prisma = new PrismaClient();
  const ref = carregaReferencia();
  const sinonimsOficials = carregaSinonims();
  try {
    console.log("[seed-territori] Territori oficial de Catalunya…");
    const [comarques, municipis, municipiSinonims, enllacos, textos] = await Promise.all([
      prisma.comarca.findMany({ select: { id: true, nom: true, territori: true, codi: true, vegueriaCodi: true, capital: true, oficial: true } }),
      prisma.municipi.findMany({ select: { id: true, nom: true, comarcaId: true, ine: true, idescat: true, vegueriaCodi: true, poblacio: true, poblacioAny: true, superficieKm2: true, oficial: true } }),
      prisma.municipiSinonim.findMany({ select: { id: true, nom: true, municipiId: true } }),
      prisma.driveEnllac.findMany({ where: { entitatTipus: "MUNICIPI" }, select: { entitatId: true } }).catch(() => []),
      prisma.militantJove.groupBy({ by: ["municipi"] }).catch(() => []),
    ]);
    const param = await prisma.atlesParametre.findUnique({ where: { clau: "territori.joventPerVegueria" } }).catch(() => null);
    const pla = planificaTerritori({
      ref,
      territoriPerVegueria: param && param.valor && typeof param.valor === "object" ? param.valor : undefined,
      sinonimsOficials,
      comarques,
      municipis,
      municipiSinonims,
      municipisReferenciats: new Set(enllacos.map((e) => e.entitatId)),
      textosMilitants: new Set(textos.map((t) => t.municipi)),
    });
    const inf = pla.informe;
    console.log(
      `[seed-territori] comarques: ${inf.comarquesCasades} casades, ${inf.comarquesCreades} noves, ${inf.comarquesNoOficials} no oficials · ` +
        `municipis: ${inf.municipisCasats} casats (${inf.municipisMoguts} moguts de comarca), ${inf.municipisCreats} nous · ` +
        `sobrants: ${inf.sobrantsEsborrats} convertits en sinònim, ${inf.sobrantsConservats} conservats`
    );
    if (inf.noResolts.length) console.log(`[seed-territori] Noms sense correspondència (revisió manual a l'Atles → Configuració): ${inf.noResolts.slice(0, 30).join(", ")}${inf.noResolts.length > 30 ? "…" : ""}`);
    if (sec) return;

    // 1. Comarques
    const idComarca = new Map();
    for (const u of pla.comarcaUpdates) await prisma.comarca.update({ where: { id: u.id }, data: u.data });
    for (const c of pla.comarcaCreates) {
      const existent = await prisma.comarca.findFirst({ where: { nom: c.nom, territori: c.territori } });
      const fila = existent
        ? await prisma.comarca.update({ where: { id: existent.id }, data: { codi: c.codi, vegueriaCodi: c.vegueriaCodi, capital: c.capital, oficial: true } })
        : await prisma.comarca.create({ data: c });
      idComarca.set(`nova:${c.codi}`, fila.id);
    }
    const resolComarca = (id) => idComarca.get(id) || id;

    // 2. Municipis (primer s'allibera l'INE de les files que el perden, per la restricció única)
    const allibera = pla.municipiUpdates.filter((u) => u.data.ine === null);
    for (const u of allibera) await prisma.municipi.update({ where: { id: u.id }, data: { ine: null, idescat: null } });
    for (const u of pla.municipiUpdates) {
      if (u.data.ine === null) {
        const { ine: _i, ...resta } = u.data;
        if (Object.keys(resta).length) await prisma.municipi.update({ where: { id: u.id }, data: resta });
        continue;
      }
      const data = { ...u.data };
      if (data.comarcaId) data.comarcaId = resolComarca(data.comarcaId);
      await prisma.municipi.update({ where: { id: u.id }, data });
    }
    for (const c of pla.municipiCreates) {
      await prisma.municipi.create({ data: { ...c, comarcaId: resolComarca(c.comarcaId) } });
    }

    // 3. Sobrants → sinònims
    if (pla.esborrar.length || pla.sinonimsCrear.length || pla.sinonimsMoure.length) {
      const perIne = new Map((await prisma.municipi.findMany({ where: { ine: { not: null } }, select: { id: true, ine: true } })).map((m) => [m.ine, m.id]));
      for (const s of pla.sinonimsMoure) {
        const desti = perIne.get(s.ine);
        if (desti) await prisma.municipiSinonim.update({ where: { id: s.id }, data: { municipiId: desti } });
      }
      for (const s of pla.sinonimsCrear) {
        const desti = perIne.get(s.ine);
        if (desti) await prisma.municipiSinonim.upsert({ where: { nom: s.nom }, update: {}, create: { nom: s.nom, municipiId: desti } });
      }
      if (pla.esborrar.length) await prisma.municipi.deleteMany({ where: { id: { in: pla.esborrar }, ine: null } });
    }

    // 4. Àmbits de l'Atles (si la taula existeix: la migració 20261117120000_atles)
    await seedAmbits(prisma, ref).catch((e) => console.warn("[seed-territori] Àmbits no sembrats:", e.message));

    // 5. Backfill d'INE
    await backfillInes(prisma, ref, sinonimsOficials).catch((e) => console.warn("[seed-territori] Backfill d'INE no completat:", e.message));
    console.log("[seed-territori] Fet.");
  } finally {
    await prisma.$disconnect();
  }
}

async function seedAmbits(prisma, ref) {
  const oficials = ambitsOficials(ref);
  const existents = new Map((await prisma.atlesAmbit.findMany({ select: { id: true, nom: true, parentId: true, poblacio: true, actiu: true, comarcaCodi: true, vegueriaCodi: true, oficial: true } })).map((a) => [a.id, a]));
  let creats = 0, actualitzats = 0, desactivats = 0;
  // ordre: pares abans que fills
  for (const a of oficials) {
    const e = existents.get(a.id);
    if (!e) {
      await prisma.atlesAmbit.create({ data: { ...a, oficial: true, actiu: true } });
      creats++;
    } else if (e.nom !== a.nom || e.parentId !== a.parentId || e.poblacio !== a.poblacio || !e.actiu || e.comarcaCodi !== a.comarcaCodi || e.vegueriaCodi !== a.vegueriaCodi) {
      await prisma.atlesAmbit.update({ where: { id: a.id }, data: { nom: a.nom, parentId: a.parentId, poblacio: a.poblacio, comarcaCodi: a.comarcaCodi, vegueriaCodi: a.vegueriaCodi, actiu: true } });
      actualitzats++;
    }
  }
  const ids = new Set(oficials.map((a) => a.id));
  for (const e of existents.values()) {
    if (e.oficial && e.actiu && !ids.has(e.id)) {
      await prisma.atlesAmbit.update({ where: { id: e.id }, data: { actiu: false } });
      desactivats++;
    }
  }
  console.log(`[seed-territori] Àmbits: ${oficials.length} oficials (${creats} nous, ${actualitzats} actualitzats, ${desactivats} desactivats)`);
}

/** Resolució segura (exacte o sinònim) d'un text a INE, amb pista de comarca. */
function resolSegur(ref, perNom, sinonimIne, text) {
  const k = normalitza(text);
  if (!k) return null;
  if (/^\d{5}$/.test(String(text).trim()) && ref.municipis.some((m) => m.ine === String(text).trim())) return String(text).trim();
  const o = perNom.get(k);
  if (o) return o.ine;
  return sinonimIne.get(k) || null;
}

async function backfillInes(prisma, ref, sinonimsOficials) {
  const perNom = new Map(ref.municipis.map((m) => [normalitza(m.nom), m]));
  const sinonimIne = new Map();
  for (const s of sinonimsOficials) {
    const o = perNom.get(normalitza(s.oficial));
    if (o) sinonimIne.set(normalitza(s.nom), o.ine);
  }
  // Sinònims de la BD (MunicipiSinonim d'un municipi amb INE)
  for (const s of await prisma.municipiSinonim.findMany({ select: { nom: true, municipi: { select: { ine: true } } } })) {
    if (s.municipi && s.municipi.ine && !perNom.has(normalitza(s.nom))) sinonimIne.set(normalitza(s.nom), s.municipi.ine);
  }
  // Militants joves: per text distint
  const textos = await prisma.militantJove.groupBy({ by: ["municipi"], where: { municipiIne: null } });
  let militants = 0;
  for (const t of textos) {
    const ine = resolSegur(ref, perNom, sinonimIne, t.municipi);
    if (!ine) continue;
    const r = await prisma.militantJove.updateMany({ where: { municipi: t.municipi, municipiIne: null }, data: { municipiIne: ine } });
    militants += r.count;
  }
  // Espais municipals
  const espais = await prisma.espaiMunicipal.findMany({ where: { municipiIne: null }, select: { id: true, nom: true, slug: true } });
  const usats = new Set((await prisma.espaiMunicipal.findMany({ where: { municipiIne: { not: null } }, select: { municipiIne: true } })).map((e) => e.municipiIne));
  // Els espais que algú ha vinculat o desvinculat a mà no es toquen (si no, un espai
  // desvinculat expressament es tornaria a vincular a la següent arrencada).
  const manuals = new Set(
    (await prisma.auditLog
      .findMany({ where: { action: { in: ["MUNICIPI_ATLES_VINCLE", "MUNICIPI_ATLES_DESVINCLE"] }, resourceId: { in: espais.map((e) => e.id) } }, select: { resourceId: true } })
      .catch(() => [])).map((x) => x.resourceId)
  );
  let nEspais = 0;
  for (const e of espais) {
    if (manuals.has(e.id)) continue;
    const net = e.nom.replace(/^(ajuntament|ajuntament de|ajuntament d'|grup municipal|consistori)\s*(de|d')?\s*/i, "").trim();
    const ine = resolSegur(ref, perNom, sinonimIne, net) || resolSegur(ref, perNom, sinonimIne, e.nom) || resolSegur(ref, perNom, sinonimIne, e.slug.replace(/-/g, " "));
    if (!ine || usats.has(ine)) continue;
    await prisma.espaiMunicipal.update({ where: { id: e.id }, data: { municipiIne: ine } });
    usats.add(ine);
    nEspais++;
  }
  console.log(`[seed-territori] INE resolts: ${militants} militants joves, ${nEspais} espais municipals`);
}

module.exports = { normalitza, planificaTerritori, ambitsOficials, territoriJoventDeComarca, vegueriaPrincipal, carregaReferencia, carregaSinonims };

if (require.main === module) {
  main().catch((e) => {
    console.error("[seed-territori] Error:", e);
    process.exit(1);
  });
}
