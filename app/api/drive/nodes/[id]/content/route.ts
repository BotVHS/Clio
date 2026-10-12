// PUT /api/drive/nodes/[id]/content — desar edicions in-browser
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import path from "path";
import { generatePhysicalPath, writeFile, getFileSize, copyFile, deleteFile, resolvePhysicalPath } from "@/lib/drive-storage";
import { jsonToXlsx, processNodeAsync } from "@/lib/drive-ia";
import { readFileContent } from "@/lib/drive-preview";
import { indexDriveNode } from "@/lib/drive-search";
import { reserveAndIncrementQuota, decrementUsed } from "@/lib/drive-quota";
import { getEditorKind, getOfficeFormat } from "@/lib/drive-file-types";
import { buildOfficeBuffer, OfficeSaveError } from "@/lib/office/save";
import { encodeEditedText, isEditableTextEncoding } from "@/lib/drive-preview-content";
import { getNodeAccess } from "@/lib/drive-access";
import { claimContentSave } from "@/lib/drive-lock";
import { parseIsoDate } from "@/lib/drive-lock-core";
import { sha256OfBuffer } from "@/lib/drive-hash";
import { guardaContingutRegistrat } from "@/lib/drive-tramit";
import { isUnderHold } from "@/lib/drive-retencio";

const MAX_CONTENT_BYTES = 50 * 1024 * 1024; // 50 MB per desat in-browser
import { checkPermission } from "@/lib/api-permissions";
import { encryptionAvailable, pickEncryption, shouldEncryptFor, writeEncryptedFile } from "@/lib/drive-encryption-at-rest";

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
      tipus: true, mida: true, encryptedFileKey: true, encryptionIV: true, encryptionAuthTag: true,
    },
  });

  if (!node || node.eliminat || node.tipus !== "FITXER") return errorResponse("Fitxer no trobat", "NOT_FOUND", 404);
  if (node.encryptedFileKey && !encryptionAvailable()) {
    // Sense la clau mestra no es pot tornar a xifrar (escriure'l en clar el faria il·legible)
    return errorResponse("Els fitxers xifrats no es poden editar al navegador", "UNSUPPORTED_TYPE", 415);
  }
  // Propietari, admin, Espai Comú o compartició ESCRIPTURA (usuari/grup, també heretada)
  const access = await getNodeAccess(session.user, id);
  if (!access.canEdit) {
    return errorResponse("Sense permisos", "FORBIDDEN", 403);
  }
  // Tràmit registrat → només lectura (excepte admin), vegeu lib/drive-tramit
  const registrat = await guardaContingutRegistrat(session.user, id);
  if (registrat) return registrat;

  let body: unknown;
  try { body = await req.json(); } catch { return errorResponse("Cos invàlid", "BAD_REQUEST", 400); }

  const { type, content, sheets, encoding, bom, baseUpdatedAt: rawBase, forcar } = body as {
    type?: string; content?: unknown; sheets?: unknown; encoding?: unknown; bom?: unknown;
    /* type "workbook" → workbook; type "presentation" → deck; type "docx" → content (+ page, headerHtml…) */
    /** updatedAt (ISO) de la versió que l'editor va carregar → 409 si el contingut ha canviat */
    baseUpdatedAt?: unknown;
    /** Sobreescriure malgrat el conflicte (només qui té el bloqueig d'edició) */
    forcar?: unknown;
  };
  const baseUpdatedAt = parseIsoDate(rawBase);
  if (rawBase !== undefined && rawBase !== null && !baseUpdatedAt) {
    return errorResponse("baseUpdatedAt invàlid", "VALIDATION_ERROR", 400);
  }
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
  const officeFormat = getOfficeFormat(node.mimetype, node.nom);
  let buffer: Buffer;

  if (officeFormat && (type === "workbook" || type === "presentation" || type === "docx")) {
    // Editors ofimàtics (lib/office): cada format es desa en el seu propi format
    try {
      buffer = await buildOfficeBuffer({
        format: officeFormat,
        body: body as Record<string, unknown>,
        original: () => readOriginal(node),
      });
    } catch (err) {
      if (err instanceof OfficeSaveError) return errorResponse(err.message, err.code, err.status);
      console.error("[drive-content] Error generant el document", id, err);
      return errorResponse("No s'ha pogut generar el fitxer", "INTERNAL_ERROR", 500);
    }
  } else if (editorKind === "xlsx" && officeFormat === "xlsx" && sheets) {
    // Format antic (només valors): només per a .xlsx (en .xls/.ods corrompria el fitxer)
    buffer = jsonToXlsx({ sheets: sheets as { name: string; rows: string[][] }[] });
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

  // Còpia de la versió anterior al disc (al costat del fitxer actual). La fila
  // DriveVersion es crea en reclamar el desat, en la mateixa transacció.
  const lastVersion = await prisma.driveVersion.findFirst({
    where: { nodeId: id },
    orderBy: { versio: "desc" },
    select: { versio: true },
  });
  const nextVersionNum = (lastVersion?.versio ?? 0) + 1;
  let versionCopy: ({ versio: number; rutaFisica: string; mida: bigint } & ReturnType<typeof pickEncryption>) | null = null;
  if (node.rutaFisica) {
    const versionPath = generatePhysicalPath(
      `v${nextVersionNum}_${node.nom}`,
      node.esCompartit ? null : node.ownerId,
      node.esCompartit,
      path.dirname(node.rutaFisica)
    );
    try {
      await copyFile(node.rutaFisica, versionPath);
      // Còpia byte a byte: si l'original és xifrat, la versió conserva la mateixa clau
      versionCopy = { versio: nextVersionNum, rutaFisica: versionPath, mida: await getFileSize(versionPath), ...pickEncryption(node) };
    } catch (err) {
      // Si falla la còpia de versió, continuem igualment (sense deixar fitxers orfes)
      console.warn("[drive-content] No s'ha pogut crear la versió", id, err);
      await deleteFile(versionPath).catch(() => null);
    }
  }

  // Retenció legal: no es pot sobreescriure sense conservar la versió anterior
  if (node.rutaFisica && !versionCopy && (await isUnderHold([id])).size) {
    if (delta > BigInt(0)) await decrementUsed(quotaUserId, delta).catch(() => null);
    return errorResponse("Sota retenció legal: no s'ha pogut conservar la versió anterior", "LEGAL_HOLD", 423);
  }

  // Bloqueig d'edició (423) + detecció de conflictes (409), atòmic (vegeu lib/drive-lock)
  const claim = await claimContentSave(id, session.user.id, {
    baseUpdatedAt,
    forcar: forcar === true,
    version: versionCopy,
  });
  if (!claim.ok || !claim.versionCreated) {
    if (versionCopy) await deleteFile(versionCopy.rutaFisica).catch(() => null);
  }
  if (!claim.ok) {
    if (delta > BigInt(0)) await decrementUsed(quotaUserId, delta).catch(() => null);
    return Response.json(claim.body, { status: claim.status });
  }

  // Escriure contingut nou
  let newUpdatedAt: Date;
  const newPath = node.rutaFisica ?? generatePhysicalPath(node.nom, node.esCompartit ? null : node.ownerId, node.esCompartit);
  try {
    // Xifratge en repòs: si ja era xifrat o l'etiqueta efectiva ho exigeix
    let encFields: Awaited<ReturnType<typeof writeEncryptedFile>> | null = null;
    if (node.encryptedFileKey || shouldEncryptFor(access.classificacio)) {
      encFields = await writeEncryptedFile(newPath, buffer, node.nom);
    } else {
      await writeFile(newPath, buffer);
    }
    const updated = await prisma.driveNode.update({
      where: { id },
      data: {
        rutaFisica: newPath, mida: newSize, processatIA: "NO_PROCESSAT",
        // El contingut canvia però la ruta física normalment no: el trigger de
        // BD (que buida sha256 quan canvia rutaFisica) no salta, i el hash antic
        // quedava desat (check-hash donava duplicats falsos). Es recalcula aquí.
        sha256: sha256OfBuffer(buffer),
        ...(encFields ?? {}),
        // Sempre posterior a la versió creada en reclamar (si no, el següent desat
        // amb aquesta base es veuria a si mateix com a conflicte)
        updatedAt: new Date(Math.max(Date.now(), claim.claimedAt.getTime() + 1)),
      },
      select: { updatedAt: true },
    });
    newUpdatedAt = updated.updatedAt;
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
    details: { action: "content_save", type, ...(forcar === true ? { forcar: true } : {}) },
    outcome: "SUCCESS",
    severity: "INFO",
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  return Response.json({ success: true, version: nextVersionNum + 1, updatedAt: newUpdatedAt.toISOString() });
}

/** Contingut actual del fitxer (desxifrat): els escriptors ofimàtics hi recuperen imatges i parts no editades. */
async function readOriginal(node: {
  nom: string; rutaFisica: string | null; encryptedFileKey: string | null; encryptionIV: string | null; encryptionAuthTag: string | null;
}): Promise<Buffer | undefined> {
  if (!node.rutaFisica) return undefined;
  try {
    return await readFileContent(resolvePhysicalPath(node.rutaFisica), node, node.nom);
  } catch {
    return undefined;
  }
}
