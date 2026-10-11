/**
 * Altaveu v3 · P2 (color i imatge) — utilitats pures compartides entre el
 * render (ffmpeg), la previsualització (GLSL) i els tests numèrics.
 *
 * Convenció: colors RGB en [0, 1] (no premultiplicats).
 */

import type { ValorParam } from "../edicio";

export type Rgb = [number, number, number];

export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const clamp01 = (v: number) => clamp(v, 0, 1);

/** Paràmetre numèric amb valor per defecte (rebutja NaN/∞) */
export const num = (p: Record<string, ValorParam> | undefined, k: string, d: number): number => {
  const v = p?.[k];
  return typeof v === "number" && Number.isFinite(v) ? v : d;
};

/** "#RRGGBB" → [r, g, b] en [0, 1] */
export function hexARgb(hex: string | null | undefined, def: Rgb = [0, 0, 0]): Rgb {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex ?? "");
  if (!m) return def;
  const v = parseInt(m[1], 16);
  return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
}

export function rgbAHex(c: Rgb): string {
  return `#${c.map((x) => Math.round(clamp01(x) * 255).toString(16).padStart(2, "0")).join("").toUpperCase()}`;
}

export const luma709 = (c: Rgb) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

/** RGB → HSL (h en [0, 1), s, l en [0, 1]). Igual que `aHsl` del GLSL. */
export function rgbAHsl(c: Rgb): Rgb {
  const [r, g, b] = c;
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  const l = (mx + mn) / 2;
  const d = mx - mn;
  if (d < 1e-6) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1) + 1e-6);
  let h: number;
  if (mx === r) h = ((g - b) / d + 6) % 6;
  else if (mx === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return [h / 6, clamp01(s), l];
}

/** HSL → RGB (inversa de `rgbAHsl`). */
export function hslARgb(hsl: Rgb): Rgb {
  const h = ((hsl[0] % 1) + 1) % 1;
  const s = clamp01(hsl[1]);
  const l = clamp01(hsl[2]);
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const k = (n: number) => (n + h * 12) % 12;
  const f = (n: number) => l - c / 2 * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return [clamp01(f(0)), clamp01(f(8)), clamp01(f(4))];
}

/** GLSL equivalent de rgbAHsl/hslARgb (mateixes fórmules) */
export const GLSL_HSL = `
vec3 aHsl(vec3 c) {
  float mx = max(c.r, max(c.g, c.b));
  float mn = min(c.r, min(c.g, c.b));
  float l = (mx + mn) * 0.5;
  float d = mx - mn;
  if (d < 1e-6) return vec3(0.0, 0.0, l);
  float s = clamp(d / (1.0 - abs(2.0 * l - 1.0) + 1e-6), 0.0, 1.0);
  float h;
  if (mx == c.r) h = mod((c.g - c.b) / d + 6.0, 6.0);
  else if (mx == c.g) h = (c.b - c.r) / d + 2.0;
  else h = (c.r - c.g) / d + 4.0;
  return vec3(h / 6.0, s, l);
}
float hslK(float n, float h) { return mod(n + h * 12.0, 12.0); }
float hslF(float n, vec3 x, float c) { float k = hslK(n, x.x); return x.z - c * 0.5 * max(-1.0, min(min(k - 3.0, 9.0 - k), 1.0)); }
vec3 deHsl(vec3 x) {
  x = vec3(fract(x.x), clamp(x.y, 0.0, 1.0), clamp(x.z, 0.0, 1.0));
  float c = (1.0 - abs(2.0 * x.z - 1.0)) * x.y;
  return clamp(vec3(hslF(0.0, x, c), hslF(8.0, x, c), hslF(4.0, x, c)), 0.0, 1.0);
}
`;

/** Interpolació suau (com `smoothstep` de GLSL) */
export function smoothstep(a: number, b: number, x: number): number {
  const t = clamp01((x - a) / (b - a || 1e-9));
  return t * t * (3 - 2 * t);
}
