import { prisma } from "@/lib/prisma";
import { generateEmbedding, buildEmbeddingTextDecret, getEmbeddingProvider } from "@/lib/embeddings";
import { checkPermission } from "@/lib/api-permissions";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";

const BATCH_SIZE = 5;

export async function POST() {
  const perm = await checkPermission("municipi.decrets.crear", "EDIT");
  if (!perm.ok) return perm.response;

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
          prisma.municipiDecret.count(),
          prisma.municipiDecret.count({ where: { embeddingAt: null } }),
        ]);

        emit({ type: "start", total, pending, provider, model });

        if (pending === 0) {
          emit({ type: "done", total, done: 0, skipped: total, errors: 0, model });
          controller.close();
          return;
        }

        let cursor: string | undefined;

        while (true) {
          const batch = await prisma.municipiDecret.findMany({
            where: { embeddingAt: null },
            take: BATCH_SIZE,
            ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
            orderBy: { id: "asc" },
            select: { id: true, titol: true, numero: true, ajuntament: true, alcalde: true, resum: true, contingut: true, temesPrincipals: true, tags: true },
          });

          if (batch.length === 0) break;
          cursor = batch[batch.length - 1].id;

          for (const item of batch) {
            const text = buildEmbeddingTextDecret(item);

            if (!text.trim()) {
              skipped++;
              emit({ type: "progress", done, errors, skipped, total: pending, currentId: item.id, currentTitol: item.titol, status: "skipped" });
              continue;
            }

            try {
              const vector = await generateEmbedding(text);
              await prisma.municipiDecret.update({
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

        await audit({
          userId: perm.session.user.id, userEmail: perm.session.user.email,
          action: "EMBEDDINGS_GENERATE", resource: "MunicipiDecret",
          details: { generats: done, errors, model },
          outcome: errors > 0 ? "FAILURE" : "SUCCESS", severity: "INFO",
        });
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

export async function GET() {
  const perm = await checkPermission("municipi", "VIEW");
  if (!perm.ok) return perm.response;

  const [total, withEmbedding] = await Promise.all([
    prisma.municipiDecret.count(),
    prisma.municipiDecret.count({ where: { NOT: { embeddingAt: null } } }),
  ]);

  const { provider, model } = getEmbeddingProvider();
  return Response.json({ total, withEmbedding, pending: total - withEmbedding, provider, model });
}
