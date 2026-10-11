/**
 * Altaveu v3 (P5, E3/E11) — validació dels fitxers d'actius de títols i
 * gràfics que es pugen (VideoActiu FONT i LOTTIE). NOMÉS servidor (Brotli per
 * al WOFF2). La crida lib/altaveu/color/actius-db.ts (validaFitxerActiu).
 */

import { brotliDecompressSync } from "zlib";
import { analitzaLottie, duradaLottie } from "../capes/lottie/reproductor";
import { validaFont } from "./fonts";

/** Seguretat (revisio-seguretat S5): límit del bloc Brotli d'un WOFF2 (bomba de descompressió) */
export const MAX_WOFF2_DESCOMPRIMIT = 64 * 1024 * 1024;

export type ResultatValidacioP5 = { ok: true; nomFitxer: string; mime: string; dades: Record<string, unknown> } | { ok: false; error: string };

/** TTF, OTF o WOFF2 amb taules llegibles; desa la família, el pes i les mètriques */
export function validaFontActiu(buf: Buffer): ResultatValidacioP5 {
  try {
    const m = validaFont(new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength), (x) => new Uint8Array(brotliDecompressSync(x, { maxOutputLength: MAX_WOFF2_DESCOMPRIMIT })));
    return { ok: true, nomFitxer: `font.${m.format}`, mime: m.format === "woff2" ? "font/woff2" : m.format === "otf" ? "font/otf" : "font/ttf", dades: { ...m } };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? `La font no és vàlida: ${err.message}` : "La font no és vàlida (TTF, OTF o WOFF2)" };
  }
}

/** JSON de Bodymovin que el reproductor lleuger pot reproduir; desa el que no se suporta per avisar-ne */
export function validaLottieActiu(buf: Buffer): ResultatValidacioP5 {
  let j: unknown;
  try {
    j = JSON.parse(buf.toString("utf8"));
  } catch {
    return { ok: false, error: "El fitxer Lottie no és JSON vàlid" };
  }
  try {
    const { anim, noSuportat } = analitzaLottie(j);
    return { ok: true, nomFitxer: "lottie.json", mime: "application/json", dades: { w: anim.w, h: anim.h, fr: anim.fr, durada: Math.round(duradaLottie(anim) * 100) / 100, noSuportat } };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "No és una animació Lottie" };
  }
}
