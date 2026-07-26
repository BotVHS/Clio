import { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { generateEmbedding, buildEmbeddingTextPR, getEmbeddingProvider } from "@/lib/embeddings";
import { hasPermission } from "@/lib/permissions";

const BATCH_SIZE = 5;

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  if (session.user.role !== "ADMIN" && !(await hasPermission(session.user.id, session.user.role, "admin.sistema", "EDIT"))) return errorResponse("No autoritzat", "FORBIDDEN", 403);

  const { provider, model } = getEmbeddingProvider();
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      function emit(data: object) {
        controller.enqueue(encoder.encode(JSON.stringify(data) + "\n"));
      }

      let done = 0, errors = 0, skipped = 0;

      try {
        const [total, pending] = await Promise.all([
          prisma.propostaResolucio.count(),
          prisma.propostaResolucio.count({ where: { embeddingAt: null } }),
        ]);

        emit({ type: "start", total, pending, provider, model });

        if (pending === 0) {
          emit({ type: "done", total, done: 0, skipped: total, errors: 0, model });
          controller.close();
          return;
        }

        let cursor: string | undefined;

        while (true) {
          const batch = await prisma.propostaResolucio.findMany({
            where: { embeddingAt: null },
            take: BATCH_SIZE,
            ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
            orderBy: { id: "asc" },
            select: { id: true, titol: true, numero: true, resum: true, contingut: true, temesPrincipals: true, tags: true },
          });

          if (batch.length === 0) break;
          cursor = batch[batch.length - 1].id;

          for (const item of batch) {
            const text = buildEmbeddingTextPR(item);

            if (!text.trim()) {
              skipped++;
              emit({ type: "progress", done, errors, skipped, total: pending, currentId: item.id, currentTitol: item.titol, status: "skipped" });
              continue;
            }

            try {
              const vector = await generateEmbedding(text);
              await prisma.propostaResolucio.update({
                where: { id: item.id },
                data: {
                  embedding: vector as unknown as import("@prisma/client").Prisma.InputJsonValue,
                  embeddingModel: model,
                  embeddingAt: new Date(),
                },
              });
              done++;
              emit({ type: "progress", done, errors, skipped, total: pending, currentId: item.id, currentTitol: item.titol, status: "ok" });
            } catch (err) {
              errors++;
              emit({ type: "progress", done, errors, skipped, total: pending, currentId: item.id, currentTitol: item.titol, status: "error", error: err instanceof Error ? err.message : String(err) });
            }
          }
        }

        emit({ type: "done", total: pending, done, skipped, errors, model });
      } catch (err) {
        emit({ type: "error", error: err instanceof Error ? err.message : String(err) });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: { "Content-Type": "text/plain; charset=utf-8", "X-Content-Type-Options": "nosniff", "Cache-Control": "no-cache" },
  });
}

export async function GET(req: NextRequest) {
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
