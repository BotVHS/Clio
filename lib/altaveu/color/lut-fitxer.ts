/**
 * Memòria cau de LUTs 3D generades (NOMÉS servidor). El render de l'HSL per
 * franges i del qualificador (B1/B8) passa la funció pura a `lut3d`: el fitxer
 * .cube s'escriu una sola vegada per contingut (sha1 de la clau), de manera que
 * construir el filtre segueix sent determinista (mateixos paràmetres → mateix
 * camí). Directori: ALTAVEU_LUT_CACHE o <tmp>/altaveu-lut3d.
 */

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, renameSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Rgb } from "./comuns";
import { cubeDeFuncio } from "./cube";

export const MIDA_LUT_GENERADA = 33;

export function dirLutsGenerades(): string {
  return process.env.ALTAVEU_LUT_CACHE || join(tmpdir(), "altaveu-lut3d");
}

/** Camí absolut d'un .cube generat amb `fn`; `clau` ha d'identificar la funció i els paràmetres. */
export function fitxerLut3d(clau: string, fn: (c: Rgb) => Rgb, mida = MIDA_LUT_GENERADA): string {
  const dir = dirLutsGenerades();
  const hash = createHash("sha1").update(`${mida}|${clau}`).digest("hex").slice(0, 24);
  const cami = join(dir, `${hash}.cube`);
  if (existsSync(cami)) return cami;
  mkdirSync(dir, { recursive: true });
  const tmp = `${cami}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(tmp, cubeDeFuncio(fn, mida, "Altaveu P2"), "utf8");
  renameSync(tmp, cami);
  return cami;
}

/** Fitxer de text a la memòria cau per contingut (p. ex. màscares PGM quan no hi ha fitxers auxiliars) */
export function fitxerCache(contingut: string, ext: string): string {
  const dir = dirLutsGenerades();
  const hash = createHash("sha1").update(contingut).digest("hex").slice(0, 24);
  const cami = join(dir, `${hash}${ext}`);
  if (existsSync(cami)) return cami;
  mkdirSync(dir, { recursive: true });
  const tmp = `${cami}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(tmp, contingut, "utf8");
  renameSync(tmp, cami);
  return cami;
}
