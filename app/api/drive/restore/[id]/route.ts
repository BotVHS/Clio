// POST /api/drive/restore/[id] — restaurar de paperera
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { indexDriveNodes } from "@/lib/drive-search";
import { getSubtree } from "@/lib/drive-tree";
import { checkPermission } from "@/lib/api-permissions";
import { getNodeAccess } from "@/lib/drive-access";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const perm = await checkPermission("drive.eliminar", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  const { id } = await params;
  const node = await prisma.driveNode.findUnique({
    where: { id },
    select: { eliminat: true, eliminatAt: true, parentId: true },
  });

  if (!node) return errorResponse("Node no trobat a la paperera", "NOT_FOUND", 404);
  // Regla única (lib/drive-access) amb `allowTrashed`: admin, propietari o Espai
  // Comú. Les comparticions mai no donen accés a la paperera.
  const access = await getNodeAccess(session.user, id, { allowTrashed: true });
  if (!access.canEdit) {
    return errorResponse("Sense permisos", "FORBIDDEN", 403);
  }
  // Idempotent: pot haver estat restaurat ja pel lot d'un avantpassat (restauració múltiple en paral·lel)
  if (!node.eliminat) return Response.json({ success: true, alreadyRestored: true });

  // 1. Si el pare es va eliminar en el MATEIX lot (mateix eliminatAt), restaurem
  //    des de l'avantpassat superior d'aquell lot: així restaurar un fill i la
  //    seva carpeta alhora (selecció múltiple) és idempotent i manté l'estructura.
  let rootId = id;
  let rootParentId = node.parentId;
  const batchAt = node.eliminatAt;
  if (batchAt) {
    for (let guard = 0; rootParentId && guard < 1000; guard++) {
      const parent = await prisma.driveNode.findUnique({
        where: { id: rootParentId },
        select: { id: true, parentId: true, eliminat: true, eliminatAt: true },
      });
      if (!parent?.eliminat || parent.eliminatAt?.getTime() !== batchAt.getTime()) break;
      rootId = parent.id;
      rootParentId = parent.parentId;
    }
  }

  // 2. Nodes del lot: l'arrel + descendents eliminats amb el mateix eliminatAt
  //    (els eliminats abans per separat es queden a la paperera).
  const subtree = await getSubtree([rootId]);
  const ids = subtree
    .filter((r) => r.id === rootId || (r.eliminat && batchAt && r.eliminatAt?.getTime() === batchAt.getTime()))
    .map((r) => r.id);

  // 3. Si el pare de l'arrel segueix a la paperera (eliminat en un altre moment),
  //    el node quedaria orfe i invisible → es restaura a l'arrel del seu espai.
  let moveToRoot = false;
  if (rootParentId) {
    const parent = await prisma.driveNode.findUnique({
      where: { id: rootParentId },
      select: { eliminat: true },
    });
    moveToRoot = !parent || parent.eliminat;
  }

  // La quota no es toca: la paperera no la decrementa (només la purga).
  await prisma.$transaction([
    prisma.driveNode.updateMany({
      where: { id: { in: ids } },
      data: { eliminat: false, eliminatAt: null },
    }),
    ...(moveToRoot
      ? [prisma.driveNode.update({ where: { id: rootId }, data: { parentId: null } })]
      : []),
  ]);

  indexDriveNodes(ids).catch(() => null);

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "DRIVE_NODE_RESTORE",
    resource: "DriveNode",
    resourceId: id,
    details: { restored: ids.length, rootId, movedToRoot: moveToRoot },
    outcome: "SUCCESS",
    severity: "INFO",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  return Response.json({ success: true });
}
