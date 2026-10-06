/**
 * Lògica de servidor per a les pujades del Drive:
 *   - resolució i validació de la carpeta destí (permisos)
 *   - creació de carpetes intermèdies (pujada de carpetes)
 *   - sessions de pujada per trossos guardades a DRIVE_ROOT_PATH/.uploads/<uploadId>/
 *   - muntatge final del fitxer i creació del DriveNode
 *
 * Les sessions es guarden al sistema de fitxers (sense canvis d'esquema):
 *   .uploads/<uploadId>/meta.json      → metadades (UploadSessionMeta)
 *   .uploads/<uploadId>/data           → fitxer parcial; cada tros s'escriu al seu offset
 *   .uploads/<uploadId>/chunk-000000   → marcador (buit) de tros rebut complet
 *   .uploads/<uploadId>/.lock          → bloqueig mentre es completa / avorta
 *
 * Escriure cada tros directament al seu offset evita haver de concatenar
 * al final (un fitxer de 3 GB es "munta" amb un simple rename, sense copiar-lo
 * ni ocupar el doble de disc).
 */

import { esAdminOMaster } from "./roles";
import crypto from "crypto";
import path from "path";
import fs from "fs/promises";
import type { Session } from "next-auth";
import { prisma } from "./prisma";
import {
  UPLOADS_TMP_DIR,
  createExclusiveFile,
  deleteFile,
  ensureDir,
  generatePhysicalPath,
  hashFile,
  listDir,
  moveFile,
  readFile,
  removeDir,
  resolvePhysicalPath,
  statPath,
  touchFile,
  writeFile,
  writeStreamAtOffset,
} from "./drive-storage";
import { decrementUsed, reserveAndIncrementQuota } from "./drive-quota";
import { processNodeAsync } from "./drive-ia";
import { getNodeAccess } from "./drive-access";
import { indexDriveNode } from "./drive-search";
import { audit } from "./audit-logger";
import { hashAndStoreNode } from "./drive-hash";
import {
  IA_AUTO_PROCESS_MAX_BYTES,
  UPLOAD_SESSION_TTL_MS,
  expectedChunkSize,
  isValidUploadId,
  missingChunks,
} from "./drive-upload";

import { DrivePolicyError, encryptFileInPlace, shouldEncryptFor } from "./drive-encryption-at-rest";
import { getFolderClassificacio } from "./drive-classificacio-server";

type SessionUser = Session["user"];

/**
 * Xifra al seu lloc el fitxer pujat (encara a la ruta temporal) si l'etiqueta
 * efectiva de la carpeta destí ho exigeix. null = es desa en clar.
 * Llença DrivePolicyError si el fitxer és massa gran per xifrar-lo.
 */
async function encryptUploadIfRequired(relPath: string, parentId: string | null, nom: string) {
  const c = await getFolderClassificacio(parentId);
  if (!shouldEncryptFor(c)) return null;
  return encryptFileInPlace(relPath, nom, c);
}

export type Fail = { ok: false; error: string; status: number; code: string };
const fail = (error: string, status: number, code: string): Fail => ({ ok: false, error, status, code });

// ─── Carpeta destí ────────────────────────────────────────────────────────────

export interface UploadTarget {
  parentId: string | null;
  esCompartit: boolean;
  /** rutaFisica de la carpeta pare (null → arrel personal/comú) */
  parentFolderPath: string | null;
  /**
   * Propietari dels nodes que es creen: sempre el propietari de la carpeta pare
   * (privada o compartida: un admin, un altre usuari de l'Espai Comú o el
   * destinatari d'una compartició d'ESCRIPTURA que hi puja no se n'apropia),
   * o l'usuari mateix a la seva arrel privada. Només queda null a
   * l'Espai Comú pròpiament dit (arrel o carpeta compartida sense propietari).
   */
  ownerId: string | null;
  /**
   * Usuari a qui es carrega la quota. Regla única:
   *  - Hi ha propietari (espai privat o carpeta compartida amb propietari) →
   *    el propietari (ownerId): qui té la carpeta paga el que s'hi posa, igual
   *    que a l'espai privat. Així el propietari no perd la propietat del
   *    contingut de la seva carpeta compartida i la pot tornar a fer privada.
   *  - Sense propietari (Espai Comú pròpiament dit) → qui puja el fitxer. El
   *    node queda sense propietari i la purga no el descompta (no se sap de qui
   *    és): és una asimetria acceptada per evitar que l'Espai Comú permeti
   *    omplir el disc sense límit. Un admin pot ajustar la quota si cal. Si
   *    després el node passa a tenir propietari (deixar de compartir, moure a
   *    privat), NO es torna a carregar a l'adoptant: ja el va pagar qui el va pujar.
   */
  quotaUserId: string;
}

/**
 * Valida la carpeta pare i en deriva `esCompartit` i el propietari.
 * Si hi ha carpeta pare, `esCompartit` s'hereta d'ella (abans es confiava en el
 * valor del client i es podia pujar un fitxer "compartit" dins una carpeta
 * privada, saltant-se la quota).
 * Pujar a l'arrel de l'Espai Comú: només admin (mateixa regla que crear carpeta).
 */
export async function resolveUploadTarget(
  user: SessionUser,
  parentId: string | null,
  esCompartitRequested: boolean
): Promise<{ ok: true; value: UploadTarget } | Fail> {
  if (!parentId) {
    if (esCompartitRequested && !esAdminOMaster(user.role)) {
      return fail("Sense permisos per pujar a l'Espai Comú arrel", 403, "FORBIDDEN");
    }
    return {
      ok: true,
      value: {
        parentId: null,
        esCompartit: esCompartitRequested,
        parentFolderPath: null,
        ownerId: esCompartitRequested ? null : user.id,
        quotaUserId: user.id,
      },
    };
  }
  const parent = await prisma.driveNode.findUnique({
    where: { id: parentId },
    select: { ownerId: true, esCompartit: true, tipus: true, eliminat: true, rutaFisica: true },
  });
  if (!parent || parent.eliminat) return fail("Carpeta pare no trobada", 404, "NOT_FOUND");
  if (parent.tipus !== "CARPETA") return fail("El pare no és una carpeta", 400, "BAD_REQUEST");
  // Regla única (lib/drive-access): cal canEdit sobre la carpeta pare →
  // propietari, admin, Espai Comú o compartició USER/GRUP d'ESCRIPTURA (directa o
  // heretada d'un avantpassat). Un avantpassat a la paperera també ho impedeix.
  const access = await getNodeAccess(user, parentId);
  if (!access.canEdit) {
    return access.canView || !access.trashed
      ? fail("Sense permisos", 403, "FORBIDDEN")
      : fail("Carpeta pare no trobada", 404, "NOT_FOUND");
  }
  // Vegeu la regla de propietat/quota a UploadTarget
  const ownerId = parent.esCompartit ? (parent.ownerId ?? null) : (parent.ownerId ?? user.id);
  return {
    ok: true,
    value: {
      parentId,
      esCompartit: parent.esCompartit,
      parentFolderPath: parent.rutaFisica ?? null,
      ownerId,
      quotaUserId: ownerId ?? user.id,
    },
  };
}

// Mutex en procés per evitar carpetes duplicades quan diversos fitxers de la
// mateixa carpeta es completen alhora.
let folderChain: Promise<unknown> = Promise.resolve();
function withFolderLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = folderChain.then(fn, fn);
  folderChain = run.catch(() => null);
  return run;
}

/**
 * Troba o crea la cadena de carpetes `dirs` sota `target` (pujada de carpetes).
 * Aplica les mateixes regles que POST /api/drive/nodes/folder.
 */
export async function ensureFolderChain(
  user: SessionUser,
  target: UploadTarget,
  dirs: string[],
  reqInfo: { ipAddress?: string | null; userAgent?: string | null }
): Promise<{ ok: true; value: UploadTarget } | Fail> {
  if (!dirs.length) return { ok: true, value: target };

  return withFolderLock(async () => {
    let current: UploadTarget = { ...target };
    for (const nom of dirs) {
      const existing = await prisma.driveNode.findFirst({
        where: {
          parentId: current.parentId,
          nom,
          tipus: "CARPETA",
          eliminat: false,
          esCompartit: current.esCompartit,
          // A l'arrel personal només les carpetes pròpies
          ...(current.parentId === null && !current.esCompartit ? { ownerId: current.ownerId ?? user.id } : {}),
        },
        select: { id: true, rutaFisica: true },
        orderBy: { createdAt: "asc" },
      });
      if (existing) {
        current = { ...current, parentId: existing.id, parentFolderPath: existing.rutaFisica ?? null };
        continue;
      }

      // Espai Comú arrel: només admin (mateixa regla que crear carpeta)
      if (current.esCompartit && !current.parentId && !esAdminOMaster(user.role)) {
        return fail("Sense permisos per crear carpetes a l'Espai Comú arrel", 403, "FORBIDDEN");
      }

      const safeName = nom.replace(/[/\\:*?"<>|]/g, "_");
      const base = current.parentFolderPath
        ?? (current.esCompartit ? "comu" : path.join("users", current.ownerId ?? user.id));
      const rutaFisica = path.join(base, safeName);
      try {
        await ensureDir(resolvePhysicalPath(rutaFisica) + "/.keep");
      } catch {
        // No fatal: la carpeta funciona virtualment (igual que nodes/folder)
      }

      const node = await prisma.driveNode.create({
        data: {
          nom,
          tipus: "CARPETA",
          // Mateixa regla que els fitxers (vegeu UploadTarget)
          ownerId: current.esCompartit ? current.ownerId : (current.ownerId ?? user.id),
          esCompartit: current.esCompartit,
          parentId: current.parentId,
          rutaFisica,
        },
        select: { id: true },
      });
      await audit({
        userId: user.id,
        userEmail: user.email,
        action: "DRIVE_FOLDER_CREATE",
        resource: "DriveNode",
        resourceId: node.id,
        details: { nom, parentId: current.parentId, esCompartit: current.esCompartit, rutaFisica, via: "upload" },
        outcome: "SUCCESS",
        severity: "INFO",
        ...reqInfo,
      }).catch(() => null);

      current = { ...current, parentId: node.id, parentFolderPath: rutaFisica };
    }
    return { ok: true as const, value: current };
  });
}

// ─── Creació del DriveNode ────────────────────────────────────────────────────

/**
 * Ruta temporal "oculta" (prefix ".") al mateix directori que la ruta final.
 * El fitxer s'hi escriu abans de crear el DriveNode i es reanomena després:
 * així la sincronització amb el disc (lib/drive-sync, que ignora els fitxers
 * ocults) mai no l'importa com a fitxer nou abans que existeixi la fila.
 */
export function hiddenTempPathFor(finalPath: string): string {
  return path.join(path.dirname(finalPath), `.${path.basename(finalPath)}.${crypto.randomUUID()}.part`);
}

/**
 * Fitxers fins a aquesta mida es hashegen (SHA-256) abans de crear el node, dins
 * la petició de `complete`; els més grans, en segon pla un cop creat (hashejar
 * uns quants GB pot trigar prou perquè la petició caduqui).
 */
export const UPLOAD_SYNC_HASH_MAX_BYTES = 256 * 1024 * 1024;

/**
 * Crea el DriveNode d'un fitxer i llança IA + indexació en segon pla.
 * `sha256`: hash del contingut si ja es coneix; si no (undefined), es calcula
 * en segon pla a partir del fitxer final.
 * Si es passa `tempPath`, el fitxer és encara a la ruta temporal: es mou a
 * `rutaFisica` just després de crear la fila; si el moviment falla, s'esborra
 * la fila i es llença l'error (el cridant neteja el fitxer temporal).
 * Si la BD falla, llença l'error (el cridant neteja).
 */
export async function createUploadedFileNode(params: {
  user: SessionUser;
  nom: string;
  mimetype: string | null;
  mida: bigint;
  rutaFisica: string;
  target: UploadTarget;
  tempPath?: string;
  sha256?: string;
}) {
  const { user, nom, mimetype, mida, rutaFisica, target, tempPath } = params;
  let { sha256 } = params;
  // Xifratge en repòs segons l'etiqueta heretada de la carpeta (lib/drive-encryption-at-rest)
  const encryption = await encryptUploadIfRequired(tempPath ?? rutaFisica, target.parentId, nom);
  if (encryption) sha256 = sha256 ?? encryption.sha256;
  const node = await prisma.driveNode.create({
    data: {
      nom,
      tipus: "FITXER",
      // Vegeu la regla de propietat a UploadTarget (null només a l'Espai Comú sense propietari)
      ownerId: target.esCompartit ? target.ownerId : (target.ownerId ?? user.id),
      esCompartit: target.esCompartit,
      parentId: target.parentId,
      mimetype: mimetype || null,
      mida,
      rutaFisica,
      sha256: sha256 ?? null,
      processatIA: "NO_PROCESSAT",
      ...(encryption?.fields ?? {}),
    },
  });

  if (tempPath) {
    try {
      await moveFile(tempPath, rutaFisica);
    } catch (err) {
      await prisma.driveNode.delete({ where: { id: node.id } }).catch(() => null);
      throw err;
    }
  }

  if (!sha256) {
    hashAndStoreNode(node.id, rutaFisica).catch(() => null);
  }

  // IA + indexació en background (errors logats, no silenciats).
  // drive-ia llegeix el fitxer sencer en memòria: per a fitxers grans no es
  // llança automàticament (es pot reprocessar manualment si cal).
  if (mida <= BigInt(IA_AUTO_PROCESS_MAX_BYTES)) {
    processNodeAsync(node.id).catch((err) =>
      console.warn("[upload] IA processing failed for node", node.id, err)
    );
  }
  indexDriveNode(node.id).catch((err) =>
    console.warn("[upload] Search indexing failed for node", node.id, err)
  );
  return node;
}

// ─── Sessions de pujada per trossos ───────────────────────────────────────────

export interface UploadSessionMeta {
  version: 1;
  uploadId: string;
  userId: string;
  nom: string;
  mimetype: string | null;
  mida: number;
  chunkSize: number;
  totalChunks: number;
  parentId: string | null;
  esCompartit: boolean;
  /** Carpetes intermèdies a crear sota parentId (pujada de carpetes) */
  dirs: string[];
  /** true si s'ha reservat quota (cal alliberar-la si s'avorta) */
  quotaReserved: boolean;
  /** Usuari a qui s'ha carregat la quota (UploadTarget.quotaUserId). Absent a sessions antigues → userId. */
  quotaUserId?: string;
  /**
   * Pujada anònima via sol·licitud de fitxers (/api/share/<token>/upload). En
   * aquest cas `userId` és "fr:<shareId>:<hash d'IP>" (vegeu lib/drive-file-request-crypto).
   */
  fileRequest?: { shareId: string; uploaderNom: string | null; uploaderEmail: string | null };
  createdAt: string;
  /** Resultat, un cop completada (per fer `complete` idempotent) */
  completed?: { nodeId: string; nom: string; mida: string; parentId: string | null };
}

const LOCK_STALE_MS = 60 * 60 * 1000; // 1 h
const CLEANUP_INTERVAL_MS = 10 * 60 * 1000; // 10 min

function sessionDir(uploadId: string): string {
  if (!isValidUploadId(uploadId)) throw new Error("uploadId no vàlid");
  return path.join(UPLOADS_TMP_DIR, uploadId);
}
const metaPath = (id: string) => path.join(sessionDir(id), "meta.json");
const lockPath = (id: string) => path.join(sessionDir(id), ".lock");
const dataPath = (id: string) => path.join(sessionDir(id), "data");
const chunkName = (index: number) => `chunk-${String(index).padStart(6, "0")}`;
const chunkPath = (id: string, index: number) => path.join(sessionDir(id), chunkName(index));
const CHUNK_RE = /^chunk-(\d{6})$/;

async function writeMeta(meta: UploadSessionMeta): Promise<void> {
  // Escriptura atòmica: fitxer temporal + rename
  const tmp = path.join(sessionDir(meta.uploadId), `meta.json.${crypto.randomUUID()}.tmp`);
  await writeFile(tmp, Buffer.from(JSON.stringify(meta)));
  await moveFile(tmp, metaPath(meta.uploadId));
}

export async function readSessionMeta(uploadId: string): Promise<UploadSessionMeta | null> {
  if (!isValidUploadId(uploadId)) return null;
  try {
    const raw = await readFile(metaPath(uploadId));
    const meta = JSON.parse(raw.toString("utf8")) as UploadSessionMeta;
    if (meta?.version !== 1 || meta.uploadId !== uploadId || typeof meta.userId !== "string") return null;
    return meta;
  } catch {
    return null;
  }
}

/** Retorna la sessió només si pertany a l'usuari (si no, com si no existís). */
export async function getSessionForUser(uploadId: string, userId: string): Promise<UploadSessionMeta | null> {
  const meta = await readSessionMeta(uploadId);
  if (!meta || meta.userId !== userId) return null;
  return meta;
}

export async function acquireLock(uploadId: string): Promise<boolean> {
  const lp = lockPath(uploadId);
  if (await createExclusiveFile(lp, String(Date.now()))) return true;
  // Bloqueig orfe (procés mort a mig completar): el reprenem
  const st = await statPath(lp);
  if (st && Date.now() - st.mtimeMs > LOCK_STALE_MS) {
    await deleteFile(lp);
    return createExclusiveFile(lp, String(Date.now()));
  }
  return false;
}

export async function releaseLock(uploadId: string): Promise<void> {
  await deleteFile(lockPath(uploadId));
}

export async function isLocked(uploadId: string): Promise<boolean> {
  return (await statPath(lockPath(uploadId))) !== null;
}

/** Sessions de pujada actives (no completades) simultànies per usuari. */
export const MAX_ACTIVE_SESSIONS_PER_USER = 10;
/** Bytes totals reservats per sessions actives d'un mateix usuari (10 GB). */
export const MAX_RESERVED_BYTES_PER_USER = 10 * 1024 * 1024 * 1024;
/** Marge d'espai lliure que s'ha de conservar al disc del Drive (1 GB). */
export const DISK_FREE_MARGIN_BYTES = 1024 * 1024 * 1024;

/**
 * Comprova que el disc del Drive té prou espai lliure per a `bytes` + marge.
 * Si statfs no està disponible, no bloqueja (la quota continua aplicant-se).
 */
export async function checkFreeDiskSpace(bytes: number | bigint): Promise<Fail | null> {
  let free: bigint;
  try {
    const st = await fs.statfs(resolvePhysicalPath("."));
    free = BigInt(st.bavail) * BigInt(st.bsize);
  } catch {
    return null;
  }
  if (free < BigInt(bytes) + BigInt(DISK_FREE_MARGIN_BYTES)) {
    return fail("No queda prou espai al disc del servidor", 507, "INSUFFICIENT_STORAGE");
  }
  return null;
}

/** Sessions actives (no completades) de l'usuari: nombre i bytes reservats. */
async function activeSessionsOf(userId: string): Promise<{ count: number; bytes: number }> {
  return activeSessionsMatching((id) => id === userId);
}

/**
 * Sessions actives (no completades) amb un `userId` que comença per `prefix`
 * (p.ex. totes les d'una sol·licitud de fitxers: "fr:<shareId>:").
 */
export async function activeSessionsWithPrefix(prefix: string): Promise<{ count: number; bytes: number }> {
  return activeSessionsMatching((id) => id.startsWith(prefix));
}

async function activeSessionsMatching(match: (userId: string) => boolean): Promise<{ count: number; bytes: number }> {
  let count = 0;
  let bytes = 0;
  for (const name of await listDir(UPLOADS_TMP_DIR)) {
    if (!isValidUploadId(name)) continue;
    const meta = await readSessionMeta(name);
    if (!meta || !match(meta.userId) || meta.completed) continue;
    count++;
    bytes += meta.mida;
  }
  return { count, bytes };
}

// Serialitza la creació de sessions (el recompte de sessions actives + creació
// ha de ser atòmic dins el procés).
let sessionChain: Promise<unknown> = Promise.resolve();
function withSessionLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = sessionChain.then(fn, fn);
  sessionChain = run.catch(() => null);
  return run;
}

/**
 * Crea una sessió nova: reserva quota i escriu les metadades.
 * Si falla alguna cosa, allibera la quota reservada.
 * La quota es reserva SEMPRE (també a l'Espai Comú) contra `quotaUserId`.
 */
export async function createUploadSession(
  input: Omit<UploadSessionMeta, "version" | "uploadId" | "quotaReserved" | "quotaUserId" | "createdAt" | "completed">
    & { quotaUserId?: string },
  opts: {
    /** Comprovació extra dins el mateix bloqueig (p.ex. límits d'una sol·licitud de fitxers) */
    precheck?: () => Promise<Fail | null>;
  } = {}
): Promise<{ ok: true; meta: UploadSessionMeta } | Fail> {
  return withSessionLock(async () => {
    const pre = opts.precheck ? await opts.precheck() : null;
    if (pre) return pre;
    return createUploadSessionUnlocked(input);
  });
}

async function createUploadSessionUnlocked(
  input: Omit<UploadSessionMeta, "version" | "uploadId" | "quotaReserved" | "quotaUserId" | "createdAt" | "completed">
    & { quotaUserId?: string }
): Promise<{ ok: true; meta: UploadSessionMeta } | Fail> {
  const uploadId = crypto.randomUUID();
  const reserve = true;
  const quotaUserId = input.quotaUserId ?? input.userId;
  const bytes = BigInt(input.mida);

  const active = await activeSessionsOf(input.userId);
  if (active.count >= MAX_ACTIVE_SESSIONS_PER_USER) {
    return fail(
      `Massa pujades simultànies (màxim ${MAX_ACTIVE_SESSIONS_PER_USER}). Espera que acabin o cancel·la-les.`,
      429,
      "TOO_MANY_UPLOADS"
    );
  }
  if (active.bytes + input.mida > MAX_RESERVED_BYTES_PER_USER) {
    return fail("Massa dades pendents de pujar alhora. Espera que acabin les pujades en curs.", 429, "TOO_MANY_UPLOADS");
  }
  const diskErr = await checkFreeDiskSpace(input.mida);
  if (diskErr) return diskErr;

  try {
    await reserveAndIncrementQuota(quotaUserId, bytes);
  } catch (err) {
    if ((err as Error).name === "QuotaExceededError") {
      return fail("Quota insuficient", 413, "QUOTA_EXCEEDED");
    }
    throw err;
  }

  const meta: UploadSessionMeta = {
    version: 1,
    uploadId,
    ...input,
    quotaUserId,
    quotaReserved: reserve,
    createdAt: new Date().toISOString(),
  };
  try {
    await writeMeta(meta);
    await touchFile(dataPath(uploadId));
  } catch (err) {
    await decrementUsed(quotaUserId, bytes).catch(() => null);
    await removeDir(sessionDir(uploadId)).catch(() => null);
    throw err;
  }
  return { ok: true, meta };
}

/** Índexs dels trossos rebuts complets (segons els marcadors chunk-N). */
export async function listReceivedChunks(meta: UploadSessionMeta): Promise<number[]> {
  const entries = await listDir(sessionDir(meta.uploadId));
  const out: number[] = [];
  for (const name of entries) {
    const m = CHUNK_RE.exec(name);
    if (!m) continue;
    const idx = parseInt(m[1], 10);
    if (idx < meta.totalChunks) out.push(idx);
  }
  return out.sort((a, b) => a - b);
}

/**
 * Escriu un tros en streaming directament al seu offset dins el fitxer parcial.
 * El marcador chunk-N només es crea si s'han rebut exactament els bytes
 * esperats; si la connexió es talla a mig tros, el tros es considera no rebut
 * i el client el torna a enviar.
 */
export async function writeChunk(
  meta: UploadSessionMeta,
  index: number,
  body: ReadableStream<Uint8Array>
): Promise<{ ok: true; bytes: number } | Fail> {
  const expected = expectedChunkSize(index, meta.mida, meta.chunkSize);
  if (expected < 0) return fail("Índex de tros fora de rang", 400, "BAD_REQUEST");

  let bytes: number;
  try {
    bytes = await writeStreamAtOffset(dataPath(meta.uploadId), body, index * meta.chunkSize, expected);
  } catch (err) {
    if ((err as Error).name === "StreamTooLargeError") {
      return fail(`Tros massa gran (esperats ${expected} bytes)`, 413, "CHUNK_TOO_LARGE");
    }
    if ((err as NodeJS.ErrnoException).code === "ENOENT") {
      // La sessió s'ha esborrat (avortada o caducada) mentre arribava el tros
      return fail("Sessió de pujada no trobada o caducada", 404, "NOT_FOUND");
    }
    if ((err as NodeJS.ErrnoException).code === "ENOSPC") {
      return fail("No queda espai al disc del servidor", 507, "INSUFFICIENT_STORAGE");
    }
    // Connexió tallada pel client, etc.
    return fail("Error rebent el tros", 400, "CHUNK_WRITE_FAILED");
  }
  if (bytes !== expected) {
    return fail(`Mida de tros incorrecta (rebuts ${bytes}, esperats ${expected})`, 400, "CHUNK_SIZE_MISMATCH");
  }
  try {
    await touchFile(chunkPath(meta.uploadId, index));
  } catch {
    return fail("Error desant el tros", 500, "CHUNK_WRITE_FAILED");
  }
  return { ok: true, bytes };
}

/**
 * Elimina la sessió. Si `releaseQuota` i la sessió no s'havia completat,
 * retorna la quota reservada.
 */
export async function destroySession(meta: UploadSessionMeta, releaseQuota: boolean): Promise<void> {
  if (releaseQuota && meta.quotaReserved && !meta.completed) {
    await decrementUsed(meta.quotaUserId ?? meta.userId, BigInt(meta.mida)).catch((err) =>
      console.warn("[upload] No s'ha pogut alliberar la quota de la sessió", meta.uploadId, err)
    );
  }
  await removeDir(sessionDir(meta.uploadId)).catch(() => null);
}

/**
 * Munta el fitxer final a partir dels trossos i crea el DriveNode.
 * Idempotent: si la sessió ja s'havia completat, retorna el mateix resultat.
 */
export async function completeUploadSession(
  meta: UploadSessionMeta,
  user: SessionUser,
  reqInfo: { ipAddress?: string | null; userAgent?: string | null }
): Promise<{ ok: true; node: NonNullable<UploadSessionMeta["completed"]> } | (Fail & { missing?: number[] })> {
  if (meta.completed) return { ok: true, node: meta.completed };

  if (!(await acquireLock(meta.uploadId))) {
    return fail("La pujada ja s'està completant o cancel·lant", 409, "UPLOAD_BUSY");
  }

  let finalPath: string | null = null;
  let unreserved = false;
  let nodeCreated = false;
  try {
    // Rellegir sota el bloqueig (una altra petició podria haver-la completat)
    const fresh = await readSessionMeta(meta.uploadId);
    if (!fresh) return fail("Sessió de pujada no trobada", 404, "NOT_FOUND");
    if (fresh.completed) return { ok: true, node: fresh.completed };
    meta = fresh;

    const received = await listReceivedChunks(meta);
    const missing = missingChunks(received, meta.totalChunks);
    if (missing.length) {
      return { ...fail(`Falten ${missing.length} trossos`, 409, "MISSING_CHUNKS"), missing: missing.slice(0, 1000) };
    }

    // Revalidar destí (la carpeta pot haver canviat des de l'inici)
    const targetRes = await resolveUploadTarget(user, meta.parentId, meta.esCompartit);
    if (!targetRes.ok) return targetRes;
    if (
      targetRes.value.esCompartit !== meta.esCompartit ||
      targetRes.value.quotaUserId !== (meta.quotaUserId ?? meta.userId)
    ) {
      return fail("La carpeta destí ha canviat d'espai", 409, "TARGET_CHANGED");
    }
    const chainRes = await ensureFolderChain(user, targetRes.value, meta.dirs ?? [], reqInfo);
    if (!chainRes.ok) return chainRes;
    const target = chainRes.value;

    const data = dataPath(meta.uploadId);
    const st = await statPath(data);
    if (!st || st.size !== meta.mida) {
      return fail("La mida del fitxer rebut no coincideix", 500, "SIZE_MISMATCH");
    }

    // Hash del contingut: els trossos s'escriuen al seu offset (poden arribar
    // desordenats), així que es calcula sobre el fitxer muntat, en streaming.
    // Els fitxers grans es hashegen en segon pla (createUploadedFileNode).
    const sha256 = meta.mida <= UPLOAD_SYNC_HASH_MAX_BYTES ? await hashFile(data) : undefined;

    const destPath = generatePhysicalPath(
      meta.nom,
      target.esCompartit ? null : (target.ownerId ?? user.id),
      target.esCompartit,
      target.parentFolderPath
    );
    // Primer a una ruta temporal oculta; es reanomena un cop creada la fila
    const tempPath = hiddenTempPathFor(destPath);
    await moveFile(data, tempPath);
    finalPath = tempPath;

    // Abans de crear el node, la sessió deixa de tenir quota "reservada": un cop
    // el node existeix la quota li pertany, i si el procés morís abans de desar
    // `completed`, la neteja (o un DELETE) no l'ha d'alliberar mai.
    await writeMeta({ ...meta, quotaReserved: false });
    unreserved = true;

    const node = await createUploadedFileNode({
      user,
      nom: meta.nom,
      mimetype: meta.mimetype,
      mida: BigInt(meta.mida),
      rutaFisica: destPath,
      target,
      tempPath,
      sha256,
    });
    finalPath = null; // ja pertany al node
    nodeCreated = true;

    const completed = { nodeId: node.id, nom: node.nom, mida: String(meta.mida), parentId: target.parentId };
    // Marcar com a completada (la quota queda consumida) i esborrar els marcadors.
    // La sessió es conserva (només meta.json) perquè un reintent de `complete`
    // (p.ex. si la resposta es va perdre) retorni el mateix node; la neteja
    // periòdica l'esborrarà.
    await writeMeta({ ...meta, quotaReserved: false, completed }).catch((err) =>
      // No fatal (el node ja existeix i quotaReserved ja és false), però un
      // reintent de `complete` no trobaria el resultat
      console.error("[upload] No s'ha pogut marcar la sessió com a completada", meta.uploadId, err)
    );
    const dir = sessionDir(meta.uploadId);
    for (const name of await listDir(dir)) {
      if (CHUNK_RE.test(name)) await deleteFile(path.join(dir, name));
    }
    return { ok: true, node: completed };
  } catch (err) {
    // Si no s'ha arribat a crear el node, tornar el fitxer a la sessió. La
    // sessió es conserva (quota inclosa) perquè el client pugui reintentar o avortar.
    if (finalPath) {
      await moveFile(finalPath, dataPath(meta.uploadId)).catch(() => deleteFile(finalPath!));
    }
    // El node no s'ha creat: la quota torna a ser de la sessió (alliberable)
    if (unreserved && !nodeCreated) {
      await writeMeta(meta).catch((e) =>
        console.error("[upload] No s'ha pogut restaurar la reserva de quota de la sessió", meta.uploadId, e)
      );
    }
    if (err instanceof DrivePolicyError) return fail(err.message, err.status, "POLICY_BLOCKED");
    console.error("[upload] Error completant la pujada", meta.uploadId, err);
    return fail("Error intern en muntar el fitxer", 500, "INTERNAL_ERROR");
  } finally {
    await releaseLock(meta.uploadId);
  }
}

/**
 * Esborra sessions inactives més antigues que UPLOAD_SESSION_TTL_MS i
 * n'allibera la quota. S'executa de manera oportunista (com a molt cada 10 min).
 */
let lastCleanup = 0;
export function maybeCleanupStaleSessions(now = Date.now()): void {
  if (now - lastCleanup < CLEANUP_INTERVAL_MS) return;
  lastCleanup = now;
  cleanupStaleSessions(now).catch((err) => console.warn("[upload] Error netejant sessions caducades", err));
}

export async function cleanupStaleSessions(now = Date.now()): Promise<number> {
  let removed = 0;
  for (const name of await listDir(UPLOADS_TMP_DIR)) {
    if (!isValidUploadId(name)) continue;
    const dir = path.join(UPLOADS_TMP_DIR, name);
    const st = await statPath(dir);
    if (!st?.isDirectory()) continue;

    const meta = await readSessionMeta(name);
    const created = meta ? Date.parse(meta.createdAt) || 0 : 0;
    // El mtime del directori canvia cada cop que hi arriba un tros nou
    const lastActivity = Math.max(st.mtimeMs, created);
    if (now - lastActivity < UPLOAD_SESSION_TTL_MS) continue;

    if (!meta) {
      await removeDir(dir).catch(() => null);
      removed++;
      continue;
    }
    if (!(await acquireLock(name))) continue; // s'està completant ara mateix
    // Rellegir sota el bloqueig: un `complete` concurrent pot haver acabat
    // entre la lectura anterior i el lock (i la quota ja pertany al node).
    const fresh = await readSessionMeta(name);
    if (!fresh) {
      await releaseLock(name).catch(() => null);
      continue;
    }
    // destroySession no allibera quota de sessions completades
    await destroySession(fresh, true);
    removed++;
  }
  return removed;
}
