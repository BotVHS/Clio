/**
 * Helpers de servidor per servir fitxers del Drive (preview + descàrrega).
 *
 * - Streaming real (fs.createReadStream → Web ReadableStream amb backpressure),
 *   mai carrega fitxers sencers en memòria (excepte fitxers xifrats, que s'han
 *   de desxifrar sencers per validar l'auth tag GCM).
 * - HTTP Range (206 / 416 / Accept-Ranges / Content-Range / If-Range), imprescindible
 *   perquè el <video>/<audio> pugui fer seek i els PDFs grans carreguin per parts.
 * - ETag / Last-Modified / 304, HEAD.
 * - Content-Disposition correcte (RFC 6266 + RFC 5987) per a noms amb accents.
 * - Tipus "perillosos" (SVG, HTML, XML…) servits inline amb CSP sandbox o com a
 *   text/plain per evitar XSS al mateix origen.
 *
 * NOMÉS servidor (usa fs). Per a lògica compartida amb el client → lib/drive-file-types.ts
 */

import { createReadStream, type ReadStream } from "fs";
import { stat, open, readFile as fsReadFile, mkdir, writeFile as fsWriteFile, rename } from "fs/promises";
import path from "path";
import crypto from "crypto";
import { decryptFile, decryptFileKey } from "@/lib/file-encryption";
import { resolvePhysicalPath } from "@/lib/drive-storage";
import { trustedMimeType } from "@/lib/drive-file-types";
import { decodeWindows1252 } from "./cp1252";

// ─── Límits ──────────────────────────────────────────────────────────────────

/** Mida màxima de text retornada a la previsualització (la resta es trunca) */
export const TEXT_PREVIEW_LIMIT = 1 * 1024 * 1024; // 1 MB
/** Mida màxima de text retornada en mode edició (no es pot truncar: es perdrien dades en desar) */
export const TEXT_EDIT_LIMIT = 10 * 1024 * 1024; // 10 MB
/** Mida màxima per convertir documents Office (DOCX/ODT/XLSX/PPTX) en memòria */
export const OFFICE_PREVIEW_LIMIT = 50 * 1024 * 1024; // 50 MB
/** Mida màxima d'un ZIP per llistar-ne el contingut */
export const ZIP_PREVIEW_LIMIT = 200 * 1024 * 1024; // 200 MB
/** Mida màxima d'un fitxer xifrat que es desxifra en memòria */
export const MAX_ENCRYPTED_IN_MEMORY = 512 * 1024 * 1024; // 512 MB

// ─── Content-Disposition (RFC 6266 / RFC 5987) ──────────────────────────────

/**
 * Construeix un Content-Disposition segur amb fallback ASCII + filename* UTF-8.
 * `attachment; filename="Pressupost_2024.pdf"; filename*=UTF-8''Pressupost%202024.pdf`
 */
export function contentDisposition(type: "inline" | "attachment", filename: string | null | undefined): string {
  const name = (filename ?? "").replace(/[\r\n\0]/g, "").trim();
  if (!name) return type;
  const ascii = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "") // treu diacrítics: "Informació" → "Informacio"
    .replace(/[^\x20-\x7e]/g, "_")
    .replace(/["\\]/g, "_")
    .replace(/[;%]/g, "_");
  // RFC 5987: attr-char no inclou ' ( ) * — encodeURIComponent no els escapa
  const encoded = encodeURIComponent(name).replace(/['()*]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase());
  return `${type}; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}

// ─── Range ───────────────────────────────────────────────────────────────────

export type ParsedRange = { start: number; end: number } | "unsatisfiable" | null;

/**
 * Parseja una capçalera Range d'un sol rang (bytes=a-b, bytes=a-, bytes=-n).
 * - null: no hi ha Range o no és vàlid/suportat (multi-rang) → servir el fitxer sencer (200)
 * - "unsatisfiable": el rang cau fora del fitxer → 416
 */
export function parseRange(header: string | null | undefined, size: number): ParsedRange {
  if (!header) return null;
  const m = /^\s*bytes\s*=\s*(\d*)\s*-\s*(\d*)\s*$/i.exec(header);
  if (!m) return null; // sintaxi invàlida o multi-rang → ignorar (RFC 7233 §3.1)
  const [, startStr, endStr] = m;
  if (startStr === "" && endStr === "") return null;

  if (size === 0) return "unsatisfiable";

  let start: number;
  let end: number;
  if (startStr === "") {
    // Sufix: últims N bytes
    const suffix = parseInt(endStr, 10);
    if (suffix === 0) return "unsatisfiable";
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = parseInt(startStr, 10);
    end = endStr === "" ? size - 1 : Math.min(parseInt(endStr, 10), size - 1);
    if (start >= size) return "unsatisfiable";
    if (end < start) return null; // rang invàlid → ignorar
  }
  return { start, end };
}

// ─── Streams ─────────────────────────────────────────────────────────────────

/**
 * Converteix un fs.ReadStream en un Web ReadableStream amb backpressure i
 * alliberament del descriptor si el client talla la connexió (seek de vídeo, etc.).
 */
export function nodeStreamToWeb(stream: ReadStream): ReadableStream<Uint8Array> {
  let done = false;
  return new ReadableStream<Uint8Array>(
    {
      start(controller) {
        stream.on("data", (chunk) => {
          if (done) return;
          const buf = typeof chunk === "string" ? Buffer.from(chunk) : chunk;
          controller.enqueue(new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength));
          if ((controller.desiredSize ?? 1) <= 0) stream.pause();
        });
        stream.once("end", () => {
          if (done) return;
          done = true;
          controller.close();
        });
        stream.once("error", (err) => {
          if (done) return;
          done = true;
          controller.error(err);
        });
      },
      pull() {
        if (stream.isPaused()) stream.resume();
      },
      cancel() {
        done = true;
        stream.destroy();
      },
    },
    { highWaterMark: 8 } // 8 chunks (~512 KB amb chunks de 64 KB)
  );
}

// ─── Xifratge ────────────────────────────────────────────────────────────────

export interface EncryptionMeta {
  encryptedFileKey?: string | null;
  encryptionIV?: string | null;
  encryptionAuthTag?: string | null;
}

export function isEncrypted(meta: EncryptionMeta | null | undefined): boolean {
  return !!(meta?.encryptedFileKey && meta.encryptionIV && meta.encryptionAuthTag);
}

/** Desxifra un fitxer xifrat en repòs (AES-256-GCM). Asíncron: no bloqueja l'event loop en llegir. */
export async function readDecrypted(absPath: string, meta: EncryptionMeta, label: string): Promise<Buffer> {
  if (!isEncrypted(meta)) throw new Error("El fitxer no està xifrat");
  const encryptedBuffer = await fsReadFile(absPath);
  const fileKey = decryptFileKey(meta.encryptedFileKey!, label);
  const iv = Buffer.from(meta.encryptionIV!, "hex");
  const authTag = Buffer.from(meta.encryptionAuthTag!, "hex");
  return decryptFile(encryptedBuffer, fileKey, iv, authTag, label).buffer;
}

/**
 * Llegeix el contingut d'un fitxer (sencer) tenint en compte el xifratge.
 * Per a conversions en memòria (DOCX, XLSX…). Qui crida ha de limitar la mida abans.
 */
export async function readFileContent(absPath: string, meta?: EncryptionMeta | null, label = "fitxer"): Promise<Buffer> {
  if (meta && isEncrypted(meta)) return readDecrypted(absPath, meta, label);
  return fsReadFile(absPath);
}

/**
 * Llegeix com a molt `limit` bytes de l'inici del fitxer (sense carregar la resta).
 * Per a fitxers xifrats cal desxifrar-los sencers (GCM no permet accés parcial validat).
 */
export async function readHead(
  absPath: string,
  limit: number,
  meta?: EncryptionMeta | null,
  label = "fitxer"
): Promise<{ buffer: Buffer; totalSize: number }> {
  if (meta && isEncrypted(meta)) {
    const full = await readDecrypted(absPath, meta, label);
    return { buffer: full.subarray(0, limit), totalSize: full.length };
  }
  const fh = await open(absPath, "r");
  try {
    const { size } = await fh.stat();
    const len = Math.min(limit, size);
    const buffer = Buffer.alloc(len);
    let offset = 0;
    while (offset < len) {
      const { bytesRead } = await fh.read(buffer, offset, len - offset, offset);
      if (bytesRead === 0) break;
      offset += bytesRead;
    }
    return { buffer: buffer.subarray(0, offset), totalSize: size };
  } finally {
    await fh.close();
  }
}

// ─── Text ────────────────────────────────────────────────────────────────────

/** Heurística binari/text: bytes NUL o massa caràcters de control als primers 8 KB */
export function looksBinary(buf: Buffer): boolean {
  const sample = buf.subarray(0, 8192);
  if (sample.length === 0) return false;
  // UTF-16 amb BOM és text
  if ((sample[0] === 0xff && sample[1] === 0xfe) || (sample[0] === 0xfe && sample[1] === 0xff)) return false;
  let control = 0;
  for (let i = 0; i < sample.length; i++) {
    const b = sample[i];
    if (b === 0) return true;
    if (b < 7 || (b > 13 && b < 32 && b !== 27)) control++;
  }
  return control / sample.length > 0.1;
}

/**
 * Descodifica text amb detecció d'encoding: BOM UTF-8/UTF-16, UTF-8 vàlid o, si no,
 * Windows-1252 (molt habitual en CSV exportats des d'Excel en català/castellà).
 * `truncated` indica que el buffer és un prefix: s'ignora un caràcter UTF-8 tallat al final.
 */
export function decodeText(buf: Buffer, truncated = false): { text: string; encoding: string } {
  if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) {
    return { text: new TextDecoder("utf-8").decode(buf.subarray(3)), encoding: "utf-8" };
  }
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) {
    return { text: new TextDecoder("utf-16le").decode(buf.subarray(2)), encoding: "utf-16le" };
  }
  if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) {
    return { text: new TextDecoder("utf-16be").decode(buf.subarray(2)), encoding: "utf-16be" };
  }
  let body = buf;
  if (truncated) {
    // Retalla una seqüència multibyte incompleta al final (fins a 3 bytes)
    let i = body.length - 1;
    let back = 0;
    while (i >= 0 && back < 4 && (body[i] & 0xc0) === 0x80) { i--; back++; }
    if (i >= 0 && body[i] >= 0xc0) {
      const needed = body[i] >= 0xf0 ? 4 : body[i] >= 0xe0 ? 3 : 2;
      if (back + 1 < needed) body = body.subarray(0, i);
    }
  }
  try {
    return { text: new TextDecoder("utf-8", { fatal: true }).decode(body), encoding: "utf-8" };
  } catch {
    try {
      return { text: decodeWindows1252(body), encoding: "windows-1252" };
    } catch {
      return { text: body.toString("latin1"), encoding: "latin1" };
    }
  }
}

// ─── Capçaleres de seguretat ─────────────────────────────────────────────────

/** CSP per a bytes servits directament: cap script, cap recurs extern, document aïllat */
export const SANDBOX_CSP = "sandbox; default-src 'none'; frame-ancestors 'self'";
/** Variant per a SVG (els estils inline i imatges data: són habituals en SVG) */
export const SVG_SANDBOX_CSP = "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:; frame-ancestors 'self'";

/** ALLOWLIST de tipus que es poden servir inline tal qual */
const INLINE_IMAGE = /^image\/(png|jpeg|gif|webp|avif|bmp)$/;
const INLINE_MEDIA = /^(video|audio)\/[a-z0-9.-]+$/; // sense "+" (evita p.ex. audio/x+xml)
const TEXT_LIKE = /^(text\/[a-z0-9.+-]+|application\/([a-z0-9.-]+\+)?(json|xml|javascript|x-javascript|ecmascript|yaml|x-yaml|toml|x-sh|sql|graphql|csv|rtf)|[a-z]+\/[a-z0-9.-]+\+(xml|json))$/;

export interface SafeInline {
  contentType: string;
  disposition: "inline" | "attachment";
  headers: Record<string, string>;
}

/**
 * Decideix com servir uns bytes "inline" de manera segura (ALLOWLIST, no blocklist):
 * - Imatges raster (png/jpeg/gif/webp/avif/bmp), vídeo i àudio → inline, CSP sandbox
 * - SVG → image/svg+xml inline amb CSP sandbox (un <img> el pinta; obert directament no executa scripts)
 * - PDF → inline sense `sandbox` (el visor de PDF de Chrome no funciona dins un document
 *   sandboxed); el PDF s'executa al visor del navegador, no a l'origen de l'app
 * - Qualsevol tipus textual (HTML, XML, *+xml, XSL, JS, JSON…) → text/plain + CSP sandbox
 * - La resta → attachment application/octet-stream (mai s'interpreta al navegador)
 *
 * El mimetype desat ve del client: si l'extensió és coneguda i no coincideix, mana l'extensió.
 */
export function safeInlineType(mime: string | null | undefined, filename?: string | null): SafeInline {
  const m = trustedMimeType(mime, filename);
  if (m === "image/svg+xml") {
    return { contentType: m, disposition: "inline", headers: { "Content-Security-Policy": SVG_SANDBOX_CSP } };
  }
  if (INLINE_IMAGE.test(m) || INLINE_MEDIA.test(m)) {
    return { contentType: m, disposition: "inline", headers: { "Content-Security-Policy": SANDBOX_CSP } };
  }
  if (m === "application/pdf") {
    return { contentType: m, disposition: "inline", headers: { "Content-Security-Policy": "frame-ancestors 'self'" } };
  }
  if (TEXT_LIKE.test(m)) {
    return { contentType: "text/plain; charset=utf-8", disposition: "inline", headers: { "Content-Security-Policy": SANDBOX_CSP } };
  }
  return { contentType: "application/octet-stream", disposition: "attachment", headers: { "Content-Security-Policy": SANDBOX_CSP } };
}

// ─── Servir fitxers ──────────────────────────────────────────────────────────

export interface ServeFileOptions {
  absPath: string;
  filename: string;
  mime: string;
  disposition: "inline" | "attachment";
  encryption?: EncryptionMeta | null;
  /** Per defecte: private, max-age=0, must-revalidate (revalidació per ETag) */
  cacheControl?: string;
  /** Component extra de l'ETag (p.ex. id de versió) */
  etagSeed?: string;
  extraHeaders?: Record<string, string>;
}

export class FileNotFoundError extends Error {}

export function makeEtag(parts: (string | number | undefined | null)[]): string {
  const h = crypto.createHash("sha1").update(parts.filter((p) => p !== undefined && p !== null).join("|")).digest("base64url");
  return `W/"${h.slice(0, 27)}"`;
}

/** Comprova If-None-Match / If-Modified-Since → true si el client té la versió actual */
export function isNotModified(req: Request, etag: string, lastModified?: Date): boolean {
  const inm = req.headers.get("if-none-match");
  if (inm) {
    return inm.split(",").map((s) => s.trim()).some((t) => t === "*" || t === etag || t.replace(/^W\//, "") === etag.replace(/^W\//, ""));
  }
  const ims = req.headers.get("if-modified-since");
  if (ims && lastModified) {
    const since = Date.parse(ims);
    if (!Number.isNaN(since) && Math.floor(lastModified.getTime() / 1000) <= Math.floor(since / 1000)) return true;
  }
  return false;
}

/**
 * Serveix un fitxer amb streaming, Range, ETag i HEAD.
 * Llança FileNotFoundError si el fitxer físic no existeix.
 */
export async function serveFile(req: Request, opts: ServeFileOptions): Promise<Response> {
  let fileStat;
  try {
    fileStat = await stat(opts.absPath);
    if (!fileStat.isFile()) throw new Error("no és un fitxer");
  } catch {
    throw new FileNotFoundError("Fitxer físic no disponible");
  }

  const encrypted = isEncrypted(opts.encryption);
  const lastModified = fileStat.mtime;
  const etag = makeEtag([fileStat.size, fileStat.mtimeMs, fileStat.ino, opts.etagSeed, encrypted ? "enc" : ""]);

  // Inline → allowlist (pot degradar a text/plain o a attachment). Attachment → el navegador
  // no l'interpreta; igualment sandbox per si algú l'obre des de la caché/historial.
  const safe: SafeInline = opts.disposition === "inline"
    ? safeInlineType(opts.mime, opts.filename)
    : {
        contentType: trustedMimeType(opts.mime, opts.filename),
        disposition: "attachment",
        headers: { "Content-Security-Policy": SANDBOX_CSP },
      };
  const { contentType, headers: safetyHeaders } = safe;

  const baseHeaders: Record<string, string> = {
    "Content-Type": contentType,
    "Content-Disposition": contentDisposition(safe.disposition, opts.filename),
    // Xifrats: sense Range (cada rang obligaria a desxifrar el fitxer sencer)
    "Accept-Ranges": encrypted ? "none" : "bytes",
    ETag: etag,
    "Last-Modified": lastModified.toUTCString(),
    "Cache-Control": opts.cacheControl ?? "private, max-age=0, must-revalidate",
    "X-Content-Type-Options": "nosniff",
    ...(safe.disposition === "inline" ? { "X-Frame-Options": "SAMEORIGIN" } : {}),
    ...safetyHeaders,
    ...opts.extraHeaders,
  };

  if (isNotModified(req, etag, lastModified)) {
    return new Response(null, { status: 304, headers: stripBodyHeaders(baseHeaders) });
  }

  // Contingut en memòria si està xifrat; si no, mida real del fitxer
  let plain: Buffer | null = null;
  let size = fileStat.size;
  if (encrypted) {
    if (fileStat.size > MAX_ENCRYPTED_IN_MEMORY) {
      return Response.json(
        { error: "Fitxer xifrat massa gran per servir-lo (>512 MB)", code: "PAYLOAD_TOO_LARGE" },
        { status: 413 }
      );
    }
    if (req.method !== "HEAD") {
      plain = await readDecrypted(opts.absPath, opts.encryption!, opts.filename);
      size = plain.length;
    }
  }

  // If-Range: només respectem el Range si l'ETag/data coincideix
  let rangeHeader = req.headers.get("range");
  const ifRange = req.headers.get("if-range");
  if (rangeHeader && ifRange) {
    const matches = ifRange.startsWith('"') || ifRange.startsWith("W/")
      ? ifRange === etag
      : Date.parse(ifRange) >= Math.floor(lastModified.getTime() / 1000) * 1000;
    if (!matches) rangeHeader = null;
  }

  // Fitxers xifrats: s'ignora el Range (200 amb el fitxer sencer i Accept-Ranges: none).
  // Cada petició de rang hauria de desxifrar fins a 512 MB en memòria (DoS trivial).
  const range = encrypted ? null : parseRange(rangeHeader, size);

  if (range === "unsatisfiable") {
    return new Response(null, {
      status: 416,
      headers: { ...stripBodyHeaders(baseHeaders), "Content-Range": `bytes */${size}` },
    });
  }

  const start = range ? range.start : 0;
  const end = range ? range.end : size - 1;
  const length = size === 0 ? 0 : end - start + 1;
  const status = range ? 206 : 200;
  const headers: Record<string, string> = { ...baseHeaders };
  if (!(encrypted && !plain)) headers["Content-Length"] = String(length);
  if (range) headers["Content-Range"] = `bytes ${start}-${end}/${size}`;

  if (req.method === "HEAD") {
    return new Response(null, { status, headers });
  }

  if (plain) {
    const slice = range ? plain.subarray(start, end + 1) : plain;
    return new Response(slice as unknown as BodyInit, { status, headers });
  }

  if (length === 0) return new Response(new Uint8Array(0), { status, headers });

  const stream = createReadStream(opts.absPath, { start, end, highWaterMark: 64 * 1024 });
  return new Response(nodeStreamToWeb(stream), { status, headers });
}

function stripBodyHeaders(h: Record<string, string>): Record<string, string> {
  const out = { ...h };
  delete out["Content-Type"];
  delete out["Content-Length"];
  delete out["Content-Disposition"];
  return out;
}

/** Resposta JSON amb ETag i revalidació (per a previews DOCX/XLSX/text…) */
export function jsonWithEtag(req: Request, body: unknown, etag: string, extra: Record<string, string> = {}): Response {
  const headers: Record<string, string> = {
    "Cache-Control": "private, max-age=0, must-revalidate",
    ETag: etag,
    "X-Content-Type-Options": "nosniff",
    ...extra,
  };
  if (isNotModified(req, etag)) return new Response(null, { status: 304, headers });
  return new Response(JSON.stringify(body), {
    headers: { ...headers, "Content-Type": "application/json; charset=utf-8" },
  });
}

// ─── Miniatures ──────────────────────────────────────────────────────────────

const THUMB_WIDTHS = [160, 320, 640, 1280] as const;

/** Arrodoneix l'amplada demanada a un bucket (evita omplir la cache amb mides arbitràries) */
export function thumbBucket(w: number | null | undefined): number {
  const n = Number(w);
  if (!Number.isFinite(n) || n <= 0) return 320;
  return THUMB_WIDTHS.find((b) => b >= n) ?? THUMB_WIDTHS[THUMB_WIDTHS.length - 1];
}

let activePdfRenders = 0;
const pdfQueue: (() => void)[] = [];
async function withPdfSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (activePdfRenders >= 2) await new Promise<void>((resolve) => pdfQueue.push(resolve));
  activePdfRenders++;
  try {
    return await fn();
  } finally {
    activePdfRenders--;
    pdfQueue.shift()?.();
  }
}

function ensurePdfCanvasSupport() {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  if (typeof (process as any).getBuiltinModule === "function") return;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { createRequire } = require("module") as typeof import("module");
  const req = createRequire(__filename);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (process as any).getBuiltinModule = (id: string) => req(id);
}

type SharpFactory = (input: Buffer | string, opts?: { limitInputPixels?: number | boolean; failOn?: string; animated?: boolean }) => {
  rotate: () => ReturnType<SharpFactory>;
  flatten: (o: { background: string }) => ReturnType<SharpFactory>;
  resize: (w: number, h?: number | null, o?: object) => ReturnType<SharpFactory>;
  jpeg: (o: object) => ReturnType<SharpFactory>;
  toBuffer: () => Promise<Buffer>;
};

function loadSharp(): SharpFactory {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require("sharp") as SharpFactory;
}

/**
 * Genera (o recupera de la cache en disc) una miniatura JPEG d'una imatge o de la
 * primera pàgina d'un PDF. Retorna null si el tipus no és suportat o falla.
 * Cache: <DRIVE_ROOT>/.cache/thumbs/<hash>.jpg, clau = id + mida + mtime + amplada.
 */
export async function getOrCreateThumbnail(opts: {
  absPath: string;
  mime: string;
  cacheKey: string;
  width: number;
  encryption?: EncryptionMeta | null;
  label?: string;
}): Promise<{ buffer: Buffer; etag: string } | null> {
  const fileStat = await stat(opts.absPath).catch(() => null);
  if (!fileStat) return null;
  const width = thumbBucket(opts.width);
  const etag = makeEtag(["thumb", opts.cacheKey, fileStat.size, fileStat.mtimeMs, width]);
  const hash = etag.slice(3, -1).replace(/[^a-zA-Z0-9_-]/g, "");
  let cachePath: string | null = null;
  // Fitxers xifrats en repòs: cap miniatura en clar a la cache del disc
  if (!isEncrypted(opts.encryption)) try {
    cachePath = resolvePhysicalPath(path.join(".cache", "thumbs", hash.slice(0, 2), `${hash}.jpg`));
    const cached = await fsReadFile(cachePath);
    return { buffer: cached, etag };
  } catch {
    // no hi és a la cache (o DRIVE_ROOT no accessible) → generar
  }

  const mime = opts.mime.toLowerCase();
  let buffer: Buffer | null = null;
  try {
    const sharp = loadSharp();
    if (mime === "application/pdf") {
      if (fileStat.size > OFFICE_PREVIEW_LIMIT * 4) return null; // >200 MB: no rasteritzem
      const input = isEncrypted(opts.encryption)
        ? await readDecrypted(opts.absPath, opts.encryption!, opts.label ?? "pdf")
        : opts.absPath;
      const png = await withPdfSlot(async () => {
        ensurePdfCanvasSupport();
        const { pdf } = await import("pdf-to-img");
        const doc = await pdf(input, { scale: width > 640 ? 2 : 1.25 });
        try {
          return await doc.getPage(1);
        } finally {
          await doc.destroy().catch(() => null);
        }
      });
      buffer = await sharp(png)
        .flatten({ background: "#ffffff" })
        .resize(width, null, { fit: "inside", withoutEnlargement: true })
        .jpeg({ quality: 78, mozjpeg: true })
        .toBuffer();
    } else if (mime.startsWith("image/") && mime !== "image/svg+xml") {
      const input = isEncrypted(opts.encryption)
        ? await readDecrypted(opts.absPath, opts.encryption!, opts.label ?? "imatge")
        : opts.absPath;
      buffer = await sharp(input, { limitInputPixels: 100_000_000, failOn: "none", animated: false })
        .rotate() // respecta l'orientació EXIF (fotos de mòbil)
        .flatten({ background: "#ffffff" }) // PNG transparents → fons blanc en JPEG
        .resize(width, width, { fit: "inside", withoutEnlargement: true })
        .jpeg({ quality: 78, mozjpeg: true })
        .toBuffer();
    }
  } catch (err) {
    console.error("[drive-preview] Error generant miniatura:", err instanceof Error ? err.message : err);
    return null;
  }
  if (!buffer) return null;

  if (cachePath) {
    try {
      await mkdir(path.dirname(cachePath), { recursive: true });
      const tmp = `${cachePath}.${process.pid}.${Date.now()}.tmp`;
      await fsWriteFile(tmp, buffer);
      await rename(tmp, cachePath);
    } catch {
      // Cache opcional: si falla l'escriptura, igualment servim la miniatura
    }
  }
  return { buffer, etag };
}

export function imageResponse(req: Request, buffer: Buffer, etag: string, cacheControl = "private, max-age=86400"): Response {
  const headers: Record<string, string> = {
    "Content-Type": "image/jpeg",
    "Cache-Control": cacheControl,
    ETag: etag,
    "X-Content-Type-Options": "nosniff",
    "Content-Disposition": "inline",
  };
  if (isNotModified(req, etag)) {
    delete headers["Content-Type"];
    return new Response(null, { status: 304, headers });
  }
  headers["Content-Length"] = String(buffer.length);
  if (req.method === "HEAD") return new Response(null, { headers });
  return new Response(buffer as unknown as BodyInit, { headers });
}
