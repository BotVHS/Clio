import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkPermission } from "@/lib/api-permissions";
import { getOrSetCache } from "@/lib/cache";
import { logger } from "@/lib/logger";

const DASHBOARD_CACHE_TTL_SECONDS = 60;

export async function GET() {
  const perm = await checkPermission("dashboard", "VIEW");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  const userId = session.user.id;

  const data = await getOrSetCache(`dashboard:${userId}`, DASHBOARD_CACHE_TTL_SECONDS, () => loadDashboardData(userId));

  return NextResponse.json(data);
}

/**
 * Cada bloc del tauler és independent: si una consulta falla (taula d'un mòdul
 * sense migrar, BD saturada...) es retorna el valor buit i `parcial: true` en
 * lloc d'un 500 que deixa tota la pàgina d'inici sense dades.
 */
async function segur<T>(nom: string, p: Promise<T>, buit: T, errors: string[]): Promise<T> {
  try {
    return await p;
  } catch (err) {
    errors.push(nom);
    logger.warn({ err, bloc: nom }, "[dashboard] Bloc no disponible");
    return buit;
  }
}

async function loadDashboardData(userId: string) {
  const errors: string[] = [];
  const now = new Date();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

  const [statsTotal, statsThisMonth, unreadAlerts, recentFiles, recentAlerts] = await Promise.all([
    // Total d'intervencions
    segur("statsTotal", prisma.intervencio.count(), 0, errors),

    // Intervencions del mes actual
    segur("statsThisMonth", prisma.intervencio.count({
      where: { data: { gte: startOfMonth } },
    }), 0, errors),

    // Alertes de premsa no llegides de l'usuari
    segur("unreadAlerts", prisma.alertaNoticia.count({
      where: { userId, llegida: false },
    }), 0, errors),

    // Últims fitxers modificats (Drive)
    segur("recentFiles", prisma.driveNode.findMany({
      where: {
        tipus: "FITXER",
        eliminat: false,
        OR: [
          { ownerId: userId },
          { esCompartit: true },
          { shares: { some: { userId } } },
        ],
      },
      orderBy: { updatedAt: "desc" },
      take: 4,
      select: {
        id: true,
        nom: true,
        tipus: true,
        mimetype: true,
        updatedAt: true,
        parentId: true,
        mida: true,
      },
    }), [], errors),

    // Últimes alertes de premsa no llegides
    segur("recentAlerts", prisma.alertaNoticia.findMany({
      where: { userId, llegida: false },
      orderBy: { createdAt: "desc" },
      take: 3,
      select: {
        id: true,
        llegida: true,
        createdAt: true,
        terme: { select: { terme: true } },
        noticia: {
          select: {
            id: true,
            titol: true,
            url: true,
            publicatAt: true,
            periodic: { select: { nom: true } },
          },
        },
      },
    }), [], errors),
  ]);

  return {
    statsTotal,
    statsThisMonth,
    unreadAlerts,
    // `mida` és BigInt a la BD: JSON.stringify (resposta i cache Redis) no el sap serialitzar
    recentFiles: recentFiles.map((f) => ({ ...f, mida: Number(f.mida) })),
    recentAlerts,
    ...(errors.length ? { parcial: true, blocsNoDisponibles: errors } : {}),
  };
}
