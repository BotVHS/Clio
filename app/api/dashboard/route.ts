import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "No autenticat" }, { status: 401 });

  const userId = session.user.id;
  const now = new Date();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

  const [statsTotal, statsThisMonth, unreadAlerts, recentFiles, recentAlerts] = await Promise.all([
    // Total d'intervencions
    prisma.intervencio.count(),

    // Intervencions del mes actual
    prisma.intervencio.count({
      where: { data: { gte: startOfMonth } },
    }),

    // Alertes de premsa no llegides de l'usuari
    prisma.alertaNoticia.count({
      where: { userId, llegida: false },
    }),

    // Últims fitxers modificats (Drive)
    prisma.driveNode.findMany({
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
    }),

    // Últimes alertes de premsa no llegides
    prisma.alertaNoticia.findMany({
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
    }),
  ]);

  return NextResponse.json({
    statsTotal,
    statsThisMonth,
    unreadAlerts,
    recentFiles,
    recentAlerts,
  });
}
