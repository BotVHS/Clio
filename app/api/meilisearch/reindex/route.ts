import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { errorResponse } from "@/lib/api-utils";
import { prisma } from "@/lib/prisma";
import { configureIndex, indexIntervencio, indexPropostaResolucio } from "@/lib/meilisearch";
import { logger } from "@/lib/logger";
import { hasPermission } from "@/lib/permissions";
import { reindexQueue, PRIORITY_BULK } from "@/lib/queue";

const SYNC_STATE_KEY = "meilisearch:last-sync";

// POST /api/meilisearch/reindex
// Per defecte, reindexa només els registres canviats des de l'última sincronització
// (incremental). Amb { full: true } al body força un rebuild complet de l'índex.
export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  if (session.user.role !== "ADMIN" && !(await hasPermission(session.user.id, session.user.role, "admin.sistema", "EDIT"))) return errorResponse("Accés denegat", "FORBIDDEN", 403);

  const body = await req.json().catch(() => ({}));
  const full = body?.full === true;

  try {
    await configureIndex();

    const syncState = full ? null : await prisma.syncState.findUnique({ where: { key: SYNC_STATE_KEY } });
    const since = syncState?.updatedAt ?? null;
    const updatedAtFilter = since ? { updatedAt: { gt: since } } : {};

    const [intervencions, propostes] = await Promise.all([
      prisma.intervencio.findMany({ where: updatedAtFilter, select: { id: true } }),
      prisma.propostaResolucio.findMany({ where: updatedAtFilter, select: { id: true } }),
    ]);

    const total = intervencions.length + propostes.length;
    const now = new Date();

    if (reindexQueue) {
      await reindexQueue.addBulk([
        ...intervencions.map((i) => ({
          name: "intervencio",
          data: { model: "intervencio" as const, id: i.id },
          opts: { priority: PRIORITY_BULK },
        })),
        ...propostes.map((p) => ({
          name: "proposta",
          data: { model: "proposta" as const, id: p.id },
          opts: { priority: PRIORITY_BULK },
        })),
      ]);

      await prisma.syncState.upsert({
        where: { key: SYNC_STATE_KEY },
        create: { key: SYNC_STATE_KEY, value: now.toISOString() },
        update: { value: now.toISOString() },
      });

      logger.info({ enqueued: total, full, since }, "Meilisearch reindex enqueued");
      return NextResponse.json({ enqueued: total, full, queued: true });
    }

    // Fallback sense Redis: reindexa inline (comportament anterior).
    let indexed = 0;
    let errors = 0;

    const fullIntervencions = await prisma.intervencio.findMany({ where: updatedAtFilter, include: { comissio: true } });
    const fullPropostes = await prisma.propostaResolucio.findMany({ where: updatedAtFilter });

    for (const intervencio of fullIntervencions) {
      try {
        await indexIntervencio(intervencio);
        indexed++;
      } catch {
        errors++;
      }
    }
    for (const pr of fullPropostes) {
      try {
        await indexPropostaResolucio(pr);
        indexed++;
      } catch {
        errors++;
      }
    }

    await prisma.syncState.upsert({
      where: { key: SYNC_STATE_KEY },
      create: { key: SYNC_STATE_KEY, value: now.toISOString() },
      update: { value: now.toISOString() },
    });

    logger.info({ indexed, errors, total, full }, "Meilisearch reindex complete (inline)");
    return NextResponse.json({ indexed, errors, total, full, queued: false });
  } catch (err) {
    logger.error({ err }, "Meilisearch reindex failed");
    return errorResponse("Error reindexant Meilisearch", "REINDEX_ERROR", 500);
  }
}
