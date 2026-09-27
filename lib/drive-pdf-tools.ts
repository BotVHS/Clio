/**
 * Eines PDF del Drive (lògica pura sobre buffers, sense BD ni permisos):
 *   - mergePdfs: fusiona PDFs (i imatges, convertides a pàgina A4) en l'ordre donat
 *   - splitPdf: un PDF per cada grup de pàgines ("1-3,5" → [1,2,3] i [5])
 *   - extractPages: un sol PDF amb les pàgines indicades
 *   - rotatePdf: gira pàgines (totes o les indicades) 90/180/270 graus
 *   - imagesToPdf: imatges → PDF A4 (sharp: orientació EXIF, 150 ppp, JPEG q80)
 *   - compressPdf: rasteritza (pdf-to-img) i recomprimeix en JPEG → AMB PÈRDUA
 *     (el text deixa de ser seleccionable; la IA/OCR el tornarà a extreure)
 *
 * Els límits (mida total, pàgines) s'apliquen aquí perquè valguin tant per a
 * les rutes com per als treballs en cua. Els errors esperables són PdfToolError
 * (missatge per a l'usuari + codi HTTP).
 */

import { PDFDocument, degrees } from "pdf-lib";

// ─── Límits ──────────────────────────────────────────────────────────────────

/** Mida màxima total dels fitxers d'entrada d'una operació */
export const PDF_TOOLS_MAX_TOTAL_BYTES = 300 * 1024 * 1024;
/** Pàgines màximes d'un PDF d'entrada o de sortida */
export const PDF_TOOLS_MAX_PAGES = 500;
/** Fitxers màxims en una fusió / conversió d'imatges */
export const PDF_TOOLS_MAX_INPUTS = 100;
/** Fitxers de sortida màxims en una divisió */
export const PDF_TOOLS_MAX_SPLIT_OUTPUTS = 100;
/** Pàgines màximes a rasteritzar en una compressió (és car) */
export const PDF_COMPRESS_MAX_PAGES = 300;

/** A4 en punts PDF (1 pt = 1/72") */
export const A4_PT = { width: 595.28, height: 841.89 } as const;
/** A4 a 150 ppp en píxels */
export const A4_150DPI_PX = { width: 1240, height: 1754 } as const;

export class PdfToolError extends Error {
  constructor(message: string, public status = 400, public code = "PDF_TOOL_ERROR") {
    super(message);
    this.name = "PdfToolError";
  }
}

// ─── Rangs de pàgines ────────────────────────────────────────────────────────

/**
 * Interpreta rangs de pàgines (1-indexats) tipus "1-3,5,8-" en grups.
 *   "1-3,5"  → [[1,2,3],[5]]
 *   "7-"     → de la 7 fins al final
 *   "5-3"    → [5,4,3] (ordre invers)
 *   "tot"/"" → null (el cridant decideix: totes les pàgines)
 * Llença PdfToolError si el format és invàlid o surt de 1..pageCount.
 */
export function parsePageRanges(input: string, pageCount: number): number[][] | null {
  const raw = (input ?? "").trim();
  if (!raw || /^(tot|totes|all|\*)$/i.test(raw)) return null;
  if (raw.length > 2000) throw new PdfToolError("Rangs de pàgines massa llargs");
  const groups: number[][] = [];
  for (const partRaw of raw.split(/[,;]/)) {
    const part = partRaw.replace(/\s+/g, "");
    if (!part) continue;
    const m = /^(\d+)?(?:(-)(\d+)?)?$/.exec(part);
    if (!m || (!m[1] && !m[3])) throw new PdfToolError(`Rang de pàgines invàlid: "${partRaw.trim()}"`);
    const from = m[1] ? parseInt(m[1], 10) : 1;
    const to = m[2] ? (m[3] ? parseInt(m[3], 10) : pageCount) : from;
    for (const n of [from, to]) {
      if (n < 1 || n > pageCount) {
        throw new PdfToolError(`La pàgina ${n} no existeix (el document en té ${pageCount})`);
      }
    }
    const group: number[] = [];
    const step = to >= from ? 1 : -1;
    for (let p = from; step > 0 ? p <= to : p >= to; p += step) group.push(p);
    groups.push(group);
  }
  if (!groups.length) return null;
  const total = groups.reduce((a, g) => a + g.length, 0);
  if (total > PDF_TOOLS_MAX_PAGES * 4) throw new PdfToolError("Massa pàgines seleccionades");
  return groups;
}

/** Aplana els grups en una llista de pàgines (conserva l'ordre i les repeticions) */
export function flattenRanges(groups: number[][]): number[] {
  return groups.flat();
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

export function isPdfBuffer(buf: Uint8Array): boolean {
  // Capçalera "%PDF-" als primers 1024 bytes (alguns generadors hi posen brossa abans)
  const head = Buffer.from(buf.subarray(0, 1024)).toString("latin1");
  return head.includes("%PDF-");
}

/** Carrega un PDF amb errors entenedors (protegit amb contrasenya, malmès…) */
export async function loadPdf(bytes: Uint8Array, label = "document"): Promise<PDFDocument> {
  if (!isPdfBuffer(bytes)) throw new PdfToolError(`"${label}" no és un PDF vàlid`, 422, "NOT_A_PDF");
  let doc: PDFDocument;
  try {
    doc = await PDFDocument.load(bytes, { updateMetadata: false });
  } catch (err) {
    const name = (err as Error)?.name ?? "";
    const msg = (err as Error)?.message ?? "";
    if (name === "EncryptedPDFError" || /encrypted/i.test(msg)) {
      throw new PdfToolError(`"${label}" està protegit amb contrasenya`, 422, "PDF_ENCRYPTED");
    }
    throw new PdfToolError(`No s'ha pogut llegir "${label}" (PDF malmès?)`, 422, "PDF_INVALID");
  }
  if (doc.getPageCount() > PDF_TOOLS_MAX_PAGES) {
    throw new PdfToolError(`"${label}" té massa pàgines (màxim ${PDF_TOOLS_MAX_PAGES})`, 413, "TOO_MANY_PAGES");
  }
  return doc;
}

async function newDoc(title?: string): Promise<PDFDocument> {
  const doc = await PDFDocument.create();
  doc.setProducer("Clio");
  doc.setCreator("Clio – eines PDF");
  if (title) doc.setTitle(title);
  return doc;
}

function save(doc: PDFDocument): Promise<Uint8Array> {
  return doc.save({ useObjectStreams: true });
}

function checkTotalBytes(sizes: number[]) {
  const total = sizes.reduce((a, b) => a + b, 0);
  if (total > PDF_TOOLS_MAX_TOTAL_BYTES) {
    throw new PdfToolError(
      `Els fitxers sumen massa (màxim ${Math.round(PDF_TOOLS_MAX_TOTAL_BYTES / 1024 / 1024)} MB)`,
      413,
      "TOO_LARGE"
    );
  }
}

// ─── Imatges ─────────────────────────────────────────────────────────────────

export interface ImageNormalizeOptions {
  /** Escala de grisos (document escanejat) */
  greyscale?: boolean;
  /** Estira l'histograma (millora contrast de fotos de paper) */
  normalize?: boolean;
  /** Gir addicional en graus (múltiple de 90), després de l'EXIF */
  rotate?: number;
  /** Qualitat JPEG (per defecte 80) */
  quality?: number;
}

type SharpFn = typeof import("sharp");
function loadSharp(): SharpFn {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const mod = require("sharp") as SharpFn & { default?: SharpFn };
  return (mod.default ?? mod) as SharpFn;
}

/**
 * Normalitza una imatge per posar-la en un PDF: orientació EXIF, gir opcional,
 * fons blanc, redimensió dins A4 a 150 ppp (sense ampliar), JPEG q80.
 */
export async function normalizeImageForPdf(
  input: Buffer,
  opts: ImageNormalizeOptions = {}
): Promise<{ jpeg: Buffer; width: number; height: number }> {
  const sharp = loadSharp();
  const rot = (((Math.round((opts.rotate ?? 0) / 90) * 90) % 360) + 360) % 360;
  let img = sharp(input, { limitInputPixels: 100_000_000, failOn: "none", animated: false }).rotate();
  // Segon pas per al gir manual (sharp només admet un rotate() per pipeline)
  if (rot) {
    const oriented = await img.toBuffer();
    img = sharp(oriented, { limitInputPixels: 100_000_000 }).rotate(rot);
  }
  // Orientació de pàgina segons la imatge: apaïsada → A4 apaïsat
  const probe = await img.clone().toBuffer({ resolveWithObject: true });
  const landscape = probe.info.width > probe.info.height;
  const box = landscape
    ? { width: A4_150DPI_PX.height, height: A4_150DPI_PX.width }
    : { width: A4_150DPI_PX.width, height: A4_150DPI_PX.height };
  let pipeline = sharp(probe.data, { limitInputPixels: 100_000_000 })
    .flatten({ background: "#ffffff" })
    .resize(box.width, box.height, { fit: "inside", withoutEnlargement: true });
  if (opts.greyscale) pipeline = pipeline.greyscale();
  if (opts.normalize) pipeline = pipeline.normalize();
  const out = await pipeline
    .jpeg({ quality: opts.quality ?? 80, mozjpeg: true })
    .toBuffer({ resolveWithObject: true });
  return { jpeg: out.data, width: out.info.width, height: out.info.height };
}

/** Afegeix una pàgina A4 (vertical o apaïsada segons la imatge) amb la imatge centrada */
async function addImagePage(doc: PDFDocument, jpeg: Buffer, w: number, h: number) {
  const landscape = w > h;
  const pw = landscape ? A4_PT.height : A4_PT.width;
  const ph = landscape ? A4_PT.width : A4_PT.height;
  const img = await doc.embedJpg(jpeg);
  const scale = Math.min(pw / w, ph / h);
  const dw = w * scale;
  const dh = h * scale;
  const page = doc.addPage([pw, ph]);
  page.drawImage(img, { x: (pw - dw) / 2, y: (ph - dh) / 2, width: dw, height: dh });
}

/**
 * Converteix imatges (en l'ordre donat) en un PDF A4, una imatge per pàgina.
 */
export async function imagesToPdf(
  images: Buffer[],
  opts: ImageNormalizeOptions & { title?: string; perImage?: (ImageNormalizeOptions | undefined)[] } = {}
): Promise<Uint8Array> {
  if (!images.length) throw new PdfToolError("Cap imatge");
  if (images.length > PDF_TOOLS_MAX_INPUTS) throw new PdfToolError(`Màxim ${PDF_TOOLS_MAX_INPUTS} imatges`, 413, "TOO_MANY_INPUTS");
  checkTotalBytes(images.map((b) => b.length));
  const doc = await newDoc(opts.title);
  for (let i = 0; i < images.length; i++) {
    const per = opts.perImage?.[i];
    let norm;
    try {
      norm = await normalizeImageForPdf(images[i], { ...opts, ...per });
    } catch {
      throw new PdfToolError(`La imatge ${i + 1} no es pot llegir`, 422, "IMAGE_INVALID");
    }
    await addImagePage(doc, norm.jpeg, norm.width, norm.height);
  }
  return save(doc);
}

// ─── Operacions PDF ──────────────────────────────────────────────────────────

export interface MergeInput {
  kind: "pdf" | "image";
  bytes: Buffer;
  label?: string;
}

/** Fusiona PDFs (i imatges) en l'ordre donat */
export async function mergePdfs(inputs: MergeInput[], opts: { title?: string } = {}): Promise<Uint8Array> {
  if (inputs.length < 1) throw new PdfToolError("Cal almenys un fitxer");
  if (inputs.length > PDF_TOOLS_MAX_INPUTS) throw new PdfToolError(`Màxim ${PDF_TOOLS_MAX_INPUTS} fitxers`, 413, "TOO_MANY_INPUTS");
  checkTotalBytes(inputs.map((i) => i.bytes.length));
  const out = await newDoc(opts.title);
  let pages = 0;
  for (let i = 0; i < inputs.length; i++) {
    const input = inputs[i];
    const label = input.label ?? `fitxer ${i + 1}`;
    if (input.kind === "image") {
      let norm;
      try {
        norm = await normalizeImageForPdf(input.bytes);
      } catch {
        throw new PdfToolError(`La imatge "${label}" no es pot llegir`, 422, "IMAGE_INVALID");
      }
      await addImagePage(out, norm.jpeg, norm.width, norm.height);
      pages++;
    } else {
      const src = await loadPdf(input.bytes, label);
      pages += src.getPageCount();
      if (pages > PDF_TOOLS_MAX_PAGES) {
        throw new PdfToolError(`El resultat tindria massa pàgines (màxim ${PDF_TOOLS_MAX_PAGES})`, 413, "TOO_MANY_PAGES");
      }
      const copied = await out.copyPages(src, src.getPageIndices());
      copied.forEach((p) => out.addPage(p));
    }
    if (pages > PDF_TOOLS_MAX_PAGES) {
      throw new PdfToolError(`El resultat tindria massa pàgines (màxim ${PDF_TOOLS_MAX_PAGES})`, 413, "TOO_MANY_PAGES");
    }
  }
  return save(out);
}

/** Copia les pàgines indicades (1-indexades, en aquest ordre) a un PDF nou */
async function copyToNew(src: PDFDocument, pages: number[], title?: string): Promise<Uint8Array> {
  const out = await newDoc(title);
  const copied = await out.copyPages(src, pages.map((p) => p - 1));
  copied.forEach((p) => out.addPage(p));
  return save(out);
}

/** Nombre de pàgines d'un PDF */
export async function countPdfPages(bytes: Uint8Array): Promise<number> {
  return (await loadPdf(bytes)).getPageCount();
}

/**
 * Divideix un PDF: un fitxer per grup de `ranges` ("1-3,5" → 2 fitxers).
 * Sense rangs (o "tot"): un fitxer per pàgina.
 */
export async function splitPdf(bytes: Uint8Array, ranges: string, label?: string): Promise<{ pages: number[]; bytes: Uint8Array }[]> {
  checkTotalBytes([bytes.length]);
  const src = await loadPdf(bytes, label);
  const n = src.getPageCount();
  const groups = parsePageRanges(ranges, n) ?? Array.from({ length: n }, (_, i) => [i + 1]);
  if (groups.length > PDF_TOOLS_MAX_SPLIT_OUTPUTS) {
    throw new PdfToolError(`Massa fitxers de sortida (màxim ${PDF_TOOLS_MAX_SPLIT_OUTPUTS})`, 413, "TOO_MANY_OUTPUTS");
  }
  const out: { pages: number[]; bytes: Uint8Array }[] = [];
  for (const g of groups) out.push({ pages: g, bytes: await copyToNew(src, g) });
  return out;
}

/** Extreu les pàgines indicades ("1-3,5") en un sol PDF */
export async function extractPages(bytes: Uint8Array, ranges: string, label?: string): Promise<{ pages: number[]; bytes: Uint8Array }> {
  checkTotalBytes([bytes.length]);
  const src = await loadPdf(bytes, label);
  const groups = parsePageRanges(ranges, src.getPageCount());
  if (!groups) throw new PdfToolError("Indica quines pàgines vols extreure");
  const pages = flattenRanges(groups);
  if (pages.length > PDF_TOOLS_MAX_PAGES) throw new PdfToolError("Massa pàgines", 413, "TOO_MANY_PAGES");
  return { pages, bytes: await copyToNew(src, pages) };
}

/**
 * Gira pàgines `angle` graus (90, 180, 270 o -90) sumant-lo al gir actual.
 * `ranges` buit → totes les pàgines.
 */
export async function rotatePdf(bytes: Uint8Array, angle: number, ranges = "", label?: string): Promise<Uint8Array> {
  checkTotalBytes([bytes.length]);
  const a = ((Math.round(angle / 90) * 90) % 360 + 360) % 360;
  if (!a || angle % 90 !== 0) throw new PdfToolError("L'angle ha de ser 90, 180 o 270");
  const doc = await loadPdf(bytes, label);
  const n = doc.getPageCount();
  const groups = parsePageRanges(ranges, n);
  const targets = groups ? new Set(flattenRanges(groups)) : null;
  doc.getPages().forEach((page, i) => {
    if (targets && !targets.has(i + 1)) return;
    const current = page.getRotation().angle ?? 0;
    page.setRotation(degrees((((current + a) % 360) + 360) % 360));
  });
  return save(doc);
}

// ─── Compressió (amb pèrdua) ─────────────────────────────────────────────────

function ensurePdfCanvasSupport() {
  // Vegeu lib/drive-ia.ts: pdfjs necessita process.getBuiltinModule (Node < 22.3)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  if (typeof (process as any).getBuiltinModule === "function") return;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { createRequire } = require("module") as typeof import("module");
  const req = createRequire(__filename);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (process as any).getBuiltinModule = (id: string) => req(id);
}

/**
 * pdf-parse i pdf-to-img porten versions diferents de pdfjs-dist, i el "fake
 * worker" de pdfjs es comparteix via `globalThis.pdfjsWorker`: si pdf-parse l'ha
 * carregat abans, pdf-to-img falla amb "The API version X does not match the
 * Worker version Y". pdfjs només consulta el global el primer cop (després el
 * cacheja), així que l'amaguem durant la inicialització i el restaurem després.
 */
async function withIsolatedPdfjsWorker<T>(fn: () => Promise<T>): Promise<T> {
  const g = globalThis as { pdfjsWorker?: unknown };
  const had = Object.prototype.hasOwnProperty.call(g, "pdfjsWorker");
  const prev = g.pdfjsWorker;
  delete g.pdfjsWorker;
  try {
    return await fn();
  } finally {
    if (had) g.pdfjsWorker = prev;
    else delete g.pdfjsWorker;
  }
}

export type CompressLevel = "baixa" | "mitjana" | "alta";

/** Escala de renderitzat (1 = 72 ppp) i qualitat JPEG per nivell de compressió */
export const COMPRESS_PRESETS: Record<CompressLevel, { scale: number; quality: number }> = {
  baixa: { scale: 2, quality: 75 },     // ~144 ppp
  mitjana: { scale: 1.5, quality: 62 }, // ~108 ppp
  alta: { scale: 1.1, quality: 50 },    // ~80 ppp
};

/**
 * Compressió AMB PÈRDUA: cada pàgina es rasteritza i es torna a desar com a
 * JPEG. El text deixa de ser seleccionable (l'OCR de la IA el recupera per a la
 * cerca). Pensat per a PDFs escanejats o plens d'imatges.
 */
export async function compressPdf(
  bytes: Buffer,
  opts: { level?: CompressLevel; greyscale?: boolean; label?: string } = {}
): Promise<{ bytes: Uint8Array; pages: number }> {
  checkTotalBytes([bytes.length]);
  const src = await loadPdf(bytes, opts.label);
  const n = src.getPageCount();
  if (n > PDF_COMPRESS_MAX_PAGES) {
    throw new PdfToolError(`Massa pàgines per comprimir (màxim ${PDF_COMPRESS_MAX_PAGES})`, 413, "TOO_MANY_PAGES");
  }
  const preset = COMPRESS_PRESETS[opts.level ?? "mitjana"] ?? COMPRESS_PRESETS.mitjana;
  const sharp = loadSharp();
  ensurePdfCanvasSupport();
  const { pdf } = await import("pdf-to-img");
  const rendered = await withIsolatedPdfjsWorker(() => pdf(bytes, { scale: preset.scale }));
  const out = await newDoc();
  let pages = 0;
  try {
    for await (const png of rendered) {
      pages++;
      let pipe = sharp(png).flatten({ background: "#ffffff" });
      if (opts.greyscale) pipe = pipe.greyscale();
      const { data, info } = await pipe.jpeg({ quality: preset.quality, mozjpeg: true }).toBuffer({ resolveWithObject: true });
      const img = await out.embedJpg(data);
      // Mida original de la pàgina en punts (el render ja inclou la rotació)
      const pw = info.width / preset.scale;
      const ph = info.height / preset.scale;
      const page = out.addPage([pw, ph]);
      page.drawImage(img, { x: 0, y: 0, width: pw, height: ph });
    }
  } finally {
    await rendered.destroy().catch(() => null);
  }
  return { bytes: await save(out), pages };
}

// ─── Noms de sortida ─────────────────────────────────────────────────────────

/** Treu l'extensió i caràcters problemàtics d'un nom de fitxer */
export function baseName(nom: string): string {
  const b = nom.replace(/\.[^./\\]{1,8}$/, "").replace(/[/\\:*?"<>|\u0000-\u001f]/g, "_").trim();
  return (b || "document").slice(0, 180);
}

/** Nom final .pdf a partir d'un nom demanat per l'usuari (o un per defecte) */
export function outputPdfName(requested: string | null | undefined, fallback: string): string {
  const base = baseName((requested ?? "").trim() || fallback);
  return `${base}.pdf`;
}

/** Etiqueta curta d'un grup de pàgines: [1,2,3] → "p1-3", [5] → "p5", [1,3] → "p1,3" */
export function pagesLabel(pages: number[]): string {
  if (!pages.length) return "";
  const contiguous = pages.every((p, i) => i === 0 || p === pages[i - 1] + 1);
  if (pages.length === 1) return `p${pages[0]}`;
  if (contiguous) return `p${pages[0]}-${pages[pages.length - 1]}`;
  const s = pages.slice(0, 6).join(",");
  return `p${s}${pages.length > 6 ? "…" : ""}`;
}

// ─── Validació de peticions (pur; compartit per rutes i cua) ─────────────────

export type PdfOpName = "fusionar" | "dividir" | "rotar" | "imatges-a-pdf" | "comprimir";
export const PDF_OP_NAMES: readonly PdfOpName[] = ["fusionar", "dividir", "rotar", "imatges-a-pdf", "comprimir"];

interface PdfOpBase {
  /** Nom del fitxer resultant (sense extensió o amb .pdf); per defecte derivat de la font */
  nom?: string;
  /** Carpeta destí explícita; per defecte, la del primer fitxer d'origen */
  parentId?: string;
}
export type PdfOp =
  | (PdfOpBase & { op: "fusionar"; nodeIds: string[] })
  | (PdfOpBase & { op: "dividir"; nodeId: string; rangs: string; mode: "separar" | "extreure" })
  | (PdfOpBase & { op: "rotar"; nodeId: string; angle: 90 | 180 | 270; rangs: string })
  | (PdfOpBase & { op: "imatges-a-pdf"; nodeIds: string[]; greyscale: boolean })
  | (PdfOpBase & { op: "comprimir"; nodeId: string; nivell: CompressLevel; greyscale: boolean });

const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

function idOf(v: unknown, what = "nodeId"): string {
  if (typeof v !== "string" || !ID_RE.test(v)) throw new PdfToolError(`${what} invàlid`);
  return v;
}

/** Valida i normalitza el cos JSON d'una petició d'eina PDF */
export function parsePdfOpInput(op: PdfOpName, body: unknown): PdfOp {
  if (!body || typeof body !== "object") throw new PdfToolError("Cos de la petició invàlid");
  const b = body as Record<string, unknown>;
  const base: PdfOpBase = {};
  if (b.nom != null) {
    if (typeof b.nom !== "string" || b.nom.length > 200) throw new PdfToolError("Nom invàlid");
    if (b.nom.trim()) base.nom = b.nom.trim();
  }
  if (b.parentId != null && b.parentId !== "") base.parentId = idOf(b.parentId, "parentId");
  const rangs = typeof b.rangs === "string" ? b.rangs.slice(0, 2000) : "";
  const ids = () => {
    if (!Array.isArray(b.nodeIds)) throw new PdfToolError("Cal nodeIds (llista)");
    const list = b.nodeIds.map((v) => idOf(v));
    if (!list.length) throw new PdfToolError("Cal almenys un fitxer");
    if (list.length > PDF_TOOLS_MAX_INPUTS) throw new PdfToolError(`Màxim ${PDF_TOOLS_MAX_INPUTS} fitxers`, 413, "TOO_MANY_INPUTS");
    return list;
  };
  switch (op) {
    case "fusionar": {
      const nodeIds = ids();
      if (nodeIds.length < 2) throw new PdfToolError("Selecciona almenys dos fitxers per fusionar");
      return { ...base, op, nodeIds };
    }
    case "imatges-a-pdf":
      return { ...base, op, nodeIds: ids(), greyscale: b.greyscale === true };
    case "dividir": {
      const mode = b.mode === "extreure" ? "extreure" : "separar";
      if (mode === "extreure" && !rangs.trim()) throw new PdfToolError("Indica quines pàgines vols extreure");
      return { ...base, op, nodeId: idOf(b.nodeId), rangs, mode };
    }
    case "rotar": {
      const a = Number(b.angle);
      const angle = ((a % 360) + 360) % 360;
      if (!Number.isInteger(a) || (angle !== 90 && angle !== 180 && angle !== 270)) {
        throw new PdfToolError("L'angle ha de ser 90, 180 o 270");
      }
      return { ...base, op, nodeId: idOf(b.nodeId), angle: angle as 90 | 180 | 270, rangs };
    }
    case "comprimir": {
      const nivell = (["baixa", "mitjana", "alta"] as const).find((n) => n === b.nivell) ?? "mitjana";
      return { ...base, op, nodeId: idOf(b.nodeId), nivell, greyscale: b.greyscale === true };
    }
    default:
      throw new PdfToolError("Operació desconeguda", 404, "NOT_FOUND");
  }
}

/** Ids dels fitxers d'origen d'una operació (en ordre) */
export function pdfOpSourceIds(op: PdfOp): string[] {
  return "nodeIds" in op ? op.nodeIds : [op.nodeId];
}

const IMAGE_EXT_RE = /\.(jpe?g|png|webp|gif|tiff?|bmp|avif)$/i;

/** Classifica un fitxer com a PDF, imatge rasteritzable o altre */
export function classifySource(mimetype: string | null | undefined, nom: string): "pdf" | "image" | "other" {
  const m = (mimetype ?? "").toLowerCase();
  if (m === "application/pdf" || /\.pdf$/i.test(nom)) return "pdf";
  if (m === "image/svg+xml" || /\.svg$/i.test(nom)) return "other";
  if (m.startsWith("image/") || IMAGE_EXT_RE.test(nom)) return "image";
  return "other";
}
