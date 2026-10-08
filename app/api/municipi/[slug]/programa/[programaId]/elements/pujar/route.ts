import path from "path";
import { NextRequest, NextResponse } from "next/server";
import { ambActor } from "@/lib/programa/api";
import { ProgramaError, crearElement, desarTextExtret, resolAcces } from "@/lib/programa/servei";
import { deleteFile, generatePhysicalPath, readFile, writeFile } from "@/lib/drive-storage";
import { extractText, ocrImageWithVision, ocrPdfWithVision } from "@/lib/drive-ia";
import { logger } from "@/lib/logger";

type Params = { params: { slug: string; programaId: string } };

const MAX_MIDA = 20 * 1024 * 1024; // 20 MB

/** Extensions acceptades → MIME canònic (no ens fiem del MIME que declara el client). */
const MIME_PER_EXTENSIO: Record<string, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  doc: "application/msword",
  txt: "text/plain",
  md: "text/markdown",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
};

interface MetaPujada {
  tipus?: string;
  titol?: string;
  puntId?: string | null;
  puntIds?: string[];
  data?: string | null;
  contingut?: string | null;
  dades?: Record<string, unknown>;
}

/**
 * Extreu el text de l'adjunt (text natiu → OCR si és una imatge o un PDF escanejat),
 * com el pipeline de la Base de Coneixement. Mai llança.
 */
async function extreureTextAsync(elementId: string, rutaFisica: string, mime: string, nom: string): Promise<void> {
  try {
    const buffer = await readFile(rutaFisica);
    let text: string | null = null;
    if (mime.startsWith("image/")) {
      text = await ocrImageWithVision(buffer, mime, nom);
    } else {
      text = await extractText(mime, buffer, nom);
      if (mime === "application/pdf" && (!text || text.trim().length < 100)) {
        try {
          const ocr = await ocrPdfWithVision(buffer, nom);
          if (ocr) text = ocr;
        } catch (err) {
          logger.warn({ err, elementId }, "[programa] OCR del PDF fallit");
        }
      }
    }
    await desarTextExtret(elementId, text && text.trim() ? text.trim() : null);
  } catch (err) {
    logger.error({ err, elementId }, "[programa] Error extraient el text de l'adjunt");
  }
}

/** multipart/form-data: `file` + `meta` (JSON). Crea un element ACTA o NOTA amb l'adjunt. */
export async function POST(req: NextRequest, { params }: Params) {
  return ambActor(req, params.slug, "VIEW", async (actor) => {
    const programaId = params.programaId;
    // Comprova l'accés abans de tocar el disc (NOT_FOUND si no hi té accés)
    await resolAcces(actor, programaId);

    let fd: FormData;
    try {
      fd = await req.formData();
    } catch {
      throw new ProgramaError("Cal enviar un formulari multipart", "BAD_INPUT");
    }
    const file = fd.get("file");
    if (!file || typeof file === "string") throw new ProgramaError("Cap fitxer rebut", "BAD_INPUT");
    let meta: MetaPujada;
    try {
      meta = JSON.parse(String(fd.get("meta") ?? "{}")) as MetaPujada;
    } catch {
      throw new ProgramaError("Metadades no vàlides", "BAD_INPUT");
    }
    if (!meta || typeof meta !== "object") throw new ProgramaError("Metadades no vàlides", "BAD_INPUT");
    if (meta.tipus !== "ACTA" && meta.tipus !== "NOTA") throw new ProgramaError("Només es poden pujar actes o notes", "BAD_INPUT");

    const nom = (file.name || "document").slice(0, 255);
    const ext = path.extname(nom).slice(1).toLowerCase();
    const mime = MIME_PER_EXTENSIO[ext];
    if (!mime) throw new ProgramaError("Format no suportat (PDF, Word, text, Markdown o imatge)", "BAD_INPUT");
    if (file.size <= 0) throw new ProgramaError("El fitxer és buit", "BAD_INPUT");
    if (file.size > MAX_MIDA) throw new ProgramaError("Fitxer massa gran (màxim 20 MB)", "BAD_INPUT");

    const titol = typeof meta.titol === "string" && meta.titol.trim() ? meta.titol : nom.replace(/\.[^.]+$/, "");
    const rutaFisica = generatePhysicalPath(nom, undefined, undefined, path.join("programa", actor.espai.id, programaId));
    await writeFile(rutaFisica, Buffer.from(await file.arrayBuffer()));

    let element;
    try {
      element = await crearElement(actor, programaId, {
        tipus: meta.tipus,
        titol,
        puntId: meta.puntId ?? null,
        puntIds: Array.isArray(meta.puntIds) ? meta.puntIds : undefined,
        data: meta.data ?? null,
        contingut: meta.contingut ?? null,
        dades: meta.dades && typeof meta.dades === "object" ? meta.dades : undefined,
        fitxer: { nom, mime, mida: file.size, rutaFisica },
      });
    } catch (e) {
      await deleteFile(rutaFisica).catch(() => null);
      throw e;
    }

    // Extracció de text en segon pla (no bloqueja la resposta)
    void extreureTextAsync(element.id, rutaFisica, mime, nom);
    return NextResponse.json(element, { status: 201 });
  });
}
