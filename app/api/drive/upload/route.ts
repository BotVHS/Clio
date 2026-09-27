// POST /api/drive/upload — pujar fitxers petits (multipart)
//
// Només per a fitxers petits: req.formData() carrega tot el cos en memòria, i
// a més el middleware de Next 14 ja el copia sencer abans d'arribar aquí.
// Per sobre de SIMPLE_UPLOAD_MAX_BYTES cal fer servir la pujada per trossos:
//   POST /api/drive/upload/init → PUT .../<uploadId>/chunk?index=N → POST .../<uploadId>/complete
import { DrivePolicyError } from "@/lib/drive-encryption-at-rest";
import { NextRequest } from "next/server";
import { errorResponse } from "@/lib/api-utils";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { generatePhysicalPath, writeFile, deleteFile } from "@/lib/drive-storage";
import { checkRateLimit } from "@/lib/rate-limit";
import { sha256OfBuffer } from "@/lib/drive-hash";
import { reserveAndIncrementQuota, decrementUsed } from "@/lib/drive-quota";
import { checkPermission } from "@/lib/api-permissions";
import { notifyDriveUpload } from "@/lib/notificacions-drive";
import {
  SIMPLE_UPLOAD_MAX_BYTES,
  getExtension,
  isBlockedExtension,
  parseRelativeDirs,
  validateFileName,
  validateFileSize,
} from "@/lib/drive-upload";
import {
  checkFreeDiskSpace,
  createUploadedFileNode,
  ensureFolderChain,
  hiddenTempPathFor,
  resolveUploadTarget,
} from "@/lib/drive-upload-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_FILES_PER_REQUEST = 20;

export async function POST(req: NextRequest) {
  const perm = await checkPermission("drive", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  // Rebuig ràpid ABANS de llegir el cos: evita carregar fitxers grans en memòria
  const contentLength = Number(req.headers.get("content-length") ?? NaN);
  if (!Number.isFinite(contentLength)) {
    return errorResponse("Cal la capçalera Content-Length", "LENGTH_REQUIRED", 411);
  }
  if (contentLength > SIMPLE_UPLOAD_MAX_BYTES) {
    return errorResponse(
      "Pujada massa gran per a aquest endpoint (màxim 50 MB). Fes servir la pujada per trossos (/api/drive/upload/init).",
      "USE_CHUNKED_UPLOAD",
      413
    );
  }

  // Límit de peticions per usuari (cada petició pot dur fins a 50 MB)
  const rl = checkRateLimit(`drive-upload:${session.user.id}`, 300, 60 * 60 * 1000);
  if (!rl.allowed) return errorResponse("Massa pujades. Torna-ho a provar més tard.", "RATE_LIMITED", 429);
  const diskErr = await checkFreeDiskSpace(contentLength);
  if (diskErr) return errorResponse(diskErr.error, diskErr.code, diskErr.status);

  let formData: FormData;
  try { formData = await req.formData(); } catch { return errorResponse("Formulari invàlid", "BAD_REQUEST", 400); }

  const parentIdRaw = formData.get("parentId");
  const parentId = typeof parentIdRaw === "string" && parentIdRaw ? parentIdRaw : null;
  const esCompartitReq = formData.get("esCompartit") === "true";
  const files = formData.getAll("files").filter((f): f is File => typeof f !== "string");
  // Rutes relatives opcionals (pujada de carpetes), en el mateix ordre que "files"
  const relativePaths = formData.getAll("relativePaths").map((v) => (typeof v === "string" ? v : ""));

  if (!files.length) return errorResponse("Cap fitxer rebut", "VALIDATION_ERROR", 400);

  // Verificar carpeta pare (esCompartit s'hereta del pare)
  const targetRes = await resolveUploadTarget(session.user, parentId, esCompartitReq);
  if (!targetRes.ok) return errorResponse(targetRes.error, targetRes.code, targetRes.status);
  const baseTarget = targetRes.value;

  const reqInfo = { ipAddress: getClientIp(req), userAgent: getUserAgent(req) };
  const created: { id: string; nom: string; mida: string }[] = [];
  const errors: { name: string; error: string }[] = [];

  if (files.length > MAX_FILES_PER_REQUEST) {
    for (const f of files.slice(MAX_FILES_PER_REQUEST)) {
      errors.push({ name: f.name, error: `Màxim ${MAX_FILES_PER_REQUEST} fitxers per petició` });
    }
  }

  const toProcess = files.slice(0, MAX_FILES_PER_REQUEST);
  for (let i = 0; i < toProcess.length; i++) {
    const file = toProcess[i];
    const nom = file.name.trim();
    const nameErr = validateFileName(nom);
    if (nameErr) { errors.push({ name: file.name, error: nameErr }); continue; }

    // SEC-017: Rebutjar extensions executables
    if (isBlockedExtension(nom)) {
      errors.push({ name: file.name, error: `Extensió de fitxer no permesa: ${getExtension(nom)}` });
      continue;
    }

    const sizeErr = validateFileSize(file.size);
    if (sizeErr) { errors.push({ name: file.name, error: sizeErr }); continue; }

    const dirsRes = parseRelativeDirs(relativePaths[i]);
    if (!dirsRes.ok) { errors.push({ name: file.name, error: dirsRes.error }); continue; }

    let target = baseTarget;
    if (dirsRes.dirs.length) {
      const chain = await ensureFolderChain(session.user, baseTarget, dirsRes.dirs, reqInfo).catch(() => null);
      if (!chain?.ok) {
        errors.push({ name: file.name, error: chain?.error ?? "Error creant les carpetes" });
        continue;
      }
      target = chain.value;
    }

    const bytes = BigInt(file.size);

    // Quota atòmica (UPDATE condicional). Sempre, també a l'Espai Comú:
    // es carrega a target.quotaUserId (vegeu UploadTarget a drive-upload-server).
    try {
      await reserveAndIncrementQuota(target.quotaUserId, bytes);
    } catch (err) {
      errors.push({
        name: file.name,
        error: (err as Error).name === "QuotaExceededError" ? "Quota insuficient" : "Error comprovant la quota",
      });
      continue;
    }

    const relativePath = generatePhysicalPath(
      nom,
      target.esCompartit ? null : target.ownerId,
      target.esCompartit,
      target.parentFolderPath
    );
    // S'escriu a una ruta temporal oculta i es reanomena després de crear la fila
    const tempPath = hiddenTempPathFor(relativePath);

    // Qualsevol error a partir d'aquí ha d'alliberar la quota i el fitxer físic
    // (abans, si writeFile fallava, la quota quedava reservada per sempre).
    try {
      const buffer = Buffer.from(await file.arrayBuffer());
      await writeFile(tempPath, buffer);

      const node = await createUploadedFileNode({
        user: session.user,
        nom,
        mimetype: file.type || null,
        mida: bytes,
        rutaFisica: relativePath,
        target,
        tempPath,
        sha256: sha256OfBuffer(buffer),
      });
      created.push({ id: node.id, nom: node.nom, mida: bytes.toString() });
    } catch (err) {
      console.error("[upload] Error guardant el fitxer", file.name, err);
      await deleteFile(tempPath).catch(() => null);
      await decrementUsed(target.quotaUserId, bytes).catch(() => null);
      errors.push({ name: file.name, error: err instanceof DrivePolicyError ? err.message : "Error intern en guardar el fitxer" });
    }
  }

  await audit({
    userId: session.user.id,
    userEmail: session.user.email,
    action: "DRIVE_FILE_UPLOAD",
    resource: "DriveNode",
    details: { count: created.length, parentId, esCompartit: baseTarget.esCompartit },
    outcome: created.length || !errors.length ? "SUCCESS" : "FAILURE",
    severity: "INFO",
    ...reqInfo,
  });

  // Propietari de la carpeta (si no és qui puja): notificació agregada per carpeta
  if (created.length) notifyDriveUpload({ folderId: parentId, count: created.length, actor: session.user }).catch(() => null);

  // Si no s'ha pogut pujar cap fitxer, retornar error perquè el client ho mostri
  if (!created.length && errors.length) {
    return Response.json(
      { error: errors.length === 1 ? errors[0].error : `Cap fitxer pujat (${errors.length} errors)`, uploaded: created, errors },
      { status: 400 }
    );
  }
  return Response.json({ uploaded: created, errors }, { status: 201 });
}
