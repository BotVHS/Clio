// POST /api/drive/versions/[versionId]/restore — restaurar a una versió anterior
import { NextRequest } from "next/server";
import { checkPermission } from "@/lib/api-permissions";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { getNodeAccess } from "@/lib/drive-access";
import path from "path";
import { generatePhysicalPath, copyFile, getFileSize, deleteFile } from "@/lib/drive-storage";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { incrementUsed, decrementUsed } from "@/lib/drive-quota";
import { processNodeAsync } from "@/lib/drive-ia";
import { isLockedByOther } from "@/lib/drive-lock-core";
import { guardaContingutRegistrat } from "@/lib/drive-tramit";
import { pickEncryption } from "@/lib/drive-encryption-at-rest";
import { encryptSubtreeInBackground } from "@/lib/drive-encryption-job";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ versionId: string }> }
) {
  const perm = await checkPermission("drive", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  const { versionId } = await params;
  const version = await prisma.driveVersion.findUnique({
    where: { id: versionId },
    include: {
      node: {
        select: {
          id: true, ownerId: true, esCompartit: true, eliminat: true, rutaFisica: true, mida: true, nom: true, tipus: true,
          encryptedFileKey: true, encryptionIV: true, encryptionAuthTag: true,
          bloquejatPerId: true, bloquejatFins: true,
        },
      },
    },
  });

  if (!version || version.node.eliminat || version.node.tipus !== "FITXER") return errorResponse("No trobat", "NOT_FOUND", 404);
  // Regla única (lib/drive-access): propietari, admin, Espai Comú o compartició
  // d'ESCRIPTURA (també heretada). Sense cap accés → 404 (no es revela l'existència).
  const access = await getNodeAccess(session.user, version.node.id);
  if (!access.canView) return errorResponse("No trobat", "NOT_FOUND", 404);
  if (!access.canEdit) {
    return errorResponse("Sense permisos", "FORBIDDEN", 403);
  }

  // Mateixa regla que desar el contingut (lib/drive-lock-core): si un altre
  // usuari té el document obert en edició, restaurar-lo li trepitjaria els canvis.
  if (isLockedByOther(version.node, session.user.id, new Date())) {
    const holder = await prisma.user.findUnique({ where: { id: version.node.bloquejatPerId! }, select: { id: true, name: true } });
    const nom = holder?.name ?? "Un altre usuari";
    return Response.json(
      {
        error: `${nom} està editant aquest document`,
        code: "LOCKED",
        bloquejatPer: { id: version.node.bloquejatPerId, nom },
        fins: version.node.bloquejatFins!.toISOString(),
      },
      { status: 423 }
    );
  }

  const nodeId = version.node.id;
  const registrat = await guardaContingutRegistrat(session.user, nodeId);
  if (registrat) return registrat;

  const node = version.node;
  const dir = node.rutaFisica ? path.dirname(node.rutaFisica) : null;
  const space = { owner: node.esCompartit ? null : node.ownerId, shared: node.esCompartit };

  // 1. Copy version file to a new path (so we have a clean copy as current).
  //    Primer això: si la versió no existeix al disc, no toquem res.
  const newPath = generatePhysicalPath(node.nom, space.owner, space.shared, dir);
  let newSize: bigint;
  try {
    await copyFile(version.rutaFisica, newPath);
    newSize = await getFileSize(newPath);
  } catch {
    await deleteFile(newPath).catch(() => null);
    return errorResponse("El fitxer de la versió no està disponible", "NOT_FOUND", 404);
  }

  // 2. Backup de la versió actual (el fitxer actual passa a ser una versió: no
  //    cal copiar-lo, n'hi ha prou amb referenciar-lo). Número = màxim + 1, no el
  //    recompte (evita números duplicats).
  const lastVersion = await prisma.driveVersion.findFirst({
    where: { nodeId },
    orderBy: { versio: "desc" },
    select: { versio: true },
  });
  let backupCreated = false;
  if (node.rutaFisica) {
    try {
      await prisma.driveVersion.create({
        data: {
          nodeId,
          versio: (lastVersion?.versio ?? 0) + 1,
          rutaFisica: node.rutaFisica,
          mida: node.mida ?? (await getFileSize(node.rutaFisica)),
          creatPer: session.user.id,
          // El fitxer actual passa a ser la versió: conserva el seu xifratge
          ...pickEncryption(node),
        },
      });
      backupCreated = true;
    } catch {
      // Fitxer actual inexistent: no hi ha res a preservar
    }
  }

  // 3. Update node + quota (només la diferència de mida)
  await prisma.driveNode.update({
    where: { id: nodeId },
    // La còpia restaurada és byte a byte: hereta el xifratge de la versió (o en clar)
    data: { rutaFisica: newPath, mida: newSize, processatIA: "NO_PROCESSAT", ...pickEncryption(version) },
  });

  if (node.ownerId) {
    const oldSize = node.mida ?? BigInt(0);
    if (newSize > oldSize) await incrementUsed(node.ownerId, newSize - oldSize).catch(() => null);
    else if (newSize < oldSize) await decrementUsed(node.ownerId, oldSize - newSize).catch(() => null);
  }

  // Si no s'ha pogut guardar com a versió, el fitxer antic queda orfe → esborrar-lo
  if (node.rutaFisica && !backupCreated) await deleteFile(node.rutaFisica).catch(() => null);

  // Re-extreure text del contingut restaurat (reindexa en acabar)
  processNodeAsync(nodeId).catch(() => null);
  // Una versió antiga en clar restaurada en un node confidencial: tornar-la a xifrar
  if (!version.encryptedFileKey && access.classificacio !== "PUBLIC" && access.classificacio !== "INTERN") {
    encryptSubtreeInBackground(nodeId);
  }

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
