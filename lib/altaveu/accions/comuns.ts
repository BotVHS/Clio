/**
 * Utilitats compartides de les accions d'edició v3 (reducers purs). Mateixes
 * regles que lib/altaveu/accions-edicio.ts: retornen una edició NOVA i
 * normalitzada, o la mateixa referència si no hi ha res a fer; no muten mai
 * l'entrada. NO importis ../accions-edicio des d'aquí (evita cicles).
 */

import { arrodoneix } from "../base";
import { normalitzaDesDe, type Edicio } from "../edicio";
import { clonaJson } from "../estructura";

export const r3 = (t: number) => arrodoneix(t, 3);
export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export function clona<T>(v: T): T {
  return clonaJson(v);
}

/**
 * Aplica una mutació a una còpia i la normalitza, amb compartició estructural
 * amb `e0` (els subarbres que no canvien conserven la referència; sense canvis
 * retorna `e0`).
 */
export function muta(e0: Edicio, fn: (e: Edicio) => void): Edicio {
  const e = clona(e0);
  fn(e);
  return normalitzaDesDe(e0, e);
}
