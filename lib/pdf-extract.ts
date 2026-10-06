/**
 * PDF text extraction utilities.
 * Uses pdf-parse v2 to extract text from specific pages of a remote PDF.
 *
 * We load pdf-parse via a dynamic import with webpackIgnore so webpack never
 * tries to bundle it (pdfjs-dist's ESM build crashes webpack at init time).
 * Node.js loads it natively at runtime instead.
 */

// Type-only import — erased at runtime, causes no webpack bundling
import type { PDFParse as PDFParseClass } from "pdf-parse";

/** Derive a stable local filename from a PDF URL (strips #fragment). */
function pdfFilename(url: string): string {
  const clean = url.split("#")[0];
  // Format actual del Parlament: /api/siapcerca/v1/document?id_document=<id>
  const apiId = clean.match(/[?&]id_document=(\d+)/)?.[1];
  if (apiId) return `siap-${apiId}.pdf`;
  // path loaded dynamically to avoid webpack bundling issues
  return clean.split("/").pop() ?? "document.pdf";
}

/** Return the local path where this PDF is (or will be) stored. */
export async function localPdfPath(url: string): Promise<string> {
  const { join } = await import(/* webpackIgnore: true */ "path");
  return join(process.cwd(), "storage", "pdfs", pdfFilename(url));
}

/**
 * pdfjs-dist v4 uses DOMMatrix (a browser geometry API) at module load time.
 * Node.js doesn't provide it, so we polyfill with an identity-matrix stub.
 * Text strings are extracted from font data, not from matrix math, so this
 * is safe for our text-extraction use case.
 */
function ensureDOMMatrix() {
  if (typeof globalThis.DOMMatrix !== "undefined") return;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (globalThis as any).DOMMatrix = class DOMMatrix {
    a = 1; b = 0; c = 0; d = 1; e = 0; f = 0;
    m11 = 1; m12 = 0; m13 = 0; m14 = 0;
    m21 = 0; m22 = 1; m23 = 0; m24 = 0;
    m31 = 0; m32 = 0; m33 = 1; m34 = 0;
    m41 = 0; m42 = 0; m43 = 0; m44 = 1;
    is2D = true; isIdentity = true;
    constructor(_?: string | number[]) {}
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    multiply(_: any) { return new (globalThis as any).DOMMatrix(); }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    translate(_x = 0, _y = 0, _z = 0) { return new (globalThis as any).DOMMatrix(); }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    scale(_x = 1, _y?: number, _z?: number) { return new (globalThis as any).DOMMatrix(); }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    rotate(_x = 0, _y?: number, _z?: number) { return new (globalThis as any).DOMMatrix(); }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    rotateAxisAngle(_x = 0, _y = 0, _z = 0, _a = 0) { return new (globalThis as any).DOMMatrix(); }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    skewX(_s = 0) { return new (globalThis as any).DOMMatrix(); }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    skewY(_s = 0) { return new (globalThis as any).DOMMatrix(); }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    inverse() { return new (globalThis as any).DOMMatrix(); }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    flipX() { return new (globalThis as any).DOMMatrix(); }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    flipY() { return new (globalThis as any).DOMMatrix(); }
    transformPoint() { return { x: 0, y: 0, z: 0, w: 1 }; }
    toFloat32Array() { return new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]); }
    toFloat64Array() { return new Float64Array([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]); }
    toString() { return "matrix(1, 0, 0, 1, 0, 0)"; }
  };
}

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

/** Lazily load PDFParse at runtime, bypassing webpack entirely. */
async function loadPDFParse(): Promise<typeof PDFParseClass> {
  // Must polyfill DOMMatrix BEFORE importing pdfjs-dist (used at module load time)
  ensureDOMMatrix();
  // webpackIgnore: true → webpack emits a native import() instead of bundling.
  // Node.js then resolves the ESM package directly without going through webpack.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const mod: any = await import(/* webpackIgnore: true */ "pdf-parse");
  return mod.PDFParse ?? mod.default?.PDFParse ?? mod.default;
}

/**
 * Download a PDF and return its buffer.
 * Saves to storage/pdfs/ and returns from disk on subsequent calls.
 */
export async function downloadPdf(url: string): Promise<Buffer> {
  const filePath = await localPdfPath(url);
  const { existsSync, readFileSync, mkdirSync, writeFileSync } = await import(/* webpackIgnore: true */ "fs");
  const { dirname } = await import(/* webpackIgnore: true */ "path");

  // Return from disk if already downloaded
  if (existsSync(filePath)) {
    return readFileSync(filePath);
  }

  const res = await fetch(url, {
    headers: {
      "User-Agent": USER_AGENT,
      Accept: "application/pdf,*/*",
      Referer: "https://www.parlament.cat",
    },
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) throw new Error(`PDF download failed: ${res.status} ${url}`);
  const buffer = Buffer.from(await res.arrayBuffer());

  // Persist to disk
  mkdirSync(dirname(filePath), { recursive: true });
  writeFileSync(filePath, buffer);

  return buffer;
}

/**
 * Convert "Cognoms, Nom" → "Nom Cognoms" (DSPC format).
 * e.g. "Orriols Serra, Sílvia" → "Sílvia Orriols Serra"
 */
export function normalitzaNom(intervinent: string): string {
  const parts = intervinent.split(",").map((s) => s.trim());
  if (parts.length === 2) return `${parts[1]} ${parts[0]}`;
  return intervinent;
}

/**
 * Given the full text of DSPC pages and the intervinent name (in "Last, First" format),
 * returns only the paragraphs spoken by that person.
 *
 * DSPC format: speaker names appear as short standalone lines followed by their speech.
 * This function splits on speaker "headings" and keeps only the target person's blocks.
 * Falls back to the full text if no matching block is found.
 */
export function filterIntervinentText(
  fullText: string,
  intervinent: string
): string {
  const nom = normalitzaNom(intervinent);

  // Escape regex special chars, allow flexible whitespace
  const escapedNom = nom
    .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    .replace(/\s+/g, "\\s+");
  const nameRegex = new RegExp(`^${escapedNom}$`, "i");

  // Heuristic: a "speaker heading" line is short, starts uppercase, no digits,
  // has 2+ words, and has no trailing punctuation typical of sentences.
  function looksLikeSpeaker(line: string): boolean {
    if (line.length > 65) return false;
    if (/\d/.test(line)) return false;
    if (/[,;.!?]$/.test(line)) return false;
    if (!/^[A-ZÁÀÉÈÍÏÓÒÚÜÇÑ·]/.test(line)) return false;
    if (line.split(/\s+/).length < 2) return false;
    return true;
  }

  // Split full text into lines, skip page headers (start with "DSPC") and separators
  const lines = fullText
    .split(/\n+/)
    .map((l) => l.trim())
    .filter((l) => l && l !== "---" && !/^DSPC/.test(l));

  const blocks: string[] = [];
  let capturing = false;
  let current: string[] = [];

  for (const line of lines) {
    if (nameRegex.test(line)) {
      if (capturing && current.length > 0) blocks.push(current.join(" "));
      capturing = true;
      current = [];
    } else if (looksLikeSpeaker(line)) {
      if (capturing && current.length > 0) blocks.push(current.join(" "));
      capturing = false;
      current = [];
    } else if (capturing) {
      current.push(line);
    }
  }
  if (capturing && current.length > 0) blocks.push(current.join(" "));

  return blocks.length > 0 ? blocks.join("\n\n").trim() : fullText.trim();
}

/**
 * Extract text from specific pages of a PDF buffer.
 * Pages are 1-indexed.
 */
export async function extractPdfPages(
  pdfBuffer: Buffer,
  startPage: number,
  endPage: number
): Promise<string> {
  const PDFParse = await loadPDFParse();

  const pageNumbers = Array.from(
    { length: endPage - startPage + 1 },
    (_, i) => startPage + i
  );

  const parser = new PDFParse({ data: new Uint8Array(pdfBuffer) });
  const result = await parser.getText({ partial: pageNumbers });

  return result.pages
    .map((p: { text: string }) => p.text.trim())
    .filter(Boolean)
    .join("\n\n---\n\n")
    .trim();
}

export interface PdfTextOptions {
  /** Parse only the first N pages (default: no limit — whole document). */
  maxPages?: number;
  /**
   * Abort extraction after this many ms (default: no timeout). Checked between
   * pages (cooperative); on timeout the promise rejects with `PdfTimeoutError`.
   */
  timeoutMs?: number;
}

export class PdfTimeoutError extends Error {
  constructor(ms: number) {
    super(`PDF text extraction timed out after ${ms} ms`);
    this.name = "PdfTimeoutError";
  }
}

/**
 * Extract all text from a PDF buffer already in memory (e.g. an uploaded file).
 * Unlike `extractPdfPages`, this doesn't target a page range — it reads the
 * whole document, which is what bulk-import flows (propostes, decrets...) need.
 *
 * `opts.maxPages` / `opts.timeoutMs` bound the work for untrusted uploads
 * (Drive). Without options the behaviour is unchanged (whole document, no timeout).
 */
export async function extractAllPdfText(
  buffer: Buffer,
  opts: PdfTextOptions = {}
): Promise<string> {
  const PDFParse = await loadPDFParse();
  const hardened = opts.maxPages !== undefined || opts.timeoutMs !== undefined;
  const parser = new PDFParse({
    data: new Uint8Array(buffer),
    // Untrusted input: never evaluate PDF-provided code as JS
    ...(hardened ? { isEvalSupported: false } : {}),
  });

  try {
    let pages: { text: string }[];
    if (opts.timeoutMs && opts.timeoutMs > 0) {
      pages = await getPagesWithDeadline(parser, opts.timeoutMs, opts.maxPages);
    } else {
      const result = await parser.getText(
        opts.maxPages && opts.maxPages > 0 ? { first: opts.maxPages } : undefined
      );
      pages = result.pages;
    }

    return pages
      .map((p: { text: string }) => p.text.trim())
      .filter(Boolean)
      .join("\n\n---\n\n")
      .trim();
  } finally {
    // Free pdfjs resources
    await parser.destroy().catch(() => undefined);
  }
}

/**
 * Page-by-page extraction with a cooperative deadline.
 * pdfjs (fake worker in Node) resolves everything through microtasks, so a
 * plain `setTimeout` race never fires while a long document is being parsed:
 * we parse one page at a time and yield to the event loop (setImmediate)
 * between pages, checking the deadline each time.
 */
async function getPagesWithDeadline(
  parser: PDFParseClass,
  timeoutMs: number,
  maxPages?: number
): Promise<{ text: string }[]> {
  const deadline = Date.now() + timeoutMs;
  const checkDeadline = async () => {
    await new Promise<void>((resolve) => setImmediate(resolve));
    if (Date.now() > deadline) throw new PdfTimeoutError(timeoutMs);
  };

  await checkDeadline();
  const first = await parser.getText({ partial: [1] });
  const pages: { text: string }[] = [...first.pages];
  const limit = maxPages && maxPages > 0 ? Math.min(first.total, maxPages) : first.total;
  for (let i = 2; i <= limit; i++) {
    await checkDeadline();
    const r = await parser.getText({ partial: [i] });
    pages.push(...r.pages);
  }
  return pages;
}

/**
 * Locate the page (1-indexed) whose text contains the given anchor string.
 * Used as a fallback when parlament.cat's search results don't include
 * dspcStartPage/dspcEndPage for an intervention (common shortly after a
 * session, before the DSPC document is fully paginated in their index).
 * The expedient number (e.g. "317-00281/15") is printed on the page right
 * above each intervention, so it makes a reliable anchor — except that DSPC
 * documents also print a "TAULA DE CONTINGUT" index page listing every
 * expedient up front. When `mustAlsoInclude` (the speaker's name) is given,
 * we prefer a candidate page containing both, to skip that index page.
 */
export async function findPageForAnchor(
  pdfBuffer: Buffer,
  anchor: string,
  mustAlsoInclude?: string
): Promise<number | null> {
  const PDFParse = await loadPDFParse();
  const parser = new PDFParse({ data: new Uint8Array(pdfBuffer) });
  const result = await parser.getText();

  const candidates = result.pages.filter((p: { text: string }) =>
    p.text.includes(anchor)
  );
  const match =
    (mustAlsoInclude
      ? candidates.find((p: { text: string }) => p.text.includes(mustAlsoInclude))
      : undefined) ?? candidates[0];
  if (!match) return null;
  const idx = result.pages.indexOf(match);
  return (match as { num?: number }).num ?? idx + 1;
}

/**
 * Download a PDF and extract text from specific pages.
 * If startPage/endPage are unknown, falls back to locating the page via
 * `anchor` (typically the intervention's expedient number).
 * Returns null if extraction fails for any reason.
 */
export async function extractTextFromPdf(
  pdfUrl: string,
  startPage: number | undefined,
  endPage: number | undefined,
  pdfCache?: Map<string, Buffer>,
  intervinent?: string,
  anchor?: string
): Promise<{ text: string; startPage: number; endPage: number } | null> {
  try {
    let buffer: Buffer;
    if (pdfCache?.has(pdfUrl)) {
      buffer = pdfCache.get(pdfUrl)!;
    } else {
      buffer = await downloadPdf(pdfUrl);
      pdfCache?.set(pdfUrl, buffer);
    }

    let start = startPage;
    let end = endPage;
    if (!start || !end) {
      if (!anchor) return null;
      const page = await findPageForAnchor(
        buffer,
        anchor,
        intervinent ? normalitzaNom(intervinent) : undefined
      );
      if (!page) return null;
      start = end = page;
    }

    const fullText = await extractPdfPages(buffer, start, end);
    if (!fullText) return null;
    const text = intervinent
      ? filterIntervinentText(fullText, intervinent) || null
      : fullText;
    return text ? { text, startPage: start, endPage: end } : null;
  } catch (e) {
    console.warn(
      `PDF extraction failed for ${pdfUrl} p.${startPage ?? "?"}-${endPage ?? "?"}:`,
      e
    );
    return null;
  }
}

/**
 * Text de cada pàgina d'un PDF en memòria (índex 0 = pàgina 1), incloses les
 * pàgines buides, perquè els enllaços #page=N quadrin. Entrada no fiable:
 * mai s'avalua codi del PDF. Admet `maxPages` i `timeoutMs` com extractAllPdfText.
 */
export async function extractPdfPageTexts(buffer: Buffer, opts: PdfTextOptions = {}): Promise<string[]> {
  const PDFParse = await loadPDFParse();
  const parser = new PDFParse({ data: new Uint8Array(buffer), isEvalSupported: false });
  try {
    const pages: { text: string }[] =
      opts.timeoutMs && opts.timeoutMs > 0
        ? await getPagesWithDeadline(parser, opts.timeoutMs, opts.maxPages)
        : (await parser.getText(opts.maxPages && opts.maxPages > 0 ? { first: opts.maxPages } : undefined)).pages;
    return pages.map((p) => (p.text ?? "").trim());
  } finally {
    await parser.destroy().catch(() => undefined);
  }
}
