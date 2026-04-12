// GET /api/admin/drive/stats — estadístiques generals del Drive
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";

export async function GET() {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  if (session.user.role !== "ADMIN") return errorResponse("No autoritzat", "FORBIDDEN", 403);

  const [totalNodes, totalFiles, totalFolders, quotas] = await Promise.all([
    prisma.driveNode.count({ where: { eliminat: false } }),
    prisma.driveNode.count({ where: { eliminat: false, tipus: "FITXER" } }),
    prisma.driveNode.count({ where: { eliminat: false, tipus: "CARPETA" } }),
    // SEC-014: Límit per evitar OOM si hi ha milers d'usuaris
    prisma.driveQuota.findMany({
      include: { user: { select: { id: true, name: true, email: true } } },
      take: 500,
      orderBy: { usedBytes: "desc" },
    }),
  ]);

  const totalUsedBytes = quotas.reduce((acc, q) => acc + q.usedBytes, BigInt(0));
  const totalLimitBytes = quotas.reduce((acc, q) => acc + q.limitBytes, BigInt(0));

  return Response.json({
    totalNodes,
    totalFiles,
    totalFolders,
    totalUsedGB: Number(totalUsedBytes) / 1_073_741_824,
    totalLimitGB: Number(totalLimitBytes) / 1_073_741_824,
    usersWithQuota: quotas.map((q) => ({
      userId: q.userId,
      userName: q.user.name,
      userEmail: q.user.email,
      usedGB: Number(q.usedBytes) / 1_073_741_824,
      limitGB: Number(q.limitBytes) / 1_073_741_824,
      percentUsed: q.limitBytes > BigInt(0)
        ? Math.round((Number(q.usedBytes) / Number(q.limitBytes)) * 100)
        : 0,
    })),
  });
}
