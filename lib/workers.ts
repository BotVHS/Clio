/**
 * Workers BullMQ — corren dins el mateix procés Node de l'app (com els
 * crons de instrumentation-node.ts), no en un contenidor separat, ja que el
 * desplegament actual és d'una sola instància.
 */
import { Worker, type Job } from "bullmq";
import { createQueueConnection, isRedisConfigured } from "./redis";
import { logger } from "./logger";
import { prisma } from "./prisma";
import { processNodeAsync } from "./drive-ia";
import { reindexNodeChunksFromDb } from "./drive-chunks-index";
import { startDrivePdfWorker } from "./drive-pdf-jobs";
import {
  generateEmbedding,
  buildEmbeddingText,
  buildEmbeddingTextPR,
  getEmbeddingProvider,
} from "./embeddings";
import { textEmbeddingDecret } from "./municipi-decrets-ia";
import { indexIntervencio, indexPropostaResolucio } from "./meilisearch";
import type { OcrJobData, EmbeddingsJobData, ReindexJobData } from "./queue";
import type { Prisma } from "@prisma/client";

let started = false;

async function processEmbeddingsJob(job: Job<EmbeddingsJobData>): Promise<void> {
  const { model, id } = job.data;
  if (model === "drive-chunks") {
    await reindexNodeChunksFromDb(id);
    return;
  }
  const { model: embeddingModel } = getEmbeddingProvider();

  if (model === "intervencio") {
    const item = await prisma.intervencio.findUnique({
      where: { id },
      select: {
        id: true, politic: true, tipusIntervencio: true, tipusSessio: true,
        resum: true, textComplet: true, temesPrincipals: true, tags: true,
        comissio: { select: { nom: true } },
      },
    });
    if (!item) return;
    const text = buildEmbeddingText(item);
    if (!text.trim()) return;
    const vector = await generateEmbedding(text);
    await prisma.intervencio.update({
      where: { id },
      data: { embedding: vector as unknown as Prisma.InputJsonValue, embeddingModel, embeddingAt: new Date() },
    });
  } else if (model === "proposta") {
    const item = await prisma.propostaResolucio.findUnique({
      where: { id },
      select: { id: true, titol: true, numero: true, resum: true, contingut: true, temesPrincipals: true, tags: true },
    });
    if (!item) return;
    const text = buildEmbeddingTextPR(item);
    if (!text.trim()) return;
    const vector = await generateEmbedding(text);
    await prisma.propostaResolucio.update({
      where: { id },
      data: { embedding: vector as unknown as Prisma.InputJsonValue, embeddingModel, embeddingAt: new Date() },
    });
  } else if (model === "municipi") {
    const item = await prisma.municipiDecret.findUnique({
      where: { id },
      select: {
        id: true, titol: true, numero: true, ajuntament: true, alcalde: true,
        resum: true, contingut: true, temesPrincipals: true, tags: true, ia: true,
      },
    });
    if (!item) return;
    // Enriquit amb l'anàlisi IA (categoria, fets, beneficiaris) si n'hi ha
    const text = textEmbeddingDecret(item);
    if (!text.trim()) return;
    const vector = await generateEmbedding(text);
    await prisma.municipiDecret.update({
      where: { id },
      data: { embedding: vector as unknown as Prisma.InputJsonValue, embeddingModel, embeddingAt: new Date() },
    });
  }
}

async function processReindexJob(job: Job<ReindexJobData>): Promise<void> {
  const { model, id } = job.data;

  if (model === "intervencio") {
    const item = await prisma.intervencio.findUnique({ where: { id }, include: { comissio: true } });
    if (!item) return;
    await indexIntervencio(item);
  } else if (model === "proposta") {
    const item = await prisma.propostaResolucio.findUnique({ where: { id } });
    if (!item) return;
    await indexPropostaResolucio(item);
  }
}

/** Registra i arrenca els workers BullMQ. Idempotent — no fa res si ja s'han arrencat o si Redis no està configurat. */
export function startWorkers(): void {
  if (started) return;
  if (!isRedisConfigured()) {
    logger.warn("[workers] REDIS_URL no configurat — cua de feines en segon pla desactivada (OCR/embeddings/reindex es queden sense cua)");
    return;
  }

  const connection = createQueueConnection();
  if (!connection) return;
  started = true;

  const ocrWorker = new Worker<OcrJobData>(
    "ocr",
    (job) => processNodeAsync(job.data.nodeId),
    { connection, concurrency: 2 }
  );
  ocrWorker.on("failed", (job, err) => logger.error({ err, jobId: job?.id, data: job?.data }, "[workers:ocr] job failed"));

  const embeddingsWorker = new Worker<EmbeddingsJobData>(
    "embeddings",
    processEmbeddingsJob,
    { connection, concurrency: 3 }
  );
  embeddingsWorker.on("failed", (job, err) => logger.error({ err, jobId: job?.id, data: job?.data }, "[workers:embeddings] job failed"));

  const reindexWorker = new Worker<ReindexJobData>(
    "reindex",
    processReindexJob,
    { connection, concurrency: 5 }
  );
  reindexWorker.on("failed", (job, err) => logger.error({ err, jobId: job?.id, data: job?.data }, "[workers:reindex] job failed"));

  void import("./drive-compromisos-queue").then((m) => m.startDriveCompromisosWorker());
  startDrivePdfWorker(); // eines PDF del Drive (lib/drive-pdf-jobs)

  logger.info("[workers] Cua de feines en segon pla iniciada (ocr, embeddings, reindex)");
}
