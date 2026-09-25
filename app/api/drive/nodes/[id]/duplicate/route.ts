// POST /api/drive/nodes/[id]/duplicate — crear còpia d'un fitxer
import { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { generatePhysicalPath, copyFile, getFileSize, deleteFile } from "@/lib/drive-storage";
import { reserveAndIncrementQuota, decrementUsed } from "@/lib/drive-quota";
import { indexDriveNode } from "@/lib/drive-search";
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
      textExtret: true, resumIA: true, paraulesClauIA: true, embedding: true,
      processatIA: true, processatIAAt: true, modelIA: true,
      encryptedFileKey: true, encryptionIV: true, encryptionAuthTag: true,
    },
  });

  if (!node || node.eliminat) {
    return errorResponse("Fitxer no trobat", "NOT_FOUND", 404);
  }
  if (node.tipus !== "FITXER") {
    return errorResponse("Només es poden duplicar fitxers", "BAD_REQUEST", 400);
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
  // La còpia queda a la mateixa carpeta i al mateix espai que l'original
  // (si no, una còpia privada dins una carpeta de l'Espai Comú seria invisible).
  const newPath = generatePhysicalPath(newNom, node.esCompartit ? null : session.user.id, node.esCompartit);
  const newOwnerId = node.esCompartit ? null : session.user.id;

  try {
    await copyFile(node.rutaFisica, newPath);
    const newSize = await getFileSize(newPath);

    // SEC-HOTFIX: Use atomic reserveAndIncrementQuota to prevent TOCTOU race condition
    // This ensures the quota check and increment happen together in a serializable transaction
    if (newOwnerId) {
      try {
        await reserveAndIncrementQuota(newOwnerId, newSize);
      } catch {
        // Quota check failed - clean up the copied file (ruta relativa → via drive-storage)
        await deleteFile(newPath).catch(() => null);
        return errorResponse("Quota d'emmagatzematge exhaurida", "INSUFFICIENT_STORAGE", 507);
      }
    }

    // Create new DB record (hereta les dades d'IA: el contingut és idèntic)
    let newNode;
    try {
      newNode = await prisma.driveNode.create({
        data: {
          nom: newNom,
          tipus: "FITXER",
          ownerId: newOwnerId,
          esCompartit: node.esCompartit,
          parentId: node.parentId,
          mimetype: node.mimetype,
          mida: newSize,
          rutaFisica: newPath,
          tags: node.tags,
          textExtret: node.textExtret,
          resumIA: node.resumIA,
          paraulesClauIA: node.paraulesClauIA,
          embedding: node.embedding ?? undefined,
          processatIA: node.processatIA,
          processatIAAt: node.processatIAAt,
          modelIA: node.modelIA,
          encryptedFileKey: node.encryptedFileKey,
          encryptionIV: node.encryptionIV,
          encryptionAuthTag: node.encryptionAuthTag,
        },
      });
    } catch (dbErr) {
      await deleteFile(newPath).catch(() => null);
      if (newOwnerId) await decrementUsed(newOwnerId, newSize).catch(() => null);
      throw dbErr;
    }

    indexDriveNode(newNode.id).catch(() => null);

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

    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { rutaFisica: _r, embedding: _e, encryptedFileKey: _k, encryptionIV: _iv, encryptionAuthTag: _t, ...publicNode } = newNode;
    return Response.json({ ...publicNode, mida: newNode.mida?.toString() ?? null }, { status: 201 });
  } catch (err) {
    console.error(`[duplicate] File copy error:`, err);
    return errorResponse("Error copiant fitxer", "INTERNAL_SERVER_ERROR", 500);
  }
}
