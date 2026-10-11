/**
 * Marca d'aigua dinàmica per a còpies traçables del Drive. NOMÉS servidor.
 *
 *  - PDF (pdf-lib): text diagonal semitransparent a cada pàgina amb
 *    "Nom Cognom · email · data · IP · #TRACEID" + marca invisible: metadades
 *    (Info.ClioTrace, Keywords, XMP si no n'hi ha) i un text minúscul gairebé
 *    blanc "CLIO-TRACE:TRACEID" a cada pàgina.
 *  - Imatges PNG/JPEG/WebP (sharp): text en mosaic molt suau + traça a les
 *    metadades (EXIF ImageDescription; en PNG també un chunk tEXt).
 *
 * L'original mai es modifica: tot es genera al vol en memòria (limitat per
 * watermarkMaxBytes()). `extractTraceCandidates` fa el camí invers per a
 * l'eina d'administració (/api/admin/drive/traca).
 */

import zlib from "zlib";
import {
  TRACE_MARKER, buildWatermarkLine, findTraceIds, mergeCandidates, watermarkKind,
  type TraceCandidate, type WatermarkIdentity, type WatermarkKind,
} from "./drive-watermark-core";

export class WatermarkUnsupportedError extends Error {}

export interface WatermarkResult {
  buffer: Buffer;
  mime: string;
}

// ─── PDF ─────────────────────────────────────────────────────────────────────

type PdfDoc = import("pdf-lib").PDFDocument;
type PdfDict = import("pdf-lib").PDFDict;

/** Diccionari Info del PDF (pdf-lib el crea si no n'hi ha; el mètode és privat als tipus) */
function infoDict(doc: PdfDoc): PdfDict {
  return (doc as unknown as { getInfoDict(): PdfDict }).getInfoDict();
}

function xmpPacket(traceId: string): string {
  return `<?xpacket begin="﻿" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about="" xmlns:clio="https://clio.app/ns/traca/1.0/" xmlns:pdf="http://ns.adobe.com/pdf/1.3/">
   <clio:trace>${traceId}</clio:trace>
   <pdf:Keywords>${TRACE_MARKER}${traceId}</pdf:Keywords>
  </rdf:Description>
 </rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>`;
}

export async function watermarkPdf(input: Buffer, identity: WatermarkIdentity): Promise<Buffer> {
  try {
    return await watermarkPdfInner(input, identity);
  } catch (err) {
    if (err instanceof WatermarkUnsupportedError) throw err;
    // pdf-lib carrega PDFs malmesos sense queixar-se i falla després (arbre de pàgines trencat…)
    console.error("[drive-watermark] PDF no processable:", err instanceof Error ? err.message : err);
    throw new WatermarkUnsupportedError("PDF no vàlid o no processable");
  }
}

async function watermarkPdfInner(input: Buffer, identity: WatermarkIdentity): Promise<Buffer> {
  const { PDFDocument, StandardFonts, rgb, degrees, PDFName, PDFString } = await import("pdf-lib");
  let doc;
  try {
    doc = await PDFDocument.load(input, { updateMetadata: false });
  } catch (err) {
    // PDF xifrat (contrasenya) o malmès: no s'hi pot aplicar marca d'aigua
    throw new WatermarkUnsupportedError(
      err instanceof Error && /encrypt/i.test(err.message) ? "PDF protegit amb contrasenya" : "PDF no vàlid"
    );
  }
  const line = buildWatermarkLine(identity);
  const hidden = `${TRACE_MARKER}${identity.traceId}`;
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);

  for (const page of doc.getPages()) {
    const box = page.getCropBox();
    const { x: bx, y: by, width: w, height: h } = box;
    if (!(w > 0 && h > 0)) continue;
    // Diagonal (de baix a l'esquerra a dalt a la dreta) de la pàgina visible
    const angle = Math.atan2(h, w);
    const diag = Math.hypot(w, h);
    const size = Math.max(8, Math.min(40, (diag * 0.8) / Math.max(1, fontBold.widthOfTextAtSize(line, 1))));
    const textW = fontBold.widthOfTextAtSize(line, size);
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    // Tres línies paral·leles: centre i ±22 % de l'alçada
    for (const offset of [0, -0.22, 0.22]) {
      const cx = bx + w / 2 + (offset * h) * -sin;
      const cy = by + h / 2 + (offset * h) * cos;
      page.drawText(line, {
        x: cx - (textW / 2) * cos + (size / 3) * sin,
        y: cy - (textW / 2) * sin - (size / 3) * cos,
        size: offset === 0 ? size : size * 0.7,
        font: fontBold,
        color: rgb(0.55, 0.55, 0.55),
        opacity: offset === 0 ? 0.22 : 0.14,
        rotate: degrees((angle * 180) / Math.PI),
      });
    }
    // Peu de pàgina discret (llegible si s'imprimeix)
    page.drawText(line, {
      x: bx + 8, y: by + 6, size: 6, font, color: rgb(0.5, 0.5, 0.5), opacity: 0.6,
    });
    // Marca invisible per destinatari: text d'1 pt gairebé blanc
    page.drawText(hidden, {
      x: bx + w - 60, y: by + 1, size: 1, font, color: rgb(0.995, 0.995, 0.995),
    });
  }

  // Metadades: Info.ClioTrace + Keywords (conservant les existents) + XMP si no n'hi ha
  const info = infoDict(doc);
  info.set(PDFName.of("ClioTrace"), PDFString.of(identity.traceId));
  const prevKeywords = doc.getKeywords();
  doc.setKeywords([...(prevKeywords ? [prevKeywords] : []), hidden]);
  if (!doc.catalog.get(PDFName.of("Metadata"))) {
    const xmp = doc.context.stream(xmpPacket(identity.traceId), { Type: "Metadata", Subtype: "XML" });
    doc.catalog.set(PDFName.of("Metadata"), doc.context.register(xmp));
  }

  // Sense object streams: l'Info i l'XMP queden en clar al fitxer (extracció més robusta)
  return Buffer.from(await doc.save({ useObjectStreams: false, updateFieldAppearances: false }));
}

// ─── Imatges ─────────────────────────────────────────────────────────────────

function escapeXml(s: string): string {
  return s.replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[c]!);
}

/**
 * SVG del mosaic de text (mateixa mida que la imatge): files de text girades
 * -30° que cobreixen tota la diagonal, sense <pattern> (retallaria el text).
 * Doble traç negre/blanc molt suau: visible tant en fons clars com foscos.
 */
export function tiledOverlaySvg(width: number, height: number, line: string): string {
  const fontSize = Math.max(12, Math.round(Math.min(width, height) / 30));
  const diag = Math.ceil(Math.hypot(width, height));
  const rowGap = Math.round(fontSize * 4);
  const gap = "\u2003\u2003\u2003"; // espais em (els espais normals es col·lapsen en SVG)
  const text = escapeXml([line, line, line, line].join(gap));
  const font = `font-family="DejaVu Sans, Arial, Helvetica, sans-serif" font-size="${fontSize}"`;
  const rows: string[] = [];
  for (let i = 0, y = -diag; y < diag * 2; i++, y += rowGap) {
    const x = -diag + ((i % 3) * fontSize * 9); // files esglaonades
    rows.push(
      `<text x="${x}" y="${y}" ${font} fill="#000000" fill-opacity="0.16">${text}</text>` +
      `<text x="${x + 1}" y="${y + 1}" ${font} fill="#ffffff" fill-opacity="0.16">${text}</text>`
    );
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
  <g transform="rotate(-30 ${Math.round(width / 2)} ${Math.round(height / 2)})">${rows.join("")}</g>
</svg>`;
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Afegeix un chunk tEXt (Latin-1) a un PNG just abans de l'IEND */
export function addPngTextChunk(png: Buffer, keyword: string, text: string): Buffer {
  const iend = png.lastIndexOf(Buffer.from("IEND", "latin1"));
  if (iend < 4 || png.readUInt32BE(0) !== 0x89504e47) return png;
  const data = Buffer.concat([Buffer.from(keyword, "latin1"), Buffer.from([0]), Buffer.from(text, "latin1")]);
  const type = Buffer.from("tEXt", "latin1");
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([type, data])));
  const chunkStart = iend - 4; // la longitud de l'IEND
  return Buffer.concat([png.subarray(0, chunkStart), len, type, data, crc, png.subarray(chunkStart)]);
}

/** Textos dels fragments tEXt d'un PNG (paraula clau i text), o [] si no és un PNG. */
export function pngTextChunks(png: Buffer): string[] {
  const out: string[] = [];
  if (png.length < 8 || png.readUInt32BE(0) !== 0x89504e47) return out;
  let pos = 8;
  while (pos + 12 <= png.length) {
    const len = png.readUInt32BE(pos);
    const type = png.toString("latin1", pos + 4, pos + 8);
    const fi = pos + 8 + len;
    if (fi + 4 > png.length) break;
    if (type === "tEXt") out.push(png.toString("latin1", pos + 8, fi).replace("\u0000", "\n"));
    if (type === "IEND") break;
    pos = fi + 4;
  }
  return out;
}

type SharpInstance = import("sharp").Sharp;

async function loadSharp(): Promise<typeof import("sharp")> {
  const mod = await import("sharp");
  return (mod as unknown as { default?: typeof import("sharp") }).default ?? (mod as unknown as typeof import("sharp"));
}

export async function watermarkImage(input: Buffer, mime: string, identity: WatermarkIdentity): Promise<WatermarkResult> {
  const sharp = await loadSharp();
  const line = buildWatermarkLine(identity);
  const marker = `${TRACE_MARKER}${identity.traceId}`;
  // Orientació EXIF aplicada abans de mesurar (fotos de mòbil)
  let rotated: Buffer;
  try {
    rotated = await sharp(input, { limitInputPixels: 100_000_000, failOn: "error", animated: false }).rotate().toBuffer();
  } catch {
    throw new WatermarkUnsupportedError("Imatge no vàlida");
  }
  const meta = await sharp(rotated).metadata();
  const width = meta.width ?? 0;
  const height = meta.height ?? 0;
  if (!width || !height) throw new WatermarkUnsupportedError("Imatge sense dimensions");
  const base: SharpInstance = sharp(rotated).composite([{ input: Buffer.from(tiledOverlaySvg(width, height, line)), top: 0, left: 0 }]);
  const exif = { IFD0: { ImageDescription: marker, Copyright: marker } };

  const m = mime.toLowerCase();
  let out: Buffer;
  if (m === "image/jpeg") {
    out = await base.withExif(exif).jpeg({ quality: 90, mozjpeg: true }).toBuffer();
    return { buffer: out, mime: "image/jpeg" };
  }
  if (m === "image/webp") {
    out = await base.withExif(exif).webp({ quality: 90 }).toBuffer();
    return { buffer: out, mime: "image/webp" };
  }
  out = await base.png({ compressionLevel: 8 }).toBuffer();
  out = addPngTextChunk(out, "Comment", marker);
  return { buffer: out, mime: "image/png" };
}

// ─── Punt d'entrada ──────────────────────────────────────────────────────────

/** Aplica la marca d'aigua segons el tipus. Llança WatermarkUnsupportedError si no es pot. */
export async function applyWatermark(input: Buffer, mime: string, identity: WatermarkIdentity): Promise<WatermarkResult> {
  const kind: WatermarkKind | null = watermarkKind(mime);
  if (kind === "pdf") return { buffer: await watermarkPdf(input, identity), mime: "application/pdf" };
  if (kind === "image") return watermarkImage(input, mime, identity);
  throw new WatermarkUnsupportedError("Tipus de fitxer sense suport de marca d'aigua");
}

// ─── Extracció (eina de traça) ──────────────────────────────────────────────

/** Detecta el tipus pels bytes màgics (no ens fiem del nom del fitxer filtrat) */
export function sniffKind(buf: Buffer): WatermarkKind | null {
  if (buf.subarray(0, 1024).includes(Buffer.from("%PDF-", "latin1"))) return "pdf";
  if (buf.length > 12) {
    if (buf.readUInt32BE(0) === 0x89504e47) return "image";
    if (buf[0] === 0xff && buf[1] === 0xd8) return "image";
    if (buf.toString("latin1", 0, 4) === "RIFF" && buf.toString("latin1", 8, 12) === "WEBP") return "image";
  }
  return null;
}

/** Cerca en brut (Latin-1) + dins dels streams FlateDecode d'un PDF (fins a un límit) */
function rawScan(buf: Buffer): string {
  const parts = [buf.toString("latin1")];
  if (buf.subarray(0, 1024).includes(Buffer.from("%PDF-", "latin1"))) {
    const text = parts[0];
    const re = /stream\r?\n/g;
    let m: RegExpExecArray | null;
    let inflated = 0;
    while ((m = re.exec(text)) && inflated < 64 * 1024 * 1024) {
      const start = m.index + m[0].length;
      const end = text.indexOf("endstream", start);
      if (end < 0) break;
      try {
        const out = zlib.inflateSync(buf.subarray(start, end), { maxOutputLength: 16 * 1024 * 1024 });
        inflated += out.length;
        parts.push(out.toString("latin1"));
      } catch {
        // no és Flate (o està malmès)
      }
      re.lastIndex = end;
    }
  }
  return parts.join("\n");
}

/**
 * Extreu els candidats d'identificador de traça d'un fitxer filtrat (PDF o imatge):
 * metadades → text ocult/visible (pdfjs) → cerca en brut.
 */
export async function extractTraceCandidates(buf: Buffer): Promise<{ kind: WatermarkKind | null; candidates: TraceCandidate[] }> {
  const kind = sniffKind(buf);
  const lists: TraceCandidate[][] = [];

  if (kind === "pdf") {
    try {
      const { PDFDocument, PDFName, PDFString, PDFHexString } = await import("pdf-lib");
      const doc = await PDFDocument.load(buf, { ignoreEncryption: true, updateMetadata: false });
      const v = infoDict(doc).get(PDFName.of("ClioTrace"));
      const meta: string[] = [];
      if (v instanceof PDFString || v instanceof PDFHexString) meta.push(`${TRACE_MARKER}${v.decodeText()}`);
      meta.push(doc.getKeywords() ?? "");
      lists.push(findTraceIds(meta.join("\n"), "metadata", "metadata"));
    } catch {
      // PDF malmès: es continua amb la resta de mètodes
    }
    try {
      const { extractAllPdfText } = await import("./pdf-extract");
      const text = await extractAllPdfText(buf, { maxPages: 50, timeoutMs: 30_000 });
      lists.push(findTraceIds(text.replace(/\u0000/g, ""), "hidden-text", "visible-text"));
    } catch {
      // sense text extraïble
    }
  } else if (kind === "image") {
    try {
      const sharp = await loadSharp();
      const meta = await sharp(buf, { failOn: "none" }).metadata();
      const blobs = [meta.exif, meta.xmp, ...(meta.comments ?? []).map((c) => Buffer.from(c.text, "latin1"))]
        .filter(Boolean) as Buffer[];
      lists.push(findTraceIds(blobs.map((b) => b.toString("latin1")).join("\n"), "metadata", "metadata"));
    } catch {
      // metadades il·legibles
    }
    // Fragments tEXt del PNG llegits per estructura: a la cerca en brut, el CRC que
    // segueix el text (4 bytes aleatoris) pot començar per [A-Z2-7] i fer fallar la
    // condició de final de l'identificador (~1 de cada 8 PNG marcats no es trobaven).
    lists.push(findTraceIds(pngTextChunks(buf).join("\n"), "metadata", "metadata"));
  }
  // En brut només els marcadors explícits (un "#XXXX" aleatori als bytes seria soroll)
  lists.push(findTraceIds(rawScan(buf), "raw", "visible-text").filter((c) => c.source === "raw"));
  return { kind, candidates: mergeCandidates(...lists) };
}
