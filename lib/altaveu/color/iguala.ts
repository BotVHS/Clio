/**
 * B3 · Igualar el color d'un clip a un altre: transferència de mitjana i
 * desviació per canal RGB (Reinhard simplificat) → paràmetres de l'efecte
 * «iguala-color» (guany i desplaçament per canal, ./canals.ts). Pur: les
 * estadístiques es calculen sobre fotogrames reduïts (RGBA 8 bits).
 */

import { clamp } from "./comuns";

export interface EstadistiquesColor {
  mitjana: [number, number, number];
  desviacio: [number, number, number];
  n: number;
}

/** Mitjana i desviació (0..1) dels píxels opacs d'una imatge RGBA */
export function estadistiques(px: ArrayLike<number>, pas = 1): EstadistiquesColor {
  const s = [0, 0, 0];
  const s2 = [0, 0, 0];
  let n = 0;
  for (let i = 0; i + 3 < px.length; i += 4 * Math.max(1, pas)) {
    if (px[i + 3] < 128) continue;
    for (let k = 0; k < 3; k++) {
      const v = px[i + k] / 255;
      s[k] += v;
      s2[k] += v * v;
    }
    n++;
  }
  if (!n) return { mitjana: [0.5, 0.5, 0.5], desviacio: [0.25, 0.25, 0.25], n: 0 };
  const m = s.map((x) => x / n) as [number, number, number];
  const d = s2.map((x, k) => Math.sqrt(Math.max(0, x / n - m[k] * m[k]))) as [number, number, number];
  return { mitjana: m, desviacio: d, n };
}

/**
 * Paràmetres perquè `font` s'assembli a `referencia`: guany = σref/σfont
 * (limitat a 0,25..3) i desplaçament = μref − guany·μfont (−0,5..0,5).
 * `forca` (0..1) barreja amb la identitat.
 */
export function paramsIguala(font: EstadistiquesColor, referencia: EstadistiquesColor, forca = 1): Record<string, number> {
  const out: Record<string, number> = {};
  (["R", "G", "B"] as const).forEach((c, k) => {
    const g0 = font.desviacio[k] > 1e-3 ? referencia.desviacio[k] / font.desviacio[k] : 1;
    const g = clamp(1 + (clamp(g0, 0.25, 3) - 1) * forca, 0, 3);
    const d = clamp((referencia.mitjana[k] - g * font.mitjana[k]) * forca + (1 - forca) * 0, -0.5, 0.5);
    out[`guany${c}`] = Math.round(g * 1e4) / 1e4;
    out[`desp${c}`] = Math.round(d * 1e4) / 1e4;
  });
  return out;
}
