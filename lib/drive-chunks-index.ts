/**
 * Persistència i cerca dels fragments (DriveChunk) dels fitxers Drive. NOMÉS servidor.
 *
 *  - indexNodeChunks: fragmenta el text extret (lib/drive-chunks.ts), en calcula
 *    els embeddings per lots i substitueix els fragments del node en una transacció.
 *  - searchChunks: puntua per cosinus els fragments d'un conjunt de nodes, per
 *    pàgines (només id/nodeId/idx/embedding), i retorna el text dels k millors.
 *
 * La purga dels nodes esborra els fragments per cascade (FK onDelete: Cascade).
 */

import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { logger } from "./logger";
import { generateEmbedding } from "./embeddings";
import { cosineSimilarity } from "./vector-math";
import { chunkText, DEFAULT_MAX_CHUNKS } from "./drive-chunks";

/** Crides d'embedding simultànies per lot. */
const EMBED_BATCH_SIZE = 8;
/** Fragments llegits per pàgina en puntuar. */
const SEARCH_PAGE_SIZE = 1000;
/** Fragments màxims puntuats per consulta (acota el temps de resposta). */
const SEARCH_MAX_SCANNED = 60_000;

/**
 * (Re)genera els fragments d'un node a partir del seu text extret.
 * Si el text és buit, n'esborra els fragments. Si falla algun embedding, es
 * conserven els fragments anteriors i es llança l'error.
 * Retorna el nombre de fragments desats.
 */
export async function indexNodeChunks(nodeId: string, nom: string | null, text: string | null): Promise<number> {
  const pieces = chunkText(text ?? "", { maxChunks: DEFAULT_MAX_CHUNKS });
  if (!pieces.length) {
    await prisma.driveChunk.deleteMany({ where: { nodeId } });
    return 0;
  }

  const vectors: number[][] = [];
  for (let i = 0; i < pieces.length; i += EMBED_BATCH_SIZE) {
    const batch = pieces.slice(i, i + EMBED_BATCH_SIZE);
    // El nom del fitxer dona context a fragments que no el mencionen
    const out = await Promise.all(batch.map((p) => generateEmbedding(nom ? `${nom}\n${p}` : p)));
    for (const v of out) {
      if (!Array.isArray(v) || !v.length) throw new Error("Embedding buit");
      vectors.push(v);
    }
  }

  await prisma.$transaction([
    prisma.driveChunk.deleteMany({ where: { nodeId } }),
    prisma.driveChunk.createMany({
      data: pieces.map((t, idx) => ({
        nodeId,
        idx,
        text: t,
        embedding: vectors[idx] as unknown as Prisma.InputJsonValue,
      })),
    }),
  ]);
  return pieces.length;
}

/** Com indexNodeChunks, però mai llança (per al pipeline de processament). */
export async function indexNodeChunksSafe(nodeId: string, nom: string | null, text: string | null): Promise<void> {
  try {
    const n = await indexNodeChunks(nodeId, nom, text);
    logger.info({ nodeId, chunks: n }, "[drive-chunks] Fragments indexats");
  } catch (err) {
    logger.error({ err, nodeId }, "[drive-chunks] Error indexant fragments");
  }
}

/**
 * Reindexa els fragments d'un node ja processat (backfill): llegeix el text
 * extret desat a la BD. No toca l'estat de processament del node.
 */
export async function reindexNodeChunksFromDb(nodeId: string): Promise<number> {
  const node = await prisma.driveNode.findUnique({
    where: { id: nodeId },
    select: { nom: true, textExtret: true, tipus: true },
  });
  if (!node || node.tipus !== "FITXER") return 0;
  return indexNodeChunks(nodeId, node.nom, node.textExtret);
}

export interface ScoredChunk {
  id: string;
  nodeId: string;
  idx: number;
  score: number;
  text: string;
}

/**
 * Els `k` fragments més semblants a `queryVec` d'entre els nodes `nodeIds`,
 * ordenats per puntuació descendent. `nodeIds` ha de venir ja filtrat per accés.
 */
export async function searchChunks(nodeIds: readonly string[], queryVec: number[], k = 8): Promise<ScoredChunk[]> {
  const ids = Array.from(new Set(nodeIds));
  if (!ids.length || !queryVec.length || k <= 0) return [];

  const top: Array<{ id: string; nodeId: string; idx: number; score: number }> = [];
  let cursor: string | undefined;
  let scanned = 0;
  while (scanned < SEARCH_MAX_SCANNED) {
    const page = await prisma.driveChunk.findMany({
      where: { nodeId: { in: ids } },
      select: { id: true, nodeId: true, idx: true, embedding: true },
      orderBy: { id: "asc" },
      take: SEARCH_PAGE_SIZE,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    if (!page.length) break;
    for (const row of page) {
      const vec = row.embedding as unknown;
      if (!Array.isArray(vec)) continue;
      const score = cosineSimilarity(queryVec, vec as number[]);
      if (top.length < k || score > top[top.length - 1].score) {
        top.push({ id: row.id, nodeId: row.nodeId, idx: row.idx, score });
        top.sort((a, b) => b.score - a.score);
        if (top.length > k) top.pop();
      }
    }
    scanned += page.length;
    cursor = page[page.length - 1].id;
    if (page.length < SEARCH_PAGE_SIZE) break;
  }
  if (!top.length) return [];

  const texts = await prisma.driveChunk.findMany({
    where: { id: { in: top.map((t) => t.id) } },
    select: { id: true, text: true },
  });
  const textById = new Map(texts.map((t) => [t.id, t.text]));
  return top
    .filter((t) => textById.has(t.id))
    .map((t) => ({ ...t, text: textById.get(t.id)! }));
}
