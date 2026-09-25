/**
 * Fragmentació (chunking) del text extret dels fitxers Drive per a RAG.
 *
 * Funció pura (sense BD ni xarxa) i testejada a __tests__/drive-chunks.test.ts.
 * La persistència i els embeddings són a lib/drive-chunks-index.ts.
 *
 * Estratègia: finestres de ~`size` caràcters amb ~`overlap` de solapament.
 * Cada tall es fa, per ordre de preferència, en un salt de paràgraf, en un
 * final de frase o en un espai, sempre dins la segona meitat de la finestra
 * (perquè cap fragment quedi massa curt). Només si no hi ha cap límit natural
 * es talla en sec a `size`.
 */

export interface ChunkOptions {
  /** Mida objectiu de cada fragment, en caràcters. */
  size?: number;
  /** Solapament aproximat entre fragments consecutius, en caràcters. */
  overlap?: number;
  /** Nombre màxim de fragments (la resta del text s'ignora). */
  maxChunks?: number;
}

export const DEFAULT_CHUNK_SIZE = 1500;
export const DEFAULT_CHUNK_OVERLAP = 200;
export const DEFAULT_MAX_CHUNKS = 400;

/** Normalitza espais: sense \r, espais horitzontals col·lapsats i com a molt una línia buida seguida. */
export function normalizeChunkText(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/[\t\f\v  ]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Millor posició de tall (exclusiva) dins [min, max] de `text`:
 * paràgraf > final de frase > salt de línia > espai. -1 si no n'hi ha cap.
 */
function findCut(text: string, min: number, max: number): number {
  const window = text.slice(min, max);
  // Paràgraf: tall just després del doble salt
  const para = window.lastIndexOf("\n\n");
  if (para >= 0) return min + para + 2;
  // Final de frase: . ! ? … (opcionalment seguit de cometes/parèntesi) + espai
  let sentence = -1;
  const re = /[.!?…]["'»)\]]*[\s]/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(window))) sentence = m.index + m[0].length;
  if (sentence > 0) return min + sentence;
  const nl = window.lastIndexOf("\n");
  if (nl >= 0) return min + nl + 1;
  const sp = window.lastIndexOf(" ");
  if (sp >= 0) return min + sp + 1;
  return -1;
}

/** Divideix `text` en fragments solapats. Retorna [] si el text és buit. */
export function chunkText(text: string, opts: ChunkOptions = {}): string[] {
  const size = Math.max(50, Math.floor(opts.size ?? DEFAULT_CHUNK_SIZE));
  const overlap = Math.min(Math.max(0, Math.floor(opts.overlap ?? DEFAULT_CHUNK_OVERLAP)), Math.floor(size / 2));
  const maxChunks = Math.max(0, Math.floor(opts.maxChunks ?? DEFAULT_MAX_CHUNKS));

  const src = normalizeChunkText(text ?? "");
  const chunks: string[] = [];
  if (!src || maxChunks === 0) return chunks;

  let start = 0;
  while (start < src.length && chunks.length < maxChunks) {
    let end = Math.min(start + size, src.length);
    if (end < src.length) {
      const cut = findCut(src, start + Math.floor(size / 2), end);
      if (cut > start) end = cut;
    }
    const piece = src.slice(start, end).trim();
    if (piece) chunks.push(piece);
    if (end >= src.length) break;

    // Inici del següent: `overlap` caràcters enrere, alineat a l'inici d'una
    // paraula (o frase si n'hi ha una a prop) i sempre avançant.
    let next = end - overlap;
    if (next <= start) next = end;
    else if (overlap > 0) {
      const back = src.slice(next, end);
      const sentence = back.search(/[.!?…]["'»)\]]*\s/);
      const m = sentence >= 0 ? /[.!?…]["'»)\]]*\s+/.exec(back.slice(sentence)) : null;
      if (m && sentence + m[0].length < back.length) {
        next += sentence + m[0].length;
      } else {
        const ws = back.search(/\s/);
        if (ws >= 0 && ws + 1 < back.length) next += ws + 1;
      }
    }
    start = next;
  }
  return chunks;
}
