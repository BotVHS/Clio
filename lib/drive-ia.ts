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
import { readFile, writeFile, generatePhysicalPath } from "./drive-storage";
import type { DriveProcessingEstat } from "@prisma/client";

const OLLAMA_HOST = process.env.OLLAMA_HOST || "http://localhost:11434";
const OLLAMA_TEXT_MODEL =
  process.env.OLLAMA_MODEL || process.env.OLLAMA_CHAT_MODEL || "llama3.2";

function ollamaHeaders(): Record<string, string> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (process.env.OLLAMA_API_KEY) {
    headers["Authorization"] = `Bearer ${process.env.OLLAMA_API_KEY}`;
  }
  return headers;
}

// ─── Extracció de text ────────────────────────────────────────────────────────

async function extractTextFromPdf(buffer: Buffer): Promise<string> {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const pdfParse = require("pdf-parse") as (buf: Buffer) => Promise<{ text: string }>;
  const result = await pdfParse(buffer);
  return result.text.slice(0, 50_000);
}

async function extractTextFromDocx(buffer: Buffer): Promise<string> {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const mammoth = require("mammoth") as {
    extractRawText: (opts: { buffer: Buffer }) => Promise<{ value: string }>;
    convertToHtml: (opts: { buffer: Buffer }) => Promise<{ value: string }>;
  };
  const result = await mammoth.extractRawText({ buffer });
  return result.value.slice(0, 50_000);
}

async function extractTextFromXlsx(buffer: Buffer): Promise<string> {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const XLSX = require("xlsx") as {
    read: (data: Buffer, opts: { type: string }) => { SheetNames: string[]; Sheets: Record<string, unknown> };
    utils: { sheet_to_csv: (sheet: unknown) => string };
  };
  const wb = XLSX.read(buffer, { type: "buffer" });
  const texts: string[] = [];
  for (const name of wb.SheetNames) {
    const csv = XLSX.utils.sheet_to_csv(wb.Sheets[name]);
    texts.push(`[${name}]\n${csv}`);
  }
  return texts.join("\n\n").slice(0, 50_000);
}

export async function extractText(
  mimeType: string | null,
  buffer: Buffer
): Promise<string | null> {
  try {
    if (!mimeType) return null;
    const mime = mimeType.toLowerCase();

    if (mime === "application/pdf") return await extractTextFromPdf(buffer);
    if (
      mime === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
      mime === "application/msword"
    ) return await extractTextFromDocx(buffer);
    if (
      mime === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" ||
      mime === "application/vnd.ms-excel"
    ) return await extractTextFromXlsx(buffer);
    if (mime.startsWith("text/")) return buffer.toString("utf-8").slice(0, 50_000);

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
  const mammoth = require("mammoth") as {
    convertToHtml: (opts: { buffer: Buffer }) => Promise<{ value: string }>;
  };
  const result = await mammoth.convertToHtml({ buffer });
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

// ─── OCR per a PDFs escanejats ────────────────────────────────────────────────

/**
 * Intenta extreure text d'un PDF escanejat mitjançant:
 * 1. pdf-parse amb opcions extenses (tots els pàgines)
 * 2. API de visió d'Anthropic (si ANTHROPIC_API_KEY disponible i PDF < 5MB)
 */
async function ocrPdfWithVision(buffer: Buffer, filename: string): Promise<string> {
  // 1. Intent amb pdf-parse més agressiu (totes les pàgines, sense límit)
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const pdfParse = require("pdf-parse") as (
      buf: Buffer,
      opts?: { max?: number }
    ) => Promise<{ text: string }>;
    const data = await pdfParse(buffer, { max: 0 });
    if (data.text && data.text.trim().length > 50) {
      return data.text.trim();
    }
  } catch {
    // Continuar amb el pla B
  }

  // 2. Visió amb Anthropic si disponible i el PDF no és massa gran
  if (process.env.ANTHROPIC_API_KEY && buffer.length <= 5_000_000) {
    try {
      logger.info({ filename }, "[drive-ia] Provant OCR via Anthropic Vision");
      const Anthropic = (await import("@anthropic-ai/sdk")).default;
      const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

      const base64 = buffer.toString("base64");

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const messageParams: any = {
        model: process.env.ANTHROPIC_MODEL ?? "claude-sonnet-4-6",
        max_tokens: 4096,
        messages: [
          {
            role: "user",
            content: [
              {
                type: "document",
                source: {
                  type: "base64",
                  media_type: "application/pdf",
                  data: base64,
                },
              },
              {
                type: "text",
                text: "Extreu tot el text d'aquest document PDF. Retorna únicament el text, sense cap explicació ni format addicional. Preserva l'estructura de paràgrafs.",
              },
            ],
          },
        ],
      };
      const message = await client.messages.create(messageParams);

      const result = message.content[0].type === "text" ? message.content[0].text : "";
      if (result.trim().length > 50) {
        return result.trim();
      }
    } catch (err) {
      logger.error({ err, filename }, "[drive-ia] Error OCR Anthropic Vision");
    }
  }

  return "";
}

// ─── Resum i paraules clau via Ollama ─────────────────────────────────────────

async function summarizeWithOllama(
  text: string
): Promise<{ resum: string; paraulesClau: string[] } | null> {
  try {
    const prompt = `Ets un assistent que analitza documents en català i castellà.
Analitza el text següent i respon ÚNICAMENT amb un JSON vàlid (sense cap altra explicació) amb aquest format exacte:
{
  "resum": "resum concís en català de 2-4 frases",
  "paraulesClau": ["paraula1", "paraula2", "paraula3", "paraula4", "paraula5"]
}

TEXT:
${text.slice(0, 4000)}`;

    const res = await fetch(`${OLLAMA_HOST}/api/generate`, {
      method: "POST",
      headers: ollamaHeaders(),
      body: JSON.stringify({
        model: OLLAMA_TEXT_MODEL,
        prompt,
        stream: false,
        format: "json",
      }),
      signal: AbortSignal.timeout(90_000),
    });

    if (!res.ok) return null;
    const data = await res.json() as { response?: string };
    if (!data.response) return null;

    const parsed = JSON.parse(data.response) as { resum?: string; paraulesClau?: string[] };
    return {
      resum: parsed.resum ?? "",
      paraulesClau: Array.isArray(parsed.paraulesClau) ? parsed.paraulesClau : [],
    };
  } catch {
    return null;
  }
}

// ─── Thumbnail via sharp ──────────────────────────────────────────────────────

async function generateImageThumbnail(buffer: Buffer): Promise<Buffer | null> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const sharp = require("sharp") as (buf: Buffer) => {
      resize: (w: number, h: number, opts: object) => { jpeg: (opts: object) => { toBuffer: () => Promise<Buffer> } };
    };
    return await sharp(buffer)
      .resize(320, 320, { fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 75 })
      .toBuffer();
  } catch {
    return null;
  }
}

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
 * Processa un fitxer Drive de manera asíncrona (fire-and-forget).
 * Actualitza el node a la BD amb el text extret, resum, embedding i thumbnail.
 */
export async function processNodeAsync(nodeId: string): Promise<void> {
  try {
    // 1. Marcar com PROCESSANT
    await prisma.driveNode.update({
      where: { id: nodeId },
      data: { processatIA: "PROCESSANT" as DriveProcessingEstat },
    });

    const node = await prisma.driveNode.findUnique({
      where: { id: nodeId },
      select: { id: true, rutaFisica: true, mimetype: true, nom: true, thumbPath: true },
    });

    if (!node?.rutaFisica) {
      await prisma.driveNode.update({
        where: { id: nodeId },
        data: { processatIA: "ERROR" as DriveProcessingEstat },
      });
      return;
    }

    const buffer = await readFile(node.rutaFisica);
    const mimeType = node.mimetype;
    const mime = mimeType?.toLowerCase() ?? "";

    // 2. Extreure text
    let textExtret = await extractText(mimeType, buffer);

    // 2b. OCR per a PDFs escanejats (text buit o molt curt)
    if (mime === "application/pdf" && (!textExtret || textExtret.trim().length < 100)) {
      try {
        const ocrText = await ocrPdfWithVision(buffer, node.nom);
        if (ocrText) {
          textExtret = ocrText;
        }
      } catch (ocrErr) {
        logger.error({ ocrErr }, "[drive-ia] OCR error");
      }
    }

    // 3. Resum + paraules clau
    let resumIA: string | null = null;
    let paraulesClauIA: string[] = [];
    if (textExtret && textExtret.trim().length > 50) {
      const result = await summarizeWithOllama(textExtret);
      if (result) {
        resumIA = result.resum;
        paraulesClauIA = result.paraulesClau;
      }
    }

    // 4. Embedding
    let embedding: number[] | null = null;
    const embedText = [node.nom, textExtret, resumIA].filter(Boolean).join("\n").slice(0, 4000);
    if (embedText.trim().length > 10) {
      try {
        embedding = await generateEmbedding(embedText);
      } catch {
        // Embedding opcional: no bloqueig
      }
    }

    // 5. Thumbnail
    let thumbPath: string | null = null;
    if (mime.startsWith("image/")) {
      const thumbBuffer = await generateImageThumbnail(buffer);
      if (thumbBuffer) {
        const relPath = generatePhysicalPath(`thumb_${node.nom}.jpg`);
        await writeFile(relPath, thumbBuffer);
        thumbPath = relPath;
      }
    } else if (mime === "application/pdf" && !node.thumbPath) {
      try {
        const thumbBuffer = await generatePdfThumbnail(node.nom);
        const baseFilename = path.basename(node.rutaFisica).replace(/\.[^.]+$/, ".jpg");
        const thumbRelPath = generatePhysicalPath(`thumb_${baseFilename}`);
        await writeFile(thumbRelPath, thumbBuffer);
        thumbPath = thumbRelPath;
      } catch (err) {
        logger.error({ err }, "[drive-ia] Error generant thumbnail PDF");
      }
    }

    // 6. Actualitzar node
    await prisma.driveNode.update({
      where: { id: nodeId },
      data: {
        textExtret,
        resumIA,
        paraulesClauIA,
        embedding: embedding ? (embedding as unknown as import("@prisma/client").Prisma.InputJsonValue) : undefined,
        thumbPath,
        processatIA: "PROCESSAT" as DriveProcessingEstat,
        processatIAAt: new Date(),
        modelIA: OLLAMA_TEXT_MODEL,
      },
    });
  } catch (err) {
    logger.error({ err }, "[drive-ia] Error processant node");
    await prisma.driveNode.update({
      where: { id: nodeId },
      data: { processatIA: "ERROR" as DriveProcessingEstat },
    }).catch(() => null);
  }
}
