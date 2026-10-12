/**
 * API de servidor de l'editor de presentacions (PPTX/ODP). NOMÉS servidor.
 *
 *  - readPresentation: PPTX/ODP → DeckModel (amb protecció contra zip bombs)
 *  - writePresentation: DeckModel → PPTX (reutilitza mitjans i objectes de l'original)
 *  - blankPresentation: PPTX nou (16:9) amb una diapositiva de títol
 */

import type JSZipType from "jszip";
import type { DeckModel } from "./model";
import { readPptx } from "./pptx-reader";
import { readOdp } from "./odp-reader";
import { writePptx } from "./pptx-writer";
import { blankDeck } from "./templates";

export type { DeckModel } from "./model";

const ZIP_LIMITS = {
  maxTotalUncompressed: 300 * 1024 * 1024,
  maxRatio: 100,
  ratioMinBytes: 20 * 1024 * 1024,
};

async function openZip(buffer: Buffer): Promise<JSZipType> {
  const { assertSafeZip, ZipBombError } = await import("@/lib/zip-guard");
  try {
    const { zip } = await assertSafeZip(buffer, ZIP_LIMITS);
    return zip as JSZipType;
  } catch (err) {
    if (err instanceof ZipBombError) throw new Error("La presentació té una mida o compressió anòmala i no es pot obrir per seguretat");
    throw new Error("No s'ha pogut llegir la presentació (pot estar malmesa o protegida)");
  }
}

export async function readPresentation(
  buffer: Buffer,
  ext: "pptx" | "odp",
  opts: { mode: "edit" | "preview" },
): Promise<{ deck: DeckModel; truncated: boolean; warnings: string[] }> {
  const zip = await openZip(buffer);
  const isOdp = ext === "odp" || (!!zip.file("content.xml") && !zip.file("ppt/presentation.xml"));
  const res = isOdp ? await readOdp(zip, opts) : await readPptx(zip, opts);
  if (!res.deck.lang) res.deck.lang = "ca-ES";
  return res;
}

/** Validació mínima del model rebut del client (evita errors en escriure) */
export function isDeckModel(v: unknown): v is DeckModel {
  if (!v || typeof v !== "object") return false;
  const d = v as Partial<DeckModel>;
  return typeof d.widthPt === "number" && typeof d.heightPt === "number" && Array.isArray(d.slides)
    && d.slides.every((s) => s && typeof s === "object" && Array.isArray((s as { elements?: unknown }).elements));
}

export async function writePresentation(deck: DeckModel, original?: Buffer): Promise<Buffer> {
  if (!isDeckModel(deck)) throw new Error("Model de presentació invàlid");
  return writePptx(deck, original);
}

export async function blankPresentation(): Promise<Buffer> {
  return writePptx(blankDeck("office"));
}
