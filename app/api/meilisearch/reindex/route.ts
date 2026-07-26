import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { errorResponse } from "@/lib/api-utils";
import { prisma } from "@/lib/prisma";
import { configureIndex, indexIntervencio, indexPropostaResolucio } from "@/lib/meilisearch";
import { logger } from "@/lib/logger";
import { hasPermission } from "@/lib/permissions";

export async function POST() {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  if (session.user.role !== "ADMIN" && !(await hasPermission(session.user.id, session.user.role, "admin.sistema", "EDIT"))) return errorResponse("Accés denegat", "FORBIDDEN", 403);

  try {
    await configureIndex();

    const [intervencions, propostes] = await Promise.all([
      prisma.intervencio.findMany({ include: { comissio: true } }),
      prisma.propostaResolucio.findMany(),
    ]);

    let indexed = 0;
    let errors = 0;

    for (const intervencio of intervencions) {
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        await indexIntervencio(intervencio as any);
        indexed++;
      } catch {
        errors++;
      }
    }

    for (const pr of propostes) {
      try {
        await indexPropostaResolucio(pr);
        indexed++;
      } catch {
        errors++;
      }
    }

    const total = intervencions.length + propostes.length;
    logger.info({ indexed, errors, total }, "Meilisearch reindex complete");
    return NextResponse.json({ indexed, errors, total });
  } catch (err) {
    logger.error({ err }, "Meilisearch reindex failed");
    return errorResponse("Error reindexant Meilisearch", "REINDEX_ERROR", 500);
  }
}
