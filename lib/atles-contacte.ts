/**
 * Atles — telèfon i correu de les persones xifrats en repòs (AES-256-GCM, mateix
 * format que lib/database-encryption.ts). L'afiliació és una dada de l'art. 9 RGPD i
 * el contacte d'un afiliat la revela: a la BD no hi ha d'haver mai el valor en clar.
 *
 * Es toleren els valors antics en clar (anteriors al xifratge): es llegeixen tal qual i
 * es xifren en la propera escriptura. NOMÉS servidor.
 */

import { decryptField, encryptField, isEncrypted } from "./database-encryption";
import { logger } from "./logger";

export type CampContacte = "telefon" | "email";

/** Valor per desar a la BD (`undefined` = no es toca; buit/null = s'esborra). */
export function xifraContacte(v: string | null | undefined, camp: CampContacte): string | null | undefined {
  if (v === undefined) return undefined;
  if (v === null || v.trim() === "") return null;
  if (isEncrypted(v)) return v;
  if (!process.env.ENCRYPTION_KEY) {
    if (process.env.NODE_ENV === "production") throw new Error("ENCRYPTION_KEY no configurat: no es poden desar contactes de l'Atles");
    return v;
  }
  return encryptField(v, `atles.${camp}`);
}

/** Valor en clar (null si no n'hi ha o no es pot desxifrar). */
export function desxifraContacte(v: string | null | undefined, camp: CampContacte): string | null {
  if (!v) return null;
  if (!isEncrypted(v)) return v;
  try {
    return decryptField(v, `atles.${camp}`);
  } catch (err) {
    logger.warn({ camp, err: String(err) }, "[atles] No s'ha pogut desxifrar un contacte");
    return null;
  }
}
