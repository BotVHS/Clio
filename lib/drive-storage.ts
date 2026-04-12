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
import { createWriteStream } from "fs";
import { Readable } from "stream";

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
