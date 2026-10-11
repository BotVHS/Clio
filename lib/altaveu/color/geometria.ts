/**
 * B11 · Correcció de perspectiva de 4 cantonades (`perspective` d'ffmpeg amb
 * sense=source: les cantonades de la FONT que van a les del quadre) i
 * B12 · paràmetres de gra, nitidesa i reducció de soroll compartits entre el
 * render i la previsualització.
 */

import type { ValorParam } from "../edicio";
import { clamp, num } from "./comuns";

export type Quad = [[number, number], [number, number], [number, number], [number, number]];

/** Cantonades (normalitzades a la font): 0 dalt-esq, 1 dalt-dreta, 2 baix-esq, 3 baix-dreta (ordre d'ffmpeg) */
export function cantonades(p: Record<string, ValorParam>): Quad {
  return [
    [num(p, "x0", 0), num(p, "y0", 0)],
    [num(p, "x1", 1), num(p, "y1", 0)],
    [num(p, "x2", 0), num(p, "y2", 1)],
    [num(p, "x3", 1), num(p, "y3", 1)],
  ];
}

export function perspectivaNeutra(p: Record<string, ValorParam>): boolean {
  const q = cantonades(p);
  const id: Quad = [
    [0, 0],
    [1, 0],
    [0, 1],
    [1, 1],
  ];
  return q.every((c, i) => Math.abs(c[0] - id[i][0]) < 1e-6 && Math.abs(c[1] - id[i][1]) < 1e-6);
}

/** Homografia quadrat unitat → quadrilàter (Heckbert): [a,b,c, d,e,f, g,h,1] */
export function homografia(q: Quad): number[] {
  const [p0, p1, p3, p2] = [q[0], q[1], q[2], q[3]]; // P0 (0,0) · P1 (1,0) · P2 (1,1) · P3 (0,1)
  const [x0, y0] = p0;
  const [x1, y1] = p1;
  const [x2, y2] = p2;
  const [x3, y3] = p3;
  const sx = x0 - x1 + x2 - x3;
  const sy = y0 - y1 + y2 - y3;
  if (Math.abs(sx) < 1e-12 && Math.abs(sy) < 1e-12) return [x1 - x0, x2 - x1, x0, y1 - y0, y2 - y1, y0, 0, 0, 1];
  const dx1 = x1 - x2;
  const dx2 = x3 - x2;
  const dy1 = y1 - y2;
  const dy2 = y3 - y2;
  const den = dx1 * dy2 - dx2 * dy1 || 1e-12;
  const g = (sx * dy2 - dx2 * sy) / den;
  const h = (dx1 * sy - sx * dy1) / den;
  return [x1 - x0 + g * x1, x3 - x0 + h * x3, x0, y1 - y0 + g * y1, y3 - y0 + h * y3, y0, g, h, 1];
}

/** Punt de la font (normalitzat, y avall) per a un punt de la sortida (u, v) */
export function mapaPerspectiva(H: number[], u: number, v: number): [number, number] {
  const w = H[6] * u + H[7] * v + 1;
  return [(H[0] * u + H[1] * v + H[2]) / w, (H[3] * u + H[4] * v + H[5]) / w];
}

export const GLSL_PERSPECTIVA = `
uniform vec3 u_h0;
uniform vec3 u_h1;
uniform vec3 u_h2;
vec2 mapaPerspectiva(vec2 p) {
  vec3 q = vec3(p, 1.0);
  float w = dot(u_h2, q);
  return vec2(dot(u_h0, q), dot(u_h1, q)) / w;
}`;

// ─── B12 ──────────────────────────────────────────────────────────────────────

/** Gra: amplitud del soroll uniforme (±, en nivells de 8 bits) i mida de la cel·la (px de sortida) */
export function paramsGra(p: Record<string, ValorParam>): { forca: number; mida: number; color: boolean } {
  return { forca: Math.round(clamp(num(p, "quantitat", 0.25), 0, 1) * 40), mida: clamp(num(p, "mida", 1.5), 1, 4), color: p.color === true };
}

/** Nitidesa: mida (senar 3..13) de la matriu d'unsharp i quantitat (−2..3; ffmpeg admet −2..5) */
export function paramsNitidesa(p: Record<string, ValorParam>): { mida: number; quantitat: number } {
  const r = Math.round(clamp(num(p, "radi", 5), 3, 13));
  return { mida: r % 2 ? r : r + 1, quantitat: clamp(num(p, "quantitat", 0.8), -2, 3) };
}

/** Reducció de soroll (hqdn3d): espacial i temporal de luma; croma a 0,75 */
export function paramsSoroll(p: Record<string, ValorParam>): { ls: number; cs: number; lt: number; ct: number } {
  const ls = clamp(num(p, "espacial", 4), 0, 10);
  const lt = clamp(num(p, "temporal", 3), 0, 10);
  return { ls, cs: ls * 0.75, lt, ct: lt * 0.75 };
}
