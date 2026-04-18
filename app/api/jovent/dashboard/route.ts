import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { errorResponse } from "@/lib/api-utils";
import { logger } from "@/lib/logger";
import { MONTHS_CA } from "@/lib/jovent-data";

// GET /api/jovent/dashboard — aggregated stats for the current user's scope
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

    const [total, byActivitat, byEstat, byPotencial, byComarca, recents] = await Promise.all([
      prisma.militantJove.count({ where: scope }),
      prisma.militantJove.groupBy({ by: ["activitat"], where: scope, _count: true }),
      prisma.militantJove.groupBy({ by: ["estat"],     where: scope, _count: true }),
      prisma.militantJove.groupBy({ by: ["potencial"], where: scope, _count: true }),
      prisma.militantJove.groupBy({ by: ["comarca"],   where: scope, _count: true, orderBy: { _count: { comarca: "desc" } }, take: 10 }),
      prisma.militantJove.findMany({
        where:   scope,
        orderBy: { dataAlta: "desc" },
        take:    5,
        select:  { id: true, nom: true, municipi: true, comarca: true, dataNaix: true, activitat: true, dataAlta: true },
      }),
    ]);

    // Monthly evolution (last 12 months)
    // For each month: altes = new joins that month, baixes = BAIXA status updated that month,
    // total = cumulative count of all militants with dataAlta up to end of that month.
    const now = new Date();
    const evolution = [];
    for (let i = 11; i >= 0; i--) {
      const monthStart = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const monthEnd   = new Date(now.getFullYear(), now.getMonth() - i + 1, 0, 23, 59, 59, 999);
      const [altes, baixes, cumTotal] = await Promise.all([
        prisma.militantJove.count({ where: { ...scope, dataAlta: { gte: monthStart, lte: monthEnd } } }),
        prisma.militantJove.count({ where: { ...scope, estat: "BAIXA", updatedAt: { gte: monthStart, lte: monthEnd } } }),
        prisma.militantJove.count({ where: { ...scope, dataAlta: { lte: monthEnd } } }),
      ]);
      const monthIdx = (now.getMonth() - i + 12) % 12;
      evolution.push({ mes: MONTHS_CA[monthIdx], altes, baixes, total: cumTotal });
    }

    // Top municipis
    const byMunicipi = await prisma.militantJove.groupBy({
      by:      ["municipi"],
      where:   scope,
      _count:  true,
      orderBy: { _count: { municipi: "desc" } },
      take:    10,
    });

    return NextResponse.json({
      total,
      byActivitat:   Object.fromEntries(byActivitat.map(r => [r.activitat, r._count])),
      byEstat:       Object.fromEntries(byEstat.map(r => [r.estat, r._count])),
      byPotencial:   Object.fromEntries(byPotencial.map(r => [r.potencial, r._count])),
      byComarca:     byComarca.map(r => ({ label: r.comarca, value: r._count })),
      byMunicipi:    byMunicipi.map(r => ({ label: r.municipi, value: r._count })),
      recents: recents.map(r => ({
        ...r,
        edat: new Date().getFullYear() - new Date(r.dataNaix).getFullYear(),
        dataAlta: r.dataAlta.toISOString(),
      })),
      evolution,
      territori:     responsable?.territori ?? null,
      rol:           responsable?.rol ?? "ASSESSOR_GENERAL",
    });
  } catch (error) {
    logger.error({ error }, "Error fetching jovent dashboard");
    return errorResponse("Error obtenint dashboard", "FETCH_ERROR", 500);
  }
}
