/**
 * Processament IA per al mòdul Drive.
 *
 * Funcionalitats:
 *  - Extracció de text: PDF (pdf-parse), DOCX (mammoth), XLSX (xlsx), TXT/MD
 *  - Resum i paraules clau via Ollama
 *  - Embedding semàntic (reutilitza generateEmbedding)
 *  - Thumbnail d'imatges via sharp
 *  - Thumbnail de PDF via sharp + SVG placeholder
 */

import path from "path";
import { prisma } from "./prisma";
import { logger } from "./logger";
import { generateEmbedding } from "./embeddings";
import crypto from "crypto";
import fs from "fs/promises";
import { readFile, writeFile, deleteFile, resolvePhysicalPath } from "./drive-storage";
import { indexDriveNode } from "./drive-search";
import { indexNodeChunksSafe } from "./drive-chunks-index";
import { generarSuggerimentsIA } from "./drive-suggeriments";
import { postProcessDriveIA } from "./drive-fitxa";
import { extractAllPdfText, type PdfTextOptions } from "./pdf-extract";
import { assertSafeZip, isZipBuffer } from "./zip-guard";
import type { DriveProcessingEstat } from "@prisma/client";
import { clearTextForNodes, iaPolicyForNode } from "./drive-classificacio-server";
import { encryptionAvailable, readPlainFile } from "./drive-encryption-at-rest";

const OLLAMA_HOST = process.env.OLLAMA_HOST || "http://localhost:11434";
export const OLLAMA_TEXT_MODEL =
  process.env.OLLAMA_CHAT_MODEL || process.env.OLLAMA_MODEL || "llama3.2:3b";
const OLLAMA_VISION_MODEL =
  process.env.OLLAMA_VISION_MODEL || "llava:latest";
// Model dedicat a OCR (transcripció literal de text). Els models "llava" genèrics
// són fluixos llegint text; qwen2.5vl està específicament entrenat per a OCR/lectura
// de documents i la variant 3b és prou lleugera per córrer en CPU (~3 GB).
const OLLAMA_OCR_MODEL = process.env.OLLAMA_OCR_MODEL || "qwen2.5vl:3b";
// Límit de pàgines a rasteritzar/OCR-ejar per PDF escanejat, per no disparar el
// temps/recursos en documents molt llargs (processament fire-and-forget en background).
const OCR_MAX_PDF_PAGES = Number(process.env.OLLAMA_OCR_MAX_PAGES) || 15;
// scale ~2 (≈144dpi) és prou resolució per llegir text imprès sense generar imatges enormes.
const OCR_PDF_RENDER_SCALE = 2;

// Mida màxima de cada chunk per a Ollama (en caràcters)
const CHUNK_SIZE = 6_000;
// Màxim de chunks a processar per document (evita bloquejos eterns)
const MAX_CHUNKS = 20;
// Mida màxima de fitxer que es llegeix en memòria per extreure text / descriure
// imatges. Per sobre (vídeos, arxius de GB…) no es llegeix el fitxer.
const MAX_IA_FILE_BYTES =
  (Number(process.env.DRIVE_IA_MAX_FILE_MB) || 100) * 1024 * 1024;
// Límit de text extret que es desa a la BD / s'indexa (evita files enormes)
const MAX_TEXT_EXTRET_CHARS = 1_000_000;
// Fulls de càlcul: files màximes per full i columnes màximes que es llegeixen
// per a l'extracció de text (un !ref de A1:XFD1048576 no ha de recórrer-se sencer)
const XLSX_TEXT_MAX_ROWS = 5_000;
const XLSX_TEXT_MAX_COLS = 500;
// PDFs: pàgines màximes i temps màxim per a l'extracció de text
const PDF_TEXT_OPTS: PdfTextOptions = {
  maxPages: Number(process.env.DRIVE_IA_PDF_MAX_PAGES) || 300,
  timeoutMs: 120_000,
};
// Imatges: píxels màxims d'entrada per a sharp (evita "pixel bombs": un PNG de
// pocs KB amb dimensions de 50.000×50.000 que ocuparia GB en descodificar-se)
const SHARP_LIMIT_INPUT_PIXELS = 50_000_000;
// Processaments IA simultanis dins d'aquest procés (sharp/mammoth/xlsx/pdfjs són
// intensius en memòria i CPU; les pujades massives n'encuen molts de cop)
const MAX_CONCURRENT_PROCESSING = Number(process.env.DRIVE_IA_CONCURRENCY) || 2;

const THUMBS_DIR = ".thumbs";

/** Ruta relativa per a una miniatura nova. Dins `.thumbs/` (la sync ignora dot-dirs). */
function newThumbPath(): string {
  return path.join(THUMBS_DIR, `${crypto.randomUUID()}.jpg`);
}

/** Cert si la miniatura és del format antic (fora de `.thumbs/`, p. ex. a l'arrel) i cal regenerar-la. */
function isLegacyThumbPath(thumbPath: string | null | undefined): boolean {
  return !!thumbPath && !path.normalize(thumbPath).startsWith(THUMBS_DIR + path.sep);
}

function ollamaHeaders(): Record<string, string> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (process.env.OLLAMA_API_KEY) {
    headers["Authorization"] = `Bearer ${process.env.OLLAMA_API_KEY}`;
  }
  return headers;
}

// ─── Extracció de text ────────────────────────────────────────────────────────

/**
 * Limitador de concurrència senzill (en procés): com a molt `max` tasques
 * simultànies; la resta esperen en una cua FIFO.
 */
function createLimiter(max: number) {
  let active = 0;
  const queue: (() => void)[] = [];
  const next = () => {
    if (active >= max) return;
    const run = queue.shift();
    if (run) { active++; run(); }
  };
  return function limit<T>(fn: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      queue.push(() => {
        fn().then(resolve, reject).finally(() => { active--; next(); });
      });
      next();
    });
  };
}

const processingLimit = createLimiter(MAX_CONCURRENT_PROCESSING);

async function extractTextFromPdf(buffer: Buffer): Promise<string> {
  return extractAllPdfText(buffer, PDF_TEXT_OPTS);
}

async function extractTextFromDocx(buffer: Buffer): Promise<string> {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const mammoth = require("mammoth") as {
    extractRawText: (opts: { buffer: Buffer }) => Promise<{ value: string }>;
    convertToHtml: (opts: { buffer: Buffer }) => Promise<{ value: string }>;
  };
  // Anti zip bomb: mammoth descomprimeix les entrades senceres sense límit
  await assertSafeZip(buffer);
  const result = await mammoth.extractRawText({ buffer });
  return result.value;
}

async function extractTextFromXlsx(buffer: Buffer): Promise<string> {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const XLSX = require("xlsx") as typeof import("xlsx");
  // Anti zip bomb (xlsx/ods són zips; els .xls antics són CFB sense compressió)
  if (isZipBuffer(buffer)) await assertSafeZip(buffer);
  const wb = XLSX.read(buffer, {
    type: "buffer",
    dense: true,
    sheetRows: XLSX_TEXT_MAX_ROWS,
    cellFormula: false,
    cellHTML: false,
    cellStyles: false,
    bookVBA: false,
  });
  const texts: string[] = [];
  let total = 0;
  for (const name of wb.SheetNames) {
    const sheet = wb.Sheets[name];
    if (!sheet) continue;
    // Retallar columnes: un rang declarat enorme faria recórrer milions de cel·les buides
    const ref = sheet["!ref"];
    if (ref) {
      const range = XLSX.utils.decode_range(ref);
      if (range.e.c - range.s.c >= XLSX_TEXT_MAX_COLS) {
        range.e.c = range.s.c + XLSX_TEXT_MAX_COLS - 1;
        sheet["!ref"] = XLSX.utils.encode_range(range);
      }
    }
    const csv = XLSX.utils.sheet_to_csv(sheet, { blankrows: false, strip: true });
    texts.push(`[${name}]\n${csv}`);
    total += csv.length + name.length + 4;
    if (total >= MAX_TEXT_EXTRET_CHARS) break;
  }
  return texts.join("\n\n");
}

async function extractTextFromOdt(buffer: Buffer): Promise<string> {
  // Anti zip bomb: valida mides abans de descomprimir content.xml
  const { zip } = await assertSafeZip(buffer);
  const contentXml = await zip.file("content.xml")?.async("string");
  if (!contentXml) return "";
  // Strip XML tags, keep text content
  return contentXml
    .replace(/<text:line-break\/>/g, "\n")
    .replace(/<text:tab[^/]*(\/)?>/g, "\t")
    .replace(/<text:p[^>]*>/g, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&nbsp;/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export async function extractText(
  mimeType: string | null,
  buffer: Buffer,
  filename?: string
): Promise<string | null> {
  const text = await extractTextRaw(mimeType, buffer, filename);
  // Límit de text extret (evita strings enormes a la BD / l'índex)
  return text && text.length > MAX_TEXT_EXTRET_CHARS ? text.slice(0, MAX_TEXT_EXTRET_CHARS) : text;
}

async function extractTextRaw(
  mimeType: string | null,
  buffer: Buffer,
  filename?: string
): Promise<string | null> {
  try {
    if (!mimeType) return null;
    const mime = mimeType.toLowerCase();
    const ext = filename?.toLowerCase().split(".").pop() ?? "";

    if (mime === "application/pdf") return await extractTextFromPdf(buffer);
    if (
      mime === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
      mime === "application/msword" ||
      ext === "docx" || ext === "doc"
    ) return await extractTextFromDocx(buffer);
    if (
      mime === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" ||
      mime === "application/vnd.ms-excel" ||
      ext === "xlsx" || ext === "xls"
    ) return await extractTextFromXlsx(buffer);
    if (
      mime === "application/vnd.oasis.opendocument.text" ||
      mime === "application/x-vnd.oasis.opendocument.text" ||
      ext === "odt"
    ) return await extractTextFromOdt(buffer);
    if (mime.startsWith("text/") || ext === "csv" || ext === "md" || ext === "txt")
      // Només es descodifica el tros que cabrà al límit (UTF-8: ≤4 bytes/caràcter)
      return buffer.subarray(0, MAX_TEXT_EXTRET_CHARS * 4).toString("utf-8");

    return null;
  } catch (err) {
    logger.error({ err }, "[drive-ia] Error extracció text");
    return null;
  }
}

/**
 * Retorna l'HTML d'un fitxer DOCX per a previsualització in-browser.
 */
export async function docxToHtml(buffer: Buffer): Promise<string> {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const mammoth = require("mammoth");
  // Anti zip bomb: llança ZipBombError abans que mammoth ho descomprimeixi tot
  await assertSafeZip(buffer);
  const result = await mammoth.convertToHtml({
    buffer,
    styleMap: [
      "p[style-name='Heading 1'] => h1:fresh",
      "p[style-name='Heading 2'] => h2:fresh",
      "p[style-name='Heading 3'] => h3:fresh",
      "p[style-name='Heading 4'] => h4:fresh",
      "p[style-name='Title'] => h1.title:fresh",
      "p[style-name='Subtitle'] => p.subtitle:fresh",
      "p[style-name='Quote'] => blockquote > p:fresh",
      "p[style-name='Intense Quote'] => blockquote.intense > p:fresh",
      "r[style-name='Strong'] => strong",
      "r[style-name='Emphasis'] => em",
      "r[style-name='Intense Emphasis'] => em.intense",
    ],
    convertImage: mammoth.images.inline(
      async (image: { read: (enc: string) => Promise<string>; contentType: string }) => {
        const data = await image.read("base64");
        return { src: `data:${image.contentType};base64,${data}` };
      }
    ),
    ignoreEmptyParagraphs: false,
  });
  return result.value;
}

/**
 * Retorna les dades d'un fitxer XLSX com a JSON per a l'editor in-browser.
 * Format: { sheets: [{ name, rows: string[][] }] }
 */
export function xlsxToJson(buffer: Buffer): { sheets: { name: string; rows: string[][] }[] } {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const XLSX = require("xlsx") as {
    read: (data: Buffer, opts: { type: string }) => { SheetNames: string[]; Sheets: Record<string, unknown> };
    utils: { sheet_to_json: (sheet: unknown, opts: { header: number }) => string[][] };
  };
  const wb = XLSX.read(buffer, { type: "buffer" });
  const sheets = wb.SheetNames.map((name) => ({
    name,
    rows: XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1 }) as string[][],
  }));
  return { sheets };
}

/**
 * Genera un fitxer XLSX a partir de dades JSON (per desar edicions).
 */
export function jsonToXlsx(data: { sheets: { name: string; rows: string[][] }[] }): Buffer {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const XLSX = require("xlsx") as {
    utils: {
      book_new: () => unknown;
      aoa_to_sheet: (data: string[][]) => unknown;
      book_append_sheet: (wb: unknown, ws: unknown, name: string) => void;
    };
    write: (wb: unknown, opts: { type: string; bookType: string }) => Buffer;
  };
  const wb = XLSX.utils.book_new();
  for (const sheet of data.sheets) {
    const ws = XLSX.utils.aoa_to_sheet(sheet.rows);
    XLSX.utils.book_append_sheet(wb, ws, sheet.name);
  }
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
}

/**
 * Genera un fitxer DOCX a partir d'HTML (per desar edicions Word).
 * Retorna un Buffer .docx senzill.
 */
export async function htmlToDocx(html: string): Promise<Buffer> {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { Document, Packer, Paragraph } = require("docx") as {
    Document: new (opts: { sections: unknown[] }) => unknown;
    Packer: { toBuffer: (doc: unknown) => Promise<Buffer> };
    Paragraph: new (opts: { text: string }) => unknown;
  };
  // Strip HTML tags for basic text content
  const text = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  const paragraphs = text.split(/\n+/).map((line) => new Paragraph({ text: line }));
  const doc = new Document({ sections: [{ properties: {}, children: paragraphs }] });
  return Packer.toBuffer(doc);
}

// ─── OCR local: Tesseract (determinista) amb fallback a visió Ollama ──────────

// Idiomes per a Tesseract. "cat+spa+eng" cobreix la immensa majoria de
// documents del partit (català, castellà, algun terme en anglès).
const TESSERACT_LANGS = process.env.OCR_TESSERACT_LANGS || "cat+spa+eng";

/**
 * OCR determinista via Tesseract (sense IA generativa): detecció de formes de
 * caràcters, no generació token a token. Fiable i ràpid amb text imprès net
 * (documents oficials, notes de premsa...) i sense el risc de "bucles" de
 * repetició que pot patir un model de visió. S'usa com a primera opció;
 * el model de visió només intervé si no en treu prou text (fotos, escanejats
 * de baixa qualitat, text manuscrit...).
 */
async function ocrBufferWithTesseract(buffer: Buffer): Promise<string> {
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker(TESSERACT_LANGS);
  try {
    const { data } = await worker.recognize(buffer);
    return (data.text ?? "").trim();
  } finally {
    await worker.terminate();
  }
}

/**
 * Detecta sortida degenerada d'un model de visió: bucle de repetició d'un
 * mateix caràcter/token, una fallada coneguda de VLMs petits/quantitzats
 * quan la imatge té molt de text dens. Si un sol caràcter (sense comptar
 * espais) domina més de la meitat del contingut, es descarta com a invàlid.
 */
function isDegenerateOcrOutput(text: string): boolean {
  const chars = text.replace(/\s/g, "");
  if (chars.length < 20) return false;
  const counts = new Map<string, number>();
  for (const c of chars) counts.set(c, (counts.get(c) ?? 0) + 1);
  const maxCount = Math.max(...Array.from(counts.values()));
  return maxCount / chars.length > 0.5;
}

const OCR_PROMPT =
  "Transcriu literalment tot el text visible en aquesta imatge, exactament com hi apareix " +
  "i en l'idioma original. Retorna únicament el text transcrit, sense cap explicació, " +
  "comentari ni format markdown. Si no hi ha text visible, respon amb una cadena buida.";

/** Crida bàsica a Ollama /api/generate amb una imatge (OCR). Retorna "" si falla. */
async function ollamaOcrImageBase64(base64: string, timeoutMs = 120_000): Promise<string> {
  try {
    const res = await fetch(`${OLLAMA_HOST}/api/generate`, {
      method: "POST",
      headers: ollamaHeaders(),
      body: JSON.stringify({
        model: OLLAMA_OCR_MODEL,
        prompt: OCR_PROMPT,
        images: [base64],
        stream: false,
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) {
      logger.warn({ status: res.status, model: OLLAMA_OCR_MODEL }, "[drive-ia] Model OCR Ollama no disponible");
      return "";
    }
    const data = (await res.json()) as { response?: string };
    const text = (data.response ?? "").trim();
    if (isDegenerateOcrOutput(text)) {
      logger.warn({ model: OLLAMA_OCR_MODEL }, "[drive-ia] Sortida OCR degenerada (bucle de repetició) — descartada");
      return "";
    }
    return text;
  } catch (err) {
    logger.error({ err }, "[drive-ia] Error ollamaOcrImageBase64");
    return "";
  }
}

/**
 * Reencodifica qualsevol imatge a PNG (normalitza webp/jpeg per als models de
 * visió) i la redimensiona si cal, perquè imatges molt grans no disparin el
 * temps/memòria del model local.
 */
async function toPngBase64(buffer: Buffer): Promise<string | null> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const sharp = require("sharp") as typeof import("sharp");
    const png = await sharp(buffer, { limitInputPixels: SHARP_LIMIT_INPUT_PIXELS })
      .resize(2000, 2000, { fit: "inside", withoutEnlargement: true })
      .png()
      .toBuffer();
    return png.toString("base64");
  } catch (err) {
    // No es passa el buffer original a Tesseract/Ollama: si sharp no l'ha pogut
    // descodificar (corrupte o massa píxels), els altres tampoc l'han de provar
    logger.warn({ err }, "[drive-ia] No s'ha pogut normalitzar la imatge per a OCR");
    return null;
  }
}

/**
 * Polyfill mínim perquè pdfjs-dist pugui crear el seu propi canvas natiu
 * (@napi-rs/canvas) en Node. Necessari en versions de Node anteriors a la
 * que van introduir `process.getBuiltinModule` (usat internament per pdfjs
 * per fer un `createRequire` relatiu al seu propi paquet).
 */
function ensurePdfCanvasSupport() {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  if (typeof (process as any).getBuiltinModule === "function") return;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { createRequire } = require("module") as typeof import("module");
  const req = createRequire(__filename);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (process as any).getBuiltinModule = (id: string) => req(id);
}

/**
 * Rasteritza les primeres pàgines d'un PDF a imatges PNG (via pdf-to-img,
 * que renderitza amb pdfjs-dist + @napi-rs/canvas, tot local i sense GPU).
 * Limitat a OCR_MAX_PDF_PAGES per no disparar temps/recursos en documents llargs.
 */
async function renderPdfPagesToBase64(buffer: Buffer): Promise<string[]> {
  ensurePdfCanvasSupport();
  const { pdf } = await import("pdf-to-img");
  const doc = await pdf(buffer, { scale: OCR_PDF_RENDER_SCALE });
  try {
    const images: string[] = [];
    let pageNum = 0;
    for await (const pageImage of doc) {
      pageNum++;
      images.push(pageImage.toString("base64"));
      if (pageNum >= OCR_MAX_PDF_PAGES) break;
    }
    return images;
  } finally {
    await doc.destroy();
  }
}

/**
 * Intenta extreure text d'un PDF escanejat mitjançant:
 * 1. pdf-parse amb opcions extenses (totes les pàgines)
 * 2. OCR local pàgina a pàgina: primer Tesseract (determinista); si una
 *    pàgina concreta no en treu prou text, es recorre al model de visió
 *    d'Ollama (OLLAMA_OCR_MODEL) només per aquesta pàgina.
 */
export async function ocrPdfWithVision(buffer: Buffer, filename: string): Promise<string> {
  // 1. Intent amb pdf-parse (amb límit de pàgines i temps)
  try {
    const text = await extractAllPdfText(buffer, PDF_TEXT_OPTS);
    if (text && text.trim().length > 50) {
      return text.trim();
    }
  } catch {
    // Continuar amb el pla B
  }

  // 2. OCR local: rasteritza pàgina a pàgina i transcriu
  try {
    logger.info({ filename }, "[drive-ia] Provant OCR local (PDF escanejat)");
    const pageImages = await renderPdfPagesToBase64(buffer);
    const pageTexts: string[] = [];
    for (const base64 of pageImages) {
      let pageText = await ocrBufferWithTesseract(Buffer.from(base64, "base64")).catch((err) => {
        logger.warn({ err, filename }, "[drive-ia] Tesseract OCR fallat en una pàgina");
        return "";
      });
      if (!pageText || pageText.length < 20) {
        pageText = await ollamaOcrImageBase64(base64);
      }
      if (pageText) pageTexts.push(pageText);
    }
    const result = pageTexts.join("\n\n---\n\n").trim();
    if (result.length > 50) return result;
  } catch (err) {
    logger.error({ err, filename }, "[drive-ia] Error OCR PDF");
  }

  return "";
}

/**
 * Transcriu literalment el text visible d'una imatge (foto d'un document,
 * captura de pantalla, pàgina escanejada...). Primer via Tesseract (OCR
 * determinista, sense IA generativa) — fiable amb text imprès net. Si no en
 * treu prou text, recorre al model de visió local d'Ollama com a reforç
 * (fotos, escanejats de baixa qualitat, text manuscrit...).
 * A diferència de `describeImageWithOllama` (que en fa una descripció), això
 * retorna el text tal com apareix, útil per indexar-lo i cercar-hi.
 */
export async function ocrImageWithVision(
  buffer: Buffer,
  mimeType: string,
  filename: string
): Promise<string> {
  void mimeType;
  try {
    const base64 = await toPngBase64(buffer);
    if (!base64) return "";

    const tesseractText = await ocrBufferWithTesseract(Buffer.from(base64, "base64")).catch((err) => {
      logger.warn({ err, filename }, "[drive-ia] Tesseract OCR fallat");
      return "";
    });
    if (tesseractText.length >= 20) return tesseractText;

    logger.info({ filename }, "[drive-ia] Tesseract no ha trobat prou text — provant model de visió");
    return await ollamaOcrImageBase64(base64);
  } catch (err) {
    logger.error({ err, filename }, "[drive-ia] Error OCR imatge");
    return "";
  }
}

// ─── Resum i paraules clau via Ollama (amb suport de documents llargs) ─────────

/** Crida bàsica a Ollama /api/generate amb format JSON */
export async function ollamaGenerate(
  model: string,
  prompt: string,
  timeoutMs = 120_000
): Promise<string | null> {
  try {
    const res = await fetch(`${OLLAMA_HOST}/api/generate`, {
      method: "POST",
      headers: ollamaHeaders(),
      body: JSON.stringify({ model, prompt, stream: false, format: "json" }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return null;
    const data = await res.json() as { response?: string };
    return data.response ?? null;
  } catch {
    return null;
  }
}

/** Divideix un text llarg en chunks de mida màxima CHUNK_SIZE */
function splitIntoChunks(text: string): string[] {
  const chunks: string[] = [];
  let i = 0;
  while (i < text.length && chunks.length < MAX_CHUNKS) {
    chunks.push(text.slice(i, i + CHUNK_SIZE));
    i += CHUNK_SIZE;
  }
  return chunks;
}

/**
 * Resumeix un text llarg amb Ollama.
 * Si el text és curt (≤ CHUNK_SIZE), un sol pas.
 * Si és llarg, resumeix cada chunk i després fusiona els resums en un de final.
 */
async function summarizeWithOllama(
  text: string
): Promise<{ resum: string; paraulesClau: string[] } | null> {
  try {
    const chunks = splitIntoChunks(text.trim());

    // ── Un sol chunk: resposta directa ──────────────────────────────────────
    if (chunks.length === 1) {
      const prompt = `Ets un assistent que analitza documents en català i castellà.
Analitza el text i respon ÚNICAMENT amb JSON vàlid (sense cap altra explicació):
{"resum":"resum concís de 2-4 frases","paraulesClau":["p1","p2","p3","p4","p5"]}

TEXT:
${chunks[0]}`;
      const raw = await ollamaGenerate(OLLAMA_TEXT_MODEL, prompt);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as { resum?: string; paraulesClau?: string[] };
      return {
        resum: parsed.resum ?? "",
        paraulesClau: Array.isArray(parsed.paraulesClau) ? parsed.paraulesClau : [],
      };
    }

    // ── Múltiples chunks: resumir cada un ───────────────────────────────────
    logger.info({ chunks: chunks.length }, "[drive-ia] Document llarg, processant per chunks");
    const chunkSummaries: string[] = [];
    for (let i = 0; i < chunks.length; i++) {
      const prompt = `Resumeix el text en 1-2 frases en català. Respon ÚNICAMENT amb JSON: {"resum":"..."}

TEXT (part ${i + 1}/${chunks.length}):
${chunks[i]}`;
      const raw = await ollamaGenerate(OLLAMA_TEXT_MODEL, prompt, 90_000);
      if (raw) {
        try {
          const parsed = JSON.parse(raw) as { resum?: string };
          if (parsed.resum) chunkSummaries.push(parsed.resum);
        } catch {
          // Chunk fallit, continua
        }
      }
    }

    if (chunkSummaries.length === 0) return null;

    // ── Fusió final dels resums parcials ────────────────────────────────────
    const mergePrompt = `Tens els resums de les parts d'un document. Crea un resum global i extreu paraules clau.
Respon ÚNICAMENT amb JSON vàlid:
{"resum":"resum global concís de 3-5 frases","paraulesClau":["p1","p2","p3","p4","p5","p6","p7","p8"]}

RESUMS PARCIALS:
${chunkSummaries.map((s, i) => `Part ${i + 1}: ${s}`).join("\n")}`;

    const mergeRaw = await ollamaGenerate(OLLAMA_TEXT_MODEL, mergePrompt, 120_000);
    if (!mergeRaw) return null;
    const merged = JSON.parse(mergeRaw) as { resum?: string; paraulesClau?: string[] };
    return {
      resum: merged.resum ?? chunkSummaries.join(" "),
      paraulesClau: Array.isArray(merged.paraulesClau) ? merged.paraulesClau : [],
    };
  } catch (err) {
    logger.error({ err }, "[drive-ia] Error summarizeWithOllama");
    return null;
  }
}

/**
 * Descriu una imatge via Ollama vision (llava o similar).
 * Retorna la descripció i paraules clau.
 */
async function describeImageWithOllama(
  buffer: Buffer
): Promise<{ resum: string; paraulesClau: string[] } | null> {
  try {
    // Normalitzada i limitada amb sharp (no s'envien "pixel bombs" al model)
    const base64 = await toPngBase64(buffer);
    if (!base64) return null;
    const res = await fetch(`${OLLAMA_HOST}/api/generate`, {
      method: "POST",
      headers: ollamaHeaders(),
      body: JSON.stringify({
        model: OLLAMA_VISION_MODEL,
        prompt: `Descriu detalladament el que veus a la imatge en català. Respon ÚNICAMENT amb JSON vàlid:
{"resum":"descripció detallada de 2-4 frases de tot el que es veu","paraulesClau":["p1","p2","p3","p4","p5"]}`,
        images: [base64],
        stream: false,
        format: "json",
      }),
      signal: AbortSignal.timeout(120_000),
    });
    if (!res.ok) {
      logger.warn({ status: res.status }, "[drive-ia] Ollama vision model not available");
      return null;
    }
    const data = await res.json() as { response?: string };
    if (!data.response) return null;
    const parsed = JSON.parse(data.response) as { resum?: string; paraulesClau?: string[] };
    return {
      resum: parsed.resum ?? "",
      paraulesClau: Array.isArray(parsed.paraulesClau) ? parsed.paraulesClau : [],
    };
  } catch (err) {
    logger.error({ err }, "[drive-ia] Error describeImageWithOllama");
    return null;
  }
}

async function summarizeWithAnthropic(
  text: string
): Promise<{ resum: string; paraulesClau: string[] } | null> {
  try {
    const Anthropic = (await import("@anthropic-ai/sdk")).default;
    const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
    const message = await client.messages.create({
      model: process.env.ANTHROPIC_MODEL ?? "claude-sonnet-4-6",
      max_tokens: 1024,
      messages: [{
        role: "user",
        content: `Analitza el text següent i respon ÚNICAMENT amb un JSON vàlid (sense cap altra explicació ni markdown) amb aquest format exacte:
{"resum":"resum concís en català de 2-4 frases","paraulesClau":["paraula1","paraula2","paraula3","paraula4","paraula5"]}

TEXT:
${text.slice(0, 12_000)}`,
      }],
    });
    const raw = message.content[0].type === "text" ? message.content[0].text.trim() : "";
    // Strip possible markdown code fences
    const jsonStr = raw.replace(/^```json?\s*/i, "").replace(/```\s*$/, "").trim();
    const parsed = JSON.parse(jsonStr) as { resum?: string; paraulesClau?: string[] };
    return {
      resum: parsed.resum ?? "",
      paraulesClau: Array.isArray(parsed.paraulesClau) ? parsed.paraulesClau : [],
    };
  } catch (err) {
    logger.error({ err }, "[drive-ia] Error summarize Anthropic");
    return null;
  }
}

// ─── Thumbnail via sharp ──────────────────────────────────────────────────────

async function generateImageThumbnail(buffer: Buffer): Promise<Buffer | null> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const sharp = require("sharp") as typeof import("sharp");
    return await sharp(buffer, { limitInputPixels: SHARP_LIMIT_INPUT_PIXELS })
      .resize(320, 320, { fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 75 })
      .toBuffer();
  } catch {
    return null;
  }
}

/**
 * Miniatura real (1a pàgina del PDF / imatge) via `getOrCreateThumbnail` de
 * lib/drive-preview (la mateixa que serveix /api/drive/thumb, amb la mateixa
 * clau de cache: així també se'n pre-escalfa la cache en disc).
 * Retorna null si no es pot generar.
 */
async function generateRealThumbnail(
  nodeId: string,
  rutaFisica: string,
  mime: string,
  encryption: { encryptedFileKey: string | null; encryptionIV: string | null; encryptionAuthTag: string | null },
  label: string
): Promise<Buffer | null> {
  try {
    // Import dinàmic: evita la dependència circular (drive-preview-content → drive-ia)
    const { getOrCreateThumbnail } = await import("./drive-preview");
    const thumb = await getOrCreateThumbnail({
      absPath: resolvePhysicalPath(rutaFisica),
      mime,
      cacheKey: `node:${nodeId}`,
      width: 320,
      encryption,
      label,
    });
    return thumb?.buffer ?? null;
  } catch (err) {
    logger.warn({ err, nodeId }, "[drive-ia] No s'ha pogut generar la miniatura real");
    return null;
  }
}

/** Placeholder (icona PDF) si la rasterització de la 1a pàgina falla. */
async function generatePdfThumbnail(nom: string): Promise<Buffer> {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const sharp = require("sharp") as (buf: Buffer) => {
    resize: (w: number, h: number, opts?: object) => { jpeg: (opts: object) => { toBuffer: () => Promise<Buffer> } };
  };
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="320" viewBox="0 0 320 320">
    <rect width="320" height="320" fill="#ef4444" rx="16"/>
    <rect x="80" y="60" width="160" height="200" fill="white" rx="8"/>
    <rect x="100" y="90" width="120" height="8" fill="#fee2e2" rx="4"/>
    <rect x="100" y="110" width="100" height="8" fill="#fee2e2" rx="4"/>
    <rect x="100" y="130" width="110" height="8" fill="#fee2e2" rx="4"/>
    <rect x="100" y="150" width="90" height="8" fill="#fee2e2" rx="4"/>
    <rect x="100" y="170" width="120" height="8" fill="#fee2e2" rx="4"/>
    <rect x="100" y="190" width="80" height="8" fill="#fee2e2" rx="4"/>
    <text x="160" y="230" text-anchor="middle" font-family="system-ui" font-size="18" font-weight="bold" fill="#ef4444">PDF</text>
  </svg>`;
  // nom is used as a parameter to allow future customisation (e.g. showing initials)
  void nom;
  return sharp(Buffer.from(svg))
    .resize(320, 320)
    .jpeg({ quality: 80 })
    .toBuffer();
}

// ─── Processament complet d'un node ──────────────────────────────────────────

/**
 * Llista de tipus MIME suportats per a extracció de text.
 * Per a d'altres tipus, el fitxer es marcarà com a PROCESSAT però sense text.
 */
function isTextExtractableMime(mime: string, ext: string): boolean {
  if (!mime && !ext) return false;
  const m = mime.toLowerCase();
  const e = ext.toLowerCase();
  return (
    m === "application/pdf" ||
    m === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
    m === "application/msword" ||
    m === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" ||
    m === "application/vnd.ms-excel" ||
    m === "application/vnd.oasis.opendocument.text" ||
    m === "application/x-vnd.oasis.opendocument.text" ||
    m.startsWith("text/") ||
    ["pdf", "docx", "doc", "xlsx", "xls", "odt", "csv", "md", "txt"].includes(e)
  );
}

/**
 * Processa un fitxer Drive de manera asíncrona (fire-and-forget).
 * Actualitza el node a la BD amb el text extret, resum, embedding i thumbnail.
 *
 * Estats finals:
 *  - PROCESSAT: es va obtenir text/descripció útil (o el tipus no és extractable però el thumbnail sí)
 *  - ERROR: no es va poder extreure cap dada útil (extracció fallida, fitxer corrupte, IA no disponible)
 */
export function processNodeAsync(nodeId: string): Promise<void> {
  // Serialitzat: com a molt MAX_CONCURRENT_PROCESSING nodes alhora en aquest procés
  return processingLimit(() => processNodeUnlimited(nodeId));
}

async function processNodeUnlimited(nodeId: string): Promise<void> {
  let modelUsed = OLLAMA_TEXT_MODEL;
  try {
    // 0. Etiqueta de confidencialitat (lib/drive-classificacio): SECRET → sense text; CONFIDENCIAL → sense IA externa
    const politica = await iaPolicyForNode(nodeId);
    if (!politica.allowText) return void (await clearTextForNodes([nodeId]));

    // 1. Marcar com PROCESSANT
    await prisma.driveNode.update({
      where: { id: nodeId },
      data: { processatIA: "PROCESSANT" as DriveProcessingEstat },
    });

    const node = await prisma.driveNode.findUnique({
      where: { id: nodeId },
      select: {
        id: true, rutaFisica: true, mimetype: true, nom: true, thumbPath: true,
        encryptedFileKey: true, encryptionIV: true, encryptionAuthTag: true,
      },
    });

    if (!node?.rutaFisica) {
      logger.warn({ nodeId }, "[drive-ia] Node sense rutaFisica — marcant ERROR");
      await prisma.driveNode.update({
        where: { id: nodeId },
        data: { processatIA: "ERROR" as DriveProcessingEstat },
      });
      return;
    }

    const mimeType = node.mimetype;
    const mime = mimeType?.toLowerCase() ?? "";
    const ext = node.nom?.toLowerCase().split(".").pop() ?? "";
    // Fitxers xifrats: el contingut al disc no és llegible sense desxifrar
    const encrypted = !!node.encryptedFileKey && !encryptionAvailable();
    const isImage = !encrypted && mime.startsWith("image/");
    const isExtractable = !encrypted && isTextExtractableMime(mime, ext);
    modelUsed = isImage ? OLLAMA_VISION_MODEL : OLLAMA_TEXT_MODEL;

    // Mida real al disc ABANS de llegir-lo (no carregar fitxers de GB en memòria)
    let fileSize: number;
    try {
      fileSize = (await fs.stat(resolvePhysicalPath(node.rutaFisica))).size;
    } catch (err) {
      logger.error({ err, nodeId, ruta: node.rutaFisica }, "[drive-ia] No s'ha pogut llegir el fitxer");
      await prisma.driveNode.update({
        where: { id: nodeId },
        data: { processatIA: "ERROR" as DriveProcessingEstat },
      });
      return;
    }
    const tooLarge = fileSize > MAX_IA_FILE_BYTES;
    if (tooLarge && (isImage || isExtractable)) {
      logger.warn({ nodeId, nom: node.nom, fileSize }, "[drive-ia] Fitxer massa gran — s'omet l'extracció");
    }

    // Només es llegeix el fitxer si realment se n'ha d'extreure alguna cosa
    let buffer: Buffer | null = null;
    if ((isImage || isExtractable) && !tooLarge) {
      try {
        buffer = await readPlainFile(node.rutaFisica, node, node.nom);
      } catch (err) {
        logger.error({ err, nodeId, ruta: node.rutaFisica }, "[drive-ia] No s'ha pogut llegir el fitxer");
        await prisma.driveNode.update({
          where: { id: nodeId },
          data: { processatIA: "ERROR" as DriveProcessingEstat },
        });
        return;
      }
    }

    // 2. Extreure text (documents de text) o descriure imatge (vision)
    let textExtret: string | null = null;
    let resumIA: string | null = null;
    let paraulesClauIA: string[] = [];
    // Flags per determinar si el processament va tenir èxit
    let extractionOk = false;
    let visionOk = false;

    if (isImage && buffer) {
      // ── Imatges: descripció directa via Ollama Vision ──────────────────────
      const visionResult = await describeImageWithOllama(buffer);
      if (visionResult && visionResult.resum && visionResult.resum.trim().length > 0) {
        resumIA = visionResult.resum;
        paraulesClauIA = visionResult.paraulesClau;
        textExtret = visionResult.resum; // usem la descripció com a text indexable
        visionOk = true;
      } else {
        logger.warn({ nodeId, nom: node.nom }, "[drive-ia] Ollama vision no disponible o resposta buida");
      }
    } else if (isExtractable && buffer) {
      // ── Documents: extracció de text ────────────────────────────────────────
      textExtret = await extractText(mimeType, buffer, node.nom);

      // 2b. OCR per a PDFs escanejats (text buit o molt curt)
      if (mime === "application/pdf" && (!textExtret || textExtret.trim().length < 100)) {
        try {
          const ocrText = await ocrPdfWithVision(buffer, node.nom);
          if (ocrText) textExtret = ocrText;
        } catch (ocrErr) {
          logger.error({ ocrErr, nodeId }, "[drive-ia] OCR error");
        }
      }

      if (textExtret && textExtret.length > MAX_TEXT_EXTRET_CHARS) {
        textExtret = textExtret.slice(0, MAX_TEXT_EXTRET_CHARS);
      }
      if (textExtret && textExtret.trim().length > 0) {
        extractionOk = true;
      } else {
        logger.warn({ nodeId, nom: node.nom, mime }, "[drive-ia] Extracció de text va retornar buit");
      }

      // 3. Resum + paraules clau via Ollama (amb suport de documents llargs)
      if (textExtret && textExtret.trim().length > 50) {
        const result = await summarizeWithOllama(textExtret);
        if (result) {
          resumIA = result.resum;
          paraulesClauIA = result.paraulesClau;
        } else {
          // Fallback a Anthropic si Ollama falla i tenim API key
          if (process.env.ANTHROPIC_API_KEY && politica.allowExternal) {
            const fallback = await summarizeWithAnthropic(textExtret);
            if (fallback) {
              resumIA = fallback.resum;
              paraulesClauIA = fallback.paraulesClau;
              modelUsed = process.env.ANTHROPIC_MODEL ?? "claude-sonnet-4-6";
            }
          }
        }
      }
    } else if (!tooLarge) {
      logger.info(
        { nodeId, nom: node.nom, mime },
        "[drive-ia] Tipus de fitxer no extractable — només thumbnail"
      );
    }

    // 4. Embedding
    let embedding: number[] | null = null;
    let embeddingOk = false;
    const embedText = [node.nom, resumIA, textExtret].filter(Boolean).join("\n").slice(0, 8000);
    if (embedText.trim().length > 10 && politica.allowEmbeddings) {
      try {
        embedding = await generateEmbedding(embedText);
        if (embedding && embedding.length > 0) embeddingOk = true;
      } catch (err) {
        logger.error({ err, nodeId }, "[drive-ia] Error generant embedding");
      }
    }

    // 5. Thumbnail (dins `.thumbs/`; es conserva l'existent si no se'n genera cap de nou).
    //    /api/drive/thumb genera la miniatura real al vol; aquí se'n desa una còpia
    //    perquè `thumbPath` indiqui a la UI que n'hi ha (i com a fallback de la ruta).
    //    Les miniatures antigues fora de `.thumbs/` (arrel) es regeneren i s'esborren.
    let thumbPath: string | null = node.thumbPath;
    let thumbOk = false;
    const legacyThumb = isLegacyThumbPath(node.thumbPath);
    // Fitxers xifrats: cap miniatura en clar al disc
    if (isImage && buffer && !node.encryptedFileKey) {
      const thumbBuffer =
        (await generateRealThumbnail(node.id, node.rutaFisica, mime, node, node.nom)) ??
        (await generateImageThumbnail(buffer));
      if (thumbBuffer) {
        const relPath = newThumbPath();
        await writeFile(relPath, thumbBuffer);
        thumbPath = relPath;
        thumbOk = true;
      }
    } else if (mime === "application/pdf" && !node.encryptedFileKey && (!node.thumbPath || legacyThumb)) {
      try {
        // 1a pàgina real; placeholder només si la rasterització falla
        const thumbBuffer =
          (await generateRealThumbnail(node.id, node.rutaFisica, mime, node, node.nom)) ??
          (await generatePdfThumbnail(node.nom));
        const thumbRelPath = newThumbPath();
        await writeFile(thumbRelPath, thumbBuffer);
        thumbPath = thumbRelPath;
        thumbOk = true;
      } catch (err) {
        logger.error({ err, nodeId }, "[drive-ia] Error generant thumbnail PDF");
      }
    } else if (node.thumbPath) {
      thumbOk = true;
    }

    // 6. Decidir estat final
    //    PROCESSAT si es va obtenir com a mínim UN tipus de dada útil:
    //      - text extret amb èxit (documents)
    //      - descripció via vision (imatges)
    //      - thumbnail (fallback per tipus no extractables com imatges, vídeos, etc.)
    //    ERROR en cas contrari.
    let estatFinal: DriveProcessingEstat;
    if (tooLarge && (isImage || isExtractable)) {
      // No és un error: simplement no es processa el contingut de fitxers enormes
      estatFinal = "PROCESSAT" as DriveProcessingEstat;
    } else if (isImage) {
      // Imatges: èxit si vision OR thumbnail
      estatFinal = (visionOk || thumbOk)
        ? ("PROCESSAT" as DriveProcessingEstat)
        : ("ERROR" as DriveProcessingEstat);
    } else if (isExtractable) {
      // Documents: èxit només si s'ha extret text
      estatFinal = extractionOk
        ? ("PROCESSAT" as DriveProcessingEstat)
        : ("ERROR" as DriveProcessingEstat);
    } else {
      // Tipus no extractable: èxit si almenys s'ha creat thumbnail; altrament PROCESSAT tot i que buit
      // (no té sentit marcar-ho com ERROR perquè no hi havia res a processar)
      estatFinal = "PROCESSAT" as DriveProcessingEstat;
    }

    logger.info(
      {
        nodeId,
        nom: node.nom,
        estat: estatFinal,
        extractionOk,
        visionOk,
        embeddingOk,
        thumbOk,
        textLen: textExtret?.length ?? 0,
      },
      "[drive-ia] Processament completat"
    );

    // 7. Actualitzar node
    await prisma.driveNode.update({
      where: { id: nodeId },
      data: {
        textExtret,
        resumIA,
        paraulesClauIA,
        embedding: embedding ? (embedding as unknown as import("@prisma/client").Prisma.InputJsonValue) : undefined,
        thumbPath,
        processatIA: estatFinal,
        processatIAAt: new Date(),
        modelIA: modelUsed,
      },
    });

    // Miniatura antiga substituïda → esborrar-la del disc
    if (node.thumbPath && thumbPath !== node.thumbPath) {
      await deleteFile(node.thumbPath).catch(() => null);
    }

    // 8. Indexar el text extret / resum a Meilisearch
    await indexDriveNode(nodeId);

    // 9. Fragments + embeddings per a preguntes sobre carpetes (substitueix els anteriors;
    //    sense text, els esborra). Els errors no canvien l'estat del node.
    await indexNodeChunksSafe(nodeId, node.nom, politica.allowEmbeddings ? textExtret : null);
    await import("./drive-dades-personals").then((m) => m.desarDadesPersonalsNode(nodeId, textExtret)).catch(() => null); // RGPD

    // 10. Suggeriments IA: etiquetes (ara) i carpeta destí (en segon pla)
    if (estatFinal === "PROCESSAT" && (politica.allowExternal || !process.env.ANTHROPIC_API_KEY)) await generarSuggerimentsIA(nodeId);

    // 11. Fitxa IA (entitats ↔ Clio) i vigilàncies (lib/drive-fitxa.ts)
    if (estatFinal === "PROCESSAT") {
      await postProcessDriveIA(nodeId, {
        nom: node.nom, text: politica.allowText ? textExtret : null, resum: resumIA, embedding,
        allowExternal: politica.allowExternal,
      });
    }
  } catch (err) {
    logger.error({ err, nodeId }, "[drive-ia] Error fatal processant node");
    await prisma.driveNode.update({
      where: { id: nodeId },
      data: { processatIA: "ERROR" as DriveProcessingEstat },
    }).catch(() => null);
  }
}
