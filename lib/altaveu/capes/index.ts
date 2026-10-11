/**
 * Altaveu v3 — registre de tipus de capa (vegeu ./tipus.ts). Pur.
 * Cada paquet llista els seus tipus en un fitxer propi (./paquets/<p>.ts);
 * aquest índex només els ajunta: NO l'editis per afegir-ne.
 */

import type { FormatClip } from "../base";
import { CAPES_P5 } from "./paquets/p5";
import type { TipusCapa } from "./tipus";

export type { TipusCapa } from "./tipus";

const REGISTRE = new Map<string, TipusCapa>();
for (const t of [...CAPES_P5]) {
  if (REGISTRE.has(t.id)) throw new Error(`Tipus de capa repetit: ${t.id}`);
  REGISTRE.set(t.id, t as unknown as TipusCapa);
}

export function tipusCapa(id: string): TipusCapa | undefined {
  return REGISTRE.get(id);
}

export function tipusCapes(): TipusCapa[] {
  return Array.from(REGISTRE.values());
}

/** Missatge d'error si les props no són vàlides per al tipus (o el tipus no existeix); null si són vàlides. */
export function validaPropsCapa(id: string, props: unknown): string | null {
  const t = REGISTRE.get(id);
  if (!t) return "tipus de capa desconegut";
  const r = t.props.safeParse(props);
  return r.success ? null : r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
}

export function recursosDeCapa(id: string, props: Record<string, unknown>): string[] {
  const t = REGISTRE.get(id);
  if (!t?.recursos) return [];
  try {
    return t.recursos(props);
  } catch {
    return [];
  }
}

export function midaCapa(id: string, props: Record<string, unknown>, format: FormatClip): { w: number; h: number } {
  const t = REGISTRE.get(id);
  if (!t) return { w: 400, h: 400 };
  try {
    return t.mida(props, format);
  } catch {
    return { w: 400, h: 400 };
  }
}
