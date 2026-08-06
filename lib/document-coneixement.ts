/**
 * Base de Coneixement: documents de referència (programa electoral, programa
 * marc, notes de premsa...) pujats manualment perquè alimentin la cerca IA i
 * l'MCP amb context addicional més enllà de les intervencions i propostes.
 *
 * Pipeline (fire-and-forget, com processNodeAsync del mòdul Drive):
 *  1. Extreu text natiu (PDF/DOCX/XLSX/ODT/text) via lib/drive-ia.ts
 *  2. Si és un PDF escanejat (text buit/curt) o una imatge: OCR local via Ollama (visió)
 *  3. Genera l'embedding semàntic (lib/embeddings.ts)
 */

import { prisma } from "./prisma";
import { logger } from "./logger";
import { readFile } from "./drive-storage";
import { extractText, ocrPdfWithVision, ocrImageWithVision } from "./drive-ia";
import { generateEmbedding, buildEmbeddingTextConeixement } from "./embeddings";
import type { DriveProcessingEstat } from "@prisma/client";

const MAX_FILE_SIZE = 20 * 1024 * 1024; // 20 MB

export const CONEIXEMENT_ACCEPTED_EXTENSIONS = [
  "pdf", "docx", "doc", "odt", "txt", "md", "jpg", "jpeg", "png", "webp",
];

export function isAcceptedConeixementFile(filename: string, mimeType: string): boolean {
  const ext = filename.toLowerCase().split(".").pop() ?? "";
  if (CONEIXEMENT_ACCEPTED_EXTENSIONS.includes(ext)) return true;
  return mimeType.startsWith("image/") || mimeType === "application/pdf";
}

export { MAX_FILE_SIZE };

/**
 * Processa un document de la Base de Coneixement de manera asíncrona.
 * Mai llança: qualsevol error marca el document com a ERROR amb el detall.
 */
export async function processDocumentConeixementAsync(id: string): Promise<void> {
  try {
    await prisma.documentConeixement.update({
      where: { id },
      data: { processatEstat: "PROCESSANT" as DriveProcessingEstat },
    });

    const doc = await prisma.documentConeixement.findUnique({ where: { id } });
    if (!doc) return;

    let buffer: Buffer;
    try {
      buffer = await readFile(doc.rutaFisica);
    } catch (err) {
      logger.error({ err, id }, "[coneixement] No s'ha pogut llegir el fitxer");
      await prisma.documentConeixement.update({
        where: { id },
        data: { processatEstat: "ERROR" as DriveProcessingEstat, processatError: "No s'ha pogut llegir el fitxer", processatAt: new Date() },
      });
      return;
    }

    const mime = doc.mimetype.toLowerCase();
    const isImage = mime.startsWith("image/");

    let contingut: string | null = null;

    if (isImage) {
      contingut = await ocrImageWithVision(buffer, doc.mimetype, doc.fitxerNom);
    } else {
      contingut = await extractText(doc.mimetype, buffer, doc.fitxerNom);
      if (mime === "application/pdf" && (!contingut || contingut.trim().length < 100)) {
        try {
          const ocrText = await ocrPdfWithVision(buffer, doc.fitxerNom);
          if (ocrText) contingut = ocrText;
        } catch (err) {
          logger.error({ err, id }, "[coneixement] Error OCR PDF");
        }
      }
    }

    if (!contingut || contingut.trim().length === 0) {
      await prisma.documentConeixement.update({
        where: { id },
        data: {
          processatEstat: "ERROR" as DriveProcessingEstat,
          processatError: "No s'ha pogut extreure text del document",
          processatAt: new Date(),
        },
      });
      return;
    }

    // Embedding semàntic
    let embedding: number[] | null = null;
    let embeddingModel: string | null = null;
    try {
      embedding = await generateEmbedding(
        buildEmbeddingTextConeixement({
          nom: doc.nom,
          tipus: doc.tipus,
          contingut,
          temesPrincipals: doc.temesPrincipals,
          tags: doc.tags,
        })
      );
      embeddingModel = process.env.OLLAMA_EMBED_MODEL || process.env.OPENAI_EMBED_MODEL || "unknown";
    } catch (err) {
      logger.warn({ err, id }, "[coneixement] Embedding fallit — es desa el text sense vectoritzar");
    }

    await prisma.documentConeixement.update({
      where: { id },
      data: {
        contingut,
        processatEstat: "PROCESSAT" as DriveProcessingEstat,
        processatError: null,
        processatAt: new Date(),
        ...(embedding
          ? { embedding: embedding as unknown as import("@prisma/client").Prisma.InputJsonValue, embeddingModel, embeddingAt: new Date() }
          : {}),
      },
    });
  } catch (err) {
    logger.error({ err, id }, "[coneixement] Error inesperat processant document");
    await prisma.documentConeixement.update({
      where: { id },
      data: { processatEstat: "ERROR" as DriveProcessingEstat, processatError: String(err), processatAt: new Date() },
    }).catch(() => null);
  }
}
