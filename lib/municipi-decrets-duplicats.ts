/**
 * Detecció de decrets duplicats en importar — part pura.
 *
 * Empremta (`contingutHash`): SHA-256 del text desat amb els espais en blanc
 * ASCII col·lapsats. Així el mateix document pujat amb un altre nom, o un PDF
 * regenerat amb el mateix text, es detecta igualment. Si el fitxer no té text
 * (PDF escanejat sense OCR) l'empremta és la dels bytes del fitxer: si no,
 * tots els escanejats compartirien l'empremta del text buit.
 *
 * La normalització només toca espais ASCII perquè la migració
 * (20261015100000_municipi_decrets_hash) calcula la mateixa empremta en SQL
 * per als decrets existents: `regexp_replace(contingut, '[ \t\n\r\f\v]+', ' ', 'g')`.
 */

import { createHash } from "crypto";

/** Col·lapsa els espais en blanc ASCII i treu els dels extrems. */
export function normalitzaTextDecret(text: string): string {
  return text.replace(/[ \t\n\r\f\v]+/g, " ").replace(/^ | $/g, "");
}

/** Empremta del decret: del text normalitzat o, si és buit, dels bytes del fitxer. */
export function empremtaDecret(textDesat: string, fitxer: Buffer): string {
  const norm = normalitzaTextDecret(textDesat);
  const h = createHash("sha256");
  if (norm) h.update(norm, "utf8");
  else h.update(fitxer);
  return h.digest("hex");
}

/** Màxim de decrets per petició d'esborrat per ids. */
export const MAX_IDS_ESBORRAT = 500;

/** Valida la llista d'ids d'un esborrat massiu (únics, cadenes curtes). null si no és vàlida. */
export function parseIdsEsborrat(raw: unknown): string[] | null {
  if (!Array.isArray(raw) || !raw.length || raw.length > MAX_IDS_ESBORRAT) return null;
  const ids = new Set<string>();
  for (const v of raw) {
    if (typeof v !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(v)) return null;
    ids.add(v);
  }
  return Array.from(ids);
}
