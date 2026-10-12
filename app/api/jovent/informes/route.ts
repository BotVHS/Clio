import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { veuPotencial } from "@/lib/jovent-potencial";
import { errorResponse } from "@/lib/api-utils";
import { logger } from "@/lib/logger";
import { TERRITORIS, MONTHS_CA } from "@/lib/jovent-data";
import { checkPermission } from "@/lib/api-permissions";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";

// GET /api/jovent/informes — data for comparative reports
export async function GET(req: NextRequest) {
  const perm = await checkPermission("jovent.informes", "VIEW");
  if (!perm.ok) return perm.response;

  await audit({
    userId: perm.session.user.id, userEmail: perm.session.user.email,
    action: "JOVENT_INFORME_VIEW", resource: "JoventInforme",
    outcome: "SUCCESS", severity: "INFO",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });
  const session = perm.session;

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

    // Estat breakdown
    const byEstatRaw = await prisma.militantJove.groupBy({
      by: ["estat"],
      where: scope,
      _count: { id: true },
    });
    const byEstat = Object.fromEntries(byEstatRaw.map((r) => [r.estat, r._count.id]));

    // Comarca breakdown (top 10)
    const byComarcaRaw = await prisma.militantJove.groupBy({
      by: ["comarca"],
      where: scope,
      _count: { id: true },
      orderBy: { _count: { id: "desc" } },
      take: 10,
    });
    const byComarca = byComarcaRaw.map((r) => ({ comarca: r.comarca, _count: { id: r._count.id } }));

    // Age breakdown — group by dataNaix ranges (max edat jovent: 36 anys)
    const today = new Date();
    const cutoffs = {
      menys18: new Date(today.getFullYear() - 18, today.getMonth(), today.getDate()),
      de18a22: new Date(today.getFullYear() - 23, today.getMonth(), today.getDate()),
      de23a27: new Date(today.getFullYear() - 28, today.getMonth(), today.getDate()),
      de28a36: new Date(today.getFullYear() - 37, today.getMonth(), today.getDate()),
    };
    const dateLimitEdat = new Date(today.getFullYear() - 36, today.getMonth(), today.getDate());

    const [cnt_menys18, cnt_18_22, cnt_23_27, cnt_28_36, cnt_mes36,
           byPotencialRaw, actius, moltActius, superenEdat, byMunicipiRaw] = await Promise.all([
      prisma.militantJove.count({ where: { ...scope, dataNaix: { gt: cutoffs.menys18 } } }),
      prisma.militantJove.count({ where: { ...scope, dataNaix: { gte: cutoffs.de18a22, lte: cutoffs.menys18 } } }),
      prisma.militantJove.count({ where: { ...scope, dataNaix: { gte: cutoffs.de23a27, lte: cutoffs.de18a22 } } }),
      prisma.militantJove.count({ where: { ...scope, dataNaix: { gte: cutoffs.de28a36, lte: cutoffs.de23a27 } } }),
      prisma.militantJove.count({ where: { ...scope, dataNaix: { lte: cutoffs.de28a36 } } }),
      prisma.militantJove.groupBy({ by: ["potencial"], where: scope, _count: { id: true } }),
      prisma.militantJove.count({ where: { ...scope, estat: "ACTIU" } }),
      prisma.militantJove.count({ where: { ...scope, activitat: "MOLT_ACTIU", estat: "ACTIU" } }),
      prisma.militantJove.count({ where: { ...scope, estat: "ACTIU", dataNaix: { lt: dateLimitEdat } } }),
      prisma.militantJove.groupBy({
        by: ["municipi"],
        where: scope,
        _count: { id: true },
        orderBy: { _count: { id: "desc" } },
        take: 5,
      }),
    ]);
    const byEdat = {
      menys18:  cnt_menys18,
      de18a22:  cnt_18_22,
      de23a27:  cnt_23_27,
      de28a36:  cnt_28_36,
      mes36:    cnt_mes36,
    };
    const byPotencial = Object.fromEntries(byPotencialRaw.map((r) => [r.potencial, r._count.id]));
    const byMunicipiTop = byMunicipiRaw.map((r) => ({ municipi: r.municipi, _count: { id: r._count.id } }));

    return NextResponse.json({
      perTerritori,
      evolution,
      byActivitat: Object.fromEntries(byActivitat.map(r => [r.activitat, r._count])),
      total: await prisma.militantJove.count({ where: scope }),
      byEstat,
      byComarca,
      byEdat,
      // Potencial polític: només admins
      ...(veuPotencial(session.user.role) && { byPotencial }),
      actius,
      moltActius,
      superenEdat,
      byMunicipiTop,
    });
  } catch (error) {
    logger.error({ error }, "Error fetching informes");
    return errorResponse("Error obtenint informes", "FETCH_ERROR", 500);
  }
}
