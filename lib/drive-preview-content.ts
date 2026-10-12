/**
 * Construcció de la previsualització "estructurada" (JSON) d'un fitxer del Drive:
 * text/codi/CSV/markdown (truncat), DOCX/ODT → HTML, XLSX → files, PPTX → text
 * per diapositiva, ZIP → llistat d'entrades.
 *
 * Compartit per /api/drive/preview/[id], /api/drive/versions/[versionId]/preview
 * i /api/share/[id]/preview. NOMÉS servidor.
 */

import { stat } from "fs/promises";
import type JSZipType from "jszip";
import { docxToHtml, xlsxToJson } from "@/lib/drive-ia";
import { odtXmlToHtml } from "@/lib/drive-odt";
import { getPreviewCategory, resolveMimeType, getExtension, getOfficeFormat, type PreviewCategory } from "@/lib/drive-file-types";
import type { EditorDoc } from "@/lib/office/docx/types";
import type { WorkbookModel } from "@/lib/office/sheet/model";
import type { DeckModel } from "@/lib/office/slides/model";
import {
  TEXT_PREVIEW_LIMIT, TEXT_EDIT_LIMIT, OFFICE_PREVIEW_LIMIT, ZIP_PREVIEW_LIMIT,
  readHead, readFileContent, decodeText, looksBinary, isEncrypted, MAX_ENCRYPTED_IN_MEMORY,
  type EncryptionMeta,
} from "@/lib/drive-preview";

/** Límits de la previsualització de fulls de càlcul (el mode edició no en té) */
export const XLSX_PREVIEW_MAX_ROWS = 2000;
export const XLSX_PREVIEW_MAX_COLS = 100;
export const ZIP_PREVIEW_MAX_ENTRIES = 5000;
export const PPTX_PREVIEW_MAX_SLIDES = 300;

export type PreviewJson =
  | { type: "text"; content: string; truncated: boolean; size: number; encoding: string; category: PreviewCategory; bom?: boolean }
  /** DOCX/ODT. En mode edició inclou `doc` (pàgina, capçalera, peu…) per a l'editor */
  | { type: "html"; content: string; truncated?: boolean; doc?: EditorDoc }
  /** XLSX/XLS/ODS amb formats, fórmules, combinacions… (lib/office/sheet) */
  | { type: "workbook"; workbook: WorkbookModel; truncated: boolean; warnings: string[] }
  /** PPTX/ODP amb disseny visual (lib/office/slides) */
  | { type: "presentation"; deck: DeckModel; truncated: boolean; warnings: string[] }
  | { type: "xlsx"; sheets: { name: string; rows: string[][]; totalRows?: number; totalCols?: number }[]; truncated: boolean }
  | { type: "slides"; slides: { index: number; title: string; paragraphs: string[] }[]; truncated: boolean }
  | { type: "zip"; entries: { name: string; size: number; isDir: boolean; date: string | null }[]; truncated: boolean; total: number }
  | { type: "binary"; reason?: string; size?: number };

export class PreviewTooLargeError extends Error {}

// ─── Protecció contra "zip bombs" (DOCX/XLSX/PPTX/ODT són ZIPs) ─────────────

export const ZIP_MAX_UNCOMPRESSED = 200 * 1024 * 1024; // 200 MB descomprimits en total
export const ZIP_MAX_RATIO = 100;                       // compressió sospitosa (> 100x)
const ZIP_RATIO_MIN_TOTAL = 20 * 1024 * 1024;           // la ràtio només s'aplica a partir de 20 MB

export class ZipBombError extends Error {}

function isZipBuffer(buf: Buffer): boolean {
  return buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b && (buf[2] === 0x03 || buf[2] === 0x05 || buf[2] === 0x07);
}

/**
 * Llegeix el directori central del ZIP (JSZip no descomprimeix res a loadAsync) i rebutja
 * arxius que descomprimits superarien ZIP_MAX_UNCOMPRESSED o amb una ràtio > ZIP_MAX_RATIO,
 * ABANS que mammoth / xlsx / JSZip inflin el contingut en memòria.
 */
export async function inspectZipSafety(buffer: Buffer): Promise<JSZipType> {
  // Comprova les mides declarades I infla realment cada entrada amb pressupost
  // (les mides del directori central es poden falsejar)
  const { assertSafeZip, ZipBombError: GuardZipBombError } = await import("@/lib/zip-guard");
  try {
    const { zip } = await assertSafeZip(buffer, {
      maxTotalUncompressed: ZIP_MAX_UNCOMPRESSED,
      maxRatio: ZIP_MAX_RATIO,
      ratioMinBytes: ZIP_RATIO_MIN_TOTAL,
    });
    return zip as JSZipType;
  } catch (err) {
    if (err instanceof GuardZipBombError) {
      throw new ZipBombError("El document té una mida o compressió anòmala i no es previsualitza per seguretat");
    }
    throw err;
  }
}

export interface BuildPreviewOptions {
  absPath: string;
  nom: string;
  mime: string | null | undefined;
  encryption?: EncryptionMeta | null;
  /**
   * "preview" (per defecte): contingut limitat/truncat per no penjar el navegador.
   * "edit": contingut COMPLET per als editors (mai truncat: desar-lo perdria dades).
   *         Llança PreviewTooLargeError si és massa gran per editar-lo al navegador.
   */
  mode?: "preview" | "edit";
}

/**
 * Construeix la previsualització JSON d'un fitxer. Suposa que qui crida ja ha
 * comprovat permisos i que la categoria NO és un mitjà inline (imatge/PDF/vídeo/àudio),
 * tot i que en aquest cas retorna { type: "binary" } per seguretat.
 */
// ─── Concurrència de les conversions ofimàtiques ─────────────────────────────
// DOCX/ODT/XLSX/PPTX es converteixen en memòria al procés del servidor: es limita
// quantes se'n fan alhora perquè un fitxer maliciós (o molts de grans) no esgoti la
// memòria. Les peticions sobrants esperen torn; si l'espera és massa llarga → 503.

export class PreviewBusyError extends Error {}

const OFFICE_CONCURRENCY = Math.max(1, Number(process.env.DRIVE_OFFICE_CONCURRENCIA) || 3);
const OFFICE_QUEUE_MAX = 32;
const OFFICE_WAIT_MS = 30_000;
let officeActive = 0;
const officeQueue: Array<() => void> = [];

export async function withOfficeSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (officeActive >= OFFICE_CONCURRENCY) {
    if (officeQueue.length >= OFFICE_QUEUE_MAX) throw new PreviewBusyError("Servidor ocupat convertint documents");
    await new Promise<void>((resolve, reject) => {
      const go = () => { clearTimeout(timer); resolve(); };
      const timer = setTimeout(() => {
        const i = officeQueue.indexOf(go);
        if (i >= 0) officeQueue.splice(i, 1);
        reject(new PreviewBusyError("Servidor ocupat convertint documents"));
      }, OFFICE_WAIT_MS);
      officeQueue.push(go);
    });
  }
  officeActive++;
  try {
    return await fn();
  } finally {
    officeActive--;
    officeQueue.shift()?.();
  }
}

export async function buildPreviewJson(opts: BuildPreviewOptions): Promise<PreviewJson> {
  const cat = getPreviewCategory(resolveMimeType(opts.mime, opts.nom), opts.nom);
  if (cat === "docx" || cat === "xlsx" || cat === "pptx") return withOfficeSlot(() => buildPreviewJsonInner(opts));
  return buildPreviewJsonInner(opts);
}

async function buildPreviewJsonInner(opts: BuildPreviewOptions): Promise<PreviewJson> {
  const mode = opts.mode ?? "preview";
  const mime = resolveMimeType(opts.mime, opts.nom);
  const cat = getPreviewCategory(mime, opts.nom);
  const { size } = await stat(opts.absPath);
  const label = opts.nom;

  if (isEncrypted(opts.encryption) && size > MAX_ENCRYPTED_IN_MEMORY) {
    return { type: "binary", reason: "Fitxer xifrat massa gran per previsualitzar", size };
  }

  switch (cat) {
    case "docx": {
      if (size > OFFICE_PREVIEW_LIMIT) {
        if (mode === "edit") throw new PreviewTooLargeError("Document massa gran per editar-lo al navegador");
        return { type: "binary", reason: "Document massa gran per previsualitzar-lo", size };
      }
      const buffer = await readFileContent(opts.absPath, opts.encryption, label);
      const isOdt = mime.includes("opendocument") || getExtension(opts.nom) === "odt";
      let checkedZip: JSZipType;
      try {
        checkedZip = await inspectZipSafety(buffer);
      } catch (err) {
        if (err instanceof ZipBombError) {
          if (mode === "edit") throw new PreviewTooLargeError(err.message);
          return { type: "binary", reason: err.message, size };
        }
        return { type: "binary", reason: "No s'ha pogut llegir el document (pot estar malmès o protegit)", size };
      }
      // Conversor propi d'alta fidelitat (lib/office/docx); si falla, el conversor antic
      try {
        const office = await import("@/lib/office/docx");
        if (mode === "edit") {
          const doc = isOdt ? await office.odtToEditorDoc(buffer) : await office.docxToEditorDoc(buffer);
          return { type: "html", content: doc.html, doc };
        }
        return { type: "html", content: isOdt ? await office.odtToPreviewHtml(buffer) : await office.docxToPreviewHtml(buffer) };
      } catch (err) {
        console.warn("[drive-preview] Conversor ofimàtic de documents ha fallat, s'usa el bàsic:", (err as Error).message);
        // Fitxer anòmal (bomba ZIP) o massa complex (taules amb milions de cel·les…): ni
        // tan sols es prova el conversor bàsic, que patiria el mateix problema
        if (err instanceof ZipBombError || (err as Error)?.name === "DocumentTooComplexError") {
          const reason = err instanceof ZipBombError ? err.message : "El document és massa complex per previsualitzar-lo al navegador";
          if (mode === "edit") throw new PreviewTooLargeError(reason);
          return { type: "binary", reason, size };
        }
        // Editar amb el conversor bàsic perdria formats, capçaleres, taules…: no s'ofereix
        if (mode === "edit") {
          return { type: "binary", reason: "Aquest document no es pot editar al navegador sense perdre'n part del contingut. Descarrega'l per editar-lo amb Word o LibreOffice.", size };
        }
      }
      if (isOdt) {
        try {
          const zip = checkedZip;
          const contentXml = await zip.file("content.xml")?.async("string");
          if (!contentXml) throw new Error("ODT sense content.xml");
          const stylesXml = (await zip.file("styles.xml")?.async("string")) ?? "";
          return { type: "html", content: odtXmlToHtml(contentXml, stylesXml) };
        } catch {
          return { type: "binary", reason: "No s'ha pogut llegir el document ODT", size };
        }
      }
      try {
        return { type: "html", content: await docxToHtml(buffer) };
      } catch {
        return { type: "binary", reason: "No s'ha pogut convertir el document (pot estar malmès o protegit)", size };
      }
    }

    case "legacy-doc":
      return { type: "binary", reason: "El format .doc antic no es pot previsualitzar. Descarrega'l o desa'l com a .docx.", size };

    case "xlsx": {
      if (size > OFFICE_PREVIEW_LIMIT) {
        if (mode === "edit") throw new PreviewTooLargeError("Full de càlcul massa gran per editar-lo al navegador");
        return { type: "binary", reason: "Full de càlcul massa gran per previsualitzar-lo", size };
      }
      const buffer = await readFileContent(opts.absPath, opts.encryption, label);
      // XLSX/ODS són ZIP (l'XLS antic és CFB i no ho és)
      if (isZipBuffer(buffer)) {
        try {
          await inspectZipSafety(buffer);
        } catch (err) {
          if (err instanceof ZipBombError) {
            if (mode === "edit") throw new PreviewTooLargeError(err.message);
            return { type: "binary", reason: err.message, size };
          }
          return { type: "binary", reason: "No s'ha pogut llegir el full de càlcul", size };
        }
      }
      // Model complet (formats, fórmules, combinacions, amplades…) de lib/office/sheet
      const format = getOfficeFormat(mime, opts.nom);
      const ext = format === "xls" || format === "ods" ? format : "xlsx";
      try {
        const sheet = await import("@/lib/office/sheet/server");
        const r = await sheet.readWorkbook(buffer, ext, { mode, ...(mode === "preview" ? { maxRows: XLSX_PREVIEW_MAX_ROWS, maxCols: XLSX_PREVIEW_MAX_COLS } : {}) });
        return { type: "workbook", workbook: r.workbook, truncated: r.truncated, warnings: r.warnings };
      } catch (err) {
        console.warn("[drive-preview] Lector de fulls de càlcul ha fallat, s'usa el bàsic:", (err as Error).message);
      }
      try {
        if (mode === "edit") {
          // Format antic (valors crus): l'editor nou no el sap desar sense perdre formats
          return { type: "xlsx", ...xlsxToJson(buffer), truncated: false };
        }
        return xlsxPreview(buffer);
      } catch {
        return { type: "binary", reason: "No s'ha pogut llegir el full de càlcul (pot estar protegit amb contrasenya)", size };
      }
    }

    case "pptx": {
      if (size > OFFICE_PREVIEW_LIMIT * 2) {
        if (mode === "edit") throw new PreviewTooLargeError("Presentació massa gran per editar-la al navegador");
        return { type: "binary", reason: "Presentació massa gran per previsualitzar-la", size };
      }
      const buffer = await readFileContent(opts.absPath, opts.encryption, label);
      let zip: JSZipType;
      try {
        zip = await inspectZipSafety(buffer);
      } catch (err) {
        if (err instanceof ZipBombError) {
          if (mode === "edit") throw new PreviewTooLargeError(err.message);
          return { type: "binary", reason: err.message, size };
        }
        return { type: "binary", reason: "No s'ha pogut llegir la presentació", size };
      }
      // Disseny visual complet (lib/office/slides); si falla, la vista de text antiga
      try {
        const slides = await import("@/lib/office/slides/server");
        const ext = getOfficeFormat(mime, opts.nom) === "odp" ? "odp" : "pptx";
        const r = await slides.readPresentation(buffer, ext, { mode });
        return { type: "presentation", deck: r.deck, truncated: r.truncated, warnings: r.warnings };
      } catch (err) {
        console.warn("[drive-preview] Lector de presentacions ha fallat, s'usa el de text:", (err as Error).message);
        if (mode === "edit") return { type: "binary", reason: "No s'ha pogut llegir la presentació per editar-la", size };
      }
      try {
        return await pptxPreview(zip);
      } catch {
        return { type: "binary", reason: "No s'ha pogut llegir la presentació", size };
      }
    }

    case "zip": {
      if (size > ZIP_PREVIEW_LIMIT) return { type: "binary", reason: "Arxiu massa gran per llistar-ne el contingut", size };
      const buffer = await readFileContent(opts.absPath, opts.encryption, label);
      try {
        return await zipPreview(buffer);
      } catch {
        return { type: "binary", reason: "No s'ha pogut llegir l'arxiu ZIP", size };
      }
    }

    case "csv":
    case "markdown":
    case "code":
    case "text":
    case "unknown": {
      const limit = mode === "edit" ? TEXT_EDIT_LIMIT : TEXT_PREVIEW_LIMIT;
      const { buffer, totalSize } = await readHead(opts.absPath, limit + 1, opts.encryption, label);
      const truncated = totalSize > limit;
      const head = truncated ? buffer.subarray(0, limit) : buffer;
      if (cat === "unknown" && looksBinary(head)) {
        return { type: "binary", size: totalSize };
      }
      if (truncated && mode === "edit") {
        throw new PreviewTooLargeError(`Fitxer massa gran per editar-lo al navegador (màx. ${Math.round(TEXT_EDIT_LIMIT / 1048576)} MB)`);
      }
      const { text, encoding } = decodeText(head, truncated);
      return {
        type: "text",
        content: text,
        truncated,
        size: totalSize,
        encoding,
        category: cat === "unknown" ? "text" : cat,
        // L'editor ho retorna en desar perquè el fitxer conservi el BOM/encoding original
        // (Excel necessita el BOM UTF-8 per llegir bé els accents d'un CSV)
        ...(hasUtf8Bom(head) ? { bom: true } : {}),
      };
    }

    default:
      return { type: "binary", size };
  }
}

// ─── XLSX ────────────────────────────────────────────────────────────────────

interface XlsxLib {
  read: (data: Buffer, opts: Record<string, unknown>) => { SheetNames: string[]; Sheets: Record<string, Record<string, unknown>> };
  utils: {
    sheet_to_json: (sheet: unknown, opts: Record<string, unknown>) => unknown[][];
    decode_range: (r: string) => { s: { r: number; c: number }; e: { r: number; c: number } };
  };
}

function xlsxPreview(buffer: Buffer): PreviewJson {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const XLSX = require("xlsx") as XlsxLib;
  // sheetRows limita el parseig (memòria i CPU) a les primeres N files de cada full
  const wb = XLSX.read(buffer, { type: "buffer", sheetRows: XLSX_PREVIEW_MAX_ROWS + 1, cellDates: true, dense: false });
  // Per saber la mida real cal el rang original (!fullref quan s'usa sheetRows)
  let truncated = false;
  const sheets = wb.SheetNames.map((name) => {
    const ws = wb.Sheets[name] ?? {};
    const fullRef = (ws["!fullref"] as string | undefined) ?? (ws["!ref"] as string | undefined);
    let totalRows = 0;
    let totalCols = 0;
    if (fullRef) {
      try {
        const r = XLSX.utils.decode_range(fullRef);
        totalRows = r.e.r - r.s.r + 1;
        totalCols = r.e.c - r.s.c + 1;
      } catch { /* rang invàlid */ }
    }
    const raw = XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: "", blankrows: true }) as unknown[][];
    const rows = raw.slice(0, XLSX_PREVIEW_MAX_ROWS).map((r) =>
      (r ?? []).slice(0, XLSX_PREVIEW_MAX_COLS).map((c) => (c === null || c === undefined ? "" : String(c)))
    );
    // Treure files buides del final
    while (rows.length && rows[rows.length - 1].every((c) => c === "")) rows.pop();
    if (totalRows > XLSX_PREVIEW_MAX_ROWS || totalCols > XLSX_PREVIEW_MAX_COLS) truncated = true;
    return { name, rows, totalRows, totalCols };
  });
  return { type: "xlsx", sheets, truncated };
}

// ─── PPTX ────────────────────────────────────────────────────────────────────

function decodeXmlText(s: string): string {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => safeFromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => safeFromCodePoint(parseInt(d, 10)))
    .replace(/&amp;/g, "&");
}

function safeFromCodePoint(n: number): string {
  try { return String.fromCodePoint(n); } catch { return ""; }
}

async function pptxPreview(zip: JSZipType): Promise<PreviewJson> {
  const slideFiles = Object.keys(zip.files)
    .map((f) => ({ f, m: /^ppt\/slides\/slide(\d+)\.xml$/.exec(f) }))
    .filter((x): x is { f: string; m: RegExpExecArray } => !!x.m)
    .sort((a, b) => parseInt(a.m[1], 10) - parseInt(b.m[1], 10));

  const truncated = slideFiles.length > PPTX_PREVIEW_MAX_SLIDES;
  const slides: { index: number; title: string; paragraphs: string[] }[] = [];
  const toRead = slideFiles.slice(0, PPTX_PREVIEW_MAX_SLIDES);
  for (let i = 0; i < toRead.length; i++) {
    const { f } = toRead[i];
    const xml = (await zip.file(f)?.async("string")) ?? "";
    const paragraphs: string[] = [];
    let title = "";
    // Cada shape (<p:sp>) pot ser el títol (placeholder type="title"/"ctrTitle")
    for (const sp of xml.split(/<p:sp[\s>]/).slice(1)) {
      const isTitle = /<p:ph[^>]*type="(title|ctrTitle)"/.test(sp);
      const paras = sp.split(/<\/a:p>/).map((p) =>
        Array.from(p.matchAll(/<a:t>([^<]*)<\/a:t>/g)).map((m) => decodeXmlText(m[1])).join("")
      ).map((t) => t.trim()).filter(Boolean);
      if (isTitle && !title) title = paras.join(" ");
      else paragraphs.push(...paras);
    }
    slides.push({ index: i + 1, title, paragraphs });
  }
  return { type: "slides", slides, truncated };
}

// ─── ZIP ─────────────────────────────────────────────────────────────────────

async function zipPreview(buffer: Buffer): Promise<PreviewJson> {
  const JSZip = (await import("jszip")).default;
  const zip = await JSZip.loadAsync(buffer);
  const entries: { name: string; size: number; isDir: boolean; date: string | null }[] = [];
  let total = 0;
  zip.forEach((relativePath, entry) => {
    total++;
    if (entries.length >= ZIP_PREVIEW_MAX_ENTRIES) return;
    entries.push({
      name: relativePath,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      size: Number((entry as any)._data?.uncompressedSize ?? 0),
      isDir: entry.dir,
      date: entry.date instanceof Date && !isNaN(entry.date.getTime()) ? entry.date.toISOString() : null,
    });
  });
  entries.sort((a, b) => (a.isDir !== b.isDir ? (a.isDir ? -1 : 1) : a.name.localeCompare(b.name, "ca")));
  return { type: "zip", entries, truncated: total > entries.length, total };
}

// ─── Codificació en desar (editors de text/CSV) ─────────────────────────────

export const EDITABLE_TEXT_ENCODINGS = ["utf-8", "utf-16le", "utf-16be", "windows-1252", "latin1"] as const;
export type EditableTextEncoding = (typeof EDITABLE_TEXT_ENCODINGS)[number];

export function isEditableTextEncoding(v: unknown): v is EditableTextEncoding {
  return typeof v === "string" && (EDITABLE_TEXT_ENCODINGS as readonly string[]).includes(v);
}

export function hasUtf8Bom(buf: Uint8Array): boolean {
  return buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf;
}

const UTF8_BOM = Buffer.from([0xef, 0xbb, 0xbf]);

/** Caràcters de Windows-1252 al rang 0x80–0x9F (on difereix de Latin-1) */
const CP1252_EXTRA: Record<number, number> = {
  0x20ac: 0x80, 0x201a: 0x82, 0x0192: 0x83, 0x201e: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87,
  0x02c6: 0x88, 0x2030: 0x89, 0x0160: 0x8a, 0x2039: 0x8b, 0x0152: 0x8c, 0x017d: 0x8e, 0x2018: 0x91,
  0x2019: 0x92, 0x201c: 0x93, 0x201d: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97, 0x02dc: 0x98,
  0x2122: 0x99, 0x0161: 0x9a, 0x203a: 0x9b, 0x0153: 0x9c, 0x017e: 0x9e, 0x0178: 0x9f,
};

/** Codifica en Windows-1252; null si algun caràcter no s'hi pot representar */
function encodeCp1252(text: string): Buffer | null {
  const out = Buffer.allocUnsafe(text.length);
  let n = 0;
  for (const ch of text) {
    const cp = ch.codePointAt(0)!;
    if (cp < 0x80 || (cp >= 0xa0 && cp <= 0xff)) out[n++] = cp;
    else if (CP1252_EXTRA[cp] !== undefined) out[n++] = CP1252_EXTRA[cp];
    else return null;
  }
  return out.subarray(0, n);
}

/**
 * Converteix el text editat a bytes respectant la codificació original del fitxer
 * (vegeu `buildPreviewJson` → `encoding`/`bom`). Sense informació: UTF-8 sense BOM.
 * Si el text ja no cap a Windows-1252/Latin-1 (p.ex. s'hi ha afegit un emoji),
 * es desa en UTF-8 amb BOM perquè Excel i altres programes el llegeixin bé.
 */
export function encodeEditedText(content: string, encoding?: EditableTextEncoding | null, bom?: boolean): Buffer {
  switch (encoding) {
    case "utf-16le":
      return Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(content, "utf16le")]);
    case "utf-16be": {
      const le = Buffer.from(content, "utf16le");
      const be = Buffer.allocUnsafe(le.length);
      for (let i = 0; i + 1 < le.length; i += 2) { be[i] = le[i + 1]; be[i + 1] = le[i]; }
      return Buffer.concat([Buffer.from([0xfe, 0xff]), be]);
    }
    case "windows-1252":
    case "latin1": {
      const enc = encodeCp1252(content);
      if (enc) return enc;
      return Buffer.concat([UTF8_BOM, Buffer.from(content, "utf-8")]);
    }
    case "utf-8":
    default: {
      const body = Buffer.from(content, "utf-8");
      return bom ? Buffer.concat([UTF8_BOM, body]) : body;
    }
  }
}
