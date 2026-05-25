// POST /api/drive/versions/[versionId]/restore — restaurar a una versió anterior
import { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { resolvePhysicalPath, generatePhysicalPath, copyFile, getFileSize } from "@/lib/drive-storage";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { incrementUsed, decrementUsed } from "@/lib/drive-quota";
import { indexDriveNode } from "@/lib/drive-search";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ versionId: string }> }
) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  const { versionId } = await params;
  const version = await prisma.driveVersion.findUnique({
    where: { id: versionId },
    include: { node: { select: { id: true, ownerId: true, esCompartit: true, eliminat: true, rutaFisica: true, mida: true, nom: true } } },
  });

  if (!version || version.node.eliminat) return errorResponse("No trobat", "NOT_FOUND", 404);
  if (version.node.ownerId !== session.user.id && session.user.role !== "ADMIN") {
    return errorResponse("Sense permisos", "FORBIDDEN", 403);
  }

  const nodeId = version.node.id;

  // 1. Backup current version before overwriting
  const currentVersionCount = await prisma.driveVersion.count({ where: { nodeId } });
  if (version.node.rutaFisica && version.node.mida) {
    const backupPath = generatePhysicalPath("backup_" + version.node.nom, version.node.esCompartit ? null : version.node.ownerId, version.node.esCompartit);
    await copyFile(version.node.rutaFisica, backupPath).catch(() => null);
    await prisma.driveVersion.create({
      data: {
        nodeId,
        versio: currentVersionCount + 1,
        rutaFisica: backupPath,
        mida: version.node.mida,
        creatPer: session.user.id,
      },
    });
  }

  // 2. Copy version file to a new path (so we have a clean copy as current)
  const newPath = generatePhysicalPath(version.node.nom, version.node.esCompartit ? null : version.node.ownerId, version.node.esCompartit);
  await copyFile(version.rutaFisica, newPath);
  const newSize = await getFileSize(newPath);

  // 3. Update node
  if (version.node.mida && version.node.ownerId) {
    await decrementUsed(version.node.ownerId, version.node.mida).catch(() => null);
    await incrementUsed(version.node.ownerId, newSize).catch(() => null);
  }

  await prisma.driveNode.update({
    where: { id: nodeId },
    data: { rutaFisica: newPath, mida: newSize },
  });

  indexDriveNode(nodeId).catch(() => null);

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "DRIVE_VERSION_RESTORE",
    resource: "DriveNode",
    resourceId: nodeId,
    details: { restoredVersionId: versionId, restoredVersionNumber: version.versio },
    outcome: "SUCCESS",
    severity: "INFO",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  return Response.json({ success: true });
}
