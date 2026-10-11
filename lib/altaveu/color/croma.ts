/**
 * B6 · Croma avançat: port de `chromakey` (distància a la crominància de la
 * clau en YUV BT.601 de rang limitat, igual que RGB_TO_U/V_CCIR d'ffmpeg) i de
 * `despill` (supressió del reflex verd/blau). La previsualització calcula la
 * crominància del píxel des del RGB (ffmpeg fa la mitjana dels 3×3 veïns del
 * pla de croma subestructurat: la diferència és de vora, no de color).
 */

import type { ValorParam } from "../edicio";
import { clamp, clamp01, hexARgb, num, type Rgb } from "./comuns";

/** U, V (0..255) d'un color RGB (0..1), BT.601 rang limitat (CCIR) */
export function uvCcir(c: Rgb): [number, number] {
  const r = c[0] * 255;
  const g = c[1] * 255;
  const b = c[2] * 255;
  const u = 128 + ((-0.168736 * r - 0.331264 * g + 0.5 * b) * 224) / 255;
  const v = 128 + ((0.5 * r - 0.418688 * g - 0.081312 * b) * 224) / 255;
  return [u, v];
}

export interface ParamsCroma {
  clau: Rgb;
  similitud: number;
  suavitat: number;
  despill: number;
  /** canal del reflex: verd o blau (segons la clau); null = cap */
  tipusDespill: "verd" | "blau" | null;
}

export function paramsCroma(p: Record<string, ValorParam>): ParamsCroma {
  const clau = hexARgb(typeof p.color === "string" ? p.color : "#00FF00", [0, 1, 0]);
  const tipusDespill = clau[1] >= clau[2] && clau[1] > clau[0] ? "verd" : clau[2] > clau[1] && clau[2] > clau[0] ? "blau" : null;
  return { clau, similitud: clamp(num(p, "similitud", 0.12), 0.01, 1), suavitat: clamp(num(p, "suavitat", 0.08), 0, 1), despill: clamp(num(p, "despill", 0.5), 0, 1), tipusDespill };
}

/** Alfa (0..1) del croma per a un color (vf_chromakey, sense la mitjana 3×3) */
export function alfaCroma(c: Rgb, p: ParamsCroma): number {
  const [u, v] = uvCcir(c);
  const [ku, kv] = uvCcir(p.clau);
  const du = u - ku;
  const dv = v - kv;
  // vf_chromakey: distància UV normalitzada per 255 (verificat amb ffmpeg al test)
  const diff = Math.sqrt(du * du + dv * dv) / 255;
  if (p.suavitat > 0.0001) return clamp01((diff - p.similitud) / p.suavitat);
  return diff > p.similitud ? 1 : 0;
}

/** vf_despill amb mix 0,5, expand 0, brightness 0: el canal del reflex perd `quantitat`·spillmap */
export function despill(c: Rgb, p: ParamsCroma): Rgb {
  if (!p.tipusDespill || p.despill <= 0) return c;
  const [r, g, b] = c;
  if (p.tipusDespill === "verd") {
    const spill = Math.max(g - (r * 0.5 + b * 0.5), 0);
    return [r, Math.max(g - spill * p.despill, 0), b];
  }
  const spill = Math.max(b - (r * 0.5 + g * 0.5), 0);
  return [r, g, Math.max(b - spill * p.despill, 0)];
}

export function uniformsCroma(p: ParamsCroma): Record<string, number | number[]> {
  const [ku, kv] = uvCcir(p.clau);
  return { u_clauUV: [ku, kv], u_similitud: p.similitud, u_suavitat: p.suavitat, u_despill: p.despill, u_tipusDespill: p.tipusDespill === "verd" ? 1 : p.tipusDespill === "blau" ? 2 : 0 };
}

export const GLSL_CROMA = `
uniform vec2 u_clauUV;
uniform float u_similitud;
uniform float u_suavitat;
uniform float u_despill;
uniform float u_tipusDespill;
vec2 uvCcir(vec3 c) {
  vec3 x = c * 255.0;
  return vec2(128.0 + (-0.168736 * x.r - 0.331264 * x.g + 0.5 * x.b) * 224.0 / 255.0, 128.0 + (0.5 * x.r - 0.418688 * x.g - 0.081312 * x.b) * 224.0 / 255.0);
}
float alfaCroma(vec3 c) {
  vec2 d = uvCcir(c) - u_clauUV;
  float diff = sqrt(dot(d, d)) / 255.0;
  if (u_suavitat > 0.0001) return clamp((diff - u_similitud) / u_suavitat, 0.0, 1.0);
  return diff > u_similitud ? 1.0 : 0.0;
}
vec3 despill(vec3 c) {
  if (u_tipusDespill < 0.5 || u_despill <= 0.0) return c;
  if (u_tipusDespill < 1.5) return vec3(c.r, max(c.g - max(c.g - (c.r * 0.5 + c.b * 0.5), 0.0) * u_despill, 0.0), c.b);
  return vec3(c.r, c.g, max(c.b - max(c.b - (c.r * 0.5 + c.g * 0.5), 0.0) * u_despill, 0.0));
}`;
