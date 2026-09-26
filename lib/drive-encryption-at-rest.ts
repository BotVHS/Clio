/**
 * Xifratge en repòs dels fitxers del Drive (AES-256-GCM, lib/file-encryption.ts).
 * NOMÉS servidor.
 *
 * - Actiu només si ENCRYPTION_KEY (64 hex) és definida. Sense clau, els
 *   fitxers es desen en clar (compatibilitat) i els ja xifrats no es poden llegir.
 * - Es xifren els fitxers amb etiqueta efectiva CONFIDENCIAL o SECRET
 *   (o tots, amb DRIVE_ENCRYPT_ALL=1). Vegeu lib/drive-classificacio.ts.
 * - GCM valida el fitxer sencer: es xifra/desxifra en memòria, fins a
 *   MAX_ENCRYPTED_IN_MEMORY (els lectors de lib/drive-preview.ts tenen el mateix límit).
 * - Format a la BD (DriveNode / DriveVersion): encryptedFileKey (clau del fitxer
 *   xifrada amb la mestra, "iv:tag:clau"), encryptionIV i encryptionAuthTag (hex).
 */

import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import { encryptFile, encryptFileKey } from "./file-encryption";
import { isEncrypted, readDecrypted, MAX_ENCRYPTED_IN_MEMORY, type EncryptionMeta } from "./drive-preview";
import { resolvePhysicalPath } from "./drive-storage";
import { requiresEncryption, type Classificacio, type DrivePolicyRule, policyMessage } from "./drive-classificacio";

export interface EncryptionFields {
  encryptedFileKey: string;
  encryptionIV: string;
  encryptionAuthTag: string;
}

export const NO_ENCRYPTION = { encryptedFileKey: null, encryptionIV: null, encryptionAuthTag: null } as const;

/** Hi ha una clau mestra vàlida configurada? */
export function encryptionAvailable(): boolean {
  const key = process.env.ENCRYPTION_KEY;
  return !!key && /^[0-9a-fA-F]{64}$/.test(key);
}

export function encryptAllEnabled(): boolean {
  return process.env.DRIVE_ENCRYPT_ALL === "1";
}

/** Cal xifrar un fitxer nou/existent amb aquesta etiqueta efectiva? */
export function shouldEncryptFor(c: Classificacio): boolean {
  return encryptionAvailable() && requiresEncryption(c, encryptAllEnabled());
}

/** Error de política (etiqueta de confidencialitat) que les rutes tradueixen a 403/413. */
export class DrivePolicyError extends Error {
  constructor(
    public readonly rule: DrivePolicyRule,
    public readonly classificacio: Classificacio,
    public readonly status = 403
  ) {
    super(policyMessage(rule, classificacio));
    this.name = "DrivePolicyError";
  }
}

/** Xifra un buffer amb una clau nova per fitxer. */
export function encryptBuffer(buf: Buffer, label: string): { data: Buffer; fields: EncryptionFields } {
  const enc = encryptFile(buf, label);
  return {
    data: enc.encryptedBuffer,
    fields: {
      encryptedFileKey: encryptFileKey(enc.fileKey, label),
      encryptionIV: enc.iv.toString("hex"),
      encryptionAuthTag: enc.authTag.toString("hex"),
    },
  };
}

/** Escriu atòmicament (temporal ocult + rename) al mateix directori. */
async function atomicWrite(abs: string, data: Buffer): Promise<void> {
  await fs.mkdir(path.dirname(abs), { recursive: true });
  const tmp = path.join(path.dirname(abs), `.${path.basename(abs)}.${crypto.randomUUID()}.enc.part`);
  try {
    await fs.writeFile(tmp, data, { mode: 0o600 });
    await fs.rename(tmp, abs);
  } catch (err) {
    await fs.unlink(tmp).catch(() => null);
    throw err;
  }
}

/** Escriu `buf` xifrat a `relPath` (sobreescriu). */
export async function writeEncryptedFile(relPath: string, buf: Buffer, label: string): Promise<EncryptionFields> {
  const { data, fields } = encryptBuffer(buf, label);
  await atomicWrite(resolvePhysicalPath(relPath), data);
  return fields;
}

/**
 * Xifra al seu lloc un fitxer en clar (p. ex. la ruta temporal d'una pujada).
 * Retorna els camps de xifratge i el SHA-256 del contingut en clar.
 * Llença DrivePolicyError si el fitxer supera el límit en memòria.
 */
export async function encryptFileInPlace(
  relPath: string,
  label: string,
  classificacio: Classificacio
): Promise<{ fields: EncryptionFields; sha256: string; size: number }> {
  const abs = resolvePhysicalPath(relPath);
  const st = await fs.stat(abs);
  if (st.size > MAX_ENCRYPTED_IN_MEMORY) throw new DrivePolicyError("ENCRYPTION_SIZE", classificacio, 413);
  const plain = await fs.readFile(abs);
  const sha256 = crypto.createHash("sha256").update(plain).digest("hex");
  const { data, fields } = encryptBuffer(plain, label);
  await atomicWrite(abs, data);
  return { fields, sha256, size: plain.length };
}

/** Contingut en clar d'un fitxer del Drive (desxifra si cal). */
export async function readPlainFile(relPath: string, meta?: EncryptionMeta | null, label = "fitxer"): Promise<Buffer> {
  const abs = resolvePhysicalPath(relPath);
  if (meta && isEncrypted(meta)) return readDecrypted(abs, meta, label);
  return fs.readFile(abs);
}

/** Només els camps de xifratge d'un objecte (per copiar-los a una versió, còpia…). */
export function pickEncryption(meta: EncryptionMeta | null | undefined): {
  encryptedFileKey: string | null;
  encryptionIV: string | null;
  encryptionAuthTag: string | null;
} {
  if (!meta || !isEncrypted(meta)) return { ...NO_ENCRYPTION };
  return {
    encryptedFileKey: meta.encryptedFileKey!,
    encryptionIV: meta.encryptionIV!,
    encryptionAuthTag: meta.encryptionAuthTag!,
  };
}
