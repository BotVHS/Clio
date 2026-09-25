// POST /api/drive/sync
// Comprova tots els fitxers de la BD i marca com eliminats els que no existeixin físicament.
import { checkPermission } from "@/lib/api-permissions";
import { checkRateLimit } from "@/lib/rate-limit";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { fileExists } from "@/lib/drive-storage";
import { unindexDriveNodes } from "@/lib/drive-search";

export async function POST() {
  const perm = await checkPermission("drive", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  // Recorre el disc sencer (E/S costosa): límit per usuari
  const rl = checkRateLimit(`drive-sync:${session.user.id}`, 5, 10 * 60 * 1000);
  if (!rl.allowed) return errorResponse("Massa sincronitzacions. Torna-ho a provar d'aquí a uns minuts.", "RATE_LIMITED", 429);

  if (session.user.role !== "ADMIN") {
    // Només els fitxers privats propis: l'Espai Comú només el pot revisar un
    // admin (si no, qualsevol usuari podria enviar-ne fitxers a la paperera)
    const nodes = await prisma.driveNode.findMany({
      where: {
        eliminat: false,
        tipus: "FITXER",
        ownerId: session.user.id,
        esCompartit: false,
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
