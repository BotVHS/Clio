import { prisma } from "@/lib/prisma";
import { generateEmbedding, getEmbeddingProvider } from "@/lib/embeddings";
import { textEmbeddingDecret } from "@/lib/municipi-decrets-ia";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { audit } from "@/lib/audit-logger";
import { embeddingsQueue, PRIORITY_BULK } from "@/lib/queue";

const FALLBACK_BATCH_SIZE = 5;

type Params = { params: { slug: string } };

export async function POST(_req: Request, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "decrets", "EDIT");
  if (!perm.ok) return perm.response;
  const espaiId = perm.access.espai.id;

  const { provider, model } = getEmbeddingProvider();

  const pending = await prisma.municipiDecret.findMany({
    where: { espaiId, embeddingAt: null },
    select: { id: true },
  });

  if (pending.length === 0) {
    return Response.json({ enqueued: 0, provider, model, queued: !!embeddingsQueue });
  }

  if (embeddingsQueue) {
    await embeddingsQueue.addBulk(
      pending.map((item) => ({
        name: "municipi",
        data: { model: "municipi" as const, id: item.id },
        opts: { priority: PRIORITY_BULK },
      }))
    );

    await audit({
      userId: perm.session.user.id, userEmail: perm.session.user.email,
      action: "EMBEDDINGS_GENERATE", resource: "MunicipiDecret",
      details: { espaiId, enqueued: pending.length, model },
      outcome: "SUCCESS", severity: "INFO",
    });

    return Response.json({ enqueued: pending.length, provider, model, queued: true });
  }

  // Fallback sense Redis: processa un lot petit inline perquè la feature no quedi trencada en dev.
  let done = 0;
  let errors = 0;
  for (const { id } of pending.slice(0, FALLBACK_BATCH_SIZE)) {
    const item = await prisma.municipiDecret.findUnique({
      where: { id },
      select: { id: true, titol: true, numero: true, ajuntament: true, alcalde: true, resum: true, contingut: true, temesPrincipals: true, tags: true, ia: true },
    });
    if (!item) continue;
    const text = textEmbeddingDecret(item);
    if (!text.trim()) continue;
    try {
      const vector = await generateEmbedding(text);
      await prisma.municipiDecret.update({
        where: { id },
        data: { embedding: vector as unknown as import("@prisma/client").Prisma.InputJsonValue, embeddingModel: model, embeddingAt: new Date() },
      });
      done++;
    } catch {
      errors++;
    }
  }

  await audit({
    userId: perm.session.user.id, userEmail: perm.session.user.email,
    action: "EMBEDDINGS_GENERATE", resource: "MunicipiDecret",
    details: { espaiId, generats: done, errors, model },
    outcome: errors > 0 ? "FAILURE" : "SUCCESS", severity: "INFO",
  });

  return Response.json({ enqueued: 0, done, errors, provider, model, queued: false });
}

export async function GET(_req: Request, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "decrets", "VIEW");
  if (!perm.ok) return perm.response;
  const espaiId = perm.access.espai.id;

  const [total, withEmbedding] = await Promise.all([
    prisma.municipiDecret.count({ where: { espaiId } }),
    prisma.municipiDecret.count({ where: { espaiId, NOT: { embeddingAt: null } } }),
  ]);

  const { provider, model } = getEmbeddingProvider();
  return Response.json({ total, withEmbedding, pending: total - withEmbedding, provider, model });
}
