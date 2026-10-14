/**
 * Altaveu Imatge — format de fitxer `.clio-img` (docs/imatge/contracte.md §3.4).
 *
 * Contenidor ZIP (com OpenRaster/.ora), llegible amb qualsevol eina:
 *
 *   mimetype                          "application/vnd.clio.imatge" (PRIMERA entrada, sense comprimir)
 *   manifest.json                     ManifestClioImg (UTF-8; document + índex de tessel·les)
 *   tesselles/<h0h1>/<hash>.ctl       binari canònic de cada tessel·la (codificaTessella), DEFLATE
 *   miniatura.png                     opcional, ≤ 512 px de costat (llistes, Drive)
 *   previsualitzacio.png              opcional, imatge aplanada a mida real (visors externs)
 *
 * Regles de lectura (antibomba): com a molt `LIMITS_FITXER.entrades` entrades,
 * cada tessel·la ha de mesurar exactament `midaBinariTessella(format)` i el seu
 * SHA-256 ha de coincidir amb el nom; el manifest ≤ 64 MB; tota tessel·la que el
 * document referencia ha de ser al fitxer.
 */

import JSZip from "jszip";
import { DOCUMENT_VERSIO, FORMATS_BITMAP, type FormatBitmap } from "./base";
import { tessellesDocument } from "./consultes";
import type { DocumentImatge } from "./document";
import { sha256Hex } from "./hash";
import { MagatzemMemoria, codificaTessella, descodificaTessella, midaBinariTessella, type Hash, type MagatzemTesselles } from "./tesselles";
import { parseDocument } from "./validacio";

export const MIME_CLIO_IMG = "application/vnd.clio.imatge";
export const EXTENSIO_CLIO_IMG = ".clio-img";
export const VERSIO_FORMAT_FITXER = 1;

export const LIMITS_FITXER = {
  entrades: 200_000,
  manifestBytes: 64 * 1024 * 1024,
} as const;

export interface ManifestClioImg {
  format: "clio-img";
  versioFormat: typeof VERSIO_FORMAT_FITXER;
  /** versió del model del document (DocumentImatge.versio) */
  versioDocument: number;
  generador: string;
  creat: string;
  document: DocumentImatge;
  /** índex: hash → format de la tessel·la (per validar abans de descodificar) */
  tesselles: Record<Hash, { format: string }>;
}

export function rutaTessellaZip(h: Hash): string {
  return `tesselles/${h.slice(0, 2)}/${h}.ctl`;
}

export interface OpcionsEscriuClioImg {
  generador?: string;
  miniaturaPng?: Uint8Array;
  previsualitzacioPng?: Uint8Array;
  /** nivell DEFLATE (1..9; defecte 6) */
  nivell?: number;
}

export async function escriuClioImg(doc: DocumentImatge, magatzem: MagatzemTesselles, o: OpcionsEscriuClioImg = {}): Promise<Uint8Array> {
  const zip = new JSZip();
  zip.file("mimetype", MIME_CLIO_IMG, { compression: "STORE" });
  const hashes = Array.from(tessellesDocument(doc)).sort();
  const index: ManifestClioImg["tesselles"] = {};
  if (magatzem.carrega) await magatzem.carrega(hashes);
  for (const h of hashes) {
    const t = magatzem.obte(h);
    if (!t) throw new Error(`Falta la tessel·la ${h} al magatzem`);
    index[h] = { format: t.format };
    zip.file(rutaTessellaZip(h), codificaTessella(t), { compression: "DEFLATE", compressionOptions: { level: o.nivell ?? 6 } });
  }
  const manifest: ManifestClioImg = {
    format: "clio-img",
    versioFormat: VERSIO_FORMAT_FITXER,
    versioDocument: DOCUMENT_VERSIO,
    generador: o.generador ?? "Clio · Altaveu Imatge",
    creat: new Date().toISOString(),
    document: doc,
    tesselles: index,
  };
  zip.file("manifest.json", JSON.stringify(manifest), { compression: "DEFLATE" });
  if (o.miniaturaPng) zip.file("miniatura.png", o.miniaturaPng, { compression: "STORE" });
  if (o.previsualitzacioPng) zip.file("previsualitzacio.png", o.previsualitzacioPng, { compression: "STORE" });
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}

export class ErrorFitxer extends Error {}

export async function llegeixClioImg(bytes: Uint8Array | ArrayBuffer, magatzem: MagatzemMemoria = new MagatzemMemoria()): Promise<{ document: DocumentImatge; magatzem: MagatzemMemoria; manifest: Omit<ManifestClioImg, "document"> }> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(bytes);
  } catch {
    throw new ErrorFitxer("No és un fitxer .clio-img (ZIP) vàlid");
  }
  const noms = Object.keys(zip.files);
  if (noms.length > LIMITS_FITXER.entrades) throw new ErrorFitxer("Massa entrades al fitxer");
  const mime = await zip.file("mimetype")?.async("string");
  if (mime !== MIME_CLIO_IMG) throw new ErrorFitxer("Falta o és incorrecte el «mimetype»");
  const mf = zip.file("manifest.json");
  if (!mf) throw new ErrorFitxer("Falta manifest.json");
  const text = await mf.async("string");
  if (text.length > LIMITS_FITXER.manifestBytes) throw new ErrorFitxer("Manifest massa gran");
  let crua: Record<string, unknown>;
  try {
    crua = JSON.parse(text);
  } catch {
    throw new ErrorFitxer("manifest.json no és JSON");
  }
  if (crua.format !== "clio-img" || crua.versioFormat !== VERSIO_FORMAT_FITXER) throw new ErrorFitxer("Versió del format no suportada");
  const document = parseDocument(crua.document);
  const index = (crua.tesselles ?? {}) as Record<string, { format: string }>;
  for (const h of Array.from(tessellesDocument(document))) {
    const e = zip.file(rutaTessellaZip(h));
    if (!e) throw new ErrorFitxer(`Falta la tessel·la ${h}`);
    const bin = await e.async("uint8array");
    const f = index[h]?.format as FormatBitmap | undefined;
    if (!f || !FORMATS_BITMAP.includes(f) || bin.length !== midaBinariTessella(f)) throw new ErrorFitxer(`Tessel·la ${h} amb mida incorrecta`);
    if (sha256Hex(bin) !== h) throw new ErrorFitxer(`Tessel·la ${h} corrupta`);
    magatzem.posaAmbHash(h, descodificaTessella(bin));
  }
  const { document: _d, ...manifest } = crua as unknown as ManifestClioImg;
  return { document, magatzem, manifest };
}
