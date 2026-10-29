/**
 * Pipeline d'anàlisi IA profunda dels decrets d'alcaldia. NOMÉS servidor.
 *
 *   encuarDecrets → iaEstat PENDENT → cua (BullMQ "municipi-decrets-ia" amb
 *   Redis; si no, cua en memòria) → analitzarDecret: PROCESSANT → crida al
 *   model propi a RunPod (o al proveïdor general) amb el text íntegre i el
 *   context del municipi (decrets anteriors dels mateixos beneficiaris i acords
 *   del ple / compromisos preseleccionats, lib/municipi-decrets-ple.ts) →
 *   COMPLETAT (camps desnormalitzats + embedding + seguiment dels compromisos
 *   relacionats) o ERROR (després de 3 intents).
 *
 * Recreuament amb els plens (encuarCreuament): feina lleugera que només torna a
 * creuar la fitxa dels decrets ja analitzats amb els acords i compromisos actuals.
 *
 * En reiniciar Clio, els decrets PENDENT/PROCESSANT es tornen a encuar
 * (startDecretsIaWorker, des d'instrumentation-node.ts).
 *
 * Variables d'entorn: DECRETS_IA_CONCURRENCIA (16), DECRETS_IA_MAX_CHARS (opcional)
 * i les del client (lib/runpod-llm.ts).
 */

import { Queue, Worker } from "bullmq";
import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { logger } from "./logger";
import { createQueueConnection } from "./redis";
import { decretsLLM, decretsLLMXat, motiuSenseRunpod, pressupostCaracters, proveidorDecrets, type PreferenciaIA, type ProveidorConcret } from "./runpod-llm";
import { preferenciaIaEspai } from "./municipi-ia-config";
import { ambRelacionsPle, blocCandidatsPle, missatgeCorreccio, normalitzarRelacionsPle, problemesSortida, type CandidatRef } from "./municipi-decrets-ple";
import { candidatsPleEspai, creuarDecret, decretSeguiment, preseleccionarCandidatsPle, sincronitzarSeguimentDecret } from "./municipi-decrets-ple-server";
import {
  SYSTEM_ANALISI,
  candidatsBeneficiari,
  construirPromptAnalisi,
  dataDeAnalisi,
  estructuraLegacy,
  normalitzarAnalisi,
  repararJson,
  textEmbeddingDecret,
  type ContextBeneficiari,
  type DecretPrevi,
  llegirAnalisi,
  type AnalisiDecretIA,
  type IaEstat,
} from "./municipi-decrets-ia";
import { corregeixDataIA, extreuDataDecret, extreuNumeroDecret } from "./municipi-decrets-text";

// ─── Configuració ─────────────────────────────────────────────────────────────

function intEnv(name: string, def: number, min: number, max: number): number {
  const v = parseInt(process.env[name] ?? "", 10);
  return Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : def;
}

export function decretsConcurrencia(): number {
  return intEnv("DECRETS_IA_CONCURRENCIA", 16, 1, 32);
}

const INTENTS = 3;
const MIN_TEXT = 50;

export interface EstatConfiguracioIa {
  configurat: boolean;
  proveidor: "runpod" | "reserva" | null;
  model: string | null;
  /** Per què no s'usa RunPod (null si s'usa) */
  motiuSenseRunpod: string | null;
  /** Preferència de l'espai (Configuració → Model d'IA) */
  preferit: PreferenciaIA;
  /** El model triat no està disponible: s'usa l'automàtic */
  substitut: boolean;
}

export function configuracioIa(preferit: PreferenciaIA = "AUTO"): EstatConfiguracioIa {
  const p = proveidorDecrets(preferit);
  return {
    configurat: !!p, proveidor: p?.proveidor ?? null, model: p?.model ?? null,
    motiuSenseRunpod: p?.proveidor === "runpod" ? null : preferit === "AUTO" || preferit === "RUNPOD" ? motiuSenseRunpod() : null,
    preferit, substitut: !!p?.substitut,
  };
}

/** configuracioIa amb la preferència de l'espai. */
export async function configuracioIaEspai(espaiId: string): Promise<EstatConfiguracioIa> {
  return configuracioIa(await preferenciaIaEspai(espaiId));
}

/**
 * Caràcters de decret que s'envien: tot el que hi cap al context del model,
 * descomptant la sortida i el context del municipi (beneficiaris, acords del ple).
 * DECRETS_IA_MAX_CHARS el pot limitar expressament.
 */
function maxChars(id: ProveidorConcret): number {
  const cap = Math.max(10_000, pressupostCaracters(id, 6_000) - 40_000);
  const env = intEnv("DECRETS_IA_MAX_CHARS", 0, 0, 5_000_000);
  return env > 0 ? Math.min(env, cap) : cap;
}

function errorText(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e);
  return m.slice(0, 500) || "Error desconegut";
}

// ─── Context del municipi ─────────────────────────────────────────────────────

/** Decrets anteriors del mateix municipi que esmenten els possibles beneficiaris (cerca determinista). */
async function contextBeneficiaris(espaiId: string, id: string, contingut: string): Promise<ContextBeneficiari[]> {
  const { nifs, noms } = candidatsBeneficiari(contingut);
  const claus = [...nifs, ...noms].slice(0, 6);
  const out: ContextBeneficiari[] = [];
  for (const clau of claus) {
    const rows = await prisma.municipiDecret.findMany({
      where: { espaiId, id: { not: id }, contingut: { contains: clau, mode: "insensitive" } },
      orderBy: { data: "desc" },
      take: 20,
      select: { numero: true, data: true, titol: true, importTotal: true, categoria: true, ia: true },
    });
    const decrets: DecretPrevi[] = rows.map((r) => {
      const ia = r.ia as { contracteMenor?: unknown } | null;
      return {
        numero: r.numero,
        data: r.data.toISOString().slice(0, 10),
        titol: r.titol,
        importTotal: r.importTotal,
        contracteMenor: typeof ia?.contracteMenor === "boolean" ? ia.contracteMenor : null,
        categoria: r.categoria,
      };
    });
    out.push({ clau, decrets });
  }
  return out;
}

// ─── Anàlisi d'un decret ──────────────────────────────────────────────────────

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Analitza un decret encuat (PENDENT/PROCESSANT). Idempotent: si ja no hi és o ja no és pendent, no fa res. */
export async function analitzarDecret(id: string): Promise<void> {
  const marcat = await prisma.municipiDecret.updateMany({
    where: { id, iaEstat: { in: ["PENDENT", "PROCESSANT"] } },
    data: { iaEstat: "PROCESSANT", iaError: null },
  });
  if (!marcat.count) return;

  const d = await prisma.municipiDecret.findUnique({
    where: { id },
    select: {
      id: true, espaiId: true, titol: true, numero: true, data: true, ajuntament: true, alcalde: true,
      fitxerNom: true, contingut: true, resum: true, tags: true, temesPrincipals: true, embedding: true, embeddingModel: true,
      espai: { select: { nom: true } },
    },
  });
  if (!d) return;

  const fallar = (msg: string) =>
    prisma.municipiDecret.update({ where: { id }, data: { iaEstat: "ERROR", iaError: msg.slice(0, 500) } }).catch(() => null);

  const preferit = await preferenciaIaEspai(d.espaiId);
  const conf = proveidorDecrets(preferit);
  if (!conf) {
    await fallar("No hi ha cap model d'IA configurat (RunPod o proveïdor general)");
    return;
  }
  if (!d.contingut || d.contingut.trim().length < MIN_TEXT) {
    await fallar("El decret no té prou text per analitzar (cal un PDF amb text o OCR)");
    return;
  }

  try {
    const beneficiaris = await contextBeneficiaris(d.espaiId, d.id, d.contingut).catch((err) => {
      logger.warn({ err, decretId: id }, "[decrets-ia] No s'ha pogut obtenir el context del municipi");
      return [] as ContextBeneficiari[];
    });
    // Creuament amb els plens: acords aprovats i compromisos preseleccionats
    const candidatsPle: CandidatRef[] = await preseleccionarCandidatsPle(d.espaiId, {
      titol: d.titol, resum: d.resum, temes: d.temesPrincipals, etiquetes: d.tags, extracte: d.contingut.slice(0, 3000), data: d.data,
      embedding: d.embedding, embeddingModel: d.embeddingModel,
    }).catch((err) => {
      logger.warn({ err: errorText(err), decretId: id }, "[decrets-ia] No s'han pogut preseleccionar acords i compromisos del ple");
      return [] as CandidatRef[];
    });
    const prompt = construirPromptAnalisi(
      // Data i número tornats a extreure del text: la data desada pot ser la d'importació (fallback)
      { titol: d.titol, numero: extreuNumeroDecret(d.contingut) ?? d.numero, data: extreuDataDecret(d.contingut), ajuntament: d.ajuntament, fitxerNom: d.fitxerNom, contingut: d.contingut },
      { municipi: d.espai.nom, beneficiaris, candidatsPle: blocCandidatsPle(candidatsPle) },
      maxChars(conf.id)
    );

    const opcionsLlm = { json: true, temperature: 0.2, maxTokens: 6000, thinking: false, preferit };
    let darrerError: unknown = null;
    let resultat: { json: Record<string, unknown>; model: string } | null = null;
    let corregit = false;
    for (let intent = 0; intent < INTENTS && !resultat; intent++) {
      if (intent > 0) await espera(3000 * intent);
      try {
        const r = await decretsLLM(SYSTEM_ANALISI, prompt, opcionsLlm);
        let json = repararJson(r.text);
        let model = r.model;
        let problemes = problemesSortida(json, candidatsPle);
        // Un sol reintent amb retroacció: la resposta anterior i la llista d'errors
        if (problemes.length && !corregit) {
          corregit = true;
          try {
            const r2 = await decretsLLMXat(
              SYSTEM_ANALISI,
              [
                { role: "user", content: prompt },
                { role: "assistant", content: (r.text || "(resposta buida)").slice(0, 16_000) },
                { role: "user", content: missatgeCorreccio(problemes) },
              ],
              opcionsLlm
            );
            const j2 = repararJson(r2.text);
            const p2 = problemesSortida(j2, candidatsPle);
            if (j2 && (!json || p2.length < problemes.length)) {
              json = j2;
              model = r2.model;
              problemes = p2;
            }
          } catch (e) {
            logger.warn({ err: errorText(e), decretId: id }, "[decrets-ia] Correcció fallida: es manté la primera resposta");
          }
        }
        if (!json) throw new Error("El model no ha retornat un JSON vàlid");
        if (problemes.length) logger.info({ decretId: id, problemes }, "[decrets-ia] Sortida amb problemes menors (normalitzada)");
        resultat = { json, model };
      } catch (e) {
        darrerError = e;
        logger.warn({ err: errorText(e), decretId: id, intent: intent + 1 }, "[decrets-ia] Intent fallit");
      }
    }
    if (!resultat) {
      await fallar(errorText(darrerError));
      return;
    }

    const relacions = normalitzarRelacionsPle(resultat.json.relacionsPle, candidatsPle);
    const a0 = ambRelacionsPle(normalitzarAnalisi(resultat.json, { titol: d.titol, resum: d.resum }), relacions);
    // La IA pot girar dia i mes (llegir 10/06/2026 com a 6 d'octubre): mana el text
    const a = { ...a0, data: corregeixDataIA(a0.data, d.contingut) };
    await desarAnalisiDecret(d, a, resultat.model);
    await regenerarEmbedding(id);
  } catch (e) {
    logger.error({ err: e, decretId: id }, "[decrets-ia] Error inesperat");
    await fallar(errorText(e));
  }
}

/** Desa una anàlisi ja normalitzada: camps desnormalitzats + seguiment dels compromisos relacionats. */
async function desarAnalisiDecret(
  d: { id: string; espaiId: string; titol: string; numero: string | null; data: Date; resum: string | null },
  a: AnalisiDecretIA,
  model: string
): Promise<void> {
  const id = d.id;
  const novaData = dataDeAnalisi(a);
  const ara = new Date();
  await prisma.municipiDecret.update({
    where: { id },
    data: {
      ia: a as unknown as Prisma.InputJsonValue,
      iaEstat: "COMPLETAT",
      iaError: null,
      iaModel: model,
      iaAt: ara,
      categoria: a.categoria,
      importTotal: a.importTotal,
      rellevancia: a.rellevancia,
      numAlertes: a.alertes.length,
      // Mateixos camps que omplia el processament antic (process-ai)
      titol: a.titol || d.titol,
      resum: a.resum || d.resum,
      temesPrincipals: a.temes,
      tags: a.etiquetes,
      ...(a.numero && { numero: a.numero }),
      ...(novaData && { data: novaData }),
      ...(a.ajuntament && { ajuntament: a.ajuntament }),
      ...(a.signant && { alcalde: a.signant }),
      estructura: estructuraLegacy(a) as Prisma.InputJsonValue,
      processedAt: ara,
    },
  });

  await sincronitzarSeguimentDecret(d.espaiId, decretSeguiment({ id, numero: a.numero || d.numero, data: novaData ?? d.data, titol: a.titol || d.titol }), a.relacionsPle).catch((err) =>
    logger.warn({ err: errorText(err), decretId: id }, "[decrets-ia] No s'ha pogut actualitzar el seguiment dels compromisos")
  );
}

/**
 * Anàlisi feta FORA de Clio (p. ex. una IA via MCP): es normalitza amb el mateix
 * esquema que la del model propi i es desa igual. Les relacions amb el ple no
 * es poden validar sense la preselecció de candidats: es conserven les de
 * l'anàlisi anterior i, si hi ha model configurat, s'encua el recreuament.
 */
export async function desarAnalisiExternaDecret(id: string, raw: unknown, model: string): Promise<{ analisi: AnalisiDecretIA; creuamentEncuat: boolean }> {
  const d = await prisma.municipiDecret.findUnique({
    where: { id },
    select: { id: true, espaiId: true, titol: true, numero: true, data: true, resum: true, contingut: true, ia: true },
  });
  if (!d) throw new Error("Decret no trobat");
  const previes = llegirAnalisi(d.ia)?.relacionsPle ?? [];
  const a0 = ambRelacionsPle(normalitzarAnalisi(raw, { titol: d.titol, resum: d.resum }), previes);
  const a = { ...a0, data: d.contingut ? corregeixDataIA(a0.data, d.contingut) : a0.data };
  await desarAnalisiDecret(d, a, model);
  await regenerarEmbedding(id);
  let creuamentEncuat = false;
  if (proveidorDecrets(await preferenciaIaEspai(d.espaiId)) && (await candidatsPleEspai(d.espaiId)).length) {
    await afegirACua([id], "creuament").then(() => (creuamentEncuat = true)).catch(() => null);
  }
  return { analisi: a, creuamentEncuat };
}

/** Regenera l'embedding d'uns decrets (després d'editar-ne el text o les dades). */
export async function regenerarEmbeddingsDecrets(ids: string[]): Promise<void> {
  for (const id of ids) await regenerarEmbedding(id);
}

/**
 * Embeddings dels decrets acabats d'importar, perquè el cercador semàntic els
 * trobi de seguida (l'anàlisi IA, si n'hi ha, el regenera després amb el text
 * enriquit). Amb Redis van a la cua; sense, es fan en segon pla d'un en un.
 */
export async function encuarEmbeddingsDecrets(ids: string[]): Promise<void> {
  if (!ids.length) return;
  try {
    const { embeddingsQueue, PRIORITY_BULK } = await import("./queue");
    if (embeddingsQueue) {
      await embeddingsQueue.addBulk(ids.map((id) => ({ name: "municipi", data: { model: "municipi" as const, id }, opts: { priority: PRIORITY_BULK } })));
      return;
    }
  } catch (err) {
    logger.warn({ err: errorText(err) }, "[decrets-ia] No s'han pogut encuar els embeddings dels importats");
  }
  void (async () => {
    for (const id of ids) await regenerarEmbedding(id);
  })();
}

/** Regenera l'embedding del decret (model d'embeddings habitual) amb el text enriquit. */
async function regenerarEmbedding(id: string): Promise<void> {
  try {
    const { embeddingsQueue, PRIORITY_BULK } = await import("./queue");
    if (embeddingsQueue) {
      await embeddingsQueue.add("municipi", { model: "municipi", id }, { priority: PRIORITY_BULK });
      return;
    }
    const { generateEmbedding, getEmbeddingProvider } = await import("./embeddings");
    const item = await prisma.municipiDecret.findUnique({
      where: { id },
      select: { titol: true, numero: true, ajuntament: true, alcalde: true, resum: true, contingut: true, temesPrincipals: true, tags: true, ia: true },
    });
    if (!item) return;
    const text = textEmbeddingDecret(item);
    if (!text.trim()) return;
    const vector = await generateEmbedding(text);
    await prisma.municipiDecret.update({
      where: { id },
      data: { embedding: vector as unknown as Prisma.InputJsonValue, embeddingModel: getEmbeddingProvider().model, embeddingAt: new Date() },
    });
  } catch (err) {
    // Sense embedding, el decret continua sent cercable per paraules i categoria
    logger.warn({ err: errorText(err), decretId: id }, "[decrets-ia] No s'ha pogut regenerar l'embedding");
  }
}

// ─── Cua ──────────────────────────────────────────────────────────────────────

const QUEUE_NAME = "municipi-decrets-ia";

/** Feina de la cua: anàlisi completa (per defecte) o només el creuament amb els plens */
interface FeinaDecret {
  decretId: string;
  mode?: "analisi" | "creuament";
}

function executar(f: FeinaDecret): Promise<void> {
  return f.mode === "creuament" ? creuarDecret(f.decretId) : analitzarDecret(f.decretId);
}

let queue: Queue<FeinaDecret> | null | undefined;
function getQueue(): Queue<FeinaDecret> | null {
  if (queue !== undefined) return queue;
  const connection = createQueueConnection();
  queue = connection
    ? new Queue<FeinaDecret>(QUEUE_NAME, {
        connection,
        // Els reintents els fa analitzarDecret (desa ERROR ell mateix)
        defaultJobOptions: { attempts: 1, removeOnComplete: { age: 3600, count: 2000 }, removeOnFail: { age: 86400 } },
      })
    : null;
  return queue;
}

// Cua en memòria (sense Redis). Clau: id (anàlisi) o "c:" + id (creuament)
const pendents: string[] = [];
const pendentsSet = new Set<string>();
const enCurs = new Set<string>();

function feinaDeClau(clau: string): FeinaDecret {
  return clau.startsWith("c:") ? { decretId: clau.slice(2), mode: "creuament" } : { decretId: clau };
}

function bombejar(): void {
  while (enCurs.size < decretsConcurrencia() && pendents.length) {
    const clau = pendents.shift()!;
    pendentsSet.delete(clau);
    if (enCurs.has(clau)) continue;
    enCurs.add(clau);
    const f = feinaDeClau(clau);
    executar(f)
      .catch((err) => logger.error({ err, decretId: f.decretId, mode: f.mode }, "[decrets-ia] Error inesperat"))
      .finally(() => {
        enCurs.delete(clau);
        bombejar();
      });
  }
}

async function afegirACua(ids: string[], mode: FeinaDecret["mode"] = "analisi"): Promise<void> {
  if (!ids.length) return;
  const q = getQueue();
  if (q) {
    startDecretsIaWorker();
    const marca = Date.now();
    const prefix = mode === "creuament" ? "dcr" : "dia";
    await q.addBulk(
      ids.map((decretId) => ({
        name: mode === "creuament" ? "creuament" : "decret",
        data: mode === "creuament" ? { decretId, mode } : { decretId },
        opts: { jobId: `${prefix}-${decretId}-${marca}` },
      }))
    );
    return;
  }
  for (const id of ids) {
    const clau = mode === "creuament" ? `c:${id}` : id;
    if (pendentsSet.has(clau) || enCurs.has(clau)) continue;
    pendents.push(clau);
    pendentsSet.add(clau);
  }
  bombejar();
}

export type SeleccioDecrets = string[] | "pendents" | "tots";

const MAX_ENCUAR = 5000;

/**
 * Encua decrets per a l'anàlisi IA (iaEstat → PENDENT).
 *  - ids: aquests decrets (amb `force`, també els ja analitzats)
 *  - "pendents": els mai analitzats o amb error
 *  - "tots": tots (reanàlisi completa)
 * Els que ja són a la cua (PENDENT/PROCESSANT) no es dupliquen.
 */
export async function encuarDecrets(espaiId: string, sel: SeleccioDecrets, opts: { force?: boolean } = {}): Promise<number> {
  const enCua: IaEstat[] = ["PENDENT", "PROCESSANT"];
  const where: Prisma.MunicipiDecretWhereInput = { espaiId, contingut: { not: null } };
  if (Array.isArray(sel)) {
    where.id = { in: sel.slice(0, MAX_ENCUAR) };
    where.OR = opts.force
      ? [{ iaEstat: null }, { iaEstat: { notIn: enCua } }]
      : [{ iaEstat: null }, { iaEstat: "ERROR" }];
  } else if (sel === "pendents") {
    where.OR = [{ iaEstat: null }, { iaEstat: "ERROR" }];
  } else {
    where.OR = [{ iaEstat: null }, { iaEstat: { notIn: enCua } }];
  }
  const rows = await prisma.municipiDecret.findMany({ where, select: { id: true }, orderBy: { data: "asc" }, take: MAX_ENCUAR });
  if (!rows.length) return 0;
  const ids = rows.map((r) => r.id);
  await prisma.municipiDecret.updateMany({ where: { id: { in: ids } }, data: { iaEstat: "PENDENT", iaError: null } });
  await afegirACua(ids);
  return ids.length;
}

/**
 * Torna a creuar amb els plens els decrets ja analitzats (COMPLETAT): feina
 * lleugera (fitxa del decret + acords i compromisos candidats), sense tornar a
 * enviar el text sencer. Útil després d'acceptar anàlisis de plens noves.
 */
export async function encuarCreuament(espaiId: string): Promise<number> {
  if (!(await candidatsPleEspai(espaiId)).length) return 0;
  const rows = await prisma.municipiDecret.findMany({
    where: { espaiId, iaEstat: "COMPLETAT" },
    select: { id: true },
    orderBy: { data: "desc" },
    take: MAX_ENCUAR,
  });
  await afegirACua(rows.map((r) => r.id), "creuament");
  return rows.length;
}

/** Encua els decrets acabats d'importar si hi ha cap model configurat (no falla mai). */
export async function encuarImportats(espaiId: string, ids: string[]): Promise<number> {
  if (!ids.length || !proveidorDecrets(await preferenciaIaEspai(espaiId))) return 0;
  try {
    return await encuarDecrets(espaiId, ids);
  } catch (err) {
    logger.warn({ err, espaiId }, "[decrets-ia] No s'han pogut encuar els decrets importats");
    return 0;
  }
}

export interface ProgresIa extends EstatConfiguracioIa {
  total: number;
  perEstat: { SENSE: number; PENDENT: number; PROCESSANT: number; COMPLETAT: number; ERROR: number };
  /** Decrets que s'estan analitzant ara mateix */
  enCurs: number;
  /** Decrets sense text (no es poden analitzar) */
  senseText: number;
  errors: { id: string; titol: string; iaError: string | null }[];
  concurrencia: number;
}

export async function progresIa(espaiId: string): Promise<ProgresIa> {
  const [grups, senseText, errors] = await Promise.all([
    prisma.municipiDecret.groupBy({ by: ["iaEstat"], where: { espaiId }, _count: { _all: true } }),
    prisma.municipiDecret.count({ where: { espaiId, OR: [{ contingut: null }, { contingut: "" }] } }),
    prisma.municipiDecret.findMany({
      where: { espaiId, iaEstat: "ERROR" },
      orderBy: { updatedAt: "desc" },
      take: 5,
      select: { id: true, titol: true, iaError: true },
    }),
  ]);
  const perEstat = { SENSE: 0, PENDENT: 0, PROCESSANT: 0, COMPLETAT: 0, ERROR: 0 };
  let total = 0;
  for (const g of grups) {
    const n = g._count._all;
    total += n;
    const k = (g.iaEstat ?? "SENSE") as keyof typeof perEstat;
    if (k in perEstat) perEstat[k] += n;
    else perEstat.SENSE += n;
  }
  return {
    ...(await configuracioIaEspai(espaiId)),
    total,
    perEstat,
    enCurs: perEstat.PROCESSANT,
    senseText,
    errors,
    concurrencia: decretsConcurrencia(),
  };
}

let workerStarted = false;

/** Arrenca el worker BullMQ (idempotent) i reprèn els decrets que van quedar a mitges. */
export function startDecretsIaWorker(): void {
  if (workerStarted) return;
  workerStarted = true;
  const conn = createQueueConnection();
  if (conn) {
    const worker = new Worker<FeinaDecret>(QUEUE_NAME, (job) => executar(job.data), {
      connection: conn,
      concurrency: decretsConcurrencia(),
      // Una crida pot esperar l'arrencada en fred de la GPU (minuts): el lock es renova sol
      lockDuration: 120_000,
    });
    worker.on("failed", (job, err) => logger.error({ err, jobId: job?.id }, "[workers:municipi-decrets-ia] job failed"));
  }
  void recuperarDecrets().catch((err) => logger.warn({ err }, "[decrets-ia] No s'han pogut reprendre els decrets pendents"));
}

/** Després d'un reinici: torna a encuar els decrets PENDENT/PROCESSANT que no són a la cua. */
async function recuperarDecrets(): Promise<void> {
  const actius = await prisma.municipiDecret.findMany({
    where: { iaEstat: { in: ["PENDENT", "PROCESSANT"] } },
    select: { id: true },
    orderBy: { data: "asc" },
    take: 20_000,
  });
  if (!actius.length) return;
  // PROCESSANT orfes (el procés es va aturar a mitja crida) → PENDENT
  await prisma.municipiDecret.updateMany({ where: { iaEstat: "PROCESSANT" }, data: { iaEstat: "PENDENT" } });
  let ids = actius.map((a) => a.id);
  const q = getQueue();
  if (q) {
    const jobs = await q.getJobs(["waiting", "active", "delayed", "prioritized", "paused"]);
    const jaEncuats = new Set(jobs.filter((j) => j?.data?.mode !== "creuament").map((j) => j?.data?.decretId).filter(Boolean));
    ids = ids.filter((id) => !jaEncuats.has(id));
  }
  await afegirACua(ids);
  if (ids.length) logger.info({ n: ids.length }, "[decrets-ia] Decrets pendents represos");
}
