// POST /api/drive/nodes/[id]/duplicate — crear còpia d'un fitxer
import { NextRequest } from "next/server";
import { checkPermission } from "@/lib/api-permissions";
import { validateNodeName } from "@/lib/drive-upload";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { generatePhysicalPath, copyFile, getFileSize, deleteFile, moveFile } from "@/lib/drive-storage";
import { checkFreeDiskSpace, hiddenTempPathFor } from "@/lib/drive-upload-server";
import { reserveAndIncrementQuota, decrementUsed } from "@/lib/drive-quota";
import { indexDriveNode } from "@/lib/drive-search";
import { getNodesAccess } from "@/lib/drive-access";
import { canWriteDuplicateDest } from "@/lib/drive-access-core";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import path from "path";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const perm = await checkPermission("drive", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;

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
  // Regla única (lib/drive-access): canView sobre l'original i canEdit sobre la
  // carpeta destí (la mateixa carpeta pare). Sense accés → 404 (no es revela
  // l'existència). Un avantpassat a la paperera també ho impedeix.
  const accMap = await getNodesAccess(session.user, node.parentId ? [id, node.parentId] : [id]);
  const srcAcc = accMap.get(id)!;
  if (!srcAcc.canView) {
    return errorResponse("Fitxer no trobat", "NOT_FOUND", 404);
  }
  if (node.tipus !== "FITXER") {
    return errorResponse("Només es poden duplicar fitxers", "BAD_REQUEST", 400);
  }
  // Destí: la carpeta pare (propietari, admin, Espai Comú o compartició
  // d'ESCRIPTURA). A l'arrel no hi ha carpeta: l'arrel privada és només del
  // propietari (o admin) i la de l'Espai Comú és de tothom (mateixa regla que pujar-hi).
  if (!canWriteDuplicateDest(srcAcc, node.parentId ? accMap.get(node.parentId) : undefined)) {
    return errorResponse("Sense permisos", "FORBIDDEN", 403);
  }
  if (!node.rutaFisica || !node.mida) {
    return errorResponse("Fitxer físic no disponible", "BAD_REQUEST", 400);
  }

  // Copy physical file first, then atomically reserve quota
  const ext = path.extname(node.nom);
  const baseName = node.nom.slice(0, node.nom.length - ext.length);
  const newNom = `${baseName} (còpia)${ext}`;
  const nameErr = validateNodeName(newNom, "FITXER");
  if (nameErr) return errorResponse(nameErr, "VALIDATION_ERROR", 400);
  // La còpia queda a la mateixa carpeta i al mateix espai que l'original
  // (si no, una còpia privada dins una carpeta de l'Espai Comú seria invisible).
  // Espai privat: la còpia és del propietari de l'original (un admin que duplica
  // un fitxer d'un altre usuari no se n'apropia) i es carrega a la seva quota.
  // Espai Comú: mateixa regla que les pujades (vegeu UploadTarget a
  // lib/drive-upload-server): la còpia és del propietari de la carpeta pare
  // compartida (i es carrega a la seva quota); si la carpeta no en té, queda
  // sense propietari i la quota es carrega a qui duplica.
  let newOwnerId: string | null;
  if (node.esCompartit) {
    const parent = node.parentId
      ? await prisma.driveNode.findUnique({ where: { id: node.parentId }, select: { ownerId: true } })
      : null;
    newOwnerId = parent?.ownerId ?? null;
  } else {
    newOwnerId = node.ownerId ?? session.user.id;
  }
  const quotaUserId = newOwnerId ?? session.user.id;
  const newPath = generatePhysicalPath(newNom, newOwnerId, node.esCompartit);

  const diskErr = await checkFreeDiskSpace(node.mida);
  if (diskErr) return errorResponse(diskErr.error, diskErr.code, diskErr.status);

  // Còpia a una ruta temporal oculta; es reanomena un cop creada la fila (la
  // sincronització amb el disc ignora els fitxers ocults → no la importa abans).
  const tempPath = hiddenTempPathFor(newPath);
  try {
    await copyFile(node.rutaFisica, tempPath);
    const newSize = await getFileSize(tempPath);

    // SEC-HOTFIX: Use atomic reserveAndIncrementQuota to prevent TOCTOU race condition
    // This ensures the quota check and increment happen together in a serializable transaction
    try {
      await reserveAndIncrementQuota(quotaUserId, newSize);
    } catch {
      // Quota check failed - clean up the copied file (ruta relativa → via drive-storage)
      await deleteFile(tempPath).catch(() => null);
      return errorResponse("Quota d'emmagatzematge exhaurida", "INSUFFICIENT_STORAGE", 507);
    }

    // Create new DB record (hereta les dades d'IA: el contingut és idèntic)
    let newNode;
    let createdId: string | null = null;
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
      createdId = newNode.id;
      await moveFile(tempPath, newPath);
    } catch (dbErr) {
      if (createdId) await prisma.driveNode.delete({ where: { id: createdId } }).catch(() => null);
      await deleteFile(tempPath).catch(() => null);
      await decrementUsed(quotaUserId, newSize).catch(() => null);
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
