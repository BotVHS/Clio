// POST /api/drive/nodes/folder — crear carpeta (amb directori físic)
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { resolvePhysicalPath, ensureDir } from "@/lib/drive-storage";
import { logger } from "@/lib/logger";
import path from "path";
import { checkPermission } from "@/lib/api-permissions";
import { validateNodeName } from "@/lib/drive-upload";
import { getNodeAccess } from "@/lib/drive-access";

/** Derives the physical folder path from parent's rutaFisica or root defaults. */
async function buildFolderPhysicalPath(
  nom: string,
  parentId: string | null,
  userId: string,
  isCompartit: boolean
): Promise<string> {
  const safeName = nom.trim().replace(/[/\\:*?"<>|]/g, "_");
  let base: string | null = null;
  if (parentId) {
    const parent = await prisma.driveNode.findUnique({
      where: { id: parentId },
      select: { rutaFisica: true, tipus: true },
    });
    if (parent?.rutaFisica) base = parent.rutaFisica;
  }
  // Root-level folder
  if (!base) base = isCompartit ? "comu" : path.join("users", userId);

  // Dues carpetes germanes amb el mateix nom no poden compartir directori físic
  let candidate = path.join(base, safeName);
  for (let i = 2; i < 1000; i++) {
    const taken = await prisma.driveNode.findFirst({ where: { rutaFisica: candidate }, select: { id: true } });
    if (!taken) break;
    candidate = path.join(base, `${safeName} (${i})`);
  }
  return candidate;
}

export async function POST(req: NextRequest) {
  const perm = await checkPermission("drive", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  let body: unknown;
  try { body = await req.json(); } catch { return errorResponse("Cos invàlid", "BAD_REQUEST", 400); }

  const { nom, parentId, esCompartit: requestedShared } = body as { nom?: string; parentId?: string | null; esCompartit?: boolean };

  if (typeof nom !== "string" || !nom.trim()) return errorResponse("El nom és obligatori", "VALIDATION_ERROR", 400);
  if (parentId !== undefined && parentId !== null && typeof parentId !== "string") {
    return errorResponse("parentId invàlid", "VALIDATION_ERROR", 400);
  }
  // Sanitise length
  if (nom.trim().length > 255) return errorResponse("El nom és massa llarg", "VALIDATION_ERROR", 400);
  // "." i ".." generarien rutes físiques fora de la carpeta pare; també es
  // rebutgen separadors, caràcters de control i punts/espais finals
  const nameErr = validateNodeName(nom.trim(), "CARPETA");
  if (nameErr) return errorResponse(nameErr, "VALIDATION_ERROR", 400);
  let esCompartit = requestedShared === true;

  // Verificar accés al pare
  let ownerIdFromParent: string | null | undefined;
  if (parentId) {
    const parent = await prisma.driveNode.findUnique({
      where: { id: parentId },
      select: { ownerId: true, esCompartit: true, tipus: true, eliminat: true },
    });
    if (!parent || parent.eliminat) return errorResponse("Carpeta pare no trobada", "NOT_FOUND", 404);
    if (parent.tipus !== "CARPETA") return errorResponse("El pare no és una carpeta", "BAD_REQUEST", 400);
    // Regla única (lib/drive-access): canEdit sobre el pare → propietari, admin,
    // Espai Comú o compartició USER/GRUP d'ESCRIPTURA (directa o heretada)
    const access = await getNodeAccess(session.user, parentId);
    if (!access.canEdit) {
      return access.canView || !access.trashed
        ? errorResponse("Sense permisos", "FORBIDDEN", 403)
        : errorResponse("Carpeta pare no trobada", "NOT_FOUND", 404);
    }
    // La carpeta hereta l'espai del pare (si no, quedaria invisible al llistat)
    esCompartit = parent.esCompartit;
    // Mateixa regla que les pujades: hereta el propietari de la carpeta pare
    // (només queda sense propietari dins d'una carpeta de l'Espai Comú sense
    // propietari). El destinatari d'una compartició no se n'apropia.
    ownerIdFromParent = parent.ownerId;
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
    esCompartit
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
      ownerId:    parentId ? (ownerIdFromParent ?? (esCompartit ? null : session.user.id)) : (esCompartit ? null : session.user.id),
      esCompartit,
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

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { rutaFisica: _ruta, embedding: _emb, ...publicNode } = node;
  return Response.json({ ...publicNode, mida: node.mida?.toString() ?? null }, { status: 201 });
}
