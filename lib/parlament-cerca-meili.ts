/**
 * Índex de Meilisearch del cercador del Parlament (`parlament_chunks`). NOMÉS servidor.
 *
 * Mateix client i configuració que la resta de Clio (lib/meilisearch.ts:
 * MEILISEARCH_HOST, MEILISEARCH_API_KEY). Un sol índex per a tots els espais,
 * aïllats per filtre (`espaiId = ...`, sempre present a cada consulta).
 *
 * Vectors: els embeddings es calculen a Clio (lib/embeddings.ts, Ollama o
 * OpenAI-compatible) i es pugen com a `_vectors.parlament` d'un embedder
 * `userProvided`, de manera que Meilisearch fa la cerca híbrida (text + vector).
 * Si la versió de Meilisearch no admet vectors (o falla la configuració),
 * l'índex funciona només amb text i la part semàntica la fa Clio reordenant
 * amb els embeddings desats a ParlamentChunk (com la Cerca IA).
 */

import { meilisearchClient } from "./meilisearch";
import { logger } from "./logger";
import {
  ATRIBUTS_CERCABLES,
  ATRIBUTS_FILTRABLES,
  ATRIBUTS_ORDENABLES,
  EMBEDDER,
  INDEX_CERCA,
  MARCA_FI,
  MARCA_INICI,
  type DocumentIndex,
} from "./parlament-cerca-core";

export function indexCerca() {
  return meilisearchClient.index<DocumentIndex>(INDEX_CERCA);
}

interface EstatConfig {
  configurat: boolean;
  dimensions: number | null;
  vectors: boolean;
}
const estat: EstatConfig = { configurat: false, dimensions: null, vectors: false };

/** Està disponible Meilisearch? (no llança) */
export async function meiliDisponible(): Promise<boolean> {
  try {
    await meilisearchClient.health();
    return true;
  } catch {
    return false;
  }
}

/**
 * Crea/configura l'índex. Amb `dimensions` intenta declarar l'embedder
 * userProvided (si les dimensions canvien —canvi de model— es reconfigura).
 * Retorna si l'índex accepta vectors.
 */
export async function configuraIndex(dimensions: number | null): Promise<{ vectors: boolean }> {
  if (estat.configurat && (dimensions === null || estat.dimensions === dimensions)) return { vectors: estat.vectors };
  try {
    await meilisearchClient.createIndex(INDEX_CERCA, { primaryKey: "id" }).waitTask({ timeout: 30_000 }).catch(() => null);
  } catch {
    /* ja existeix */
  }
  const index = indexCerca();
  await index
    .updateSettings({
      searchableAttributes: ATRIBUTS_CERCABLES,
      filterableAttributes: ATRIBUTS_FILTRABLES,
      sortableAttributes: ATRIBUTS_ORDENABLES,
      rankingRules: ["words", "typo", "proximity", "attribute", "sort", "exactness"],
      typoTolerance: { enabled: true, minWordSizeForTypos: { oneTypo: 4, twoTypos: 8 } },
      faceting: { maxValuesPerFacet: 200 },
      pagination: { maxTotalHits: 2000 },
    })
    .waitTask({ timeout: 60_000 });

  let vectors = false;
  if (dimensions) {
    try {
      // Meilisearch < 1.13: el magatzem de vectors és experimental i s'ha d'activar
      await meilisearchClient.updateExperimentalFeatures({ vectorStore: true } as never).catch(() => null);
      const t = await index.updateEmbedders({ [EMBEDDER]: { source: "userProvided", dimensions } }).waitTask({ timeout: 120_000 });
      vectors = t.status === "succeeded";
      if (!vectors) logger.warn({ error: t.error }, "[parlament-cerca] Meilisearch no ha acceptat l'embedder (només text)");
    } catch (err) {
      logger.warn({ err: String(err) }, "[parlament-cerca] Meilisearch sense vectors (només text)");
    }
  }
  Object.assign(estat, { configurat: true, dimensions, vectors });
  return { vectors };
}

/** Puja (o substitueix) documents. Espera el final de la tasca (fins a 2 min). */
export async function pujaDocuments(docs: DocumentIndex[]): Promise<void> {
  if (!docs.length) return;
  const t = await indexCerca().addDocuments(docs, { primaryKey: "id" }).waitTask({ timeout: 120_000 });
  if (t.status !== "succeeded") throw new Error(`Meilisearch: ${t.error?.message ?? t.status}`);
}

export async function esborraDocuments(ids: string[]): Promise<void> {
  for (let i = 0; i < ids.length; i += 1000) {
    await indexCerca().deleteDocuments(ids.slice(i, i + 1000)).waitTask({ timeout: 120_000 });
  }
}

/** Esborra tots els documents d'un espai. */
export async function esborraEspai(espaiId: string): Promise<void> {
  await indexCerca().deleteDocuments({ filter: `espaiId = ${JSON.stringify(espaiId)}` }).waitTask({ timeout: 300_000 });
}

export interface HitMeili extends DocumentIndex {
  _formatted?: Partial<Record<keyof DocumentIndex, string>>;
  _rankingScore?: number;
  _semanticScore?: number;
}

export interface OpcionsCercaMeili {
  filter: string;
  limit: number;
  offset?: number;
  vector?: number[] | null;
  semanticRatio?: number;
  facets?: string[];
  sort?: string[];
}

/** Llegeix (un cop per procés) si l'índex ja té l'embedder declarat. */
async function detectaVectors(): Promise<void> {
  if (estat.configurat) return;
  try {
    const e = (await indexCerca().getEmbedders()) as Record<string, { dimensions?: number } | null> | null;
    const d = e?.[EMBEDDER];
    if (d) Object.assign(estat, { configurat: true, vectors: true, dimensions: d.dimensions ?? null });
  } catch {
    /* sense embedders: només text */
  }
}

/** Cerca (de text o híbrida si hi ha vector i l'índex en té). */
export async function cercaMeili(q: string, o: OpcionsCercaMeili): Promise<{ hits: HitMeili[]; total: number; facetes: Record<string, Record<string, number>>; hibrida: boolean }> {
  if (o.vector?.length) await detectaVectors();
  const hibrida = !!(o.vector && o.vector.length && estat.vectors && (!estat.dimensions || estat.dimensions === o.vector.length));
  const res = await indexCerca().search(q, {
    filter: o.filter,
    limit: o.limit,
    offset: o.offset ?? 0,
    facets: o.facets,
    sort: o.sort,
    attributesToRetrieve: ["*"],
    attributesToHighlight: ["titol", "text"],
    attributesToCrop: ["text"],
    cropLength: 48,
    cropMarker: "…",
    highlightPreTag: MARCA_INICI,
    highlightPostTag: MARCA_FI,
    showRankingScore: true,
    ...(hibrida ? { vector: o.vector!, hybrid: { embedder: EMBEDDER, semanticRatio: o.semanticRatio ?? 0.6 } } : {}),
  });
  return {
    hits: res.hits as unknown as HitMeili[],
    total: res.estimatedTotalHits ?? (res as { totalHits?: number }).totalHits ?? res.hits.length,
    facetes: (res.facetDistribution ?? {}) as Record<string, Record<string, number>>,
    hibrida,
  };
}

/** Marca l'estat com a no configurat (p. ex. després de «Reindexar tot»). */
export function oblidaConfiguracio(): void {
  estat.configurat = false;
}

export function vectorsActius(): boolean {
  return estat.vectors;
}
