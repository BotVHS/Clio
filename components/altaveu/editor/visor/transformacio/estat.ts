"use client";

/**
 * Estat compartit de la manipulació directa al visor (fora de React, per no
 * re-renderitzar l'editor sencer durant un gest: docs/altaveu/rendiment.md §5):
 *   - `seleccioVisor`: element del visor seleccionat que no és un clip
 *     (subtítols o logo); només val quan la selecció de clips és buida;
 *   - `edicioTransitoria`: edició provisional mentre s'arrossega (el
 *     reproductor ja la pinta; la capa de gràfics DOM la fa servir per als
 *     subtítols). En deixar anar es confirma amb un sol `ed.canvia`.
 */

import { useSyncExternalStore } from "react";
import type { Edicio } from "@/lib/altaveu/edicio";

export interface Magatzem<T> {
  get: () => T;
  set: (v: T) => void;
  subscriu: (f: () => void) => () => void;
}

export function magatzem<T>(inicial: T): Magatzem<T> {
  let valor = inicial;
  const oients = new Set<() => void>();
  return {
    get: () => valor,
    set: (v) => {
      if (Object.is(v, valor)) return;
      valor = v;
      for (const f of Array.from(oients)) f();
    },
    subscriu: (f) => {
      oients.add(f);
      return () => {
        oients.delete(f);
      };
    },
  };
}

export const seleccioVisor = magatzem<"subtitols" | "logo" | null>(null);
export const edicioTransitoria = magatzem<Edicio | null>(null);

export function useMagatzem<T>(m: Magatzem<T>): T {
  return useSyncExternalStore(m.subscriu, m.get, m.get);
}
