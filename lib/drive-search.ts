/**
 * Cerca full-text i semàntica per al mòdul Drive via Meilisearch.
 */

import { MeiliSearch } from "meilisearch";
import { Prisma } from "@prisma/client";
import { generateEmbedding } from "./embeddings";
import { prisma } from "./prisma";
import { getOrSetCache, hashKey } from "./cache";

const DRIVE_SEARCH_CACHE_TTL_SECONDS = 120;

const client = new MeiliSearch({
  host: process.env.MEILISEARCH_HOST || "http://localhost:7700",
  apiKey: process.env.MEILISEARCH_API_KEY,
});

const DRIVE_INDEX = "drive-files";

export function getDriveIndex() {
  return client.index(DRIVE_INDEX);
}

export async function configureDriveIndex() {
  const index = client.index(DRIVE_INDEX);
  await index.updateSettings({
    searchableAttributes: ["nom", "textExtret", "resumIA", "tags", "paraulesClauIA"],
    filterableAttributes: ["ownerId", "esCompartit", "eliminat", "tipus", "mimetype"],
    sortableAttributes: ["updatedAt", "mida"],
    rankingRules: ["words", "typo", "proximity", "attribute", "sort", "exactness"],
    typoTolerance: {
      enabled: true,
      minWordSizeForTypos: { oneTypo: 4, twoTypos: 8 },
    },
  });
  return index;
}

export interface DriveSearchDoc {
  id: string;
  nom: string;
  tipus: string;
  ownerId: string | null;
  esCompartit: boolean;
  mimetype: string | null;
  mida: number;
  textExtret: string | null;
  resumIA: string | null;
  tags: string[];
  paraulesClauIA: string[];
  eliminat: boolean;
  updatedAt: string;
}

/**
 * Indexa o actualitza un node a Meilisearch.
 * Silencia errors (no trenca el flux).
 */
export async function indexDriveNode(nodeId: string): Promise<void> {
  try {
    const node = await prisma.driveNode.findUnique({
      where: { id: nodeId },
      select: {
        id: true,
        nom: true,
        tipus: true,
        ownerId: true,
        esCompartit: true,
        mimetype: true,
        mida: true,
        textExtret: true,
        resumIA: true,
        tags: true,
        paraulesClauIA: true,
        eliminat: true,
        updatedAt: true,
      },
    });
    if (!node) return;

    const doc: DriveSearchDoc = {
      id: node.id,
      nom: node.nom,
      tipus: node.tipus,
      ownerId: node.ownerId,
      esCompartit: node.esCompartit,
      mimetype: node.mimetype,
      mida: Number(node.mida ?? 0),
      textExtret: node.textExtret,
      resumIA: node.resumIA,
      tags: node.tags,
      paraulesClauIA: node.paraulesClauIA,
      eliminat: node.eliminat,
      updatedAt: node.updatedAt.toISOString(),
    };

    await getDriveIndex().addDocuments([doc]);
  } catch {
    // Silenci: Meilisearch pot no estar disponible
  }
}

/**
 * Elimina un node de l'índex.
 */
export async function unindexDriveNode(nodeId: string): Promise<void> {
  try {
    await getDriveIndex().deleteDocument(nodeId);
  } catch {
    // Silenci
  }
}

export interface DriveSearchResult {
  id: string;
  nom: string;
  tipus: string;
  ownerId: string | null;
  esCompartit: boolean;
  mimetype: string | null;
  resumIA: string | null;
  _formatted?: Partial<DriveSearchDoc>;
}

/**
 * Cerca full-text a l'índex drive-files.
 */
export async function searchDriveFullText(
  query: string,
  opts: {
    userId: string;
    isAdmin?: boolean;
    limit?: number;
    offset?: number;
  }
): Promise<{ hits: DriveSearchResult[]; total: number }> {
  try {
    const filter: string[] = ["eliminat = false"];
    if (!opts.isAdmin) {
      // Nodes propis o de l'espai comú
      filter.push(`(ownerId = "${opts.userId}" OR esCompartit = true)`);
    }

    const result = await getDriveIndex().search(query, {
      limit: opts.limit ?? 20,
      offset: opts.offset ?? 0,
      filter: filter.join(" AND "),
      attributesToHighlight: ["nom", "textExtret", "resumIA"],
      highlightPreTag: "<mark>",
      highlightPostTag: "</mark>",
    });

    return {
      hits: result.hits as DriveSearchResult[],
      total: result.estimatedTotalHits ?? result.hits.length,
    };
  } catch {
    return { hits: [], total: 0 };
  }
}

/**
 * Cerca semàntica per similitud de vectors.
 * Retorna IDs de nodes ordenats per similitud.
 */
export async function searchDriveSemantic(
  query: string,
  opts: { userId: string; isAdmin?: boolean; limit?: number }
): Promise<string[]> {
  const cacheKey = `search:drive:${opts.userId}:${opts.isAdmin ? "admin" : "user"}:${opts.limit ?? 10}:${hashKey(query)}`;
  return getOrSetCache(cacheKey, DRIVE_SEARCH_CACHE_TTL_SECONDS, () => searchDriveSemanticUncached(query, opts));
}

async function searchDriveSemanticUncached(
  query: string,
  opts: { userId: string; isAdmin?: boolean; limit?: number }
): Promise<string[]> {
  try {
    const queryEmbedding = await generateEmbedding(query);

    // Obtenir nodes processats (que tinguin embedding). Per a camps Json?, Prisma
    // exigeix Prisma.AnyNull en lloc d'un `null` pla (si no, llança "Argument
    // `embedding` is missing" en temps d'execució — vegeu #drive-search-json-null).
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const baseWhere: any = {
      eliminat: false,
      processatIA: "PROCESSAT" as const,
      NOT: [{ embedding: Prisma.AnyNull }],
    };
    if (!opts.isAdmin) {
      baseWhere.OR = [{ ownerId: opts.userId }, { esCompartit: true }];
    }
    const whereClause = baseWhere;

    const nodes = await prisma.driveNode.findMany({
      where: whereClause,
      select: { id: true, embedding: true },
      take: 200,
    });

    // Calcular similitud cosinus
    const scored = nodes
      .map((node) => {
        if (!node.embedding) return { id: node.id, score: 0 };
        const emb = node.embedding as number[];
        const score = cosineSimilarity(queryEmbedding, emb);
        return { id: node.id, score };
      })
      .filter((n) => n.score > 0.3)
      .sort((a, b) => b.score - a.score)
      .slice(0, opts.limit ?? 10);

    return scored.map((n) => n.id);
  } catch {
    return [];
  }
}

function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

/**
 * PERF-010: Reindexar tots els nodes per batches de 50 (en lloc d'un per un).
 * Redueix el temps de reindexació de O(N × latència_meilisearch) a O(N/50 × latència).
 */
export async function reindexAllDriveNodes(): Promise<{ indexed: number; errors: number }> {
  let indexed = 0;
  let errors = 0;
  const BATCH_SIZE = 50;

  const allIds = await prisma.driveNode.findMany({
    where: { eliminat: false, tipus: "FITXER" },
    select: { id: true },
  });

  for (let i = 0; i < allIds.length; i += BATCH_SIZE) {
    const batch = allIds.slice(i, i + BATCH_SIZE);
    const results = await Promise.allSettled(batch.map(({ id }) => indexDriveNode(id)));
    for (const r of results) {
      if (r.status === "fulfilled") indexed++;
      else errors++;
    }
  }

  return { indexed, errors };
}
