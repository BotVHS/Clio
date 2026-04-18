import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { errorResponse } from "@/lib/api-utils";
import { logger } from "@/lib/logger";
import { TERRITORIS, MONTHS_CA } from "@/lib/jovent-data";

// GET /api/jovent/informes — data for comparative reports
export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  try {
    const responsable = await prisma.joventResponsable.findUnique({ where: { userId: session.user.id } });
    if (!responsable && session.user.role !== "ADMIN") {
      return errorResponse("No autoritzat", "FORBIDDEN", 403);
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const scope: any = responsable?.rol === "CAP_TERRITORIAL" && responsable.territori
      ? { territori: responsable.territori }
      : {};

    // Per-territory counts (only for assessor general)
    const perTerritori = session.user.role === "ADMIN" || responsable?.rol === "ASSESSOR_GENERAL"
      ? await Promise.all(
          TERRITORIS.map(async (t) => ({
            id:    t.id,
            nom:   t.nom,
            total: await prisma.militantJove.count({ where: { territori: t.id as never } }),
            actius: await prisma.militantJove.count({ where: { territori: t.id as never, estat: "ACTIU" } }),
          }))
        )
      : [];

    // Monthly evolution (last 12 months) for current scope
    const now = new Date();
    const evolution = [];
    let running = await prisma.militantJove.count({
      where: { ...scope, dataAlta: { lt: new Date(now.getFullYear(), now.getMonth() - 11, 1) } },
    });

    for (let i = 11; i >= 0; i--) {
      const monthStart = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const monthEnd   = new Date(now.getFullYear(), now.getMonth() - i + 1, 0, 23, 59, 59);
      const altes = await prisma.militantJove.count({
        where: { ...scope, dataAlta: { gte: monthStart, lte: monthEnd } },
      });
      const baixes = await prisma.militantJove.count({
        where: { ...scope, estat: "BAIXA", updatedAt: { gte: monthStart, lte: monthEnd } },
      });
      running += altes - baixes;
      const monthIdx = (now.getMonth() - i + 12) % 12;
      evolution.push({ mes: MONTHS_CA[monthIdx], altes, baixes, total: running });
    }

    // Activitat breakdown
    const byActivitat = await prisma.militantJove.groupBy({ by: ["activitat"], where: scope, _count: true });

    return NextResponse.json({
      perTerritori,
      evolution,
      byActivitat: Object.fromEntries(byActivitat.map(r => [r.activitat, r._count])),
      total: await prisma.militantJove.count({ where: scope }),
    });
  } catch (error) {
    logger.error({ error }, "Error fetching informes");
    return errorResponse("Error obtenint informes", "FETCH_ERROR", 500);
  }
}
