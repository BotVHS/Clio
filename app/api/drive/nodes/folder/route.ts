// POST /api/drive/nodes/folder — crear carpeta (amb directori físic)
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { resolvePhysicalPath, ensureDir } from "@/lib/drive-storage";
import { logger } from "@/lib/logger";
import path from "path";
import { checkPermission } from "@/lib/api-permissions";

/** Derives the physical folder path from parent's rutaFisica or root defaults. */
async function buildFolderPhysicalPath(
  nom: string,
  parentId: string | null,
  userId: string,
  isCompartit: boolean
): Promise<string> {
  const safeName = nom.trim().replace(/[/\\:*?"<>|]/g, "_");
  if (parentId) {
    const parent = await prisma.driveNode.findUnique({
      where: { id: parentId },
      select: { rutaFisica: true, tipus: true },
    });
    if (parent?.rutaFisica) {
      return path.join(parent.rutaFisica, safeName);
    }
  }
  // Root-level folder
  if (isCompartit) return path.join("comu", safeName);
  return path.join("users", userId, safeName);
}

export async function POST(req: NextRequest) {
  const perm = await checkPermission("drive", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  let body: unknown;
  try { body = await req.json(); } catch { return errorResponse("Cos invàlid", "BAD_REQUEST", 400); }

  const { nom, parentId, esCompartit } = body as { nom?: string; parentId?: string | null; esCompartit?: boolean };

  if (!nom?.trim()) return errorResponse("El nom és obligatori", "VALIDATION_ERROR", 400);
  // Sanitise length
  if (nom.trim().length > 255) return errorResponse("El nom és massa llarg", "VALIDATION_ERROR", 400);

  // Verificar accés al pare
  if (parentId) {
    const parent = await prisma.driveNode.findUnique({
      where: { id: parentId },
      select: { ownerId: true, esCompartit: true, tipus: true, eliminat: true },
    });
    if (!parent || parent.eliminat) return errorResponse("Carpeta pare no trobada", "NOT_FOUND", 404);
    if (parent.tipus !== "CARPETA") return errorResponse("El pare no és una carpeta", "BAD_REQUEST", 400);
    if (!parent.esCompartit && parent.ownerId !== session.user.id && session.user.role !== "ADMIN") {
      return errorResponse("Sense permisos", "FORBIDDEN", 403);
    }
  }

  // Espai Comú arrel: només admin
  if (esCompartit && !parentId && session.user.role !== "ADMIN") {
    return errorResponse("Sense permisos per crear a l'Espai Comú arrel", "FORBIDDEN", 403);
  }

  // Build physical path for this folder
  const rutaFisica = await buildFolderPhysicalPath(
    nom,
    parentId ?? null,
    session.user.id,
    esCompartit ?? false
  );

  // Create the physical directory
  try {
    const absPath = resolvePhysicalPath(rutaFisica);
    await ensureDir(absPath + "/.keep"); // ensureDir creates the parent = the folder itself
  } catch (err) {
    logger.warn({ err }, "[drive-folder] Could not create physical directory — folder will work virtually");
    // Non-fatal: folder works as virtual if disk creation fails
  }

  const node = await prisma.driveNode.create({
    data: {
      nom:        nom.trim(),
      tipus:      "CARPETA",
      ownerId:    esCompartit ? null : session.user.id,
      esCompartit: esCompartit ?? false,
      parentId:   parentId ?? null,
      rutaFisica,
    },
  });

  await audit({
    userId:    session.user.id,
    userEmail: session.user.email,
    action:    "DRIVE_FOLDER_CREATE",
    resource:  "DriveNode",
    resourceId: node.id,
    details:   { nom, parentId, esCompartit, rutaFisica },
    outcome:   "SUCCESS",
    severity:  "INFO",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  return Response.json(node, { status: 201 });
}
