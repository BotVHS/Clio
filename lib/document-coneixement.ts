/**
 * Base de Coneixement: documents de referència (programa electoral, programa
 * marc, notes de premsa...) pujats manualment perquè alimentin la cerca IA i
 * l'MCP amb context addicional més enllà de les intervencions i propostes.
 *
 * Pipeline (fire-and-forget, com processNodeAsync del mòdul Drive):
 *  1. Extreu text natiu (PDF/DOCX/XLSX/ODT/text) via lib/drive-ia.ts
 *  2. Si és un PDF escanejat (text buit/curt) o una imatge: OCR local via Ollama (visió)
 *  3. Interpreta el text amb Ollama per classificar/confirmar el tipus de document
 *  4. Genera l'embedding semàntic (lib/embeddings.ts)
 *
 * Cada pas actualitza `processatPas` a la BD perquè la UI pugui mostrar-ne el progrés.
 */

import { prisma } from "./prisma";
import { logger } from "./logger";
import { readFile } from "./drive-storage";
import { extractText, ocrPdfWithVision, ocrImageWithVision, ollamaGenerate, OLLAMA_TEXT_MODEL } from "./drive-ia";
import { generateEmbedding, buildEmbeddingTextConeixement } from "./embeddings";
import type { DriveProcessingEstat, TipusDocumentConeixement } from "@prisma/client";

const MAX_FILE_SIZE = 20 * 1024 * 1024; // 20 MB

export const CONEIXEMENT_ACCEPTED_EXTENSIONS = [
  "pdf", "docx", "doc", "odt", "txt", "md", "jpg", "jpeg", "png", "webp",
];

export const CONEIXEMENT_TIPUS_VALIDS: TipusDocumentConeixement[] = [
  "PROGRAMA_ELECTORAL", "PROGRAMA_MARC", "NOTA_PREMSA", "ALTRE",
];

/** Pas concret dins del processament, per mostrar progrés detallat a la UI. */
export type ConeixementProcessPas = "EXTRAENT_TEXT" | "OCR" | "INTERPRETANT" | "GENERANT_EMBEDDINGS";

export function isAcceptedConeixementFile(filename: string, mimeType: string): boolean {
  const ext = filename.toLowerCase().split(".").pop() ?? "";
  if (CONEIXEMENT_ACCEPTED_EXTENSIONS.includes(ext)) return true;
  return mimeType.startsWith("image/") || mimeType === "application/pdf";
}

export { MAX_FILE_SIZE };

/**
 * Classifica el tipus de document analitzant-ne el nom i el text extret,
 * via el model de text local d'Ollama. Retorna null si Ollama no respon o
 * la resposta no és una categoria vàlida (es manté el tipus existent).
 */
async function classifyTipus(nom: string, contingut: string): Promise<TipusDocumentConeixement | null> {
  try {
    const prompt = `Ets un assistent que classifica documents de partits polítics en català.
Classifica el document següent en UNA d'aquestes categories exactes:
- PROGRAMA_ELECTORAL: programa o compromisos electorals d'un partit per a unes eleccions concretes
- PROGRAMA_MARC: document ideològic o programàtic de fons, no lligat a una elecció concreta
- NOTA_PREMSA: nota o comunicat de premsa, roda de premsa, article o comunicat breu
- ALTRE: qualsevol altre tipus de document que no encaixi en les anteriors

Respon ÚNICAMENT amb JSON vàlid, sense cap explicació:
{"tipus":"PROGRAMA_ELECTORAL"}

Nom del fitxer: ${nom}
TEXT (inici del document):
${contingut.slice(0, 4000)}`;

    const raw = await ollamaGenerate(OLLAMA_TEXT_MODEL, prompt);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { tipus?: string };
    if (parsed.tipus && CONEIXEMENT_TIPUS_VALIDS.includes(parsed.tipus as TipusDocumentConeixement)) {
      return parsed.tipus as TipusDocumentConeixement;
    }
    return null;
  } catch (err) {
    logger.warn({ err }, "[coneixement] Classificació de tipus fallida — es manté el tipus existent");
    return null;
  }
}

/**
 * Proposa un títol millor per a un document a partir del seu contingut,
 * via el model de text local d'Ollama. Retorna null si Ollama no respon o
 * la resposta no és vàlida (es manté el títol existent).
 */
export async function regenerarTitol(nomActual: string, contingut: string): Promise<string | null> {
  try {
    const prompt = `Ets un editor que millora títols de documents interns d'un partit polític en català.

Proposa un títol MILLOR, clar i descriptiu per al document següent, a partir del seu contingut. El títol ha de ser concís (màxim 12 paraules), sense cometes ni punt final, i ha de reflectir fidelment de què tracta el document.

Títol actual: ${nomActual}
TEXT (inici del document):
${contingut.slice(0, 4000)}

Respon ÚNICAMENT amb JSON vàlid, sense cap explicació:
{"titol":"El títol proposat"}`;

    const raw = await ollamaGenerate(OLLAMA_TEXT_MODEL, prompt);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { titol?: string };
    const titol = typeof parsed.titol === "string" ? parsed.titol.trim() : "";
    if (!titol || titol.length > 200) return null;
    return titol;
  } catch (err) {
    logger.warn({ err }, "[coneixement] Regeneració de títol fallida");
    return null;
  }
}

function setPas(id: string, pas: ConeixementProcessPas) {
  return prisma.documentConeixement.update({ where: { id }, data: { processatPas: pas } }).catch(() => null);
}

/**
 * Processa un document de la Base de Coneixement de manera asíncrona.
 * Mai llança: qualsevol error marca el document com a ERROR amb el detall.
 */
export async function processDocumentConeixementAsync(id: string): Promise<void> {
  try {
    await prisma.documentConeixement.update({
      where: { id },
      data: { processatEstat: "PROCESSANT" as DriveProcessingEstat, processatPas: "EXTRAENT_TEXT" satisfies ConeixementProcessPas },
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
        data: { processatEstat: "ERROR" as DriveProcessingEstat, processatPas: null, processatError: "No s'ha pogut llegir el fitxer", processatAt: new Date() },
      });
      return;
    }

    const mime = doc.mimetype.toLowerCase();
    const isImage = mime.startsWith("image/");

    let contingut: string | null = null;

    if (isImage) {
      await setPas(id, "OCR");
      contingut = await ocrImageWithVision(buffer, doc.mimetype, doc.fitxerNom);
    } else {
      contingut = await extractText(doc.mimetype, buffer, doc.fitxerNom);
      if (mime === "application/pdf" && (!contingut || contingut.trim().length < 100)) {
        await setPas(id, "OCR");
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
          processatPas: null,
          processatError: "No s'ha pogut extreure text del document",
          processatAt: new Date(),
        },
      });
      return;
    }

    // Interpretació: classifica/confirma el tipus de document a partir del contingut
    await setPas(id, "INTERPRETANT");
    const tipusDetectat = await classifyTipus(doc.nom, contingut);

    // Embedding semàntic
    await setPas(id, "GENERANT_EMBEDDINGS");
    let embedding: number[] | null = null;
    let embeddingModel: string | null = null;
    try {
      embedding = await generateEmbedding(
        buildEmbeddingTextConeixement({
          nom: doc.nom,
          tipus: tipusDetectat ?? doc.tipus,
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
        ...(tipusDetectat ? { tipus: tipusDetectat } : {}),
        processatEstat: "PROCESSAT" as DriveProcessingEstat,
        processatPas: null,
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
      data: { processatEstat: "ERROR" as DriveProcessingEstat, processatPas: null, processatError: String(err), processatAt: new Date() },
    }).catch(() => null);
  }
}
