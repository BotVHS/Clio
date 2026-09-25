// POST /api/drive/sync
// Comprova tots els fitxers de la BD i marca com eliminats els que no existeixin físicament.
import { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { fileExists } from "@/lib/drive-storage";
import { unindexDriveNodes } from "@/lib/drive-search";

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  if (session.user.role !== "ADMIN") {
    // Users can only sync their own files
    const nodes = await prisma.driveNode.findMany({
      where: {
        eliminat: false,
        tipus: "FITXER",
        OR: [{ ownerId: session.user.id }, { esCompartit: true }],
        rutaFisica: { not: null },
      },
      select: { id: true, rutaFisica: true },
    });

    const orphaned: string[] = [];
    for (const node of nodes) {
      if (!node.rutaFisica) continue;
      const exists = await fileExists(node.rutaFisica);
      if (!exists) orphaned.push(node.id);
    }

    if (orphaned.length > 0) {
      await prisma.driveNode.updateMany({
        where: { id: { in: orphaned } },
        data: { eliminat: true, eliminatAt: new Date() },
      });
    }

    unindexDriveNodes(orphaned).catch(() => null);
    return Response.json({ removed: orphaned.length, checked: nodes.length });
  }

  // Admin: sync all files
  const nodes = await prisma.driveNode.findMany({
    where: { eliminat: false, tipus: "FITXER", rutaFisica: { not: null } },
    select: { id: true, rutaFisica: true },
  });

  const orphaned: string[] = [];
  for (const node of nodes) {
    if (!node.rutaFisica) continue;
    const exists = await fileExists(node.rutaFisica);
    if (!exists) orphaned.push(node.id);
  }

  if (orphaned.length > 0) {
    await prisma.driveNode.updateMany({
      where: { id: { in: orphaned } },
      data: { eliminat: true, eliminatAt: new Date() },
    });
  }

  unindexDriveNodes(orphaned).catch(() => null);
  return Response.json({ removed: orphaned.length, checked: nodes.length });
}
