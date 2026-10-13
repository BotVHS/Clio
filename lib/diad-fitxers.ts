/**
 * Dia D — fotos (actes, incidències): normalització amb sharp i desament xifrat en repòs.
 * NOMÉS servidor.
 *
 * Cada foto: es calcula el SHA-256 dels bytes rebuts (evidència de custòdia, ha de coincidir
 * amb el hash calculat al dispositiu), es normalitza (rotació EXIF, ≤2400 px, JPEG, sense
 * metadades ni geolocalització) i es desa xifrada (AES-256-GCM) a
 * dia-d/<eleccioId>/<carpeta>/<uuid>.jpg.
 */

import crypto from "crypto";
import fs from "fs/promises";
import { encryptionAvailable, readPlainFile, writeEncryptedFile, NO_ENCRYPTION } from "./drive-encryption-at-rest";
import { ensureDir, resolvePhysicalPath } from "./drive-storage";
import path from "path";
import { logger } from "./logger";

export const MIDA_MAXIMA_FOTO = 15 * 1024 * 1024;
export const TIPUS_IMATGE = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"] as const;

export class ErrorFitxer extends Error {
  constructor(message: string, public readonly status = 400) {
    super(message);
  }
}

export function sha256(buf: Buffer): string {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

/** Normalitza una imatge: orientació, ≤2400 px, JPEG q85, sense metadades (EXIF/GPS). */
export async function normalitzaImatge(buf: Buffer): Promise<Buffer> {
  const sharp = (await import("sharp")).default;
  try {
    return await sharp(buf, { limitInputPixels: 50_000_000, failOn: "error" })
      .rotate()
      .resize({ width: 2400, height: 2400, fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 85, mozjpeg: true })
      .toBuffer();
  } catch (err) {
    logger.warn({ err: String(err) }, "[diad] Imatge no vàlida");
    throw new ErrorFitxer("La foto no és una imatge vàlida", 415);
  }
}

export interface FitxerDesat {
  path: string;
  mimeType: string;
  mida: number;
  sha256: string;
  sha256Original: string;
  encryptedFileKey: string | null;
  encryptionIV: string | null;
  encryptionAuthTag: string | null;
}

/**
 * Desa una foto. Sense ENCRYPTION_KEY només es permet fora de producció (en clar, amb avís):
 * a producció les dades del Dia D sempre es xifren.
 */
export async function desaFoto(eleccioId: string, carpeta: "actes" | "incidencies", original: Buffer): Promise<FitxerDesat> {
  if (original.length > MIDA_MAXIMA_FOTO) throw new ErrorFitxer("La foto és massa gran", 413);
  const sha256Original = sha256(original);
  const net = await normalitzaImatge(original);
  const rel = `dia-d/${eleccioId}/${carpeta}/${crypto.randomUUID()}.jpg`;
  let enc: { encryptedFileKey: string | null; encryptionIV: string | null; encryptionAuthTag: string | null } = { ...NO_ENCRYPTION };
  if (encryptionAvailable()) {
    enc = await writeEncryptedFile(rel, net, "diad");
  } else if (process.env.NODE_ENV === "production") {
    throw new ErrorFitxer("Xifratge no configurat (ENCRYPTION_KEY): no es poden desar fotos del Dia D", 503);
  } else {
    logger.warn("[diad] ENCRYPTION_KEY absent: foto desada en clar (només desenvolupament)");
    const abs = resolvePhysicalPath(rel);
    await ensureDir(path.dirname(abs));
    await fs.writeFile(abs, net, { mode: 0o600 });
  }
  return { path: rel, mimeType: "image/jpeg", mida: net.length, sha256: sha256(net), sha256Original, ...enc };
}

/** Contingut en clar d'un fitxer del Dia D. */
export async function llegeixFitxer(f: { path: string; encryptedFileKey: string | null; encryptionIV: string | null; encryptionAuthTag: string | null }): Promise<Buffer> {
  return readPlainFile(f.path, f, "diad");
}

/** Esborra físicament un fitxer (purga). */
export async function esborraFitxer(rel: string): Promise<void> {
  await fs.unlink(resolvePhysicalPath(rel)).catch(() => null);
}
