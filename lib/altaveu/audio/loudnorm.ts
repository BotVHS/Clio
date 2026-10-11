/**
 * Altaveu v3 · P4 (D3, D9) — normalització de sonoritat a l'exportació
 * (`loudnorm` en dues passades) i lectura de les mesures d'ffmpeg. PUR.
 */

import type { AudioMaster } from "../edicio";

/** Mesura de la primera passada de loudnorm (print_format=json) */
export interface MesuraLoudnorm {
  input_i: number;
  input_tp: number;
  input_lra: number;
  input_thresh: number;
  target_offset: number;
}

/** Pic real per defecte quan l'edició no en fixa cap (v2: TP=−1.5) */
export const PIC_DEFECTE = -1.5;
export const LRA_DEFECTE = 11;

const f2 = (v: number) => {
  const r = Math.round(v * 100) / 100;
  return String(Object.is(r, -0) ? 0 : r);
};

/**
 * Filtre loudnorm del màster. Sense mesura: una passada (dinàmic, com a la
 * v2). Amb mesura: segona passada lineal amb els valors mesurats.
 */
export function filtreLoudnorm(m: Pick<AudioMaster, "lufs" | "picMaxim">, mesura?: MesuraLoudnorm | null): string {
  const base = `loudnorm=I=${m.lufs}:TP=${m.picMaxim ?? PIC_DEFECTE}:LRA=${LRA_DEFECTE}`;
  if (!mesura) return base;
  return `${base}:measured_I=${f2(mesura.input_i)}:measured_TP=${f2(mesura.input_tp)}:measured_LRA=${f2(mesura.input_lra)}:measured_thresh=${f2(mesura.input_thresh)}:offset=${f2(mesura.target_offset)}:linear=true`;
}

/** Filtre de la primera passada (només mesura) */
export function filtreLoudnormMesura(m: Pick<AudioMaster, "lufs" | "picMaxim">): string {
  return `loudnorm=I=${m.lufs}:TP=${m.picMaxim ?? PIC_DEFECTE}:LRA=${LRA_DEFECTE}:print_format=json`;
}

/** Limitador final del màster (v2: 0.95 ≈ −0.45 dBFS); amb pic màxim, el sostre és el pic */
export function filtreLimitadorMaster(m: Pick<AudioMaster, "picMaxim">): string {
  if (m.picMaxim == null) return "alimiter=limit=0.95:level=disabled";
  const lin = Math.min(1, Math.max(0.0625, Math.pow(10, m.picMaxim / 20)));
  return `alimiter=limit=${Math.round(lin * 10000) / 10000}:level=disabled`;
}

/** Llegeix el bloc JSON que loudnorm escriu al registre (stderr) */
export function parseMesuraLoudnorm(stderr: string): MesuraLoudnorm | null {
  const i = stderr.lastIndexOf("{");
  const j = stderr.lastIndexOf("}");
  if (i < 0 || j < i) return null;
  try {
    const o = JSON.parse(stderr.slice(i, j + 1)) as Record<string, string>;
    const num = (k: string) => Number(o[k]);
    const m: MesuraLoudnorm = { input_i: num("input_i"), input_tp: num("input_tp"), input_lra: num("input_lra"), input_thresh: num("input_thresh"), target_offset: num("target_offset") };
    // Silenci: loudnorm dona -inf; no té sentit fer la segona passada
    if (!Object.values(m).every((v) => Number.isFinite(v))) return null;
    return m;
  } catch {
    return null;
  }
}

/** Informe de sonoritat d'un fitxer exportat (filtre ebur128) */
export interface InformeSonoritat {
  integrat: number;
  lra: number;
  /** pic real (dBTP) */
  picReal: number;
  /** màxims momentani i a curt termini (LUFS) */
  momentaniMax: number | null;
  curtMax: number | null;
  /** objectiu del màster (si es normalitzava) */
  objectiu: number | null;
  picMaxim: number | null;
  plataforma: string | null;
  mesuratAt: string;
}

/**
 * Llegeix el resum final d'`ebur128=peak=true` (stderr) i, si n'hi ha, els
 * màxims de les línies periòdiques (M: … S: …).
 */
export function parseResumEbur128(stderr: string): Pick<InformeSonoritat, "integrat" | "lra" | "picReal" | "momentaniMax" | "curtMax"> | null {
  const k = stderr.lastIndexOf("Summary:");
  if (k < 0) return null;
  const resum = stderr.slice(k);
  const integrat = /Integrated loudness:\s*\n\s*I:\s*(-?[\d.]+|-inf)\s*LUFS/i.exec(resum);
  const lra = /Loudness range:\s*\n\s*LRA:\s*(-?[\d.]+)\s*LU/i.exec(resum);
  const pic = /True peak:\s*\n\s*Peak:\s*(-?[\d.]+|-inf)\s*dBFS/i.exec(resum);
  if (!integrat) return null;
  const v = (s: string | undefined) => (s == null || /inf/.test(s) ? -Infinity : Number(s));
  let mMax: number | null = null;
  let sMax: number | null = null;
  const re = /\bM:\s*(-?[\d.]+)\s+S:\s*(-?[\d.]+)/g;
  let x: RegExpExecArray | null;
  const linies = stderr.slice(0, k);
  while ((x = re.exec(linies))) {
    const m = Number(x[1]);
    const s = Number(x[2]);
    if (Number.isFinite(m) && m > -120) mMax = mMax == null ? m : Math.max(mMax, m);
    if (Number.isFinite(s) && s > -120) sMax = sMax == null ? s : Math.max(sMax, s);
  }
  return { integrat: v(integrat[1]), lra: lra ? Number(lra[1]) : 0, picReal: v(pic?.[1]), momentaniMax: mMax, curtMax: sMax };
}

/** Avisos d'un informe respecte de l'objectiu (text curt per a la UI) */
export function avisosInforme(inf: InformeSonoritat): string[] {
  const out: string[] = [];
  if (inf.objectiu != null && Number.isFinite(inf.integrat) && Math.abs(inf.integrat - inf.objectiu) > 1) out.push(`Sonoritat ${inf.integrat.toFixed(1)} LUFS (objectiu ${inf.objectiu})`);
  const sostre = inf.picMaxim ?? PIC_DEFECTE;
  if (Number.isFinite(inf.picReal) && inf.picReal > sostre + 0.3) out.push(`Pic real ${inf.picReal.toFixed(1)} dBTP (màxim ${sostre})`);
  return out;
}
