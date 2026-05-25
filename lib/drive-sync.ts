/**
 * Auto-sync: keeps DriveNode DB in sync with the physical filesystem.
 * - Adds new physical files found in a folder to the DB.
 * - Marks DB entries as deleted if their physical file no longer exists.
 */

import fs from "fs/promises";
import { type Dirent } from "fs";
import path from "path";
import { prisma } from "@/lib/prisma";
import { resolvePhysicalPath } from "@/lib/drive-storage";

const MIME_BY_EXT: Record<string, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  doc: "application/msword",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  xls: "application/vnd.ms-excel",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  odt: "application/vnd.oasis.opendocument.text",
  ods: "application/vnd.oasis.opendocument.spreadsheet",
  odp: "application/vnd.oasis.opendocument.presentation",
  txt: "text/plain",
  md: "text/markdown",
  csv: "text/csv",
  html: "text/html",
  json: "application/json",
  xml: "application/xml",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  svg: "image/svg+xml",
  mp4: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  ogg: "audio/ogg",
  zip: "application/zip",
};

function getMimeType(filename: string): string {
  const ext = path.extname(filename).slice(1).toLowerCase();
  return MIME_BY_EXT[ext] ?? "application/octet-stream";
}

/**
 * Sync a folder (or root level) with the filesystem before listing.
 * Handles both subfolder (parentId given) and root level (parentId = null).
 */
export async function syncFolderContents(
  parentId: string | null,
  userId: string,
  isCompartit: boolean
): Promise<void> {
  if (parentId) {
    const folder = await prisma.driveNode.findUnique({
      where: { id: parentId },
      select: { rutaFisica: true, tipus: true },
    });
    if (folder?.rutaFisica && folder.tipus === "CARPETA") {
      await autoSyncFolder(parentId, folder.rutaFisica, userId, isCompartit);
    }
  } else {
    // Root level: scan users/{userId}/ or comu/
    const rootRelPath = isCompartit ? "comu" : path.join("users", userId);
    await autoSyncFolder(null, rootRelPath, userId, isCompartit);
  }
}

export async function autoSyncFolder(
  folderId: string | null,
  folderRutaFisica: string,
  userId: string,
  isCompartit: boolean
): Promise<{ added: number; removed: number }> {
  let absDir: string;
  try {
    absDir = resolvePhysicalPath(folderRutaFisica);
  } catch {
    return { added: 0, removed: 0 };
  }

  // Read physical directory
  let physicalEntries: Dirent[] = [];
  try {
    physicalEntries = await fs.readdir(absDir, { withFileTypes: true });
  } catch {
    // Directory doesn't exist yet — nothing to sync
    return { added: 0, removed: 0 };
  }

  // Get all current DB nodes in this folder
  const dbNodes = await prisma.driveNode.findMany({
    where: { parentId: folderId, eliminat: false },
    select: { id: true, nom: true, rutaFisica: true, tipus: true },
  });

  const dbByPath = new Map<string, { id: string; nom: string; tipus: string }>();
  for (const n of dbNodes) {
    if (n.rutaFisica) dbByPath.set(n.rutaFisica, n);
  }

  let added = 0;
  let removed = 0;

  // 1. Add physical files not in DB
  // NOTE: match by rutaFisica (physical path), NOT by nom.
  // Files uploaded via Drive are stored as UUID filenames (e.g. "abc-123.pdf")
  // while their display nom is the original name (e.g. "report.pdf").
  // Comparing entry.name against nom would always fail and create duplicates.
  for (const entry of physicalEntries) {
    if (entry.name.startsWith(".")) continue; // skip hidden files (.keep, .DS_Store, etc.)
    const entryRelPath = path.join(folderRutaFisica, entry.name);

    if (entry.isFile()) {
      // Already tracked if any DB node points to this exact physical path
      if (!dbByPath.has(entryRelPath)) {
        try {
          const absFile = resolvePhysicalPath(entryRelPath);
          const stat = await fs.stat(absFile);
          const mida = BigInt(stat.size);
          const mime = getMimeType(entry.name);
          await prisma.driveNode.create({
            data: {
              nom:         entry.name,
              tipus:       "FITXER",
              ownerId:     isCompartit ? null : userId,
              esCompartit: isCompartit,
              parentId:    folderId,
              rutaFisica:  entryRelPath,
              mimetype:    mime,
              mida,
            },
          });
          added++;
        } catch {
          // Skip files we can't read
        }
      }
    } else if (entry.isDirectory() && entry.name !== ".keep") {
      // Already tracked if any DB node points to this exact physical path
      if (!dbByPath.has(entryRelPath)) {
        await prisma.driveNode.create({
          data: {
            nom:         entry.name,
            tipus:       "CARPETA",
            ownerId:     isCompartit ? null : userId,
            esCompartit: isCompartit,
            parentId:    folderId,
            rutaFisica:  entryRelPath,
          },
        });
        added++;
      }
    }
  }

  // 2. Mark DB files as deleted if physical file is gone
  for (const [rutaFisica, dbNode] of Array.from(dbByPath)) {
    if (dbNode.tipus !== "FITXER") continue; // don't auto-delete folders
    try {
      const absFile = resolvePhysicalPath(rutaFisica);
      await fs.access(absFile);
    } catch {
      // File no longer exists — soft delete
      await prisma.driveNode.update({
        where: { id: dbNode.id },
        data: { eliminat: true },
      });
      removed++;
    }
  }

  return { added, removed };
}
