"use client";

/**
 * Estat de la UI de color (P2) compartit entre el panell «Color», les capes
 * del visor (scopes, editor de màscares) i les ordres: es guarda fora de
 * React (no és part de l'edició ni de l'historial).
 */

import { useSyncExternalStore } from "react";
import type { AtributsClip } from "@/lib/altaveu/accions";
import type { Clip } from "@/lib/altaveu/edicio";

/** El clip admet la pestanya «Color» (aquí i no a PanellColor: el registre no ha de carregar el panell per saber-ho) */
export function teColor(c: Clip | null): boolean {
  return !!c && (c.tipus === "video" || c.tipus === "imatge" || c.tipus === "fotograma" || c.tipus === "sequencia" || c.tipus === "multicam" || c.tipus === "ajust" || c.tipus === "capa");
}

export interface EstatColor {
  /** panell de scopes obert al visor */
  scopes: boolean;
  /** màscara Bézier que s'edita al visor */
  mascara: { clipId: string; mascaraId: string } | null;
  /** porta-retalls d'atributs (B10) */
  atributs: AtributsClip | null;
  /** clip d'origen del porta-retalls (per al text de l'avís) */
  atributsDe: string | null;
}

let estat: EstatColor = { scopes: false, mascara: null, atributs: null, atributsDe: null };
const subs = new Set<() => void>();

export function estatColor(): EstatColor {
  return estat;
}

export function canviaEstatColor(canvi: Partial<EstatColor>): void {
  estat = { ...estat, ...canvi };
  subs.forEach((f) => f());
}

function subscriu(f: () => void): () => void {
  subs.add(f);
  return () => subs.delete(f);
}

export function useEstatColor(): EstatColor {
  return useSyncExternalStore(subscriu, estatColor, estatColor);
}
