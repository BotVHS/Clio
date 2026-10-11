/**
 * B1/B3 · Correccions per canal (funcions 1D de cada canal R, G, B):
 *   - «rodes-color»: lift / gamma / gain / offset per canal + lluminositat (Y);
 *   - «temperatura-tint»: dues etapes de guanys per canal (cada una retallada);
 *   - «iguala-color» (B3): guany i desplaçament per canal.
 *
 * Una sola fórmula per efecte, en tres formes que els tests comparen:
 *   TS (`fn…`), GLSL escalar (`GLSL_…`, mateixes operacions) i expressió
 *   d'ffmpeg (`lutrgb`, `val` = 0..255, arrodonida com la taula de vf_lut;
 *   temperatura-tint: `colorchannelmixer`, que admet ordres per animar-la).
 */

import type { ValorParam } from "../edicio";
import { clamp01, num, type Rgb } from "./comuns";

const r6 = (v: number) => {
  const s = (Math.round(v * 1e6) / 1e6).toFixed(6).replace(/0+$/, "").replace(/\.$/, "");
  return s === "-0" ? "0" : s;
};

// ─── Rodes de color (lift / gamma / gain / offset) ───────────────────────────

export const RODES = ["lift", "gamma", "gain", "offset"] as const;
export type Roda = (typeof RODES)[number];

export interface CanalRodes {
  L: number;
  Gm: number;
  G: number;
  O: number;
}

/** Valors efectius per canal (canal + lluminositat Y), dins de [−1, 1] */
export function canalsRodes(p: Record<string, ValorParam>): [CanalRodes, CanalRodes, CanalRodes] {
  const v = (r: Roda, c: "R" | "G" | "B") => num(p, `${r}${c}`, 0) + num(p, `${r}Y`, 0);
  return (["R", "G", "B"] as const).map((c) => ({ L: v("lift", c), Gm: v("gamma", c), G: v("gain", c), O: v("offset", c) })) as [CanalRodes, CanalRodes, CanalRodes];
}

/**
 * x' = clip(x·(1+G) + ½·L·(1−x)); x'' = x'^(1/max(0,05, 1+Gm)); sortida = clip(x'' + ½·O)
 */
export function fnRoda(x: number, k: CanalRodes): number {
  const v = clamp01(x * (1 + k.G) + 0.5 * k.L * (1 - x));
  return clamp01(Math.pow(v, 1 / Math.max(0.05, 1 + k.Gm)) + 0.5 * k.O);
}

export function aplicaRodes(c: Rgb, p: Record<string, ValorParam>): Rgb {
  const k = canalsRodes(p);
  return [fnRoda(c[0], k[0]), fnRoda(c[1], k[1]), fnRoda(c[2], k[2])];
}

export function rodesNeutres(p: Record<string, ValorParam>): boolean {
  return canalsRodes(p).every((k) => Math.abs(k.L) < 1e-6 && Math.abs(k.Gm) < 1e-6 && Math.abs(k.G) < 1e-6 && Math.abs(k.O) < 1e-6);
}

export const GLSL_RODES = `
float fnRoda(float x, float L, float Gm, float G, float O) {
  float v = clamp(x * (1.0 + G) + 0.5 * L * (1.0 - x), 0.0, 1.0);
  return clamp(pow(v, 1.0 / max(0.05, 1.0 + Gm)) + 0.5 * O, 0.0, 1.0);
}`;

/** Expressió de lutrgb (0..255) d'un canal */
export function exprRoda(k: CanalRodes): string {
  const x = "val/255";
  return `clip(255*clip(pow(clip(${x}*${r6(1 + k.G)}+${r6(0.5 * k.L)}*(1-${x}),0,1),${r6(1 / Math.max(0.05, 1 + k.Gm))})+${r6(0.5 * k.O)},0,1)+0.5,0,255)`;
}

// ─── Temperatura i tint ───────────────────────────────────────────────────────

/** Guanys de les dues etapes: temperatura (R, B) i tint (G; R i B compensen) */
export function guanysTemperatura(temperatura: number, tint: number): { t: Rgb; i: Rgb } {
  const T = temperatura / 100;
  const I = tint / 100;
  return { t: [1 + 0.25 * T, 1, 1 - 0.25 * T], i: [1 + 0.1 * I, 1 - 0.2 * I, 1 + 0.1 * I] };
}

export function aplicaTemperaturaTint(c: Rgb, p: Record<string, ValorParam>): Rgb {
  const g = guanysTemperatura(num(p, "temperatura", 0), num(p, "tint", 0));
  return [0, 1, 2].map((j) => clamp01(clamp01(c[j] * g.t[j]) * g.i[j])) as Rgb;
}

export const GLSL_TEMPERATURA = `
float fnTemp(float x, float gt, float gi) {
  return clamp(clamp(x * gt, 0.0, 1.0) * gi, 0.0, 1.0);
}`;

// ─── Iguala el color (B3) ─────────────────────────────────────────────────────

export function fnIguala(x: number, guany: number, desp: number): number {
  return clamp01(x * guany + desp);
}

export function aplicaIguala(c: Rgb, p: Record<string, ValorParam>): Rgb {
  return [fnIguala(c[0], num(p, "guanyR", 1), num(p, "despR", 0)), fnIguala(c[1], num(p, "guanyG", 1), num(p, "despG", 0)), fnIguala(c[2], num(p, "guanyB", 1), num(p, "despB", 0))];
}

export const GLSL_IGUALA = `
float fnIguala(float x, float g, float d) {
  return clamp(x * g + d, 0.0, 1.0);
}`;

export function exprIguala(guany: number, desp: number): string {
  return `clip(val*${r6(guany)}+${r6(desp * 255 + 0.5)},0,255)`;
}
