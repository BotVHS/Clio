/**
 * Cua BullMQ pròpia per a l'anàlisi de compromisos i coherència (feina llarga:
 * desenes de crides al LLM). Sense Redis, s'executa inline en segon pla.
 * El worker s'arrenca des de lib/workers.ts (startWorkers).
 */
import { Queue, Worker } from "bullmq";
import { createQueueConnection } from "./redis";
import { logger } from "./logger";
import { runAnalisiCompromisos } from "./drive-compromisos";

export interface CompromisosJobData {
  analisiId: string;
}

const QUEUE_NAME = "drive-compromisos";
const connection = createQueueConnection();

export const compromisosQueue = connection
  ? new Queue<CompromisosJobData>(QUEUE_NAME, {
      connection,
      // Un sol intent: el pipeline desa ERROR ell mateix i l'usuari el pot repetir
      defaultJobOptions: { attempts: 1, removeOnComplete: { age: 3600, count: 200 }, removeOnFail: { age: 86400 } },
    })
  : null;

/** Encua l'anàlisi (o l'executa inline en segon pla si no hi ha Redis). */
export async function enqueueAnalisiCompromisos(analisiId: string): Promise<"queue" | "inline"> {
  if (compromisosQueue) {
    // jobId amb sufix temporal: una anàlisi repetida (force) torna a encuar-se
    await compromisosQueue.add("analisi", { analisiId }, { jobId: `${analisiId}-${Date.now()}` });
    return "queue";
  }
  runAnalisiCompromisos(analisiId).catch((err) =>
    logger.error({ err, analisiId }, "[drive-compromisos] Error inline")
  );
  return "inline";
}

let started = false;

/** Arrenca el worker (idempotent). No fa res sense Redis. */
export function startDriveCompromisosWorker(): void {
  if (started) return;
  const conn = createQueueConnection();
  if (!conn) return;
  started = true;
  const worker = new Worker<CompromisosJobData>(QUEUE_NAME, (job) => runAnalisiCompromisos(job.data.analisiId), {
    connection: conn,
    concurrency: 1,
  });
  worker.on("failed", (job, err) =>
    logger.error({ err, jobId: job?.id, data: job?.data }, "[workers:drive-compromisos] job failed")
  );
}
