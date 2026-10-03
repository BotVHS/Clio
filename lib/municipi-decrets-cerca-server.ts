/**
 * Cerca IA sobre els decrets d'alcaldia — pipeline de servidor (BD + LLM).
 * Contracte i passos purs: lib/municipi-decrets-cerca.ts.
 * Totes les crides al model passen per decretsLLM (model propi a RunPod; si no,
 * el proveïdor general de Clio).
 */

import { prisma } from "./prisma";
import { logger } from "./logger";
import { generateEmbedding } from "./embeddings";
import { decretsLLM } from "./runpod-llm";
import { repararJson, type AnalisiDecretIA } from "./municipi-decrets-ia";
import { agregarBeneficiaris, agruparDecrets, calcularTendencies, isoDia, itemsTendencia, type AgruparPer } from "./municipi-decrets-stats";
import {
  SYSTEM_RESPOSTA,
  SYSTEM_VERIFICAR,
  contextResposta,
  dinsDates,
  hitDe,
  parseEntesa,
  parseIdsVerificats,
  promptEntendre,
  promptVerificar,
  seleccionarCandidats,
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
const MAX_DECRETS = 20_000;
/** Cerca interactiva: prou per absorbir una arrencada en fred de la GPU */
const TIMEOUT_MS = 10 * 60_000;

function analisiDe(v: unknown): AnalisiDecretIA | null {
  // El camp `ia` només s'escriu després de validar-lo amb zod (normalitzarAnalisi)
  return v && typeof v === "object" && (v as { versio?: unknown }).versio === 1 ? (v as AnalisiDecretIA) : null;
}

async function carregarDecrets(espaiId: string): Promise<FilaCerca[]> {
  const rows = await prisma.municipiDecret.findMany({
    where: { espaiId },
    orderBy: { data: "desc" },
    take: MAX_DECRETS,
    select: {
      id: true, titol: true, numero: true, data: true, categoria: true, importTotal: true, rellevancia: true,
      numAlertes: true, temesPrincipals: true, tags: true, resum: true, ia: true, embedding: true,
    },
  });
  return rows.map((r) => ({
    ...r,
    ia: analisiDe(r.ia),
    embedding: Array.isArray(r.embedding) ? (r.embedding as number[]) : null,
  }));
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
  const llm = (system: string, user: string, o: { json?: boolean; maxTokens: number; temperature: number }) =>
    decretsLLM(system, user, { ...o, thinking: false, interactiu: true, timeoutMs: TIMEOUT_MS, signal: opts.signal });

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
  const [files, qEmb] = await Promise.all([
    carregarDecrets(espaiId),
    generateEmbedding(entesa.semanticQuery).catch(() => null),
  ]);

  let coincidents: Candidat[] = [];
  let stats: EstadistiquesCerca;
  const agruparPer: AgruparPer | null =
    entesa.agruparPer ?? (entesa.tipus === "IMPORT" || entesa.tipus === "RECOMPTE" || entesa.tipus === "TENDENCIA" ? "mes" : null);

  if (esTendenciaGeneral(entesa, query)) {
    // ── Tendència general: camps estructurats de tots els decrets analitzats
    emit({ type: "step", step: "aggregating", msg: "Calculant tendències per categoria, tema i tipus de fet…" });
    const univers = files.filter((f) => f.ia && dinsDates(f.data, entesa.desde, entesa.fins));
    const { tendencies, finestres } = calcularTendencies(univers);
    // Exemples: decrets recents dels elements que més creixen
    const top = new Set(tendencies.slice(0, 4).map((t) => `${t.dimensio}:${t.clau}`));
    const recents = finestres ? univers.filter((f) => isoDia(f.data).slice(0, 7) >= finestres.recent[0]) : univers;
    coincidents = recents
      .filter((f) => itemsTendencia(f).some((it) => top.has(`${it.dimensio}:${it.clau}`)))
      .slice(0, 40)
      .map((fila) => ({ fila, score: 0.5, sim: 0, literal: 0, perCategoria: false }));
    stats = {
      total: univers.length,
      euros: 0,
      verificat: false,
      revisats: 0,
      candidats: 0,
      universe: univers.length,
      agruparPer: "categoria",
      grups: agruparDecrets(recents, "categoria"),
      topBeneficiaris: [],
      tendencies: tendencies.slice(0, 15),
      finestres,
    };
  } else {
    const { candidats, universe } = seleccionarCandidats(files, entesa, qEmb, { max: MAX_VERIFICAR });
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
