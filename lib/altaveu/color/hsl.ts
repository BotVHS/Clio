/**
 * B1 · HSL per franja de color i B8 · qualificador HSL. Funcions pures de
 * color → color (o → màscara) que la previsualització calcula al GLSL i el
 * render aplica amb un `lut3d` generat al vol des d'aquesta mateixa funció
 * (./lut3d.ts), perquè `huesaturation` d'ffmpeg només té 6 colors i una
 * corba diferent.
 *
 * Pesos de les franges: partició de la unitat lineal entre els centres veïns
 * (RANGS_HSL, circulars) × un factor de saturació (els grisos no canvien).
 */

import { RANGS_HSL } from "../cataleg/color";
import type { QualificadorHsl, ValorParam } from "../edicio";
import { clamp01, hslARgb, num, rgbAHsl, smoothstep, type Rgb } from "./comuns";

export const CENTRES_HSL: number[] = RANGS_HSL.map((r) => r.to / 360);

/** Pesos (suma 1) de cada franja per a un to h ∈ [0, 1) */
export function pesosFranges(h: number): number[] {
  const n = CENTRES_HSL.length;
  const w = new Array<number>(n).fill(0);
  const hh = ((h % 1) + 1) % 1;
  for (let i = 0; i < n; i++) {
    const a = CENTRES_HSL[i];
    const b = i + 1 < n ? CENTRES_HSL[i + 1] : CENTRES_HSL[0] + 1;
    let x = hh;
    if (x < a) x += 1;
    if (x >= a && x < b) {
      const t = (x - a) / (b - a);
      w[i] += 1 - t;
      w[(i + 1) % n] += t;
      return w;
    }
  }
  w[0] = 1;
  return w;
}

export interface AjustFranja {
  to: number;
  sat: number;
  llum: number;
}

export function ajustosHsl(p: Record<string, ValorParam>): AjustFranja[] {
  return RANGS_HSL.map((r) => ({ to: num(p, `${r.id}To`, 0), sat: num(p, `${r.id}Sat`, 0), llum: num(p, `${r.id}Llum`, 0) }));
}

export function hslNeutre(p: Record<string, ValorParam>): boolean {
  return ajustosHsl(p).every((a) => Math.abs(a.to) < 1e-6 && Math.abs(a.sat) < 1e-6 && Math.abs(a.llum) < 1e-6);
}

/** to (°) → fracció; sat i llum en [−1, 1] */
export function aplicaHsl(c: Rgb, aj: AjustFranja[]): Rgb {
  const [h, s, l] = rgbAHsl(c);
  const w = pesosFranges(h);
  let dh = 0;
  let ds = 0;
  let dl = 0;
  for (let i = 0; i < w.length; i++) {
    dh += w[i] * aj[i].to;
    ds += w[i] * aj[i].sat;
    dl += w[i] * aj[i].llum;
  }
  const f = smoothstep(0.02, 0.2, s);
  const s2 = clamp01(s * (1 + ds * f));
  const l2 = clamp01(l + 0.5 * dl * f * (1 - Math.abs(2 * l - 1)));
  return hslARgb([h + (dh * f) / 360, s2, l2]);
}

/** Uniforms del GLSL: u_hslTo/Sat/Llum (8 floats cadascun, com a 2 vec4) */
export function uniformsHsl(aj: AjustFranja[]): Record<string, number[]> {
  return { u_hslTo: aj.map((a) => a.to), u_hslSat: aj.map((a) => a.sat), u_hslLlum: aj.map((a) => a.llum), u_hslC: CENTRES_HSL };
}

/** Cos GLSL (necessita GLSL_HSL de ./comuns) */
export const GLSL_HSL_FRANGES = `
uniform vec4 u_hslTo[2];
uniform vec4 u_hslSat[2];
uniform vec4 u_hslLlum[2];
uniform vec4 u_hslC[2];
float hslV(vec4 a[2], int i) { return a[i / 4][i - (i / 4) * 4]; }
vec3 aplicaHsl(vec3 c) {
  vec3 x = aHsl(c);
  float h = fract(x.x);
  float dh = 0.0, ds = 0.0, dl = 0.0;
  for (int i = 0; i < 8; i++) {
    float a = hslV(u_hslC, i);
    float b = i + 1 < 8 ? hslV(u_hslC, i + 1) : hslV(u_hslC, 0) + 1.0;
    float hh = h < a ? h + 1.0 : h;
    if (hh >= a && hh < b) {
      float t = (hh - a) / (b - a);
      int j = i + 1 < 8 ? i + 1 : 0;
      dh = (1.0 - t) * hslV(u_hslTo, i) + t * hslV(u_hslTo, j);
      ds = (1.0 - t) * hslV(u_hslSat, i) + t * hslV(u_hslSat, j);
      dl = (1.0 - t) * hslV(u_hslLlum, i) + t * hslV(u_hslLlum, j);
      break;
    }
  }
  float f = smoothstep(0.02, 0.2, x.y);
  float s2 = clamp(x.y * (1.0 + ds * f), 0.0, 1.0);
  float l2 = clamp(x.z + 0.5 * dl * f * (1.0 - abs(2.0 * x.z - 1.0)), 0.0, 1.0);
  return deHsl(vec3(h + dh * f / 360.0, s2, l2));
}`;

// ─── B8 · Qualificador ────────────────────────────────────────────────────────

/** Pertinença suau a un interval [a, b] amb vora `s` (a > b: interval circular del to) */
function dinsRang(x: number, a: number, b: number, s: number, circular: boolean): number {
  if (circular && a > b) return Math.max(dinsRang(x, a, 1 + s + 1e-6, s, false), dinsRang(x, -s - 1e-6, b, s, false), dinsRang(x + 1, a, 1 + s, s, false));
  const e = Math.max(1e-4, s);
  return smoothstep(a - e, a, x) * (1 - smoothstep(b, b + e, x));
}

/** Valor de la màscara del qualificador (0..1) per a un color */
export function valorQualificador(c: Rgb, q: QualificadorHsl): number {
  const [h, s, l] = rgbAHsl(c);
  const sv = q.suavitat;
  // To: circular; si l'interval és [0,1] sencer no limita
  const totTo = q.to[0] <= 1e-6 && q.to[1] >= 1 - 1e-6;
  const mh = totTo ? 1 : Math.max(dinsRang(h, q.to[0], q.to[1], sv, true), dinsRang(h - 1, q.to[0], q.to[1], sv, true));
  const ms = dinsRang(s, q.saturacio[0], q.saturacio[1], sv, false);
  const ml = dinsRang(l, q.lluminositat[0], q.lluminositat[1], sv, false);
  return clamp01(mh * ms * ml);
}

export const GLSL_QUALIFICADOR = `
uniform vec2 u_qTo;
uniform vec2 u_qSat;
uniform vec2 u_qLlum;
uniform float u_qSuau;
float dinsRang(float x, float a, float b, float s) {
  float e = max(1e-4, s);
  return smoothstep(a - e, a, x) * (1.0 - smoothstep(b, b + e, x));
}
float dinsRangC(float x, float a, float b, float s) {
  if (a > b) return max(max(dinsRang(x, a, 1.0 + s + 1e-6, s), dinsRang(x, -s - 1e-6, b, s)), dinsRang(x + 1.0, a, 1.0 + s, s));
  return dinsRang(x, a, b, s);
}
float qualificador(vec3 c) {
  vec3 x = aHsl(c);
  bool totTo = u_qTo.x <= 1e-6 && u_qTo.y >= 1.0 - 1e-6;
  float mh = totTo ? 1.0 : max(dinsRangC(x.x, u_qTo.x, u_qTo.y, u_qSuau), dinsRangC(x.x - 1.0, u_qTo.x, u_qTo.y, u_qSuau));
  return clamp(mh * dinsRang(x.y, u_qSat.x, u_qSat.y, u_qSuau) * dinsRang(x.z, u_qLlum.x, u_qLlum.y, u_qSuau), 0.0, 1.0);
}`;

export const QUALIFICADOR_DEFECTE: QualificadorHsl = { to: [0.25, 0.45], saturacio: [0.15, 1], lluminositat: [0.1, 0.9], suavitat: 0.1 };
