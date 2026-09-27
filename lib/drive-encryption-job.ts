/**
 * Xifratge en repòs dels fitxers EXISTENTS del Drive (feina en segon pla).
 * NOMÉS servidor.
 *
 * Es fa servir en:
 *  - pujar l'etiqueta d'un node (route /api/drive/nodes/[id]/classificacio): subarbre;
 *  - l'script scripts/drive-encrypt-existing.ts i POST /api/drive/admin/encrypt: tot el Drive.
 *
 * Per a cada fitxer en clar amb etiqueta efectiva que requereix xifratge
 * (vegeu shouldEncryptFor) i per a cadascuna de les seves versions en clar:
 *   1. es llegeix i es xifra a una ruta NOVA (mai se sobreescriu el fitxer
 *      que els lectors poden estar servint);
 *   2. s'actualitza la fila només si la ruta no ha canviat mentrestant i encara
 *      és en clar (actualització condicional: sense curses amb desats/restauracions);
 *   3. s'esborra el fitxer en clar antic (o el xifrat nou si la fila ha canviat).
 * Les miniatures en clar (thumbPath) dels fitxers xifrats s'esborren.
 */

import fs from "fs/promises";
import path from "path";
import crypto from "crypto";
import { prisma } from "./prisma";
import { logger } from "./logger";
import { deleteFile, generatePhysicalPath, resolvePhysicalPath } from "./drive-storage";
import { MAX_ENCRYPTED_IN_MEMORY } from "./drive-preview";
import { encryptBuffer, encryptionAvailable, shouldEncryptFor } from "./drive-encryption-at-rest";
import { getEffectiveClassificacions } from "./drive-classificacio-server";
import { storeNodeHash } from "./drive-hash";
import { getSubtree } from "./drive-tree";
import { DEFAULT_CLASSIFICACIO } from "./drive-classificacio";

export interface EncryptJobResult {
  scanned: number;
  encrypted: number;
  versionsEncrypted: number;
  skipped: number;
  errors: number;
  tooLarge: number;
}

function emptyResult(): EncryptJobResult {
  return { scanned: 0, encrypted: 0, versionsEncrypted: 0, skipped: 0, errors: 0, tooLarge: 0 };
}

/** Xifra `relPath` a una ruta nova germana; retorna la ruta nova i els camps. */
async function encryptToNewPath(relPath: string, label: string) {
  const abs = resolvePhysicalPath(relPath);
  const st = await fs.stat(abs);
  if (st.size > MAX_ENCRYPTED_IN_MEMORY) return { tooLarge: true as const };
  const plain = await fs.readFile(abs);
  const sha256 = crypto.createHash("sha256").update(plain).digest("hex");
  const { data, fields } = encryptBuffer(plain, label);
  const newRel = generatePhysicalPath(path.basename(relPath), null, false, path.dirname(relPath));
  const newAbs = resolvePhysicalPath(newRel);
  await fs.mkdir(path.dirname(newAbs), { recursive: true });
  await fs.writeFile(newAbs, data, { mode: 0o600, flag: "wx" });
  return { tooLarge: false as const, newRel, fields, sha256 };
}

/** Xifra un node (si és en clar) i les seves versions en clar. */
export async function encryptNodeAtRest(nodeId: string, result: EncryptJobResult = emptyResult()): Promise<EncryptJobResult> {
  const node = await prisma.driveNode.findUnique({
    where: { id: nodeId },
    select: { id: true, nom: true, tipus: true, rutaFisica: true, encryptedFileKey: true, thumbPath: true },
  });
  if (!node || node.tipus !== "FITXER") return result;
  result.scanned++;

  if (node.rutaFisica && !node.encryptedFileKey) {
    try {
      const enc = await encryptToNewPath(node.rutaFisica, `node:${node.id}`);
      if (enc.tooLarge) {
        result.tooLarge++;
        logger.warn({ nodeId }, "[drive-encrypt] Fitxer massa gran per xifrar-lo en memòria");
      } else {
        const upd = await prisma.driveNode.updateMany({
          where: { id: node.id, rutaFisica: node.rutaFisica, encryptedFileKey: null },
          data: { rutaFisica: enc.newRel, ...enc.fields, thumbPath: null },
        });
        if (upd.count === 1) {
          await deleteFile(node.rutaFisica).catch(() => null);
          if (node.thumbPath) await deleteFile(node.thumbPath).catch(() => null);
          // El trigger de BD buida sha256 en canviar rutaFisica: el contingut en clar és el mateix
          await storeNodeHash(node.id, enc.newRel, enc.sha256);
          result.encrypted++;
        } else {
          await deleteFile(enc.newRel).catch(() => null);
          result.skipped++;
        }
      }
    } catch (err) {
      result.errors++;
      logger.error({ err, nodeId }, "[drive-encrypt] Error xifrant el fitxer");
    }
  }

  const versions = await prisma.driveVersion.findMany({
    where: { nodeId: node.id, encryptedFileKey: null },
    select: { id: true, rutaFisica: true },
  });
  for (const v of versions) {
    try {
      const enc = await encryptToNewPath(v.rutaFisica, `version:${v.id}`);
      if (enc.tooLarge) {
        result.tooLarge++;
        continue;
      }
      const upd = await prisma.driveVersion.updateMany({
        where: { id: v.id, rutaFisica: v.rutaFisica, encryptedFileKey: null },
        data: { rutaFisica: enc.newRel, ...enc.fields },
      });
      if (upd.count === 1) {
        // El fitxer antic pot ser encara referenciat per una altra fila (restauració): només si ningú més l'usa
        const [n, ov] = await Promise.all([
          prisma.driveNode.count({ where: { rutaFisica: v.rutaFisica } }),
          prisma.driveVersion.count({ where: { rutaFisica: v.rutaFisica } }),
        ]);
        if (!n && !ov) await deleteFile(v.rutaFisica).catch(() => null);
        result.versionsEncrypted++;
      } else {
        await deleteFile(enc.newRel).catch(() => null);
      }
    } catch (err) {
      // Versió sense fitxer al disc, etc.: no és fatal
      result.errors++;
      logger.warn({ err, versionId: v.id }, "[drive-encrypt] Error xifrant una versió");
    }
  }
  return result;
}

/**
 * Xifra els fitxers pendents: del subarbre de `rootIds`, o de tot el Drive.
 * Només els que ho requereixen per la seva etiqueta efectiva (o tots amb DRIVE_ENCRYPT_ALL=1).
 * `dryRun`: només compta.
 */
export async function encryptPendingNodes(opts: {
  rootIds?: string[];
  dryRun?: boolean;
  batchSize?: number;
  onProgress?: (r: EncryptJobResult & { pending: number }) => void;
} = {}): Promise<EncryptJobResult & { pending: number }> {
  const result = { ...emptyResult(), pending: 0 };
  if (!encryptionAvailable()) throw new Error("ENCRYPTION_KEY no configurada: no es pot xifrar");
  const batchSize = opts.batchSize ?? 200;

  const handle = async (ids: string[]) => {
    if (!ids.length) return;
    const eff = await getEffectiveClassificacions(ids);
    for (const id of ids) {
      if (!shouldEncryptFor(eff.get(id) ?? DEFAULT_CLASSIFICACIO)) continue;
      result.pending++;
      if (!opts.dryRun) await encryptNodeAtRest(id, result);
    }
    opts.onProgress?.(result);
  };

  if (opts.rootIds?.length) {
    const rows = await getSubtree(opts.rootIds);
    const fileIds = rows.filter((r) => r.tipus === "FITXER" && !r.eliminat).map((r) => r.id);
    for (let i = 0; i < fileIds.length; i += batchSize) await handle(fileIds.slice(i, i + batchSize));
    return result;
  }

  // Tot el Drive: fitxers amb el node o alguna versió en clar, per cursor
  let cursor: string | undefined;
  for (;;) {
    const rows = await prisma.driveNode.findMany({
      where: {
        tipus: "FITXER",
        eliminat: false,
        OR: [
          { rutaFisica: { not: null }, encryptedFileKey: null },
          { versions: { some: { encryptedFileKey: null } } },
        ],
      },
      select: { id: true },
      orderBy: { id: "asc" },
      take: batchSize,
      ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
    });
    if (!rows.length) break;
    await handle(rows.map((r) => r.id));
    cursor = rows[rows.length - 1].id;
  }
  return result;
}

/** Llança el xifratge d'un subarbre en segon pla (errors només al log). */
export function encryptSubtreeInBackground(rootId: string): void {
  if (!encryptionAvailable()) return;
  encryptPendingNodes({ rootIds: [rootId] })
    .then((r) => {
      if (r.pending) logger.info({ rootId, ...r }, "[drive-encrypt] Subarbre xifrat");
    })
    .catch((err) => logger.error({ err, rootId }, "[drive-encrypt] Error xifrant el subarbre"));
}
