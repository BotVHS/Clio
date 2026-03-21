import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { errorResponse } from "@/lib/api-utils";
import { prisma } from "@/lib/prisma";
import { configureIndex, indexIntervencio } from "@/lib/meilisearch";
import { logger } from "@/lib/logger";

export async function POST() {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  if (session.user.role !== "ADMIN") return errorResponse("Accés denegat", "FORBIDDEN", 403);

  try {
    await configureIndex();

    const intervencions = await prisma.intervencio.findMany({
      include: { comissio: true },
    });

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

    logger.info({ indexed, errors }, "Meilisearch reindex complete");
    return NextResponse.json({ indexed, errors, total: intervencions.length });
  } catch (err) {
    logger.error({ err }, "Meilisearch reindex failed");
    return errorResponse("Error reindexant Meilisearch", "REINDEX_ERROR", 500);
  }
}
