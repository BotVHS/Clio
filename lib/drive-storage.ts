/**
 * Helpers de sistema de fitxers per al mòdul Drive.
 * Gestiona l'emmagatzematge físic de fitxers a DRIVE_ROOT_PATH.
 *
 * Estructura de directoris:
 *   Personal:   users/<userId>/<uuid>.<ext>
 *   Comú:       comu/<uuid>.<ext>
 *   (Legacy):   <uuid>.<ext>  ← fitxers existents
 */

import fs from "fs/promises";
import path from "path";
import crypto from "crypto";
import { pipeline } from "stream/promises";
import { createReadStream, createWriteStream } from "fs";
import { Readable, Transform } from "stream";

function getRootPath(): string {
  const root = process.env.DRIVE_ROOT_PATH;
  if (!root) {
    // Fallback segur per a dev local, però avisa
    if (process.env.NODE_ENV === "production") {
      throw new Error(
        "DRIVE_ROOT_PATH must be defined in production as an absolute path"
      );
    }
    return path.resolve("./drive-storage");
  }
  if (!path.isAbsolute(root)) {
    throw new Error(
      `DRIVE_ROOT_PATH must be an absolute path, got: "${root}"`
    );
  }
  return root;
}

/**
 * Genera una ruta única per a un fitxer nou.
 * - Dins carpeta pare: <parentFolderPath>/<uuid>.<ext>
 * - Comú (arrel):      comu/<uuid>.<ext>
 * - Personal (arrel):  users/<userId>/<uuid>.<ext>
 * - Legacy fallback:   <uuid>.<ext>
 */
export function generatePhysicalPath(
  originalName: string,
  userId?: string | null,
  esCompartit?: boolean,
  parentFolderPath?: string | null
): string {
  const uuid = crypto.randomUUID();
  const ext  = path.extname(originalName).toLowerCase();
  const filename = `${uuid}${ext}`;

  if (parentFolderPath) return path.join(parentFolderPath, filename);
  if (esCompartit)       return path.join("comu", filename);
  if (userId)            return path.join("users", userId, filename);
  return filename;
}

/**
 * Retorna la ruta absoluta d'un fitxer físic.
 * Compatible amb rutes legacy i noves.
 * Llença un error si es detecta path traversal.
 */
export function resolvePhysicalPath(relativePath: string): string {
  const root = path.resolve(getRootPath());
  const abs  = path.resolve(root, relativePath);
  if (!abs.startsWith(root + path.sep) && abs !== root) {
    throw new Error("Path traversal detected");
  }
  return abs;
}

/**
 * Assegura que el directori pare existeix.
 */
export async function ensureDir(absolutePath: string): Promise<void> {
  await fs.mkdir(path.dirname(absolutePath), { recursive: true });
}

/**
 * Escriu un buffer al sistema de fitxers. Crea el directori si cal.
 */
export async function writeFile(
  relativePath: string,
  data: Buffer | Uint8Array
): Promise<void> {
  const abs = resolvePhysicalPath(relativePath);
  await ensureDir(abs);
  await fs.writeFile(abs, data);
}

/**
 * Llegeix un fitxer com a Buffer.
 */
export async function readFile(relativePath: string): Promise<Buffer> {
  const abs = resolvePhysicalPath(relativePath);
  return fs.readFile(abs);
}

/**
 * Elimina un fitxer físic. Silencia l'error si no existeix.
 */
export async function deleteFile(relativePath: string): Promise<void> {
  try {
    const abs = resolvePhysicalPath(relativePath);
    await fs.unlink(abs);
  } catch {
    // Silenci: el fitxer ja no existia
  }
}

/**
 * Comprova si un fitxer existeix.
 */
export async function fileExists(relativePath: string): Promise<boolean> {
  try {
    await fs.access(resolvePhysicalPath(relativePath));
    return true;
  } catch {
    return false;
  }
}

/**
 * Copia un fitxer físic a una nova ruta. Retorna la nova ruta relativa.
 */
export async function copyFile(
  sourceRelative: string,
  destRelative: string
): Promise<void> {
  const src = resolvePhysicalPath(sourceRelative);
  const dst = resolvePhysicalPath(destRelative);
  await ensureDir(dst);
  await fs.copyFile(src, dst);
}

/**
 * Retorna la mida en bytes d'un fitxer.
 */
export async function getFileSize(relativePath: string): Promise<bigint> {
  const abs = resolvePhysicalPath(relativePath);
  const stat = await fs.stat(abs);
  return BigInt(stat.size);
}

/**
 * Escriu un ReadableStream (Web API) al sistema de fitxers sense carregar-lo en memòria.
 * Ideal per a fitxers grans (>100 MB).
 */
export async function writeFileStream(
  relativePath: string,
  stream: ReadableStream<Uint8Array>
): Promise<void> {
  const abs = resolvePhysicalPath(relativePath);
  await ensureDir(abs);

  const nodeReadable = Readable.fromWeb(stream as import("stream/web").ReadableStream);
  const writeStream = createWriteStream(abs);

  try {
    await pipeline(nodeReadable, writeStream);
  } catch (err) {
    // Neteja el fitxer parcial si la pujada falla
    try { await fs.unlink(abs); } catch { /* ignore */ }
    throw err;
  }
}

// ─── Helpers per a pujades per trossos ────────────────────────────────────────

/**
 * Directori (relatiu a DRIVE_ROOT_PATH) on es guarden les sessions de pujada
 * temporals. Comença per "." perquè drive-sync ignora les entrades ocultes.
 */
export const UPLOADS_TMP_DIR = ".uploads";

/** Error llançat quan un stream supera la mida màxima permesa. */
export class StreamTooLargeError extends Error {
  constructor(public readonly maxBytes: number) {
    super(`Stream supera la mida màxima (${maxBytes} bytes)`);
    this.name = "StreamTooLargeError";
  }
}

/**
 * Escriu un ReadableStream (Web API) dins un fitxer EXISTENT a partir de la
 * posició `offset`, en streaming i aturant-se si supera `maxBytes`.
 * Retorna els bytes escrits. Diverses escriptures concurrents a regions
 * disjuntes del mateix fitxer són segures (cada una amb el seu descriptor).
 */
export async function writeStreamAtOffset(
  relativePath: string,
  stream: ReadableStream<Uint8Array>,
  offset: number,
  maxBytes: number
): Promise<number> {
  const abs = resolvePhysicalPath(relativePath);
  let written = 0;
  const nodeReadable = Readable.fromWeb(stream as import("stream/web").ReadableStream);
  const limiter = new Transform({
    transform(chunk: Buffer, _enc, cb) {
      written += chunk.length;
      if (written > maxBytes) return cb(new StreamTooLargeError(maxBytes));
      cb(null, chunk);
    },
  });
  await pipeline(nodeReadable, limiter, createWriteStream(abs, { flags: "r+", start: offset }));
  return written;
}

/**
 * Crea un fitxer buit (o el deixa com està si ja existeix).
 */
export async function touchFile(relativePath: string): Promise<void> {
  const abs = resolvePhysicalPath(relativePath);
  await ensureDir(abs);
  const fh = await fs.open(abs, "a");
  await fh.close();
}

/**
 * Mou un fitxer dins DRIVE_ROOT_PATH. Si origen i destí són a sistemes de
 * fitxers diferents (EXDEV) fa còpia + esborrat.
 */
export async function moveFile(sourceRelative: string, destRelative: string): Promise<void> {
  const src = resolvePhysicalPath(sourceRelative);
  const dst = resolvePhysicalPath(destRelative);
  await ensureDir(dst);
  try {
    await fs.rename(src, dst);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "EXDEV") throw err;
    await fs.copyFile(src, dst);
    await fs.unlink(src);
  }
}

/**
 * Llista les entrades d'un directori (noms). Retorna [] si no existeix.
 */
export async function listDir(relativePath: string): Promise<string[]> {
  try {
    return await fs.readdir(resolvePhysicalPath(relativePath));
  } catch {
    return [];
  }
}

/**
 * Retorna stat() d'una ruta o null si no existeix.
 */
export async function statPath(relativePath: string): Promise<import("fs").Stats | null> {
  try {
    return await fs.stat(resolvePhysicalPath(relativePath));
  } catch {
    return null;
  }
}

/**
 * Crea un fitxer de manera exclusiva (falla amb EEXIST si ja existeix).
 * Serveix com a bloqueig entre processos sobre el mateix disc.
 * Retorna true si s'ha creat, false si ja existia.
 */
export async function createExclusiveFile(relativePath: string, content = ""): Promise<boolean> {
  const abs = resolvePhysicalPath(relativePath);
  await ensureDir(abs);
  try {
    await fs.writeFile(abs, content, { flag: "wx" });
    return true;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "EEXIST") return false;
    throw err;
  }
}

/**
 * Esborra un directori recursivament. Mai permet esborrar l'arrel del Drive.
 */
export async function removeDir(relativePath: string): Promise<void> {
  const root = path.resolve(getRootPath());
  const abs = resolvePhysicalPath(relativePath);
  if (abs === root) throw new Error("No es pot esborrar l'arrel del Drive");
  await fs.rm(abs, { recursive: true, force: true });
}

/**
 * Calcula el SHA-256 (hex) d'un fitxer en streaming, sense carregar-lo en memòria.
 */
export async function hashFile(relativePath: string): Promise<string> {
  const abs = resolvePhysicalPath(relativePath);
  const hash = crypto.createHash("sha256");
  await pipeline(createReadStream(abs), hash);
  return hash.digest("hex");
}
