import { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { generateEmbedding, buildEmbeddingText, getEmbeddingProvider } from "@/lib/embeddings";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { hasPermission } from "@/lib/permissions";
import { embeddingsQueue, PRIORITY_BULK } from "@/lib/queue";

// Sense cua (Redis no configurat): processa un lot petit inline com a fallback.
const FALLBACK_BATCH_SIZE = 5;

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  if (session.user.role !== "ADMIN" && !(await hasPermission(session.user.id, session.user.role, "admin.sistema", "EDIT"))) return errorResponse("No autoritzat", "FORBIDDEN", 403);

  const { provider, model } = getEmbeddingProvider();

  const pending = await prisma.intervencio.findMany({
    where: { embeddingAt: null },
    select: { id: true },
  });

  if (pending.length === 0) {
    return Response.json({ enqueued: 0, provider, model, queued: !!embeddingsQueue });
  }

  if (embeddingsQueue) {
    await embeddingsQueue.addBulk(
      pending.map((item) => ({
        name: "intervencio",
        data: { model: "intervencio" as const, id: item.id },
        opts: { priority: PRIORITY_BULK },
      }))
    );

    await audit({
      userId: session.user.id,
      userEmail: session.user.email,
      action: "MEILISEARCH_REINDEX",
      resource: "Intervencio",
      details: { operation: "generate_embeddings", enqueued: pending.length, model, provider },
      outcome: "SUCCESS",
      severity: "INFO",
      ipAddress: getClientIp(req),
      userAgent: getUserAgent(req),
    });

    return Response.json({ enqueued: pending.length, provider, model, queued: true });
  }

  // Fallback sense Redis: processa un lot petit inline perquè la feature no quedi trencada en dev.
  let done = 0;
  let errors = 0;
  for (const { id } of pending.slice(0, FALLBACK_BATCH_SIZE)) {
    const item = await prisma.intervencio.findUnique({
      where: { id },
      select: {
        id: true, politic: true, tipusIntervencio: true, tipusSessio: true,
        resum: true, textComplet: true, temesPrincipals: true, tags: true,
        comissio: { select: { nom: true } },
      },
    });
    if (!item) continue;
    const text = buildEmbeddingText(item);
    if (!text.trim()) continue;
    try {
      const vector = await generateEmbedding(text);
      await prisma.intervencio.update({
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

// Retorna estadístiques d'embedding (quantes fetes, quantes pendents)
export async function GET(_req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  if (session.user.role !== "ADMIN" && !(await hasPermission(session.user.id, session.user.role, "admin.sistema", "EDIT"))) return errorResponse("No autoritzat", "FORBIDDEN", 403);

  const [total, withEmbedding] = await Promise.all([
    prisma.intervencio.count(),
    prisma.intervencio.count({ where: { NOT: { embeddingAt: null } } }),
  ]);

  const { provider, model } = getEmbeddingProvider();

  return Response.json({ total, withEmbedding, pending: total - withEmbedding, provider, model });
}
