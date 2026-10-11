/**
 * Altaveu — disposició per format dels elements que es manipulen directament
 * al visor i que no tenen `transform` (subtítols, rètols i logo de la marca).
 * Pur i compartit per la previsualització (components/altaveu/motor/CapaGrafics.tsx,
 * escena.ts) i el render (render/ass.ts, render/planificador.ts): una sola
 * font de veritat per a la paritat visor ↔ exportació.
 */

import { FORMATS, PLANTILLES_SUBTITOLS, type EstilText, type FormatClip } from "./base";
import type { ClipRetol, Edicio, MarcaV2, SubtitolsV2 } from "./edicio";

/** Límits de la disposició (els mateixos que valida l'esquema d'edicio.ts) */
export const LIMITS_DISPOSICIO = {
  midaFont: { min: 12, max: 240 },
  ampladaMax: { min: 0.1, max: 1 },
  escalaRetol: { min: 0.3, max: 4 },
  escalaLogo: { min: 0.1, max: 5 },
} as const;

/** Posició del logo per defecte (si ni l'edició ni la marca en tenen) */
export const POSICIO_LOGO_DEFECTE = { x: 0.88, y: 0.08, escala: 1 } as const;

export interface DisposicioSubtitols {
  /** punt d'ancoratge horitzontal (fracció de W): vora esquerra, centre o vora dreta del bloc segons l'alineació */
  x: number;
  /** centre vertical del bloc (fracció d'H) */
  y: number;
  /** mida de la font (px de referència, costat curt 1080) */
  mida: number;
  /** amplada màxima del bloc (fracció de l'amplada útil entre zones segures) o null = sense ajust automàtic */
  ampladaMax: number | null;
  /** estil amb la mida del format ja aplicada */
  estil: EstilText;
}

/** x per defecte dels subtítols segons l'alineació (com a la v2: vores de la zona segura o centre) */
export function xSubtitolsDefecte(alineacio: EstilText["alineacio"], format: FormatClip): number {
  const safe = FORMATS[format].safe;
  return alineacio === "esquerra" ? safe.esquerra : alineacio === "dreta" ? 1 - safe.dreta : 0.5;
}

/** Disposició efectiva dels subtítols en un format (posicioY + `disposicio` per format) */
export function disposicioSubtitols(s: Pick<SubtitolsV2, "estil" | "plantilla" | "posicioY" | "disposicio">, format: FormatClip): DisposicioSubtitols {
  const d = s.disposicio?.[format] ?? {};
  const mida = d.mida ?? s.estil.mida;
  return {
    x: d.x ?? xSubtitolsDefecte(s.estil.alineacio, format),
    y: s.posicioY[format] ?? PLANTILLES_SUBTITOLS[s.plantilla]?.posicioY ?? 0.75,
    mida,
    ampladaMax: d.ampladaMax ?? null,
    estil: mida === s.estil.mida ? s.estil : { ...s.estil, mida },
  };
}

/** Amplada útil del format (entre zones segures), px de sortida */
export function ampladaUtil(format: FormatClip): number {
  const F = FORMATS[format];
  return F.w * (1 - F.safe.esquerra - F.safe.dreta);
}

/**
 * Interval horitzontal [esquerra, dreta] (px de sortida) del bloc de subtítols
 * amb amplada màxima, segons l'alineació (marges L/R de l'event ASS).
 */
export function intervalSubtitols(d: Pick<DisposicioSubtitols, "x" | "ampladaMax" | "estil">, format: FormatClip): { esquerra: number; dreta: number } | null {
  if (d.ampladaMax == null) return null;
  const W = FORMATS[format].w;
  const ample = Math.max(100, d.ampladaMax * ampladaUtil(format));
  const px = d.x * W;
  const esquerra = d.estil.alineacio === "esquerra" ? px : d.estil.alineacio === "dreta" ? px - ample : px - ample / 2;
  return { esquerra, dreta: esquerra + ample };
}

/** Escala d'un rètol en un format (1 = mides de RETOL_BARRA / RETOL_TARGETA) */
export function escalaRetol(c: Pick<ClipRetol, "escala">, format: FormatClip): number {
  return c.escala?.[format] ?? 1;
}

/** Posició i escala del logo de la marca: la de l'edició (manipulada al visor) o la del kit de marca */
export function posicioLogo(e: Pick<Edicio, "marca">, marca: Pick<MarcaV2, "logoPosicio"> | null | undefined, format: FormatClip): { x: number; y: number; escala: number } {
  return e.marca.logoPosicio?.[format] ?? marca?.logoPosicio?.[format] ?? POSICIO_LOGO_DEFECTE;
}
