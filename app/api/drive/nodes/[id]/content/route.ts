// PUT /api/drive/nodes/[id]/content — desar edicions in-browser
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import path from "path";
import { generatePhysicalPath, writeFile, getFileSize, copyFile, deleteFile } from "@/lib/drive-storage";
import { jsonToXlsx, htmlToDocx, processNodeAsync } from "@/lib/drive-ia";
import { indexDriveNode } from "@/lib/drive-search";
import { reserveAndIncrementQuota, decrementUsed } from "@/lib/drive-quota";
import { getEditorKind } from "@/lib/drive-file-types";
import { encodeEditedText, isEditableTextEncoding } from "@/lib/drive-preview-content";
import { getNodeAccess } from "@/lib/drive-access";

const MAX_CONTENT_BYTES = 50 * 1024 * 1024; // 50 MB per desat in-browser
import { checkPermission } from "@/lib/api-permissions";

export async function PUT(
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
      nom: true, mimetype: true, rutaFisica: true, ownerId: true, esCompartit: true, eliminat: true,
      tipus: true, mida: true, encryptedFileKey: true,
    },
  });

  if (!node || node.eliminat || node.tipus !== "FITXER") return errorResponse("Fitxer no trobat", "NOT_FOUND", 404);
  if (node.encryptedFileKey) {
    // Escriure text pla sobre un fitxer xifrat el faria il·legible
    return errorResponse("Els fitxers xifrats no es poden editar al navegador", "UNSUPPORTED_TYPE", 415);
  }
  // Propietari, admin, Espai Comú o compartició ESCRIPTURA (usuari/grup, també heretada)
  const access = await getNodeAccess(session.user, id);
  if (!access.canEdit) {
    return errorResponse("Sense permisos", "FORBIDDEN", 403);
  }

  let body: unknown;
  try { body = await req.json(); } catch { return errorResponse("Cos invàlid", "BAD_REQUEST", 400); }

  const { type, content, sheets, encoding, bom } = body as {
    type?: string; content?: unknown; sheets?: unknown; encoding?: unknown; bom?: unknown;
  };
  if (encoding !== undefined && encoding !== null && !isEditableTextEncoding(encoding)) {
    return errorResponse("encoding invàlid", "VALIDATION_ERROR", 400);
  }
  if (content !== undefined && typeof content !== "string") {
    return errorResponse("content ha de ser text", "VALIDATION_ERROR", 400);
  }
  if (
    sheets !== undefined &&
    (!Array.isArray(sheets) ||
      !sheets.every(
        (sh) =>
          sh && typeof sh === "object" && typeof (sh as { name?: unknown }).name === "string" &&
          Array.isArray((sh as { rows?: unknown }).rows) &&
          ((sh as { rows: unknown[] }).rows).every((r) => Array.isArray(r))
      ))
  ) {
    return errorResponse("sheets invàlid", "VALIDATION_ERROR", 400);
  }

  // Mateix criteri que el visor/editor (lib/drive-file-types → getEditorKind):
  // decideix per extensió + mimetype, de manera que .json, codi o fitxers desats
  // com a application/octet-stream també es poden desar. Els .odt/.ods no són
  // editables (l'editor escriu bytes DOCX/XLSX, que corromprien el fitxer).
  const editorKind = getEditorKind(node.mimetype, node.nom);
  let buffer: Buffer;

  if (editorKind === "xlsx" && sheets) {
    buffer = jsonToXlsx({ sheets: sheets as { name: string; rows: string[][] }[] });
  } else if (editorKind === "docx" && content) {
    buffer = await htmlToDocx(content);
  } else if ((editorKind === "text" || editorKind === "csv") && content !== undefined) {
    // Conserva l'encoding i el BOM originals (l'editor els rep en mode=edit i els retorna)
    buffer = encodeEditedText(content, isEditableTextEncoding(encoding) ? encoding : null, bom === true);
  } else {
    return errorResponse("Tipus de fitxer no editable o dades incorrectes", "UNSUPPORTED_TYPE", 415);
  }
  if (buffer.length > MAX_CONTENT_BYTES) {
    return errorResponse("Contingut massa gran", "PAYLOAD_TOO_LARGE", 413);
  }

  // Quota: només es comptabilitza la diferència de mida del fitxer actual
  // (les versions no compten a la quota, com a la resta del mòdul).
  const oldSize = node.mida ?? BigInt(0);
  const newSize = BigInt(buffer.length);
  const delta = newSize - oldSize;
  // Fitxer de l'Espai Comú (sense propietari): el creixement es carrega a qui
  // edita (mateixa regla que les pujades, vegeu lib/drive-upload-server).
  const quotaUserId = node.ownerId ?? session.user.id;
  if (delta > BigInt(0)) {
    try {
      await reserveAndIncrementQuota(quotaUserId, delta);
    } catch {
      return errorResponse("Quota d'emmagatzematge exhaurida", "INSUFFICIENT_STORAGE", 507);
    }
  }

  // Crear nova versió
  const lastVersion = await prisma.driveVersion.findFirst({
    where: { nodeId: id },
    orderBy: { versio: "desc" },
    select: { versio: true },
  });
  const nextVersionNum = (lastVersion?.versio ?? 0) + 1;

  // Desar còpia de la versió anterior si existeix (al costat del fitxer actual)
  if (node.rutaFisica) {
    const versionPath = generatePhysicalPath(
      `v${nextVersionNum}_${node.nom}`,
      node.esCompartit ? null : node.ownerId,
      node.esCompartit,
      path.dirname(node.rutaFisica)
    );
    try {
      await copyFile(node.rutaFisica, versionPath);
      await prisma.driveVersion.create({
        data: {
          nodeId: id,
          versio: nextVersionNum,
          rutaFisica: versionPath,
          mida: await getFileSize(versionPath),
          creatPer: session.user.id,
        },
      });
    } catch (err) {
      // Si falla la còpia de versió, continuem igualment (sense deixar fitxers orfes)
      console.warn("[drive-content] No s'ha pogut crear la versió", id, err);
      await deleteFile(versionPath).catch(() => null);
    }
  }

  // Escriure contingut nou
  const newPath = node.rutaFisica ?? generatePhysicalPath(node.nom, node.esCompartit ? null : node.ownerId, node.esCompartit);
  try {
    await writeFile(newPath, buffer);
    await prisma.driveNode.update({
      where: { id },
      data: { rutaFisica: newPath, mida: newSize, processatIA: "NO_PROCESSAT" },
    });
  } catch (err) {
    if (delta > BigInt(0)) await decrementUsed(quotaUserId, delta).catch(() => null);
    console.error("[drive-content] Error desant el contingut", id, err);
    return errorResponse("Error desant el fitxer", "INTERNAL_ERROR", 500);
  }
  if (node.ownerId && delta < BigInt(0)) {
    await decrementUsed(node.ownerId, -delta).catch(() => null);
  }

  // El contingut ha canviat: re-extreure text/resum (processNodeAsync reindexa en acabar)
  processNodeAsync(id).catch(() => null);
  indexDriveNode(id).catch(() => null);

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "DRIVE_NODE_VIEW",
    resource: "DriveNode",
    resourceId: id,
    details: { action: "content_save", type },
    outcome: "SUCCESS",
    severity: "INFO",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  return Response.json({ success: true, version: nextVersionNum + 1 });
}
