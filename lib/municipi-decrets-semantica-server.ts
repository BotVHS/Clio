/**
 * Cercador semàntic dels decrets — part de servidor (BD + model d'embeddings
 * habitual de Clio, lib/embeddings.ts). Recorre els vectors per pàgines amb un
 * TopK acotat (memòria O(limit)), com la cerca IA.
 */

import { prisma } from "./prisma";
import { logger } from "./logger";
import { generateEmbedding, getEmbeddingProvider } from "./embeddings";
import { cosineSimilarity } from "./vector-math";
import { TopK } from "./top-k";
import { SEL_DECRET_LLISTA } from "./municipi-decrets-filtres";
import { combinaResultats, type RespostaCercaSemantica, type ResultatSemantic } from "./municipi-decrets-semantica";

const PAGINA = 500;
const MAX_LITERALS = 50;

export async function cercaSemanticaDecrets(espaiId: string, q: string, limit = 20): Promise<RespostaCercaSemantica> {
  const { model } = getEmbeddingProvider();
  const qEmb = await generateEmbedding(q).catch((err) => {
    logger.warn({ err }, "[decrets-semantica] No s'ha pogut generar l'embedding de la consulta; només text");
    return null;
  });

  const [literals, total, ambEmbedding] = await Promise.all([
    prisma.municipiDecret.findMany({
      where: {
        espaiId,
        OR: [
          { numero: { contains: q, mode: "insensitive" } },
          { titol: { contains: q, mode: "insensitive" } },
          { resum: { contains: q, mode: "insensitive" } },
          { tags: { has: q } },
          { contingut: { contains: q, mode: "insensitive" } },
        ],
      },
      orderBy: [{ data: "desc" }, { id: "desc" }],
      take: MAX_LITERALS,
      select: { id: true },
    }),
    prisma.municipiDecret.count({ where: { espaiId } }),
    prisma.municipiDecret.count({ where: { espaiId, embeddingModel: model, NOT: { embeddingAt: null } } }),
  ]);

  const top = new TopK<string>(limit * 2);
  if (qEmb?.length) {
    let cursor: string | undefined;
    while (true) {
      // Només vectors del model actual: els d'un altre model són d'un altre espai
      const rows = await prisma.municipiDecret.findMany({
        where: { espaiId, embeddingModel: model, NOT: { embeddingAt: null } },
        orderBy: { id: "asc" },
        take: PAGINA,
        ...(cursor && { cursor: { id: cursor }, skip: 1 }),
        select: { id: true, embedding: true },
      });
      for (const r of rows) {
        if (Array.isArray(r.embedding) && r.embedding.length) top.push(cosineSimilarity(qEmb, r.embedding as number[]), r.id);
      }
      if (rows.length < PAGINA) break;
      cursor = rows[rows.length - 1].id;
    }
  }

  const ordre = combinaResultats(
    top.ordenats().map((x) => ({ id: x.item, sim: x.score })),
    literals.map((l) => l.id),
    limit
  );
  const files = await prisma.municipiDecret.findMany({ where: { id: { in: ordre.map((o) => o.id) } }, select: SEL_DECRET_LLISTA });
  const perId = new Map(files.map((f) => [f.id, f]));
  const items: ResultatSemantic[] = [];
  for (const o of ordre) {
    const f = perId.get(o.id);
    if (f) items.push({ ...f, score: o.score, sim: o.sim, literal: o.literal });
  }

  return { items, mode: qEmb?.length ? "semantica" : "text", senseEmbedding: total - ambEmbedding, total };
}
