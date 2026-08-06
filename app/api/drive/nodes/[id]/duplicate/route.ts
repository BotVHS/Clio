// POST /api/drive/nodes/[id]/duplicate — crear còpia d'un fitxer
import { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { generatePhysicalPath, copyFile, getFileSize } from "@/lib/drive-storage";
import { reserveAndIncrementQuota } from "@/lib/drive-quota";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import path from "path";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  const { id } = await params;
  const node = await prisma.driveNode.findUnique({
    where: { id },
    select: {
      id: true, nom: true, tipus: true, ownerId: true, esCompartit: true, eliminat: true,
      parentId: true, mimetype: true, mida: true, rutaFisica: true, tags: true,
    },
  });

  if (!node || node.eliminat || node.tipus !== "FITXER") {
    return errorResponse("Fitxer no trobat", "NOT_FOUND", 404);
  }
  if (node.ownerId !== session.user.id && session.user.role !== "ADMIN") {
    return errorResponse("Sense permisos", "FORBIDDEN", 403);
  }
  if (!node.rutaFisica || !node.mida) {
    return errorResponse("Fitxer físic no disponible", "BAD_REQUEST", 400);
  }

  // Copy physical file first, then atomically reserve quota
  const ext = path.extname(node.nom);
  const baseName = node.nom.slice(0, node.nom.length - ext.length);
  const newNom = `${baseName} (còpia)${ext}`;
  const newPath = generatePhysicalPath(newNom, session.user.id, false);

  try {
    await copyFile(node.rutaFisica, newPath);
    const newSize = await getFileSize(newPath);

    // SEC-HOTFIX: Use atomic reserveAndIncrementQuota to prevent TOCTOU race condition
    // This ensures the quota check and increment happen together in a serializable transaction
    try {
      await reserveAndIncrementQuota(session.user.id, newSize);
    } catch (quotaErr) {
      // Quota check failed - clean up the copied file
      await import("fs").then(fs => fs.promises.unlink(newPath)).catch(() => null);
      return errorResponse("Quota d'emmagatzematge exhaurida", "INSUFFICIENT_STORAGE", 507);
    }

    // Create new DB record
    const newNode = await prisma.driveNode.create({
      data: {
        nom: newNom,
        tipus: "FITXER",
        ownerId: session.user.id,
        esCompartit: false,
        parentId: node.parentId,
        mimetype: node.mimetype,
        mida: newSize,
        rutaFisica: newPath,
        tags: node.tags,
      },
    });

    await audit({
      userId: session.user.id,
      userEmail: session.user.email,
      action: "DRIVE_NODE_DUPLICATE",
      resource: "DriveNode",
      resourceId: newNode.id,
      details: { duplicatedFrom: id, nom: newNom },
      outcome: "SUCCESS",
      severity: "INFO",
      ipAddress: getClientIp(req),
      userAgent: getUserAgent(req),
    });

    return Response.json({ ...newNode, mida: newNode.mida?.toString() ?? null });
  } catch (err) {
    console.error(`[duplicate] File copy error:`, err);
    return errorResponse("Error copiant fitxer", "INTERNAL_SERVER_ERROR", 500);
  }
}
