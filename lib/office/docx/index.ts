/**
 * Conversió DOCX / ODT ↔ EditorDoc (servidor). Comprova zip bombs abans de llegir.
 *
 * El codi de lectura/escriptura és pur i isomòrfic (docx-read, docx-write, odt-read,
 * odt-write, preview); aquest mòdul hi afegeix la protecció de zip, el recurs a
 * mammoth si el lector propi falla i els embolcalls amb Buffer.
 */

import type JSZipType from "jszip";
import { assertSafeZip } from "@/lib/zip-guard";
import type { EditorDoc } from "./types";
import { DEFAULT_PAGE } from "./types";
import { readDocx } from "./docx-read";
import { DocumentTooComplexError } from "./limits";
import { buildDocx } from "./docx-write";
import { readOdt } from "./odt-read";
import { buildOdt } from "./odt-write";
import { renderPreviewHtml } from "./preview";
import { sanitizeHtml } from "./html";
import { parseXml, find, textOf } from "./xml";

export type { EditorDoc, PageSetup, DocStyles, TextStyleDef } from "./types";
export { renderPreviewHtml, buildPrintHtml, PREVIEW_MARKER } from "./preview";
export { normalizeEditorDoc } from "./doc";
export { DocumentTooComplexError } from "./limits";

/** Mateixos límits que la previsualització (lib/drive-preview-content). */
const GUARD = { maxTotalUncompressed: 200 * 1024 * 1024, maxRatio: 100, ratioMinBytes: 20 * 1024 * 1024 };

async function safeZip(buffer: Buffer): Promise<JSZipType> {
  const { zip } = await assertSafeZip(buffer, GUARD);
  return zip as JSZipType;
}

async function mammothFallback(buffer: Buffer): Promise<EditorDoc> {
  const mammoth = (await import("mammoth")) as unknown as {
    convertToHtml: (input: { buffer: Buffer }, opts: Record<string, unknown>) => Promise<{ value: string }>;
    images: { imgElement: (f: (img: { read: (enc: string) => Promise<string>; contentType: string }) => Promise<{ src: string }>) => unknown };
  };
  const m = (mammoth as unknown as { default?: typeof mammoth }).default ?? mammoth;
  const result = await m.convertToHtml({ buffer }, {
    styleMap: [
      "p[style-name='Title'] => p.title:fresh",
      "p[style-name='Quote'] => blockquote > p:fresh",
      "p[style-name='Intense Quote'] => blockquote > p:fresh",
    ],
    convertImage: m.images.imgElement(async (image) => ({ src: `data:${image.contentType};base64,${await image.read("base64")}` })),
  });
  const html = result.value.replace(/<p class="title">/g, '<p data-style="Title">');
  return { html: sanitizeHtml(html) || "<p></p>", page: { ...DEFAULT_PAGE }, warnings: ["format avançat (s'ha usat un lector simplificat)"] };
}

/** DOCX → EditorDoc d'alta fidelitat (recurs a mammoth si el document no es pot analitzar). */
export async function docxToEditorDoc(buffer: Buffer): Promise<EditorDoc> {
  const zip = await safeZip(buffer); // ZipBombError es propaga
  try {
    return await readDocx(zip);
  } catch (err) {
    // Document maliciós o desmesurat: no es reintenta amb mammoth (es propaga)
    if (err instanceof DocumentTooComplexError) throw err;
    console.warn("[office/docx] lector propi ha fallat, s'usa mammoth:", err instanceof Error ? err.message : err);
    return mammothFallback(buffer);
  }
}

async function originalCreator(original: Buffer | undefined, path: string, tag: string): Promise<string | undefined> {
  if (!original) return undefined;
  try {
    const zip = await safeZip(original);
    const xml = await zip.file(path)?.async("string");
    if (!xml) return undefined;
    return textOf(find(parseXml(xml), tag)).trim() || undefined;
  } catch {
    return undefined;
  }
}

/** EditorDoc → DOCX. `original` (opcional) conserva l'autor del fitxer original. */
export async function editorDocToDocx(doc: EditorDoc, original?: Buffer): Promise<Buffer> {
  const creator = doc.author ?? (await originalCreator(original, "docProps/core.xml", "dc:creator"));
  return Buffer.from(await buildDocx(doc, { creator }));
}

export async function odtToEditorDoc(buffer: Buffer): Promise<EditorDoc> {
  const zip = await safeZip(buffer);
  return readOdt(zip);
}

export async function editorDocToOdt(doc: EditorDoc, original?: Buffer): Promise<Buffer> {
  const author = doc.author ?? (await originalCreator(original, "meta.xml", "meta:initial-creator"));
  return Buffer.from(await buildOdt({ ...doc, author }));
}

/** HTML de previsualització (fulls de pàgina) per a DocumentFrame. */
export async function docxToPreviewHtml(buffer: Buffer): Promise<string> {
  return renderPreviewHtml(await docxToEditorDoc(buffer));
}

export async function odtToPreviewHtml(buffer: Buffer): Promise<string> {
  return renderPreviewHtml(await odtToEditorDoc(buffer));
}

/** Document en blanc: A4, marges de 2,5 cm, Calibri 11. */
export async function blankDocx(): Promise<Buffer> {
  return Buffer.from(await buildDocx({ html: "<p></p>", page: { ...DEFAULT_PAGE }, lang: "ca" }));
}

export async function blankOdt(): Promise<Buffer> {
  return Buffer.from(await buildOdt({ html: "<p></p>", page: { ...DEFAULT_PAGE }, lang: "ca" }));
}
