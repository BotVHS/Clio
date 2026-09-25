// GET /api/drive/stats — estadístiques personals de Drive per a l'usuari autenticat
// `versions` i `trash`: nodes propis (admin: de tothom).
import { checkPermission } from "@/lib/api-permissions";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const perm = await checkPermission("drive", "VIEW");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  const userId = session.user.id;
  const isAdmin = session.user.role === "ADMIN";
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

  const [
    totalFiles,
    totalFolders,
    quota,
    byTypeRaw,
    biggestFiles,
    recentActivity,
    versionsAgg,
    trashAgg,
  ] = await Promise.all([
    // Nombre de fitxers no eliminats de l'usuari
    prisma.driveNode.count({
      where: { ownerId: userId, eliminat: false, tipus: "FITXER" },
    }),

    // Nombre de carpetes no eliminades de l'usuari
    prisma.driveNode.count({
      where: { ownerId: userId, eliminat: false, tipus: "CARPETA" },
    }),

    // Quota de l'usuari
    prisma.driveQuota.findUnique({
      where: { userId },
      select: { usedBytes: true, limitBytes: true },
    }),

    // Top 10 tipus MIME per nombre de fitxers
    prisma.driveNode.groupBy({
      by: ["mimetype"],
      where: { ownerId: userId, eliminat: false, tipus: "FITXER", mimetype: { not: null } },
      _count: { id: true },
      _sum: { mida: true },
      orderBy: { _count: { id: "desc" } },
      take: 10,
    }),

    // Top 5 fitxers més grans
    prisma.driveNode.findMany({
      where: { ownerId: userId, eliminat: false, tipus: "FITXER", mida: { not: null } },
      orderBy: { mida: "desc" },
      take: 5,
      select: { id: true, nom: true, mida: true, mimetype: true },
    }),

    // Fitxers creats o modificats en els últims 7 dies
    prisma.driveNode.count({
      where: {
        ownerId: userId,
        eliminat: false,
        OR: [
          { createdAt: { gte: sevenDaysAgo } },
          { updatedAt: { gte: sevenDaysAgo } },
        ],
      },
    }),

    // Versions antigues (fitxers físics separats; no compten a la quota)
    prisma.driveVersion.aggregate({
      where: isAdmin ? {} : { node: { ownerId: userId } },
      _count: { id: true },
      _sum: { mida: true },
    }),

    // Paperera: elements eliminats (en eliminar una carpeta es marca tot el subarbre)
    prisma.driveNode.aggregate({
      where: isAdmin ? { eliminat: true } : { eliminat: true, ownerId: userId },
      _count: { id: true },
      _sum: { mida: true },
    }),
  ]);

  const byType = byTypeRaw.map((row) => ({
    mimetype: row.mimetype ?? "application/octet-stream",
    count: row._count.id,
    totalBytes: row._sum.mida ? Number(row._sum.mida) : 0,
  }));

  return Response.json({
    totalFiles,
    totalFolders,
    usedBytes: quota ? Number(quota.usedBytes) : 0,
    limitBytes: quota ? Number(quota.limitBytes) : 107374182400,
    byType,
    biggestFiles: biggestFiles.map((f) => ({
      id: f.id,
      nom: f.nom,
      mida: f.mida ? Number(f.mida) : 0,
      mimetype: f.mimetype ?? "application/octet-stream",
    })),
    recentActivity,
    versions: {
      count: versionsAgg._count.id,
      bytes: versionsAgg._sum.mida ? Number(versionsAgg._sum.mida) : 0,
    },
    trash: {
      count: trashAgg._count.id,
      bytes: trashAgg._sum.mida ? Number(trashAgg._sum.mida) : 0,
    },
  });
}
