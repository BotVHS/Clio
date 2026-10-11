/**
 * B6 · Modes de fusió d'una capa (a = capa, b = el que hi ha a sota), amb la
 * semàntica habitual (Photoshop/W3C). Referència per a la previsualització
 * (GLSL `fusio`) i per al render (`blend` d'ffmpeg en RGB, gbrp):
 *
 *   mode Altaveu  → ffmpeg (entrades)      fórmula (0..1)
 *   multiplica    → multiply  [capa][base]  a·b
 *   pantalla      → screen                  1 − (1−a)(1−b)
 *   superposa     → hardlight              b < ½ ? 2ab : 1 − 2(1−a)(1−b)   (depèn de la base)
 *   llum-forta    → overlay                a < ½ ? 2ab : 1 − 2(1−a)(1−b)   (depèn de la capa)
 *   llum-suau     → softlight [base][capa]  (1 − 2a)·b² + 2a·b  (Pegtop; ffmpeg l'aplica amb els papers invertits)
 *   aclareix / enfosqueix / diferencia / suma → lighten / darken / difference / addition
 *
 * (A `blend` d'ffmpeg «overlay» depèn de l'entrada de dalt: per això
 * «superposa» fa servir «hardlight». Verificat a __tests__/altaveu-p2-color.)
 */

import type { ModeFusio } from "../edicio";
import { clamp01 } from "./comuns";

export const FUSIO_FFMPEG: Record<Exclude<ModeFusio, "normal">, { mode: string; inverteix?: boolean }> = {
  multiplica: { mode: "multiply" },
  pantalla: { mode: "screen" },
  superposa: { mode: "hardlight" },
  "llum-forta": { mode: "overlay" },
  "llum-suau": { mode: "softlight", inverteix: true },
  aclareix: { mode: "lighten" },
  enfosqueix: { mode: "darken" },
  diferencia: { mode: "difference" },
  suma: { mode: "addition" },
};

export const NOMS_FUSIO: Record<ModeFusio, string> = {
  normal: "Normal",
  multiplica: "Multiplica",
  pantalla: "Pantalla",
  superposa: "Superposa",
  aclareix: "Aclareix",
  enfosqueix: "Enfosqueix",
  diferencia: "Diferència",
  suma: "Suma",
  "llum-suau": "Llum suau",
  "llum-forta": "Llum forta",
};

export const INDEX_FUSIO: Record<ModeFusio, number> = {
  normal: 0,
  multiplica: 1,
  pantalla: 2,
  superposa: 3,
  aclareix: 4,
  enfosqueix: 5,
  diferencia: 6,
  suma: 7,
  "llum-suau": 8,
  "llum-forta": 9,
};

/** Fusió d'un canal (a = capa, b = base), 0..1 */
export function fusiona(mode: ModeFusio, a: number, b: number): number {
  switch (mode) {
    case "normal":
      return a;
    case "multiplica":
      return a * b;
    case "pantalla":
      return 1 - (1 - a) * (1 - b);
    case "superposa":
      return b < 0.5 ? 2 * a * b : 1 - 2 * (1 - a) * (1 - b);
    case "llum-forta":
      return a < 0.5 ? 2 * a * b : 1 - 2 * (1 - a) * (1 - b);
    case "llum-suau":
      return clamp01((1 - 2 * a) * b * b + 2 * a * b);
    case "aclareix":
      return Math.max(a, b);
    case "enfosqueix":
      return Math.min(a, b);
    case "diferencia":
      return Math.abs(a - b);
    case "suma":
      return Math.min(1, a + b);
  }
}

/** Composició final amb l'alfa de la capa: base·(1 − α) + fusió·α */
export function composaFusio(mode: ModeFusio, a: [number, number, number], alfa: number, b: [number, number, number]): [number, number, number] {
  return [0, 1, 2].map((k) => b[k] * (1 - alfa) + fusiona(mode, a[k], b[k]) * alfa) as [number, number, number];
}

/** GLSL: `vec3 fusio(float mode, vec3 a, vec3 b)` (a = capa, b = base; no premultiplicats) */
export const GLSL_FUSIO = `
vec3 fusio(float m, vec3 a, vec3 b) {
  if (m < 0.5) return a;
  if (m < 1.5) return a * b;
  if (m < 2.5) return 1.0 - (1.0 - a) * (1.0 - b);
  if (m < 3.5) return mix(2.0 * a * b, 1.0 - 2.0 * (1.0 - a) * (1.0 - b), step(0.5, b));
  if (m < 4.5) return max(a, b);
  if (m < 5.5) return min(a, b);
  if (m < 6.5) return abs(a - b);
  if (m < 7.5) return min(vec3(1.0), a + b);
  if (m < 8.5) return clamp((1.0 - 2.0 * a) * b * b + 2.0 * a * b, 0.0, 1.0);
  return mix(2.0 * a * b, 1.0 - 2.0 * (1.0 - a) * (1.0 - b), step(0.5, a));
}`;
