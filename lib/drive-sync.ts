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
import { incrementUsed } from "@/lib/drive-quota";
import { unindexDriveNode } from "@/lib/drive-search";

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

// Throttle per carpeta: evita re-escanejar el disc a cada llistat (i les
// creacions duplicades per sincronitzacions concurrents de la mateixa carpeta).
const SYNC_TTL_MS = 60_000;

// Antiguitat mínima (mtime) perquè la sync importi un element del disc.
// La pujada escriu el fitxer final ABANS de crear-ne la fila a la BD: una sync
// concurrent el veuria "orfe", l'importaria com a node duplicat i en comptaria
// la mida dues vegades a la quota. Els elements recents es deixen per a la
// propera sync (si de debò són orfes, s'importaran llavors).
export const SYNC_MIN_AGE_MS = 2 * 60_000;

/** Cert si l'element s'ha modificat fa menys de SYNC_MIN_AGE_MS (o té mtime futur). */
export function isTooRecentForSync(mtimeMs: number, now = Date.now()): boolean {
  return now - mtimeMs < SYNC_MIN_AGE_MS;
}
const lastSyncAt = new Map<string, number>();
const inFlight = new Map<string, Promise<{ added: number; removed: number }>>();

/**
 * Sync a folder (or root level) with the filesystem before listing.
 * Handles both subfolder (parentId given) and root level (parentId = null).
 * Els nodes nous hereten el propietari/espai de la carpeta (no de qui llista).
 */
export async function syncFolderContents(
  parentId: string | null,
  userId: string,
  isCompartit: boolean,
  opts: { force?: boolean } = {}
): Promise<void> {
  let rutaFisica: string;
  let ownerId: string | null;
  let compartit: boolean;
  if (parentId) {
    const folder = await prisma.driveNode.findUnique({
      where: { id: parentId },
      select: { rutaFisica: true, tipus: true, ownerId: true, esCompartit: true, eliminat: true },
    });
    if (!folder?.rutaFisica || folder.tipus !== "CARPETA" || folder.eliminat) return;
    rutaFisica = folder.rutaFisica;
    compartit = folder.esCompartit;
    ownerId = folder.esCompartit ? null : folder.ownerId;
  } else {
    // Root level: scan users/{userId}/ or comu/
    rutaFisica = isCompartit ? "comu" : path.join("users", userId);
    compartit = isCompartit;
    ownerId = isCompartit ? null : userId;
  }

  const key = `${parentId ?? "root"}:${rutaFisica}`;
  const running = inFlight.get(key);
  if (running) { await running; return; }
  if (!opts.force && Date.now() - (lastSyncAt.get(key) ?? 0) < SYNC_TTL_MS) return;

  const p = autoSyncFolder(parentId, rutaFisica, ownerId ?? userId, compartit, ownerId);
  inFlight.set(key, p);
  try {
    await p;
    lastSyncAt.set(key, Date.now());
    if (lastSyncAt.size > 5000) lastSyncAt.clear();
  } finally {
    inFlight.delete(key);
  }
}

export async function autoSyncFolder(
  folderId: string | null,
  folderRutaFisica: string,
  userId: string,
  isCompartit: boolean,
  ownerIdOverride?: string | null
): Promise<{ added: number; removed: number }> {
  const ownerId = ownerIdOverride !== undefined ? ownerIdOverride : (isCompartit ? null : userId);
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

  // Get all current (non-deleted) DB nodes in this folder
  const dbNodes = await prisma.driveNode.findMany({
    where: { parentId: folderId, eliminat: false },
    select: { id: true, nom: true, rutaFisica: true, tipus: true },
  });

  const dbByPath = new Map<string, { id: string; nom: string; tipus: string }>();
  for (const n of dbNodes) {
    if (n.rutaFisica) dbByPath.set(n.rutaFisica, n);
  }

  // Rutes d'aquest directori ja conegudes per QUALSEVOL registre de la BD:
  // nodes a la paperera, nodes moguts a una altra carpeta (el fitxer físic no es
  // mou), fitxers de versions i miniatures. Sense això, cada llistat re-importava
  // com a fitxers nous els elements de la paperera, les versions, les còpies…
  const candidatePaths = physicalEntries
    .filter((e) => !e.name.startsWith(".") && (e.isFile() || e.isDirectory()))
    .map((e) => path.join(folderRutaFisica, e.name))
    .filter((p) => !dbByPath.has(p));
  const knownPaths = new Set<string>();
  if (candidatePaths.length) {
    const [nodes, thumbs, versions] = await Promise.all([
      prisma.driveNode.findMany({ where: { rutaFisica: { in: candidatePaths } }, select: { rutaFisica: true } }),
      prisma.driveNode.findMany({ where: { thumbPath: { in: candidatePaths } }, select: { thumbPath: true } }),
      prisma.driveVersion.findMany({ where: { rutaFisica: { in: candidatePaths } }, select: { rutaFisica: true } }),
    ]);
    for (const n of nodes) if (n.rutaFisica) knownPaths.add(n.rutaFisica);
    for (const n of thumbs) if (n.thumbPath) knownPaths.add(n.thumbPath);
    for (const v of versions) knownPaths.add(v.rutaFisica);
  }

  let added = 0;
  let removed = 0;
  const nowMs = Date.now();

  // 1. Add physical files not in DB
  // NOTE: match by rutaFisica (physical path), NOT by nom.
  // Files uploaded via Drive are stored as UUID filenames (e.g. "abc-123.pdf")
  // while their display nom is the original name (e.g. "report.pdf").
  // Comparing entry.name against nom would always fail and create duplicates.
  for (const entry of physicalEntries) {
    if (entry.name.startsWith(".")) continue; // skip hidden files (.keep, .thumbs, .DS_Store, etc.)
    const entryRelPath = path.join(folderRutaFisica, entry.name);
    if (dbByPath.has(entryRelPath) || knownPaths.has(entryRelPath)) continue;

    if (entry.isFile()) {
      try {
        const absFile = resolvePhysicalPath(entryRelPath);
        const stat = await fs.stat(absFile);
        // Pujada en curs (fitxer escrit, fila a la BD encara no creada): no importar
        if (isTooRecentForSync(stat.mtimeMs, nowMs)) continue;
        const mida = BigInt(stat.size);
        const mime = getMimeType(entry.name);
        await prisma.driveNode.create({
          data: {
            nom:         entry.name,
            tipus:       "FITXER",
            ownerId,
            esCompartit: isCompartit,
            parentId:    folderId,
            rutaFisica:  entryRelPath,
            mimetype:    mime,
            mida,
          },
        });
        // El fitxer ocupa disc: comptabilitzar-lo a la quota del propietari
        if (ownerId && mida > BigInt(0)) await incrementUsed(ownerId, mida).catch(() => null);
        added++;
      } catch {
        // Skip files we can't read
      }
    } else if (entry.isDirectory()) {
      try {
        // Carpeta creada fa poc (possiblement per l'API, fila encara no creada)
        const stat = await fs.stat(resolvePhysicalPath(entryRelPath));
        if (isTooRecentForSync(stat.mtimeMs, nowMs)) continue;
        await prisma.driveNode.create({
          data: {
            nom:         entry.name,
            tipus:       "CARPETA",
            ownerId,
            esCompartit: isCompartit,
            parentId:    folderId,
            rutaFisica:  entryRelPath,
          },
        });
        added++;
      } catch {
        // ignore
      }
    }
  }

  // 2. Mark DB files as deleted if physical file is gone
  const now = new Date();
  for (const [rutaFisica, dbNode] of Array.from(dbByPath)) {
    if (dbNode.tipus !== "FITXER") continue; // don't auto-delete folders
    try {
      const absFile = resolvePhysicalPath(rutaFisica);
      await fs.access(absFile);
    } catch {
      // File no longer exists — soft delete (amb eliminatAt perquè el cron el purgui)
      await prisma.driveNode.update({
        where: { id: dbNode.id },
        data: { eliminat: true, eliminatAt: now },
      });
      await unindexDriveNode(dbNode.id).catch(() => null);
      removed++;
    }
  }

  return { added, removed };
}
