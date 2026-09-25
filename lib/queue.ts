/**
 * Cues BullMQ per a feines de fons pesades: OCR/IA de fitxers Drive,
 * generació d'embeddings i reindexació a Meilisearch. Un job per registre
 * (no per lot) perquè un fallo puntual es reintenti sol sense bloquejar
 * la resta ni obligar a repetir tot el lot.
 *
 * Totes les cues comparteixen una única connexió IORedis (recomanat per
 * BullMQ per no obrir una connexió per cua). Si REDIS_URL no està
 * configurat, les cues queden a `null` — les rutes que hi encuen han de
 * comprovar-ho i, si cal, fer un fallback (vegeu app/api/embeddings/*,
 * app/api/drive/nodes/[id]/process-ia, app/api/meilisearch/reindex).
 */
import { Queue, type JobsOptions } from "bullmq";
import { createQueueConnection } from "./redis";

// "drive-chunks": (re)genera els fragments RAG d'un fitxer Drive ja processat (backfill)
export type EmbeddingsModel = "intervencio" | "proposta" | "municipi" | "drive-chunks";
export type ReindexModel = "intervencio" | "proposta";

export interface OcrJobData {
  nodeId: string;
}
export interface EmbeddingsJobData {
  model: EmbeddingsModel;
  id: string;
}
export interface ReindexJobData {
  model: ReindexModel;
  id: string;
}

const defaultJobOptions: JobsOptions = {
  attempts: 3,
  backoff: { type: "exponential", delay: 5000 },
  removeOnComplete: { age: 3600, count: 500 },
  removeOnFail: { age: 86400 },
};

const connection = createQueueConnection();

export const ocrQueue = connection ? new Queue<OcrJobData>("ocr", { connection, defaultJobOptions }) : null;
export const embeddingsQueue = connection
  ? new Queue<EmbeddingsJobData>("embeddings", { connection, defaultJobOptions })
  : null;
export const reindexQueue = connection
  ? new Queue<ReindexJobData>("reindex", { connection, defaultJobOptions })
  : null;

export const queuesByName = {
  ocr: ocrQueue,
  embeddings: embeddingsQueue,
  reindex: reindexQueue,
} as const;

export type QueueName = keyof typeof queuesByName;
export const QUEUE_NAMES = Object.keys(queuesByName) as QueueName[];

/** Prioritat BullMQ: com més baix el número, més prioritat. Accions manuals abans que backfills massius. */
export const PRIORITY_MANUAL = 1;
export const PRIORITY_BULK = 10;
