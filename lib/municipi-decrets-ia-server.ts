/**
 * Pipeline d'anàlisi IA profunda dels decrets d'alcaldia. NOMÉS servidor.
 *
 *   encuarDecrets → iaEstat PENDENT → cua (BullMQ "municipi-decrets-ia" amb
 *   Redis; si no, cua en memòria) → analitzarDecret: PROCESSANT → crida al
 *   model propi a RunPod (o al proveïdor general) amb el text íntegre i el
 *   context del municipi (decrets anteriors dels mateixos beneficiaris) →
 *   COMPLETAT (camps desnormalitzats + embedding) o ERROR (després de 3 intents).
 *
 * En reiniciar Clio, els decrets PENDENT/PROCESSANT es tornen a encuar
 * (startDecretsIaWorker, des d'instrumentation-node.ts).
 *
 * Variables d'entorn: DECRETS_IA_CONCURRENCIA (6), DECRETS_IA_MAX_CHARS (300000)
 * i les del client (lib/runpod-llm.ts).
 */

import { Queue, Worker } from "bullmq";
import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { logger } from "./logger";
import { createQueueConnection } from "./redis";
import { decretsLLM, proveidorDecrets } from "./runpod-llm";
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
  type IaEstat,
} from "./municipi-decrets-ia";

// ─── Configuració ─────────────────────────────────────────────────────────────

function intEnv(name: string, def: number, min: number, max: number): number {
  const v = parseInt(process.env[name] ?? "", 10);
  return Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : def;
}

export function decretsConcurrencia(): number {
  return intEnv("DECRETS_IA_CONCURRENCIA", 6, 1, 32);
}

const INTENTS = 3;
const MIN_TEXT = 50;

export interface EstatConfiguracioIa {
  configurat: boolean;
  proveidor: "runpod" | "reserva" | null;
  model: string | null;
}

export function configuracioIa(): EstatConfiguracioIa {
  const p = proveidorDecrets();
  return { configurat: !!p, proveidor: p?.proveidor ?? null, model: p?.model ?? null };
}

function maxChars(proveidor: "runpod" | "reserva"): number {
  // El proveïdor general (API externa / Ollama) no té el context llarg del model propi
  return proveidor === "runpod" ? intEnv("DECRETS_IA_MAX_CHARS", 300_000, 10_000, 1_000_000) : 60_000;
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
      fitxerNom: true, contingut: true, resum: true, tags: true,
      espai: { select: { nom: true } },
    },
  });
  if (!d) return;

  const fallar = (msg: string) =>
    prisma.municipiDecret.update({ where: { id }, data: { iaEstat: "ERROR", iaError: msg.slice(0, 500) } }).catch(() => null);

  const conf = proveidorDecrets();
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
    const prompt = construirPromptAnalisi(
      { titol: d.titol, numero: d.numero, data: d.data, ajuntament: d.ajuntament, fitxerNom: d.fitxerNom, contingut: d.contingut },
      { municipi: d.espai.nom, beneficiaris },
      maxChars(conf.proveidor)
    );

    let darrerError: unknown = null;
    let resultat: { json: Record<string, unknown>; model: string } | null = null;
    for (let intent = 0; intent < INTENTS && !resultat; intent++) {
      if (intent > 0) await espera(3000 * intent);
      try {
        const r = await decretsLLM(SYSTEM_ANALISI, prompt, { json: true, temperature: 0.2, maxTokens: 6000, thinking: false });
        const json = repararJson(r.text);
        if (!json) throw new Error("El model no ha retornat un JSON vàlid");
        resultat = { json, model: r.model };
      } catch (e) {
        darrerError = e;
        logger.warn({ err: errorText(e), decretId: id, intent: intent + 1 }, "[decrets-ia] Intent fallit");
      }
    }
    if (!resultat) {
      await fallar(errorText(darrerError));
      return;
    }

    const a = normalitzarAnalisi(resultat.json, { titol: d.titol, resum: d.resum });
    const novaData = dataDeAnalisi(a);
    const ara = new Date();
    await prisma.municipiDecret.update({
      where: { id },
      data: {
        ia: a as unknown as Prisma.InputJsonValue,
        iaEstat: "COMPLETAT",
        iaError: null,
        iaModel: resultat.model,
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

    await regenerarEmbedding(id);
  } catch (e) {
    logger.error({ err: e, decretId: id }, "[decrets-ia] Error inesperat");
    await fallar(errorText(e));
  }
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

let queue: Queue<{ decretId: string }> | null | undefined;
function getQueue(): Queue<{ decretId: string }> | null {
  if (queue !== undefined) return queue;
  const connection = createQueueConnection();
  queue = connection
    ? new Queue<{ decretId: string }>(QUEUE_NAME, {
        connection,
        // Els reintents els fa analitzarDecret (desa ERROR ell mateix)
        defaultJobOptions: { attempts: 1, removeOnComplete: { age: 3600, count: 2000 }, removeOnFail: { age: 86400 } },
      })
    : null;
  return queue;
}

// Cua en memòria (sense Redis)
const pendents: string[] = [];
const pendentsSet = new Set<string>();
const enCurs = new Set<string>();

function bombejar(): void {
  while (enCurs.size < decretsConcurrencia() && pendents.length) {
    const id = pendents.shift()!;
    pendentsSet.delete(id);
    if (enCurs.has(id)) continue;
    enCurs.add(id);
    analitzarDecret(id)
      .catch((err) => logger.error({ err, decretId: id }, "[decrets-ia] Error inesperat"))
      .finally(() => {
        enCurs.delete(id);
        bombejar();
      });
  }
}

async function afegirACua(ids: string[]): Promise<void> {
  if (!ids.length) return;
  const q = getQueue();
  if (q) {
    startDecretsIaWorker();
    const marca = Date.now();
    await q.addBulk(ids.map((decretId) => ({ name: "decret", data: { decretId }, opts: { jobId: `dia-${decretId}-${marca}` } })));
    return;
  }
  for (const id of ids) {
    if (pendentsSet.has(id) || enCurs.has(id)) continue;
    pendents.push(id);
    pendentsSet.add(id);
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

/** Encua els decrets acabats d'importar si hi ha cap model configurat (no falla mai). */
export async function encuarImportats(espaiId: string, ids: string[]): Promise<number> {
  if (!ids.length || !proveidorDecrets()) return 0;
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
    ...configuracioIa(),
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
    const worker = new Worker<{ decretId: string }>(QUEUE_NAME, (job) => analitzarDecret(job.data.decretId), {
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
    const jaEncuats = new Set(jobs.map((j) => j?.data?.decretId).filter(Boolean));
    ids = ids.filter((id) => !jaEncuats.has(id));
  }
  await afegirACua(ids);
  if (ids.length) logger.info({ n: ids.length }, "[decrets-ia] Decrets pendents represos");
}
