/**
 * Generació dels fitxers ofimàtics a partir del que envien els editors del Drive.
 * Punt únic compartit per PUT /api/drive/nodes/[id]/content (desar),
 * POST /api/drive/nodes/[id]/desar-com (desar una còpia en un altre format) i
 * POST /api/drive/nodes/nou-document (documents en blanc).
 *
 * Cada format es desa en el seu format real (un .odt mai rep bytes DOCX).
 * NOMÉS servidor.
 */

import type { OfficeFormat } from "@/lib/drive-file-types";
import type { EditorDoc } from "@/lib/office/docx/types";
import type { WorkbookModel } from "@/lib/office/sheet/model";
import type { DeckModel } from "@/lib/office/slides/model";

export class OfficeSaveError extends Error {
  constructor(message: string, public readonly code: string, public readonly status: number) {
    super(message);
  }
}

/** Família de l'editor que pot produir cada format */
export function familiaFormat(f: OfficeFormat): "docx" | "workbook" | "presentation" {
  if (f === "docx" || f === "odt") return "docx";
  if (f === "xlsx" || f === "xls" || f === "ods") return "workbook";
  return "presentation";
}

/** Formats en què es pot desar el contingut d'un editor */
export const FORMATS_DESTI: Record<"docx" | "workbook" | "presentation", OfficeFormat[]> = {
  docx: ["docx", "odt"],
  workbook: ["xlsx", "ods", "xls"],
  presentation: ["pptx"],
};

const BODY_RESERVED = new Set(["type", "content", "baseUpdatedAt", "forcar", "encoding", "bom", "sheets", "workbook", "deck", "format", "nom"]);

function isObj(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === "object" && !Array.isArray(v);
}

/**
 * Converteix el cos d'un desat en els bytes del format indicat.
 * `original`: el fitxer actual (per recuperar imatges i parts que l'editor no envia).
 */
export async function buildOfficeBuffer(params: {
  format: OfficeFormat;
  body: Record<string, unknown>;
  original?: () => Promise<Buffer | undefined>;
}): Promise<Buffer> {
  // Mateix límit de concurrència que les previsualitzacions (conversions en memòria)
  const { withOfficeSlot, PreviewBusyError } = await import("@/lib/drive-preview-content");
  try {
    return await withOfficeSlot(() => buildOfficeBufferInner(params));
  } catch (err) {
    if (err instanceof PreviewBusyError) throw new OfficeSaveError("El servidor està ocupat. Torna-ho a provar d'aquí a un moment.", "SERVICE_UNAVAILABLE", 503);
    throw err;
  }
}

async function buildOfficeBufferInner(params: {
  format: OfficeFormat;
  body: Record<string, unknown>;
  original?: () => Promise<Buffer | undefined>;
}): Promise<Buffer> {
  const { format, body } = params;
  const familia = familiaFormat(format);
  const type = body.type;

  if (familia === "docx") {
    if (type !== "docx" || typeof body.content !== "string") {
      throw new OfficeSaveError("Dades del document incorrectes", "VALIDATION_ERROR", 400);
    }
    const doc: EditorDoc = { html: body.content };
    for (const [k, v] of Object.entries(body)) if (!BODY_RESERVED.has(k)) (doc as unknown as Record<string, unknown>)[k] = v;
    const office = await import("@/lib/office/docx");
    const original = await params.original?.();
    try {
      return await (format === "odt" ? office.editorDocToOdt(doc, original) : office.editorDocToDocx(doc, original));
    } catch (err) {
      if ((err as Error)?.name === "DocumentTooComplexError") throw new OfficeSaveError((err as Error).message, "PAYLOAD_TOO_LARGE", 413);
      throw err;
    }
  }

  if (familia === "workbook") {
    const wb = body.workbook;
    if (type !== "workbook" || !isObj(wb) || !Array.isArray(wb.sheets) || wb.sheets.length === 0) {
      throw new OfficeSaveError("Dades del full de càlcul incorrectes", "VALIDATION_ERROR", 400);
    }
    const sheet = await import("@/lib/office/sheet/server");
    const original = await params.original?.();
    return sheet.writeWorkbook(wb as unknown as WorkbookModel, format as "xlsx" | "xls" | "ods", original);
  }

  // Presentacions: només hi ha escriptor PPTX (l'ODP es desa com a còpia .pptx)
  const deck = body.deck;
  if (type !== "presentation" || !isObj(deck) || !Array.isArray(deck.slides)) {
    throw new OfficeSaveError("Dades de la presentació incorrectes", "VALIDATION_ERROR", 400);
  }
  if (format !== "pptx") {
    throw new OfficeSaveError("Les presentacions ODP es desen com a còpia en format PPTX", "SAVE_AS_REQUIRED", 415);
  }
  const slides = await import("@/lib/office/slides/server");
  const original = await params.original?.();
  try {
    return await slides.writePresentation(deck as unknown as DeckModel, original);
  } catch (err) {
    // L'editor reintenta amb les imatges completes quan rep MEDIA_MISSING (vegeu SlideEditor)
    if (err instanceof Error && err.message.startsWith("MEDIA_MISSING")) throw new OfficeSaveError(err.message, "MEDIA_MISSING", 409);
    throw err;
  }
}

/** Document en blanc del format indicat. */
export async function blankOfficeBuffer(format: OfficeFormat): Promise<Buffer> {
  switch (format) {
    case "docx": return (await import("@/lib/office/docx")).blankDocx();
    case "odt": return (await import("@/lib/office/docx")).blankOdt();
    case "xlsx": return (await import("@/lib/office/sheet/server")).blankWorkbook("xlsx");
    case "ods": return (await import("@/lib/office/sheet/server")).blankWorkbook("ods");
    case "pptx": return (await import("@/lib/office/slides/server")).blankPresentation();
    default: throw new OfficeSaveError("Format no suportat per a documents nous", "UNSUPPORTED_TYPE", 415);
  }
}
