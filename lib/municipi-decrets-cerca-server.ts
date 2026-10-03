/**
 * Cerca IA sobre els decrets d'alcaldia — pipeline de servidor (BD + LLM).
 * Contracte i passos purs: lib/municipi-decrets-cerca.ts.
 * Totes les crides al model passen per decretsLLM (model propi a RunPod; si no,
 * el proveïdor general de Clio).
 */

import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { logger } from "./logger";
import { generateEmbedding } from "./embeddings";
import { decretsLLM } from "./runpod-llm";
import { preferenciaIaEspai } from "./municipi-ia-config";
import { normalitzaText, repararJson, type AnalisiDecretIA } from "./municipi-decrets-ia";
import { agregarBeneficiaris, agruparDecrets, calcularTendencies, isoDia, itemsTendencia, type AgruparPer } from "./municipi-decrets-stats";
import { filtreDeDies, grupsCategoriaSql, tendenciesSql, whereDecrets, type FiltreDecretsSql } from "./municipi-decrets-stats-server";
import { EstadistiquesFlux, TopK } from "./top-k";
import { cosineSimilarity } from "./vector-math";
import {
  SYSTEM_RESPOSTA,
  SYSTEM_VERIFICAR,
  contextResposta,
  hitDe,
  llindarDeEstadistics,
  parseEntesa,
  parseIdsVerificats,
  patroAccents,
  promptEntendre,
  promptVerificar,
  textLiteral,
  trossos,
  type Candidat,
  type CercaDecretsEvent,
  type EntesaConsulta,
  type EstadistiquesCerca,
  type FilaCerca,
} from "./municipi-decrets-cerca";

const MAX_VERIFICAR = 400;
const MIDA_LOT = 40;
const LOTS_ALHORA = 4;
/** Decrets per pàgina en recórrer els embeddings (memòria acotada) */
const PAGINA = 500;
/** Màxim de candidats literals preseleccionats a la BD */
const MAX_LITERALS = 1000;
/** Cerca interactiva: prou per absorbir una arrencada en fred de la GPU */
const TIMEOUT_MS = 10 * 60_000;

function analisiDe(v: unknown): AnalisiDecretIA | null {
  // El camp `ia` només s'escriu després de validar-lo amb zod (normalitzarAnalisi)
  return v && typeof v === "object" && (v as { versio?: unknown }).versio === 1 ? (v as AnalisiDecretIA) : null;
}

const SEL_FILA = {
  id: true, titol: true, numero: true, data: true, categoria: true, importTotal: true, rellevancia: true,
  numAlertes: true, temesPrincipals: true, tags: true, resum: true, ia: true,
} as const;

type FilaBD = Prisma.MunicipiDecretGetPayload<{ select: typeof SEL_FILA }>;

function filaDe(r: FilaBD): FilaCerca {
  // Sense el vector: per agregar i mostrar no cal
  return { ...r, ia: analisiDe(r.ia), embedding: null };
}

function whereFiltre(espaiId: string, f: FiltreDecretsSql): Prisma.MunicipiDecretWhereInput {
  return { espaiId, ...((f.desde || f.fins) && { data: { ...(f.desde && { gte: f.desde }), ...(f.fins && { lte: f.fins }) } }) };
}

/** Carrega les files completes (sense embedding) d'uns ids, per lots. */
async function hidratar(ids: string[]): Promise<Map<string, FilaCerca>> {
  const out = new Map<string, FilaCerca>();
  for (const lot of trossos(ids, 200)) {
    const rows = await prisma.municipiDecret.findMany({ where: { id: { in: lot } }, select: SEL_FILA });
    for (const r of rows) out.set(r.id, filaDe(r));
  }
  return out;
}

/** Ids dels decrets on apareix alguna paraula clau (títol, resum, etiquetes, temes o anàlisi), sense accents. */
async function idsLiterals(espaiId: string, f: FiltreDecretsSql, termes: string[]): Promise<string[]> {
  if (!termes.length) return [];
  const patro = termes.map(patroAccents).join("|");
  const rows = await prisma.$queryRaw<Array<{ id: string }>>`
    SELECT d.id FROM "MunicipiDecret" d
    WHERE ${whereDecrets(espaiId, f)}
      AND concat_ws(' ', d.titol, d.resum, array_to_string(d.tags, ' '), array_to_string(d."temesPrincipals", ' '), d.ia::text) ~* ${patro}
    ORDER BY d."data" DESC, d.id
    LIMIT ${MAX_LITERALS}`;
  return rows.map((r) => r.id);
}

/**
 * Candidats d'una consulta amb memòria acotada (mateixos criteris que
 * seleccionarCandidats, sense carregar tots els decrets):
 *  - literals: preselecció SQL (patró sense accents) confirmada amb textLiteral;
 *  - semàntics i per categoria: recorregut per pàgines (id, categoria,
 *    embedding) amb dos TopK acotats i estadístics en línia per al llindar
 *    adaptatiu.
 */
export async function seleccionarCandidatsBD(
  espaiId: string,
  entesa: EntesaConsulta,
  qEmb: number[] | null,
  opts: { max?: number; minSemantics?: number } = {}
): Promise<{ candidats: Candidat[]; universe: number }> {
  const max = opts.max ?? 400;
  const minSem = opts.minSemantics ?? 25;
  const f = filtreDeDies(entesa.desde, entesa.fins);
  const where = whereFiltre(espaiId, f);
  const termes = Array.from(new Set(entesa.paraulesClau.map(normalitzaText).filter((t) => t.length >= 3)));
  const cats = new Set<string>(entesa.categories);

  const [universe, literals] = await Promise.all([prisma.municipiDecret.count({ where }), idsLiterals(espaiId, f, termes)]);
  const literalSet = new Set(literals);

  const sims = new Map<string, number>();
  const perCat = new Set<string>();
  const topCat = new TopK<string>(max);
  const topSem = new TopK<string>(max);
  const millors = new TopK<string>(minSem);
  const flux = new EstadistiquesFlux();

  if (qEmb || cats.size) {
    let cursor: string | undefined;
    while (true) {
      const rows = await prisma.municipiDecret.findMany({
        where,
        orderBy: { id: "asc" },
        take: PAGINA,
        ...(cursor && { cursor: { id: cursor }, skip: 1 }),
        select: { id: true, categoria: true, ...(qEmb && { embedding: true }) },
      });
      for (const r of rows) {
        const emb = qEmb && Array.isArray((r as { embedding?: unknown }).embedding) ? ((r as { embedding?: unknown }).embedding as number[]) : null;
        const sim = qEmb && emb?.length ? cosineSimilarity(qEmb, emb) : 0;
        if (emb?.length) flux.afegir(sim);
        const esCat = !!r.categoria && cats.has(r.categoria);
        if (literalSet.has(r.id) && sim) sims.set(r.id, sim);
        if (esCat) {
          if (topCat.push(sim + 0.15, r.id)) perCat.add(r.id);
        } else if (sim > 0) {
          topSem.push(sim, r.id);
        }
        if (sim > 0) millors.push(sim, r.id);
      }
      if (rows.length < PAGINA) break;
      cursor = rows[rows.length - 1].id;
    }
  }

  // Llindar adaptatiu amb els estadístics del flux (com llindarAdaptatiu)
  const llindar = qEmb && flux.n ? llindarDeEstadistics(flux.mitjana, flux.desviacio, flux.max) : Infinity;
  const topIds = new Set(millors.ordenats().map((x) => x.item));
  const seleccio = new Set<string>(literals);
  for (const { score, item } of topCat.ordenats()) {
    seleccio.add(item);
    sims.set(item, score - 0.15);
  }
  for (const { score, item } of topSem.ordenats()) {
    if (score >= llindar || topIds.has(item)) {
      seleccio.add(item);
      sims.set(item, score);
    }
  }

  const files = await hidratar(Array.from(seleccio));
  const out: Candidat[] = [];
  for (const id of Array.from(seleccio)) {
    const fila = files.get(id);
    if (!fila) continue;
    const text = termes.length && literalSet.has(id) ? textLiteral(fila) : "";
    const literal = termes.filter((t) => text.includes(t)).length;
    const esCat = cats.size > 0 && !!fila.categoria && cats.has(fila.categoria);
    const sim = sims.get(id) ?? 0;
    const semantic = sim >= llindar || topIds.has(id);
    if (!semantic && !literal && !esCat) continue;
    const score = Math.max(0, sim) + Math.min(0.3, 0.1 * literal) + (esCat ? 0.15 : 0);
    out.push({ fila, score, sim, literal, perCategoria: esCat });
  }
  out.sort((a, b) => b.score - a.score || isoDia(b.fila.data).localeCompare(isoDia(a.fila.data)));
  return { candidats: out.slice(0, max), universe };
}

/** Decrets recents (des de `desde`) que aporten algun dels elements que més creixen (fins a `max`). */
async function exemplesTendencia(espaiId: string, f: FiltreDecretsSql, claus: Set<string>, max = 40): Promise<FilaCerca[]> {
  const out: FilaCerca[] = [];
  if (!claus.size) return out;
  const where: Prisma.MunicipiDecretWhereInput = { ...whereFiltre(espaiId, f), ia: { path: ["versio"], equals: 1 } };
  for (let pagina = 0; pagina < 25 && out.length < max; pagina++) {
    const rows = await prisma.municipiDecret.findMany({ where, orderBy: [{ data: "desc" }, { id: "asc" }], skip: pagina * 200, take: 200, select: SEL_FILA });
    for (const r of rows) {
      const fila = filaDe(r);
      if (itemsTendencia(fila).some((it) => claus.has(`${it.dimensio}:${it.clau}`))) out.push(fila);
      if (out.length >= max) break;
    }
    if (rows.length < 200) break;
  }
  return out;
}

async function ambLimit<T, R>(items: T[], n: number, fn: (x: T, i: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let seguent = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (seguent < items.length) {
        const i = seguent++;
        out[i] = await fn(items[i], i);
      }
    })
  );
  return out;
}

/** Consulta general de tendència ("què creix més") sense un criteri concret. */
function esTendenciaGeneral(e: EntesaConsulta, query: string): boolean {
  return e.tipus === "TENDENCIA" && e.categories.length === 0 && (e.criteri === query || e.criteri.length < 8);
}

export async function executarCercaDecrets(
  espaiId: string,
  query: string,
  emit: (e: CercaDecretsEvent) => void,
  opts: { signal?: AbortSignal } = {}
): Promise<{ hits: number; total: number }> {
  const avui = new Date().toISOString().slice(0, 10);
  const preferit = await preferenciaIaEspai(espaiId);
  const llm = (system: string, user: string, o: { json?: boolean; maxTokens: number; temperature: number }) =>
    decretsLLM(system, user, { ...o, thinking: false, interactiu: true, timeoutMs: TIMEOUT_MS, signal: opts.signal, preferit });

  // ── 1. Entendre ──────────────────────────────────────────────────────────
  emit({ type: "step", step: "understanding", msg: "Entenent la pregunta…" });
  let entesa: EntesaConsulta;
  let model = "";
  try {
    const r = await llm(promptEntendre(avui), query, { json: true, maxTokens: 800, temperature: 0.2 });
    entesa = parseEntesa(repararJson(r.text), query);
    model = r.model;
  } catch (err) {
    logger.warn({ err: String(err) }, "[decrets-cerca] No s'ha pogut interpretar la consulta");
    entesa = parseEntesa(null, query);
  }
  emit({ type: "understood", entesa, model });

  // ── 2. Candidats ─────────────────────────────────────────────────────────
  emit({ type: "step", step: "searching", msg: "Cercant entre tots els decrets…" });
  const general = esTendenciaGeneral(entesa, query);
  const qEmb = general ? null : await generateEmbedding(entesa.semanticQuery).catch(() => null);

  let coincidents: Candidat[] = [];
  let stats: EstadistiquesCerca;
  const agruparPer: AgruparPer | null =
    entesa.agruparPer ?? (entesa.tipus === "IMPORT" || entesa.tipus === "RECOMPTE" || entesa.tipus === "TENDENCIA" ? "mes" : null);

  if (general) {
    // ── Tendència general: camps estructurats de tots els decrets analitzats (agregats a la BD)
    emit({ type: "step", step: "aggregating", msg: "Calculant tendències per categoria, tema i tipus de fet…" });
    const f = filtreDeDies(entesa.desde, entesa.fins);
    const { tendencies, finestres, iniciRecent, analitzats } = await tendenciesSql(espaiId, f);
    const recentF: FiltreDecretsSql = { ...f, desde: iniciRecent && (!f.desde || iniciRecent > f.desde) ? iniciRecent : f.desde };
    // Exemples: decrets recents dels elements que més creixen
    const top = new Set(tendencies.slice(0, 4).map((t) => `${t.dimensio}:${t.clau}`));
    const [exemples, grups] = await Promise.all([exemplesTendencia(espaiId, recentF, top), grupsCategoriaSql(espaiId, recentF)]);
    coincidents = exemples.map((fila) => ({ fila, score: 0.5, sim: 0, literal: 0, perCategoria: false }));
    stats = {
      total: analitzats,
      euros: 0,
      verificat: false,
      revisats: 0,
      candidats: 0,
      universe: analitzats,
      agruparPer: "categoria",
      grups,
      topBeneficiaris: [],
      tendencies: tendencies.slice(0, 15),
      finestres,
    };
  } else {
    const { candidats, universe } = await seleccionarCandidatsBD(espaiId, entesa, qEmb, { max: MAX_VERIFICAR });
    let verificat = false;
    let revisats = 0;

    if (entesa.tipus !== "RESPOSTA" && candidats.length) {
      // ── 3. Verificació per lots
      const lots = trossos(candidats, MIDA_LOT);
      let fets = 0;
      let lotsFallits = 0;
      emit({ type: "step", step: "verifying", msg: `Verificant ${candidats.length} candidats un a un…`, progres: { fet: 0, total: candidats.length } });
      const resultats = await ambLimit(lots, LOTS_ALHORA, async (lot) => {
        const filesLot = lot.map((c) => c.fila);
        try {
          const r = await llm(SYSTEM_VERIFICAR, promptVerificar(entesa.criteri, filesLot), { json: true, maxTokens: 2000, temperature: 0.1 });
          const json = repararJson(r.text);
          if (!json) throw new Error("JSON no vàlid");
          const ids = new Set(parseIdsVerificats(json, filesLot.map((f) => f.id)));
          return lot.filter((c) => ids.has(c.fila.id));
        } catch (err) {
          lotsFallits++;
          logger.warn({ err: String(err) }, "[decrets-cerca] Lot de verificació fallit");
          // Sense verificació: només els que coincideixen literalment i per categoria
          return lot.filter((c) => c.literal > 0 && (c.perCategoria || entesa.categories.length === 0));
        } finally {
          fets += lot.length;
          emit({ type: "step", step: "verifying", msg: `Verificant candidats… ${fets}/${candidats.length}`, progres: { fet: fets, total: candidats.length } });
        }
      });
      coincidents = resultats.flat();
      revisats = candidats.length;
      verificat = lotsFallits === 0;
    } else {
      coincidents = candidats.slice(0, 25);
    }

    // ── 4. Agregació determinista
    emit({ type: "step", step: "aggregating", msg: "Agregant resultats…" });
    const filesOk = coincidents.map((c) => c.fila);
    const tend = entesa.tipus === "TENDENCIA" ? calcularTendencies(filesOk, { minim: 2 }) : { tendencies: [], finestres: null };
    stats = {
      total: coincidents.length,
      euros: Math.round(filesOk.reduce((s, f) => s + (f.importTotal ?? f.ia?.importTotal ?? 0), 0) * 100) / 100,
      verificat,
      revisats,
      candidats: candidats.length,
      universe,
      agruparPer,
      grups: agruparPer ? agruparDecrets(filesOk, agruparPer) : [],
      topBeneficiaris: agregarBeneficiaris(filesOk)
        .slice(0, 10)
        .map(({ clau, nom, n, euros, contractesMenors, riscFraccionament }) => ({ clau, nom, n, euros, contractesMenors, riscFraccionament })),
      tendencies: tend.tendencies.slice(0, 12),
      finestres: tend.finestres,
    };
  }

  emit({ type: "stats", stats });

  const ordenats = [...coincidents].sort((a, b) =>
    entesa.tipus === "IMPORT"
      ? (b.fila.importTotal ?? 0) - (a.fila.importTotal ?? 0)
      : entesa.tipus === "RESPOSTA"
        ? b.score - a.score
        : isoDia(b.fila.data).localeCompare(isoDia(a.fila.data))
  );
  const hits = ordenats.slice(0, 60).map((c) => hitDe(c, stats.verificat));
  emit({ type: "hits", hits });

  // ── 5. Resposta
  emit({ type: "step", step: "interpreting", msg: "Redactant la resposta…" });
  let answer: string;
  if (!coincidents.length && !stats.tendencies.length) {
    answer = stats.universe
      ? "No he trobat cap decret que compleixi aquest criteri. Prova-ho amb altres paraules o amplia el període."
      : "Encara no hi ha decrets (o no n'hi ha cap en aquest període).";
  } else {
    const r = await llm(SYSTEM_RESPOSTA, contextResposta(query, entesa, stats, ordenats.slice(0, 25).map((c) => c.fila)), {
      maxTokens: 1500,
      temperature: 0.3,
    });
    answer = r.text.trim();
  }
  emit({ type: "done", answer, hits, stats });
  return { hits: hits.length, total: stats.total };
}
