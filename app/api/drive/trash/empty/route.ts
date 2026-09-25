// POST /api/drive/trash/empty — buidar paperera
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { purgeNodes } from "@/lib/drive-tree";
import { checkPermission } from "@/lib/api-permissions";

export async function POST(req: NextRequest) {
  const perm = await checkPermission("drive.eliminar", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  const where = session.user.role === "ADMIN"
    ? { eliminat: true }
    // Només l'espai privat propi: un element de l'Espai Comú (encara que en sigui
    // el propietari) pot contenir aportacions d'altres usuaris → el purga un admin
    // o el cron de 30 dies.
    : { eliminat: true, ownerId: session.user.id, esCompartit: false };

  const nodes = await prisma.driveNode.findMany({
    where,
    select: { id: true },
  });

  // Purga definitiva (inclou descendents, versions, miniatures i directoris).
  // La quota es decrementa NOMÉS aquí (la paperera no la decrementa).
  const { deleted } = await purgeNodes(nodes.map((n) => n.id), { rescueLive: true });

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "DRIVE_TRASH_EMPTY",
    resource: "DriveNode",
    details: { deleted },
    outcome: "SUCCESS",
    severity: "WARN",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  return Response.json({ success: true, deleted });
}
