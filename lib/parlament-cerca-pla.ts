/**
 * Cercador del Parlament — indexació incremental (part pura, només servidor
 * perquè fa servir node:crypto).
 *
 *  - `hashTextChunk`: si no canvia (text embeddit + model) no es torna a
 *    calcular l'embedding.
 *  - `hashChunk`: si no canvia (text + metadades) no es torna a pujar a Meilisearch.
 *  - `planificaChunks`: què cal desar, reutilitzar o esborrar.
 */

import { createHash } from "node:crypto";
import { textEmbedding, type ChunkNou } from "./parlament-cerca-core";

export function sha(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

/** Hash del text embeddit + model (si canvia el model també cal recalcular). */
export function hashTextChunk(titol: string, text: string, model: string): string {
  return sha(`${model}\u0000${textEmbedding(titol, text)}`);
}

/** Hash de tot el que es puja a Meilisearch (text + metadades). */
export function hashChunk(c: ChunkNou, hashText: string): string {
  return sha(
    JSON.stringify([
      hashText, c.tipus, c.area, c.titol, c.legislatura, c.data?.toISOString() ?? null, c.organ, c.tipologia,
      c.numTram, c.grupCodi, c.diputatCodi, c.ruta, c.url, c.meta ?? null,
    ])
  );
}

export interface ChunkExistent {
  id: string;
  origen: string;
  ordre: number;
  hashText: string;
  hash: string;
  teEmbedding: boolean;
}

export interface PlaChunks {
  /** Fragments nous o modificats; `reutilitzaDe` = id d'un existent amb el mateix hashText i embedding */
  desar: Array<{ chunk: ChunkNou; hashText: string; hash: string; idExistent: string | null; reutilitzaDe: string | null }>;
  /** Ids d'existents que ja no hi són */
  esborrar: string[];
  /** Existents sense cap canvi */
  igual: number;
}

/**
 * Pla incremental per a un conjunt d'orígens: compara els fragments nous amb
 * els desats (per origen+ordre) i decideix què cal desar, què es pot reutilitzar
 * (mateix hashText → mateix embedding, encara que hagi canviat d'ordre) i què
 * s'ha d'esborrar.
 */
export function planificaChunks(existents: ChunkExistent[], nous: ChunkNou[], model: string): PlaChunks {
  const perClau = new Map(existents.map((e) => [`${e.origen}\u0000${e.ordre}`, e]));
  const ambEmbedding = new Map<string, string>();
  for (const e of existents) if (e.teEmbedding && !ambEmbedding.has(e.hashText)) ambEmbedding.set(e.hashText, e.id);
  const vistos = new Set<string>();
  const desar: PlaChunks["desar"] = [];
  let igual = 0;
  for (const c of nous) {
    const k = `${c.origen}\u0000${c.ordre}`;
    if (vistos.has(k)) continue;
    vistos.add(k);
    const hashText = hashTextChunk(c.titol, c.text, model);
    const hash = hashChunk(c, hashText);
    const e = perClau.get(k);
    if (e && e.hash === hash && (e.teEmbedding || !ambEmbedding.has(hashText))) {
      igual++;
      continue;
    }
    const reutilitzaDe = e && e.hashText === hashText && e.teEmbedding ? e.id : ambEmbedding.get(hashText) ?? null;
    desar.push({ chunk: c, hashText, hash, idExistent: e?.id ?? null, reutilitzaDe });
  }
  const esborrar = existents.filter((e) => !vistos.has(`${e.origen}\u0000${e.ordre}`)).map((e) => e.id);
  return { desar, esborrar, igual };
}
