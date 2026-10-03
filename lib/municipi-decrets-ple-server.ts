/**
 * Creuament dels decrets amb els plens — part de servidor (BD, embeddings, LLM).
 * Part pura (puntuació, validació, regla del seguiment): municipi-decrets-ple.ts.
 *
 *  - preseleccionarCandidatsPle: acords aprovats i compromisos de l'espai
 *    (memòria cau curta per espai) puntuats contra el decret. Els embeddings dels
 *    candidats es generen sota demanda amb el model d'embeddings habitual i es
 *    guarden en una memòria cau LRU en procés (clau: hash del text).
 *  - sincronitzarSeguimentDecret: aplica les relacions amb compromisos al seu
 *    `seguiment` (idempotent per decret, concurrència optimista).
 *  - creuarDecret: feina lleugera (només fitxa del decret + candidats) per tornar
 *    a creuar decrets ja analitzats quan hi ha plens o compromisos nous.
 */

import { createHash } from "crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { logger } from "./logger";
import { decretsLLM, decretsLLMXat } from "./runpod-llm";
import { preferenciaIaEspai } from "./municipi-ia-config";
import { llegirAnalisi, repararJson, type AnalisiDecretIA } from "./municipi-decrets-ia";
import {
  SYSTEM_CREUAMENT,
  aplicarRelacioASeguiment,
  candidatDeCompromis,
  extreureAcordsPle,
  missatgeCorreccio,
  normalitzarRelacionsPle,
  problemesSortida,
  promptCreuament,
  puntuarCandidatsPle,
  seleccionarCandidatsPle,
  sincronitzarAlertesContradiccio,
  textCandidat,
  textDecretCreuament,
  type CandidatPle,
  type CandidatRef,
  type DecretCreuament,
  type DecretSeguiment,
  type RelacioPle,
} from "./municipi-decrets-ple";

// ─── Candidats de l'espai (memòria cau curta) ─────────────────────────────────

const TTL_CANDIDATS = 2 * 60_000;
const MAX_ESPAIS_CACHE = 50;
const cacheCandidats = new Map<string, { at: number; candidats: Promise<CandidatPle[]> }>();

async function carregarCandidats(espaiId: string): Promise<CandidatPle[]> {
  const out: CandidatPle[] = [];
  // Les anàlisis dels plens poden ser grans: es llegeixen per pàgines i només se'n queden els acords
  let cursor: string | undefined;
  while (true) {
    const ples = await prisma.municipiPle.findMany({
      where: { espaiId, analisi: { not: Prisma.DbNull } },
      orderBy: { id: "asc" },
      take: 20,
      ...(cursor && { cursor: { id: cursor }, skip: 1 }),
      select: { id: true, titol: true, dataPle: true, periodeAny: true, periodeMes: true, analisi: true },
    });
    for (const p of ples) out.push(...extreureAcordsPle(p));
    if (ples.length < 20) break;
    cursor = ples[ples.length - 1].id;
  }
  const ks = await prisma.municipiCompromis.findMany({
    where: { espaiId },
    orderBy: { numero: "desc" },
    take: 5000,
    select: { id: true, numero: true, pleId: true, text: true, tema: true, estat: true, ple: { select: { dataPle: true } } },
  });
  for (const k of ks) out.push(candidatDeCompromis({ ...k, dataPle: k.ple?.dataPle ?? null }));
  return out;
}

export function candidatsPleEspai(espaiId: string): Promise<CandidatPle[]> {
  const ara = Date.now();
  const c = cacheCandidats.get(espaiId);
  if (c && ara - c.at < TTL_CANDIDATS) return c.candidats;
  const candidats = carregarCandidats(espaiId);
  cacheCandidats.delete(espaiId);
  cacheCandidats.set(espaiId, { at: ara, candidats });
  while (cacheCandidats.size > MAX_ESPAIS_CACHE) cacheCandidats.delete(cacheCandidats.keys().next().value as string);
  candidats.catch(() => cacheCandidats.delete(espaiId));
  return candidats;
}

/** Oblida els candidats d'un espai (p. ex. després d'acceptar una anàlisi de ple). */
export function invalidarCandidatsPle(espaiId: string): void {
  cacheCandidats.delete(espaiId);
}

// ─── Embeddings sota demanda (LRU en procés) ──────────────────────────────────

const MAX_EMB_CACHE = 3000;
const MAX_EMB_PER_DECRET = 120;
const EMB_ALHORA = 4;
const EMB_PAUSA_MS = 10 * 60_000;

const embCache = new Map<string, Float32Array>();
const embEnVol = new Map<string, Promise<Float32Array | null>>();
let embAturatFins = 0;

function embeddingsConfigurats(): boolean {
  return !!(process.env.OLLAMA_HOST || process.env.OLLAMA_API_KEY || process.env.OPENAI_API_KEY);
}

async function modelEmbeddings(): Promise<string> {
  const { getEmbeddingProvider } = await import("./embeddings");
  return getEmbeddingProvider().model;
}

function clauEmb(model: string, text: string): string {
  return createHash("sha1").update(model).update("\0").update(text).digest("hex");
}

function llegirCache(k: string): Float32Array | undefined {
  const v = embCache.get(k);
  if (v) {
    // LRU: el més recent al final
    embCache.delete(k);
    embCache.set(k, v);
  }
  return v;
}

async function embeddingCau(model: string, text: string): Promise<Float32Array | null> {
  const k = clauEmb(model, text);
  const v = llegirCache(k);
  if (v) return v;
  if (Date.now() < embAturatFins) return null;
  const enVol = embEnVol.get(k);
  if (enVol) return enVol;
  const p = (async () => {
    try {
      const { generateEmbedding } = await import("./embeddings");
      const vec = Float32Array.from(await generateEmbedding(text));
      embCache.set(k, vec);
      while (embCache.size > MAX_EMB_CACHE) embCache.delete(embCache.keys().next().value as string);
      return vec;
    } catch (err) {
      // Proveïdor caigut: no s'insisteix durant una estona (només lèxic)
      embAturatFins = Date.now() + EMB_PAUSA_MS;
      logger.warn({ err: String(err) }, "[decrets-ple] Embeddings no disponibles: creuament només lèxic");
      return null;
    } finally {
      embEnVol.delete(k);
    }
  })();
  embEnVol.set(k, p);
  return p;
}

// ─── Preselecció ──────────────────────────────────────────────────────────────

export interface DecretPerCreuar extends DecretCreuament {
  embedding?: unknown;
  embeddingModel?: string | null;
}

/** Els ~12 acords i ~12 compromisos més propers al decret (amb la referència del prompt). */
export async function preseleccionarCandidatsPle(espaiId: string, d: DecretPerCreuar): Promise<CandidatRef[]> {
  const candidats = await candidatsPleEspai(espaiId);
  if (!candidats.length) return [];
  const lexics = puntuarCandidatsPle(d, candidats);
  if (!lexics.length) return [];

  let embDecret: ArrayLike<number> | null = null;
  const embs = new Map<string, ArrayLike<number>>();
  if (embeddingsConfigurats() && Date.now() >= embAturatFins) {
    const model = await modelEmbeddings();
    embDecret =
      Array.isArray(d.embedding) && d.embedding.length && d.embeddingModel === model
        ? (d.embedding as number[])
        : await embeddingCau(model, textDecretCreuament(d).slice(0, 4000));
    if (embDecret) {
      // Els que ja són a la memòria cau, tots; dels altres, els millors lèxicament i els més recents
      const falten: CandidatPle[] = [];
      for (const p of lexics) {
        const v = llegirCache(clauEmb(model, textCandidat(p.c)));
        if (v) embs.set(p.c.clau, v);
        else falten.push(p.c);
      }
      const ordre = new Map(lexics.map((p) => [p.c.clau, p.lexic]));
      falten.sort((a, b) => (ordre.get(b.clau) ?? 0) - (ordre.get(a.clau) ?? 0) || (b.data ?? "").localeCompare(a.data ?? ""));
      const cua = falten.slice(0, MAX_EMB_PER_DECRET);
      await Promise.all(
        Array.from({ length: Math.min(EMB_ALHORA, cua.length) }, async () => {
          for (let c = cua.shift(); c; c = cua.shift()) {
            const v = await embeddingCau(model, textCandidat(c));
            if (!v) return;
            embs.set(c.clau, v);
          }
        })
      );
    }
  }
  const puntuats = embDecret && embs.size ? puntuarCandidatsPle(d, candidats, { embDecret, embs }) : lexics;
  return seleccionarCandidatsPle(puntuats);
}

// ─── Seguiment dels compromisos ───────────────────────────────────────────────

/**
 * Aplica les relacions d'un decret amb compromisos al seu historial: afegeix o
 * actualitza l'entrada del decret, n'elimina les relacions que ja no hi són i,
 * si escau, passa el compromís a EN_CURS. Retorna els compromisos modificats.
 */
export async function sincronitzarSeguimentDecret(espaiId: string, decret: DecretSeguiment, relacions: RelacioPle[]): Promise<number> {
  const perCompromis = new Map<string, RelacioPle>();
  for (const r of relacions) if (r.tipus === "COMPROMIS" && r.compromisId) perCompromis.set(r.compromisId, r);
  const anteriors = await prisma.$queryRaw<Array<{ id: string }>>`
    SELECT id FROM "MunicipiCompromis"
    WHERE "espaiId" = ${espaiId} AND seguiment @> ${JSON.stringify([{ decretId: decret.id }])}::jsonb`;
  const ids = new Set([...Array.from(perCompromis.keys()), ...anteriors.map((r) => r.id)]);

  let modificats = 0;
  for (const id of Array.from(ids)) {
    for (let intent = 0; intent < 3; intent++) {
      const k = await prisma.municipiCompromis.findFirst({ where: { id, espaiId }, select: { estat: true, seguiment: true, updatedAt: true } });
      if (!k) break;
      const r = aplicarRelacioASeguiment(k, perCompromis.get(id) ?? null, decret);
      if (!r.canviat) break;
      // Concurrència optimista: si algú l'ha tocat mentrestant, es torna a llegir
      const fet = await prisma.municipiCompromis.updateMany({
        where: { id, updatedAt: k.updatedAt },
        data: { seguiment: r.seguiment as unknown as Prisma.InputJsonValue, ...(r.estat && { estat: r.estat }) },
      });
      if (fet.count) {
        modificats++;
        break;
      }
    }
  }
  return modificats;
}

export function decretSeguiment(d: { id: string; numero: string | null; data: Date; titol: string }): DecretSeguiment {
  return { id: d.id, numero: d.numero, data: d.data.toISOString().slice(0, 10), titol: d.titol };
}

// ─── Creuament lleuger d'un decret ja analitzat ──────────────────────────────

const TIMEOUT_CREUAMENT_MS = 10 * 60_000;

/** Les alertes CONTRADIU_ACORD_PLE que provenien de relacions anteriors es regeneren. */
function alertesSenseContradiccionsPrevies(a: AnalisiDecretIA): AnalisiDecretIA["alertes"] {
  const previes = (a.relacionsPle ?? []).filter((r) => r.relacio === "CONTRADIU").length;
  if (!previes) return a.alertes;
  return a.alertes.filter((x) => x.tipus !== "CONTRADIU_ACORD_PLE");
}

/**
 * Torna a creuar un decret COMPLETAT amb els acords i compromisos actuals,
 * enviant només la fitxa del decret i els candidats (molt més barat que
 * reanalitzar-lo). No canvia iaEstat.
 */
export async function creuarDecret(id: string): Promise<void> {
  const d = await prisma.municipiDecret.findUnique({
    where: { id },
    select: {
      id: true, espaiId: true, titol: true, numero: true, data: true, resum: true, categoria: true, importTotal: true,
      temesPrincipals: true, tags: true, ia: true, iaEstat: true, iaAt: true, embedding: true, embeddingModel: true,
    },
  });
  if (!d || d.iaEstat !== "COMPLETAT") return;
  const a = llegirAnalisi(d.ia);
  if (!a) return;

  const sel = await preseleccionarCandidatsPle(d.espaiId, {
    titol: d.titol, resum: d.resum ?? a.resum, temes: a.temes, etiquetes: d.tags, data: d.data,
    embedding: d.embedding, embeddingModel: d.embeddingModel,
  });

  let relacions: RelacioPle[] = [];
  if (sel.length) {
    const prompt = promptCreuament(
      {
        titol: d.titol, numero: d.numero, data: d.data.toISOString().slice(0, 10), resum: d.resum ?? a.resum, categoria: d.categoria,
        importTotal: d.importTotal, temes: a.temes,
        beneficiaris: a.beneficiaris.filter((b) => b.tipus !== "PERSONA_FISICA").map((b) => b.nom),
      },
      sel
    );
    const opts = { json: true, temperature: 0.2, maxTokens: 1500, thinking: false, timeoutMs: TIMEOUT_CREUAMENT_MS, preferit: await preferenciaIaEspai(d.espaiId) };
    const r = await decretsLLM(SYSTEM_CREUAMENT, prompt, opts);
    let json = repararJson(r.text);
    const problemes = problemesSortida(json, sel, { nomesRelacions: true });
    if (problemes.length) {
      const r2 = await decretsLLMXat(
        SYSTEM_CREUAMENT,
        [
          { role: "user", content: prompt },
          { role: "assistant", content: (r.text || "(resposta buida)").slice(0, 8000) },
          { role: "user", content: missatgeCorreccio(problemes) },
        ],
        opts
      ).catch(() => null);
      const j2 = r2 ? repararJson(r2.text) : null;
      if (j2 && (!json || problemesSortida(j2, sel, { nomesRelacions: true }).length < problemes.length)) json = j2;
    }
    if (!json) throw new Error("El model no ha retornat un JSON vàlid");
    relacions = normalitzarRelacionsPle(json.relacionsPle, sel);
  }

  const alertes = sincronitzarAlertesContradiccio(alertesSenseContradiccionsPrevies(a), relacions);
  const nova: AnalisiDecretIA = { ...a, relacionsPle: relacions, alertes };
  // Si mentrestant s'ha reanalitzat el decret, aquest creuament ja no val
  const fet = await prisma.municipiDecret.updateMany({
    where: { id, iaEstat: "COMPLETAT", iaAt: d.iaAt },
    data: { ia: nova as unknown as Prisma.InputJsonValue, numAlertes: alertes.length },
  });
  if (!fet.count) return;
  await sincronitzarSeguimentDecret(d.espaiId, decretSeguiment(d), relacions).catch((err) =>
    logger.warn({ err: String(err), decretId: id }, "[decrets-ple] No s'ha pogut actualitzar el seguiment dels compromisos")
  );
}
