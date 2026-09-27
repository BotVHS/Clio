/**
 * Desa al Drive un fitxer generat al servidor (PDF de premsa, argumentari DOCX…).
 * NOMÉS servidor. Mateix flux que l'exportació de compromisos: quota → fitxer
 * temporal ocult → createUploadedFileNode (xifratge en repòs, IA i indexació) →
 * neteja si falla. El destí (`UploadTarget`) ja ha d'estar validat
 * (resolveUploadTarget / ensureFolderChain exigeixen canEdit).
 */
import type { Session } from "next-auth";
import { generatePhysicalPath, writeFile, deleteFile } from "./drive-storage";
import { sha256OfBuffer } from "./drive-hash";
import { reserveAndIncrementQuota, decrementUsed } from "./drive-quota";
import { createUploadedFileNode, hiddenTempPathFor, type UploadTarget } from "./drive-upload-server";

export class GeneratedSaveError extends Error {
  constructor(message: string, public readonly status: number, public readonly code: string) {
    super(message);
  }
}

/** Neteja un nom de fitxer (caràcters prohibits, espais repetits, llargada). */
export function safeFileName(nom: string, ext: string, max = 150): string {
  const base = nom
    .replace(/[/\\:*?"<>|\u0000-\u001f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max)
    .trim();
  return `${base || "document"}${ext}`;
}

export async function saveGeneratedFile(params: {
  user: Session["user"];
  target: UploadTarget;
  nom: string;
  mimetype: string;
  buffer: Buffer;
}): Promise<{ id: string; nom: string; parentId: string | null }> {
  const { user, target, nom, mimetype, buffer } = params;
  const bytes = BigInt(buffer.length);
  try {
    await reserveAndIncrementQuota(target.quotaUserId, bytes);
  } catch (err) {
    throw (err as Error).name === "QuotaExceededError"
      ? new GeneratedSaveError("Quota insuficient", 413, "QUOTA_EXCEEDED")
      : new GeneratedSaveError("Error comprovant la quota", 500, "INTERNAL_ERROR");
  }
  const relativePath = generatePhysicalPath(nom, target.esCompartit ? null : target.ownerId, target.esCompartit, target.parentFolderPath);
  const tempPath = hiddenTempPathFor(relativePath);
  try {
    await writeFile(tempPath, buffer);
    const node = await createUploadedFileNode({
      user,
      nom,
      mimetype,
      mida: bytes,
      rutaFisica: relativePath,
      target,
      tempPath,
      sha256: sha256OfBuffer(buffer),
    });
    return { id: node.id, nom: node.nom, parentId: node.parentId };
  } catch (err) {
    await deleteFile(tempPath).catch(() => null);
    await decrementUsed(target.quotaUserId, bytes).catch(() => null);
    throw err;
  }
}
