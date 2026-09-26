/**
 * Execució de les eines PDF del Drive (NOMÉS servidor): permisos, lectura dels
 * fitxers d'origen (desxifrats si cal), càlcul (lib/drive-pdf-tools), desat del
 * resultat com a DriveNode nou i cua de feines.
 *
 * Regles:
 *   - canView (lib/drive-access) sobre CADA fitxer d'origen.
 *   - canEdit sobre la carpeta destí (resolveUploadTarget). Per defecte el
 *     resultat va al costat del primer fitxer d'origen; si allà no es pot
 *     escriure (p.ex. compartició de lectura), va a l'arrel personal de l'usuari.
 *   - La quota es carrega a qui paga la carpeta destí (UploadTarget.quotaUserId).
 *   - El node nou passa per createUploadedFileNode → IA/OCR + indexació.
 *
 * Cua: les operacions petites s'executen dins la petició; les grans (o la
 * compressió, que rasteritza) es posen a la cua BullMQ "drive-pdf" si hi ha
 * Redis, o s'executen en segon pla dins el procés (fallback) amb l'estat en
 * memòria. L'estat es consulta a GET /api/drive/pdf/jobs/<id>.
 */

import crypto from "crypto";
import { Queue, Worker, type Job } from "bullmq";
import type { Session } from "next-auth";
import { prisma } from "./prisma";
import { getNodeAccess } from "./drive-access";
import { resolvePhysicalPath, generatePhysicalPath, writeFile, deleteFile } from "./drive-storage";
import { readFileContent } from "./drive-preview";
import { reserveAndIncrementQuota, decrementUsed } from "./drive-quota";
import { sha256OfBuffer } from "./drive-hash";
import { audit } from "./audit-logger";
import { notifyDriveUpload } from "./notificacions-drive";
import { createQueueConnection } from "./redis";
import { logger } from "./logger";
import {
  checkFreeDiskSpace,
  createUploadedFileNode,
  hiddenTempPathFor,
  resolveUploadTarget,
  type UploadTarget,
} from "./drive-upload-server";
import {
  PDF_TOOLS_MAX_TOTAL_BYTES,
  PdfToolError,
  classifySource,
  compressPdf,
  extractPages,
  imagesToPdf,
  mergePdfs,
  outputPdfName,
  pagesLabel,
  pdfOpSourceIds,
  rotatePdf,
  splitPdf,
  baseName,
  type PdfOp,
} from "./drive-pdf-tools";

type SessionUser = Session["user"];
/** Instantània mínima de l'usuari que viatja amb la feina (el rol es refresca en executar) */
export interface PdfJobUser {
  id: string;
  email: string;
  name: string;
  role: SessionUser["role"];
}
export interface ReqInfo {
  ipAddress?: string | null;
  userAgent?: string | null;
}
export interface PdfOutputNode {
  id: string;
  nom: string;
  mida: string;
  parentId: string | null;
}
export interface PdfOpResult {
  nodes: PdfOutputNode[];
  /** true si el destí no era la carpeta del primer fitxer (sense permís d'escriptura) */
  destiAlternatiu?: boolean;
  /** Només compressió */
  midaOriginal?: string;
}

/** Per sota d'aquesta mida total d'entrada l'operació es fa dins la petició */
export const PDF_INLINE_MAX_BYTES = 20 * 1024 * 1024;

const toSessionUser = (u: PdfJobUser): SessionUser => ({ id: u.id, email: u.email, name: u.name, role: u.role });
export const jobUserOf = (u: SessionUser): PdfJobUser => ({ id: u.id, email: u.email, name: u.name, role: u.role });

// ─── Fonts ───────────────────────────────────────────────────────────────────

const SOURCE_SELECT = {
  id: true, nom: true, tipus: true, mimetype: true, mida: true, rutaFisica: true, eliminat: true,
  parentId: true, esCompartit: true, ownerId: true,
  encryptedFileKey: true, encryptionIV: true, encryptionAuthTag: true,
} as const;

export interface PdfSourceInfo {
  id: string;
  nom: string;
  kind: "pdf" | "image";
  mida: bigint;
  parentId: string | null;
  esCompartit: boolean;
  ownerId: string | null;
}

/**
 * Comprova els fitxers d'origen (existència, canView, tipus, mida total) sense
 * llegir-ne el contingut. Retorna la info en l'ordre demanat.
 */
export async function checkPdfSources(user: SessionUser | PdfJobUser, op: PdfOp): Promise<PdfSourceInfo[]> {
  const ids = pdfOpSourceIds(op);
  if (new Set(ids).size !== ids.length) throw new PdfToolError("Hi ha fitxers repetits");
  const rows = await prisma.driveNode.findMany({ where: { id: { in: ids } }, select: SOURCE_SELECT });
  const byId = new Map(rows.map((r) => [r.id, r]));
  const access = await getNodeAccess(user, ids);
  const out: PdfSourceInfo[] = [];
  let total = BigInt(0);
  for (const id of ids) {
    const n = byId.get(id);
    const acc = access.get(id);
    if (!n || n.eliminat || !acc || acc.trashed) throw new PdfToolError("Fitxer no trobat", 404, "NOT_FOUND");
    if (!acc.canView) throw new PdfToolError("Sense permisos", 403, "FORBIDDEN");
    if (n.tipus !== "FITXER" || !n.rutaFisica) throw new PdfToolError(`"${n.nom}" no és un fitxer`, 400, "BAD_REQUEST");
    const kind = classifySource(n.mimetype, n.nom);
    const wantsPdf = op.op !== "imatges-a-pdf";
    if (kind === "other" || (op.op === "imatges-a-pdf" && kind !== "image") || (wantsPdf && op.op !== "fusionar" && kind !== "pdf")) {
      throw new PdfToolError(
        op.op === "imatges-a-pdf" ? `"${n.nom}" no és una imatge` : `"${n.nom}" no és un PDF`,
        415,
        "UNSUPPORTED_TYPE"
      );
    }
    total += n.mida ?? BigInt(0);
    out.push({ id, nom: n.nom, kind, mida: n.mida ?? BigInt(0), parentId: n.parentId, esCompartit: n.esCompartit, ownerId: n.ownerId });
  }
  if (total > BigInt(PDF_TOOLS_MAX_TOTAL_BYTES)) {
    throw new PdfToolError(`Els fitxers sumen massa (màxim ${PDF_TOOLS_MAX_TOTAL_BYTES / 1024 / 1024} MB)`, 413, "TOO_LARGE");
  }
  return out;
}

async function readSource(id: string): Promise<Buffer> {
  const n = await prisma.driveNode.findUnique({ where: { id }, select: SOURCE_SELECT });
  if (!n?.rutaFisica) throw new PdfToolError("Fitxer físic no disponible", 404, "NOT_FOUND");
  try {
    return await readFileContent(resolvePhysicalPath(n.rutaFisica), n, n.nom);
  } catch {
    throw new PdfToolError(`No s'ha pogut llegir "${n.nom}"`, 404, "NOT_FOUND");
  }
}

// ─── Destí ───────────────────────────────────────────────────────────────────

/**
 * Carpeta destí: `parentId` explícit, o la del primer fitxer d'origen; si no s'hi
 * pot escriure, l'arrel personal de l'usuari.
 */
export async function resolvePdfDestination(
  user: SessionUser,
  first: Pick<PdfSourceInfo, "parentId" | "esCompartit" | "ownerId">,
  explicitParentId?: string
): Promise<{ target: UploadTarget; alternatiu: boolean }> {
  if (explicitParentId) {
    const res = await resolveUploadTarget(user, explicitParentId, false);
    if (!res.ok) throw new PdfToolError(res.error, res.status, res.code);
    return { target: res.value, alternatiu: false };
  }
  // Arrel: Espai Comú (només admin) o arrel personal pròpia
  const nextTo = first.parentId
    ? await resolveUploadTarget(user, first.parentId, first.esCompartit)
    : first.esCompartit
      ? await resolveUploadTarget(user, null, true)
      : first.ownerId === user.id
        ? await resolveUploadTarget(user, null, false)
        : null;
  if (nextTo?.ok) return { target: nextTo.value, alternatiu: false };
  const own = await resolveUploadTarget(user, null, false);
  if (!own.ok) throw new PdfToolError(own.error, own.status, own.code);
  return { target: own.value, alternatiu: true };
}

// ─── Desat ───────────────────────────────────────────────────────────────────

/** Desa un PDF generat com a DriveNode nou (quota, fitxer ocult → node, IA/indexació) */
export async function savePdfNode(user: SessionUser, target: UploadTarget, nom: string, data: Uint8Array): Promise<PdfOutputNode> {
  const buffer = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  const bytes = BigInt(buffer.length);
  const diskErr = await checkFreeDiskSpace(buffer.length);
  if (diskErr) throw new PdfToolError(diskErr.error, diskErr.status, diskErr.code);
  try {
    await reserveAndIncrementQuota(target.quotaUserId, bytes);
  } catch (err) {
    if ((err as Error).name === "QuotaExceededError") throw new PdfToolError("Quota insuficient", 413, "QUOTA_EXCEEDED");
    throw err;
  }
  const rutaFisica = generatePhysicalPath(nom, target.esCompartit ? null : target.ownerId, target.esCompartit, target.parentFolderPath);
  const tempPath = hiddenTempPathFor(rutaFisica);
  try {
    await writeFile(tempPath, buffer);
    const node = await createUploadedFileNode({
      user, nom, mimetype: "application/pdf", mida: bytes, rutaFisica, target, tempPath, sha256: sha256OfBuffer(buffer),
    });
    return { id: node.id, nom: node.nom, mida: bytes.toString(), parentId: target.parentId };
  } catch (err) {
    await deleteFile(tempPath).catch(() => null);
    await decrementUsed(target.quotaUserId, bytes).catch(() => null);
    throw err;
  }
}

async function finish(user: SessionUser, op: string, sources: string[], result: PdfOpResult, reqInfo: ReqInfo) {
  await audit({
    userId: user.id,
    userEmail: user.email,
    action: "DRIVE_FILE_UPLOAD",
    resource: "DriveNode",
    resourceId: result.nodes[0]?.id,
    details: { via: "pdf-tools", op, sources, outputs: result.nodes.map((n) => n.id), parentId: result.nodes[0]?.parentId ?? null },
    outcome: "SUCCESS",
    severity: "INFO",
    ...reqInfo,
  }).catch(() => null);
  const folderId = result.nodes[0]?.parentId;
  if (folderId) notifyDriveUpload({ folderId, count: result.nodes.length, actor: user }).catch(() => null);
}

// ─── Execució ────────────────────────────────────────────────────────────────

/** Executa una operació PDF de cap a peus (revalida permisos). */
export async function runPdfOp(user: SessionUser, op: PdfOp, reqInfo: ReqInfo = {}): Promise<PdfOpResult> {
  const sources = await checkPdfSources(user, op);
  const { target, alternatiu } = await resolvePdfDestination(user, sources[0], op.parentId);
  const first = sources[0];
  const outputs: { nom: string; bytes: Uint8Array }[] = [];
  let midaOriginal: string | undefined;

  switch (op.op) {
    case "fusionar": {
      const inputs = [];
      for (const s of sources) inputs.push({ kind: s.kind, bytes: await readSource(s.id), label: s.nom });
      const nom = outputPdfName(op.nom, `${baseName(first.nom)} (fusionat)`);
      outputs.push({ nom, bytes: await mergePdfs(inputs, { title: baseName(nom) }) });
      break;
    }
    case "imatges-a-pdf": {
      const images = [];
      for (const s of sources) images.push(await readSource(s.id));
      const nom = outputPdfName(op.nom, sources.length === 1 ? baseName(first.nom) : `${baseName(first.nom)} (imatges)`);
      outputs.push({ nom, bytes: await imagesToPdf(images, { greyscale: op.greyscale, title: baseName(nom) }) });
      break;
    }
    case "dividir": {
      const buf = await readSource(first.id);
      const base = baseName(op.nom || first.nom);
      if (op.mode === "extreure") {
        const r = await extractPages(buf, op.rangs, first.nom);
        outputs.push({ nom: `${base} (${pagesLabel(r.pages)}).pdf`, bytes: r.bytes });
      } else {
        for (const part of await splitPdf(buf, op.rangs, first.nom)) {
          outputs.push({ nom: `${base} (${pagesLabel(part.pages)}).pdf`, bytes: part.bytes });
        }
      }
      break;
    }
    case "rotar": {
      const buf = await readSource(first.id);
      outputs.push({ nom: outputPdfName(op.nom, `${baseName(first.nom)} (girat)`), bytes: await rotatePdf(buf, op.angle, op.rangs, first.nom) });
      break;
    }
    case "comprimir": {
      const buf = await readSource(first.id);
      const r = await compressPdf(buf, { level: op.nivell, greyscale: op.greyscale, label: first.nom });
      if (r.bytes.byteLength >= buf.length) {
        throw new PdfToolError("No s'ha pogut reduir la mida: el PDF ja és prou lleuger", 422, "NOT_SMALLER");
      }
      midaOriginal = String(buf.length);
      outputs.push({ nom: outputPdfName(op.nom, `${baseName(first.nom)} (comprimit)`), bytes: r.bytes });
      break;
    }
  }

  const nodes: PdfOutputNode[] = [];
  for (const o of outputs) nodes.push(await savePdfNode(user, target, o.nom, o.bytes));
  const result: PdfOpResult = { nodes, ...(alternatiu ? { destiAlternatiu: true } : {}), ...(midaOriginal ? { midaOriginal } : {}) };
  await finish(user, op.op, sources.map((s) => s.id), result, reqInfo);
  return result;
}

/** Cal cua? (compressió sempre; la resta, segons la mida d'entrada) */
export function shouldQueuePdfOp(op: PdfOp, sources: PdfSourceInfo[]): boolean {
  if (op.op === "comprimir") return true;
  const total = sources.reduce((a, s) => a + s.mida, BigInt(0));
  return total > BigInt(PDF_INLINE_MAX_BYTES);
}

// ─── Cua ─────────────────────────────────────────────────────────────────────

interface PdfJobData {
  user: PdfJobUser;
  op: PdfOp;
  reqInfo: ReqInfo;
}
export type PdfJobState = "pendent" | "processant" | "fet" | "error";
export interface PdfJobStatus {
  id: string;
  estat: PdfJobState;
  op: PdfOp["op"];
  result?: PdfOpResult;
  error?: string;
}

const QUEUE_NAME = "drive-pdf";
const g = globalThis as unknown as {
  __clioPdfQueue?: Queue<PdfJobData> | null;
  __clioPdfLocalJobs?: Map<string, PdfJobStatus & { userId: string; at: number }>;
  __clioPdfWorker?: boolean;
};

function getQueue(): Queue<PdfJobData> | null {
  if (g.__clioPdfQueue !== undefined) return g.__clioPdfQueue;
  const connection = createQueueConnection();
  g.__clioPdfQueue = connection
    ? new Queue<PdfJobData>(QUEUE_NAME, {
        connection,
        // No reintentar: una operació a mitges podria duplicar fitxers
        defaultJobOptions: { attempts: 1, removeOnComplete: { age: 86400, count: 500 }, removeOnFail: { age: 86400 } },
      })
    : null;
  return g.__clioPdfQueue;
}

function localJobs() {
  return (g.__clioPdfLocalJobs ??= new Map());
}

const LOCAL_JOB_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_LOCAL_RUNNING = 2;
let localRunning = 0;
const localWaiting: (() => void)[] = [];

function publicError(err: unknown): string {
  if (err instanceof PdfToolError) return err.message;
  return "Error intern processant el PDF";
}

async function executeJob(data: PdfJobData): Promise<PdfOpResult> {
  // Rol actualitzat (pot haver canviat des que es va encuar) i usuari actiu
  const u = await prisma.user.findUnique({ where: { id: data.user.id }, select: { role: true, active: true, email: true, name: true } });
  if (!u || !u.active) throw new PdfToolError("Usuari no vàlid", 403, "FORBIDDEN");
  return runPdfOp(toSessionUser({ id: data.user.id, email: u.email, name: u.name, role: u.role }), data.op, data.reqInfo);
}

/** Encua (BullMQ o fallback en procés). Retorna l'id de la feina. */
export async function enqueuePdfOp(user: SessionUser, op: PdfOp, reqInfo: ReqInfo): Promise<string> {
  const data: PdfJobData = { user: jobUserOf(user), op, reqInfo };
  const queue = getQueue();
  if (queue) {
    try {
      const job = await queue.add(op.op, data);
      if (job.id) return `q_${job.id}`;
    } catch (err) {
      logger.warn({ err: String(err) }, "[drive-pdf] No s'ha pogut encuar; s'executa en procés");
    }
  }
  const id = `l_${crypto.randomUUID()}`;
  const jobs = localJobs();
  const now = Date.now();
  jobs.forEach((j, k) => { if (now - j.at > LOCAL_JOB_TTL_MS) jobs.delete(k); });
  jobs.set(id, { id, estat: "pendent", op: op.op, userId: user.id, at: now });
  void (async () => {
    if (localRunning >= MAX_LOCAL_RUNNING) await new Promise<void>((r) => localWaiting.push(r));
    localRunning++;
    const entry = jobs.get(id);
    if (entry) entry.estat = "processant";
    try {
      const result = await executeJob(data);
      jobs.set(id, { id, estat: "fet", op: op.op, result, userId: user.id, at: Date.now() });
    } catch (err) {
      if (!(err instanceof PdfToolError)) logger.error({ err: String(err), op: op.op }, "[drive-pdf] Error a la feina");
      jobs.set(id, { id, estat: "error", op: op.op, error: publicError(err), userId: user.id, at: Date.now() });
    } finally {
      localRunning--;
      localWaiting.shift()?.();
    }
  })();
  return id;
}

/** Estat d'una feina (null si no existeix o no és de l'usuari) */
export async function getPdfJobStatus(id: string, userId: string): Promise<PdfJobStatus | null> {
  if (id.startsWith("l_")) {
    const j = localJobs().get(id);
    if (!j || j.userId !== userId) return null;
    const { userId: _u, at: _a, ...pub } = j;
    void _u; void _a;
    return pub;
  }
  if (!id.startsWith("q_")) return null;
  const queue = getQueue();
  if (!queue) return null;
  const job = await queue.getJob(id.slice(2)).catch(() => null);
  if (!job || job.data?.user?.id !== userId) return null;
  const state = await job.getState().catch(() => "unknown");
  const estat: PdfJobState =
    state === "completed" ? "fet" : state === "failed" ? "error" : state === "active" ? "processant" : "pendent";
  return {
    id,
    estat,
    op: job.data.op.op,
    ...(estat === "fet" ? { result: job.returnvalue as PdfOpResult } : {}),
    // failedReason pot contenir detalls interns: només els missatges de PdfToolError (prefix marcat)
    ...(estat === "error" ? { error: job.failedReason?.startsWith("PDF:") ? job.failedReason.slice(4) : "Error intern processant el PDF" } : {}),
  };
}

/**
 * Worker BullMQ de la cua "drive-pdf". Cridat des de lib/workers.ts
 * (startWorkers). Idempotent.
 */
export function startDrivePdfWorker(): void {
  if (g.__clioPdfWorker) return;
  const connection = createQueueConnection();
  if (!connection) return;
  g.__clioPdfWorker = true;
  const worker = new Worker<PdfJobData, PdfOpResult>(
    QUEUE_NAME,
    async (job: Job<PdfJobData>) => {
      try {
        return await executeJob(job.data);
      } catch (err) {
        if (err instanceof PdfToolError) throw new Error(`PDF:${err.message}`);
        throw err;
      }
    },
    { connection, concurrency: 1 }
  );
  worker.on("failed", (job, err) => logger.warn({ err: err?.message, jobId: job?.id, op: job?.data?.op?.op }, "[workers:drive-pdf] job failed"));
}
