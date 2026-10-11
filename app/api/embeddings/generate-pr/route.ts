import { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { generateEmbedding, buildEmbeddingTextPR, getEmbeddingProvider } from "@/lib/embeddings";
import { hasPermission } from "@/lib/permissions";
import { embeddingsQueue, PRIORITY_BULK } from "@/lib/queue";

const FALLBACK_BATCH_SIZE = 5;

export async function POST(_req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  if (session.user.role !== "ADMIN" && !(await hasPermission(session.user.id, session.user.role, "admin.sistema", "EDIT"))) return errorResponse("No autoritzat", "FORBIDDEN", 403);

  const { provider, model } = getEmbeddingProvider();

  const pending = await prisma.propostaResolucio.findMany({
    where: { embeddingAt: null },
    select: { id: true },
  });

  if (pending.length === 0) {
    return Response.json({ enqueued: 0, provider, model, queued: !!embeddingsQueue });
  }

  if (embeddingsQueue) {
    await embeddingsQueue.addBulk(
      pending.map((item) => ({
        name: "proposta",
        data: { model: "proposta" as const, id: item.id },
        opts: { priority: PRIORITY_BULK },
      }))
    );
    return Response.json({ enqueued: pending.length, provider, model, queued: true });
  }

  // Fallback sense Redis: processa un lot petit inline perquè la feature no quedi trencada en dev.
  let done = 0;
  let errors = 0;
  for (const { id } of pending.slice(0, FALLBACK_BATCH_SIZE)) {
    const item = await prisma.propostaResolucio.findUnique({
      where: { id },
      select: { id: true, titol: true, numero: true, resum: true, contingut: true, temesPrincipals: true, tags: true },
    });
    if (!item) continue;
    const text = buildEmbeddingTextPR(item);
    if (!text.trim()) continue;
    try {
      const vector = await generateEmbedding(text);
      await prisma.propostaResolucio.update({
        where: { id },
        data: { embedding: vector as unknown as import("@prisma/client").Prisma.InputJsonValue, embeddingModel: model, embeddingAt: new Date() },
      });
      done++;
    } catch {
      errors++;
    }
  }
  return Response.json({ enqueued: 0, done, errors, provider, model, queued: false });
}

export async function GET(_req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  if (session.user.role !== "ADMIN" && !(await hasPermission(session.user.id, session.user.role, "admin.sistema", "EDIT"))) return errorResponse("No autoritzat", "FORBIDDEN", 403);

  const [total, withEmbedding] = await Promise.all([
    prisma.propostaResolucio.count(),
    prisma.propostaResolucio.count({ where: { NOT: { embeddingAt: null } } }),
  ]);

  const { provider, model } = getEmbeddingProvider();
  return Response.json({ total, withEmbedding, pending: total - withEmbedding, provider, model });
}
