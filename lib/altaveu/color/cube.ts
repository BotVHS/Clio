/**
 * B4 · LUTs .cube: validació (pujada), aplicació de referència (interpolació
 * trilineal, com la textura 3D de la previsualització) i generació de .cube
 * a partir d'una funció pura (render de l'HSL i del qualificador amb `lut3d`).
 * Pur: no toca el disc (vegeu ./lut-fitxer.ts per a la memòria cau del render).
 */

import { clamp01, type Rgb } from "./comuns";

export const LUT_MIDA_MIN = 2;
export const LUT_MIDA_MAX = 65;

export interface Cube {
  mida: number;
  /** r és l'índex més ràpid (format .cube); valors ja normalitzats al domini [0, 1] */
  dades: Float32Array;
  titol: string | null;
}

export type ResultatCube = { ok: true; cube: Cube } | { ok: false; error: string };

/** Valida i llegeix un .cube 3D (Adobe/Resolve). Rebutja 1D, mides fora de rang i valors no finits. */
export function llegeixCube(text: string): ResultatCube {
  if (text.length > 16 * 1024 * 1024) return { ok: false, error: "El fitxer és massa gran" };
  let mida = 0;
  let titol: string | null = null;
  let dmin: number[] = [0, 0, 0];
  let dmax: number[] = [1, 1, 1];
  const vals: number[] = [];
  const linies = text.split(/\r?\n/);
  for (let i = 0; i < linies.length; i++) {
    const l = linies[i].trim();
    if (!l || l.startsWith("#")) continue;
    if (/^TITLE\b/i.test(l)) {
      titol = l.replace(/^TITLE\s*/i, "").replace(/^"|"$/g, "").slice(0, 120) || null;
      continue;
    }
    if (/^LUT_1D_SIZE\b/i.test(l)) return { ok: false, error: "Només s'admeten LUTs 3D (LUT_3D_SIZE)" };
    if (/^LUT_3D_SIZE\b/i.test(l)) {
      mida = parseInt(l.split(/\s+/)[1] ?? "", 10);
      if (!Number.isInteger(mida) || mida < LUT_MIDA_MIN || mida > LUT_MIDA_MAX) return { ok: false, error: `La mida de la LUT ha de ser entre ${LUT_MIDA_MIN} i ${LUT_MIDA_MAX}` };
      continue;
    }
    if (/^DOMAIN_MIN\b/i.test(l) || /^DOMAIN_MAX\b/i.test(l)) {
      const v = l.split(/\s+/).slice(1, 4).map(Number);
      if (v.length !== 3 || v.some((x) => !Number.isFinite(x))) return { ok: false, error: `Domini no vàlid a la línia ${i + 1}` };
      if (/^DOMAIN_MIN/i.test(l)) dmin = v;
      else dmax = v;
      continue;
    }
    if (/^LUT_3D_INPUT_RANGE\b/i.test(l)) {
      const v = l.split(/\s+/).slice(1, 3).map(Number);
      if (v.length === 2 && v.every(Number.isFinite)) {
        dmin = [v[0], v[0], v[0]];
        dmax = [v[1], v[1], v[1]];
      }
      continue;
    }
    if (/^[-+\d.]/.test(l)) {
      const p = l.split(/\s+/).map(Number);
      if (p.length < 3 || p.slice(0, 3).some((x) => !Number.isFinite(x))) return { ok: false, error: `Valor no vàlid a la línia ${i + 1}` };
      vals.push(p[0], p[1], p[2]);
      continue;
    }
    // Paraules clau desconegudes (p. ex. LUT_IN_VIDEO_RANGE): s'ignoren
  }
  if (!mida) return { ok: false, error: "Falta LUT_3D_SIZE" };
  const n = mida * mida * mida;
  if (vals.length !== n * 3) return { ok: false, error: `S'esperaven ${n} entrades i n'hi ha ${Math.floor(vals.length / 3)}` };
  if (dmin.some((x, k) => dmax[k] - x <= 1e-9)) return { ok: false, error: "Domini no vàlid" };
  const dades = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) dades[i * 3 + k] = vals[i * 3 + k];
  return { ok: true, cube: { mida, dades, titol } };
}

/** Aplica una LUT amb interpolació trilineal (referència de la textura 3D LINEAR). */
export function aplicaCube(cube: Cube, c: Rgb): Rgb {
  const N = cube.mida;
  const p = c.map((v) => clamp01(v) * (N - 1));
  const i0 = p.map((v) => Math.min(N - 2, Math.floor(v)));
  const f = p.map((v, k) => v - i0[k]);
  const at = (r: number, g: number, b: number, k: number) => cube.dades[((b * N + g) * N + r) * 3 + k];
  const out: Rgb = [0, 0, 0];
  for (let k = 0; k < 3; k++) {
    let s = 0;
    for (let dr = 0; dr <= 1; dr++)
      for (let dg = 0; dg <= 1; dg++)
        for (let db = 0; db <= 1; db++) {
          const w = (dr ? f[0] : 1 - f[0]) * (dg ? f[1] : 1 - f[1]) * (db ? f[2] : 1 - f[2]);
          if (w) s += w * at(i0[0] + dr, i0[1] + dg, i0[2] + db, k);
        }
    out[k] = s;
  }
  return out;
}

/** Text .cube d'una funció de color (mida 17..65; r l'índex més ràpid). */
export function cubeDeFuncio(fn: (c: Rgb) => Rgb, mida = 33, titol = "Altaveu"): string {
  const linies = [`TITLE "${titol.replace(/"/g, "")}"`, `LUT_3D_SIZE ${mida}`];
  const d = mida - 1;
  for (let b = 0; b < mida; b++)
    for (let g = 0; g < mida; g++)
      for (let r = 0; r < mida; r++) {
        const o = fn([r / d, g / d, b / d]);
        linies.push(`${o[0].toFixed(5)} ${o[1].toFixed(5)} ${o[2].toFixed(5)}`);
      }
  return linies.join("\n") + "\n";
}

/**
 * Miniatura d'una LUT sense imatges: la LUT aplicada a una paleta de
 * referència (degradat de grisos + tons de pell + primaris). La UI la pinta
 * com una franja de colors; es desa a `VideoActiu.dades.mostra`.
 */
export const PALETA_MOSTRA: Rgb[] = [
  [0.05, 0.05, 0.05],
  [0.25, 0.25, 0.25],
  [0.5, 0.5, 0.5],
  [0.75, 0.75, 0.75],
  [0.95, 0.95, 0.95],
  [0.87, 0.67, 0.55],
  [0.62, 0.42, 0.3],
  [0.8, 0.2, 0.18],
  [0.2, 0.6, 0.25],
  [0.18, 0.35, 0.75],
  [0.95, 0.8, 0.2],
  [0.3, 0.75, 0.8],
];

export function mostraCube(cube: Cube): string[] {
  return PALETA_MOSTRA.map((c) => {
    const o = aplicaCube(cube, c);
    return `#${o.map((x) => Math.round(clamp01(x) * 255).toString(16).padStart(2, "0")).join("")}`;
  });
}
