/**
 * Helpers de sistema de fitxers per al mòdul Drive.
 * Gestiona l'emmagatzematge físic de fitxers a DRIVE_ROOT_PATH.
 */

import fs from "fs/promises";
import path from "path";
import crypto from "crypto";

function getRootPath(): string {
  return process.env.DRIVE_ROOT_PATH ?? "./drive-storage";
}

/**
 * Genera una ruta única dins del root: <year>/<month>/<uuid>.<ext>
 */
export function generatePhysicalPath(originalName: string): string {
  const now = new Date();
  const year = now.getFullYear().toString();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const uuid = crypto.randomUUID();
  const ext = path.extname(originalName).toLowerCase();
  return path.join(year, month, `${uuid}${ext}`);
}

/**
 * Retorna la ruta absoluta d'un fitxer físic.
 */
export function resolvePhysicalPath(relativePath: string): string {
  return path.resolve(getRootPath(), relativePath);
}

/**
 * Assegura que el directori pare existeix.
 */
export async function ensureDir(absolutePath: string): Promise<void> {
  await fs.mkdir(path.dirname(absolutePath), { recursive: true });
}

/**
 * Escriu un buffer al sistema de fitxers. Crea el directori si cal.
 * Retorna la ruta relativa.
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
