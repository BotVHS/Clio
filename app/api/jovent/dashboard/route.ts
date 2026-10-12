import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { veuPotencial } from "@/lib/jovent-potencial";
import { auth } from "@/lib/auth";
import { errorResponse } from "@/lib/api-utils";
import { logger } from "@/lib/logger";
import { MONTHS_CA } from "@/lib/jovent-data";

// GET /api/jovent/dashboard — aggregated stats for the current user's scope
export async function GET(_req: NextRequest) {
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

    // Aniversaris propers 14 dies
    const territoriFilter = responsable?.rol === "CAP_TERRITORIAL" && responsable.territori
      ? Prisma.sql`AND territori::text = ${responsable.territori}`
      : Prisma.empty;

    const aniversarisRaw = await prisma.$queryRaw<Array<{
      id: string; nom: string; dataNaix: Date; municipi: string; comarca: string; territori: string;
    }>>`
      SELECT id, nom, "dataNaix", municipi, comarca, territori
      FROM "MilitantJove"
      WHERE estat = 'ACTIU'
      ${territoriFilter}
      AND (
        (EXTRACT(MONTH FROM "dataNaix") = EXTRACT(MONTH FROM CURRENT_DATE)
         AND EXTRACT(DAY FROM "dataNaix") >= EXTRACT(DAY FROM CURRENT_DATE))
        OR
        (EXTRACT(MONTH FROM "dataNaix") = EXTRACT(MONTH FROM CURRENT_DATE + INTERVAL '14 days')
         AND EXTRACT(DAY FROM "dataNaix") <= EXTRACT(DAY FROM (CURRENT_DATE + INTERVAL '14 days'))
         AND EXTRACT(MONTH FROM CURRENT_DATE + INTERVAL '14 days') != EXTRACT(MONTH FROM CURRENT_DATE))
      )
      ORDER BY EXTRACT(MONTH FROM "dataNaix"), EXTRACT(DAY FROM "dataNaix")
      LIMIT 20
    `;

    const todayStart = new Date(); todayStart.setHours(0, 0, 0, 0);
    const aniversarisPropers = aniversarisRaw.map((m) => {
      const born    = new Date(m.dataNaix);
      const thisYr  = new Date(todayStart.getFullYear(), born.getMonth(), born.getDate());
      const target  = thisYr >= todayStart ? thisYr : new Date(todayStart.getFullYear() + 1, born.getMonth(), born.getDate());
      const dies    = Math.round((target.getTime() - todayStart.getTime()) / 86400000);
      const edat    = todayStart.getFullYear() - born.getFullYear() + (thisYr >= todayStart ? 0 : 1);
      return { id: m.id, nom: m.nom, dataNaix: m.dataNaix.toISOString(), municipi: m.municipi, comarca: m.comarca, territori: m.territori, diesPerFer: dies, edat };
    }).sort((a, b) => a.diesPerFer - b.diesPerFer);

    // Militants >36 anys actius (potencials baixes per edat)
    const EDAT_MAX = 36;
    const dateLimitEdat = new Date();
    dateLimitEdat.setFullYear(dateLimitEdat.getFullYear() - EDAT_MAX);
    const superenEdat = await prisma.militantJove.count({
      where: { ...scope, estat: "ACTIU", dataNaix: { lt: dateLimitEdat } },
    });

    return NextResponse.json({
      total,
      byActivitat:   Object.fromEntries(byActivitat.map(r => [r.activitat, r._count])),
      byEstat:       Object.fromEntries(byEstat.map(r => [r.estat, r._count])),
      // Potencial polític: només admins
      ...(veuPotencial(session.user.role) && { byPotencial: Object.fromEntries(byPotencial.map(r => [r.potencial, r._count])) }),
      byComarca:     byComarca.map(r => ({ label: r.comarca, value: r._count })),
      byMunicipi:    byMunicipi.map(r => ({ label: r.municipi, value: r._count })),
      recents: recents.map(r => ({
        ...r,
        edat: new Date().getFullYear() - new Date(r.dataNaix).getFullYear(),
        dataAlta: r.dataAlta.toISOString(),
      })),
      evolution,
      territori:         responsable?.territori ?? null,
      rol:               responsable?.rol ?? "ASSESSOR_GENERAL",
      aniversarisPropers,
      superenEdat,
    });
  } catch (error) {
    logger.error({ error }, "Error fetching jovent dashboard");
    return errorResponse("Error obtenint dashboard", "FETCH_ERROR", 500);
  }
}
