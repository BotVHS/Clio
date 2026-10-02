/**
 * Plens municipals — actes i altres documents adjunts. NOMÉS servidor.
 *
 * El fitxer original es desa a DRIVE_ROOT_PATH/plens/<espaiId>/documents i se
 * n'extreu el text perquè la IA (MCP `obtenir_document_ple`) pugui llegir
 * votacions, acords i assistència de l'acta oficial.
 */

import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import { prisma } from "./prisma";
import { logger } from "./logger";
import { ensureDir, resolvePhysicalPath } from "./drive-storage";
import { extractAllPdfText } from "./pdf-extract";
import { DOCUMENT_EXTENSIONS, DOCUMENT_MAX_BYTES, type TipusDocument } from "./municipi-plens";
import { DOCUMENT_SELECT } from "./municipi-plens-db";

const MIME: Record<string, string> = {
  ".pdf": "application/pdf",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
};

/** Separador de pàgines de extractAllPdfText */
const SEPARADOR_PAGINES = "\n\n---\n\n";

export class DocumentError extends Error {}

export function extensioDocument(nom: string): string | null {
  const ext = path.extname(nom).toLowerCase();
  return (DOCUMENT_EXTENSIONS as readonly string[]).includes(ext) ? ext : null;
}

function nomNet(nom: string): string {
  const base = path.basename(nom).replace(/[\u0000-\u001f"\\/]/g, "_").trim();
  return (base || "document").slice(0, 200);
}

/** Text i pàgines d'un document. Un PDF escanejat retorna text buit (sense OCR). */
export async function extreureText(ext: string, buffer: Buffer): Promise<{ text: string; pagines: number | null }> {
  if (ext === ".pdf") {
    const text = await extractAllPdfText(buffer, { timeoutMs: 120_000, maxPages: 1500 });
    return { text, pagines: text ? text.split(SEPARADOR_PAGINES).length : null };
  }
  if (ext === ".docx") {
    const mammoth = await import("mammoth");
    return { text: (await mammoth.extractRawText({ buffer })).value.trim(), pagines: null };
  }
  return { text: buffer.toString("utf-8").trim(), pagines: null };
}

export async function desarDocument(opts: {
  espaiId: string;
  pleId: string;
  autorId: string | null;
  tipus: TipusDocument;
  nom: string;
  buffer: Buffer;
}) {
  const ext = extensioDocument(opts.nom);
  if (!ext) throw new DocumentError(`Format no suportat. Accepta: ${DOCUMENT_EXTENSIONS.join(", ")}`);
  if (!opts.buffer.length) throw new DocumentError("El fitxer és buit");
  if (opts.buffer.length > DOCUMENT_MAX_BYTES) throw new DocumentError(`El fitxer supera ${DOCUMENT_MAX_BYTES / 1024 / 1024} MB`);
  if (ext === ".pdf" && opts.buffer.subarray(0, 5).toString("latin1") !== "%PDF-") throw new DocumentError("El fitxer no és un PDF vàlid");

  let extret: { text: string; pagines: number | null } = { text: "", pagines: null };
  try {
    extret = await extreureText(ext, opts.buffer);
  } catch (e) {
    // Es desa igualment: el fitxer original continua disponible
    logger.warn({ err: e, pleId: opts.pleId }, "[plens] no s'ha pogut extreure el text del document");
  }

  const rel = path.join("plens", opts.espaiId, "documents", `${crypto.randomUUID()}${ext}`);
  const abs = resolvePhysicalPath(rel);
  await ensureDir(abs);
  await fs.writeFile(abs, opts.buffer);

  try {
    return await prisma.municipiPleDocument.create({
      data: {
        pleId: opts.pleId,
        espaiId: opts.espaiId,
        tipus: opts.tipus,
        nom: nomNet(opts.nom),
        mimeType: MIME[ext],
        mida: opts.buffer.length,
        path: rel,
        text: extret.text || null,
        caracters: extret.text.length,
        pagines: extret.pagines,
        autorId: opts.autorId,
      },
      select: DOCUMENT_SELECT,
    });
  } catch (e) {
    await fs.unlink(abs).catch(() => null);
    throw e;
  }
}

export async function esborrarFitxerDocument(rel: string): Promise<void> {
  try {
    await fs.unlink(resolvePhysicalPath(rel));
  } catch {
    /* ja no hi és */
  }
}

export async function llegirFitxerDocument(rel: string): Promise<Buffer> {
  return fs.readFile(resolvePhysicalPath(rel));
}

/** Pàgines del text d'un PDF (per paginar-lo a l'MCP); altres formats: tot en una. */
export function paginesText(text: string): string[] {
  return text.split(SEPARADOR_PAGINES);
}
