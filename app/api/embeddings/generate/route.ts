import { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { generateEmbedding, buildEmbeddingText, getEmbeddingProvider } from "@/lib/embeddings";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { hasPermission } from "@/lib/permissions";

// Tamany del batch: quantes intervencions es processen per iteració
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

      let done = 0;
      let errors = 0;
      let skipped = 0;

      try {
        // Compta el total i les que falten
        const [total, pending] = await Promise.all([
          prisma.intervencio.count(),
          prisma.intervencio.count({ where: { embeddingAt: null } }),
        ]);

        emit({ type: "start", total, pending, provider, model });

        if (pending === 0) {
          emit({ type: "done", total, done: 0, skipped: total, errors: 0, model });
          controller.close();
          return;
        }

        // Processa en batches per no saturar el proveïdor
        let cursor: string | undefined;

        while (true) {
          const batch = await prisma.intervencio.findMany({
            where: { embeddingAt: null },
            take: BATCH_SIZE,
            ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
            orderBy: { id: "asc" },
            select: {
              id: true,
              politic: true,
              tipusIntervencio: true,
              tipusSessio: true,
              resum: true,
              textComplet: true,
              temesPrincipals: true,
              tags: true,
              comissio: { select: { nom: true } },
            },
          });

          if (batch.length === 0) break;
          cursor = batch[batch.length - 1].id;

          for (const item of batch) {
            const text = buildEmbeddingText(item);

            if (!text.trim()) {
              skipped++;
              emit({
                type: "progress",
                done, errors, skipped,
                total: pending,
                currentId: item.id,
                currentPolitic: item.politic,
                status: "skipped",
              });
              continue;
            }

            try {
              const vector = await generateEmbedding(text);

              await prisma.intervencio.update({
                where: { id: item.id },
                data: {
                  embedding: vector as unknown as import("@prisma/client").Prisma.InputJsonValue,
                  embeddingModel: model,
                  embeddingAt: new Date(),
                },
              });

              done++;
              emit({
                type: "progress",
                done, errors, skipped,
                total: pending,
                currentId: item.id,
                currentPolitic: item.politic,
                status: "ok",
              });
            } catch (err) {
              errors++;
              emit({
                type: "progress",
                done, errors, skipped,
                total: pending,
                currentId: item.id,
                currentPolitic: item.politic,
                status: "error",
                error: err instanceof Error ? err.message : String(err),
              });
            }
          }
        }

        emit({ type: "done", total: pending, done, skipped, errors, model });

        await audit({
          userId: session.user.id,
          userEmail: session.user.email,
          action: "MEILISEARCH_REINDEX", // reuse closest action — embeddings
          resource: "Intervencio",
          details: { operation: "generate_embeddings", done, skipped, errors, model, provider },
          outcome: errors > 0 ? "FAILURE" : "SUCCESS",
          severity: errors > 0 ? "WARN" : "INFO",
          ipAddress: getClientIp(req),
          userAgent: getUserAgent(req),
        });
      } catch (err) {
        emit({ type: "error", error: err instanceof Error ? err.message : String(err) });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-cache",
    },
  });
}

// Retorna estadístiques d'embedding (quantes fetes, quantes pendents)
export async function GET(req: NextRequest) {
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
