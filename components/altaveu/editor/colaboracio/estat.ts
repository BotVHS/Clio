"use client";

/**
 * Estat compartit de la col·laboració dins l'editor (panell, fila de la línia
 * de temps, capa del visor i diàleg): comentari actiu i tram en curs. Petit
 * magatzem fora de React perquè els components del registre no comparteixen
 * cap proveïdor propi.
 */

import { useSyncExternalStore } from "react";

export interface EstatColab {
  /** comentari (fil) ressaltat */
  actiu: string | null;
  /** inici d'un tram en curs (s) per a un comentari amb rang */
  rangInici: number | null;
}

let estat: EstatColab = { actiu: null, rangInici: null };
const subs = new Set<() => void>();

export function posaEstatColab(canvi: Partial<EstatColab>): void {
  estat = { ...estat, ...canvi };
  subs.forEach((f) => f());
}

export function useEstatColab(): EstatColab {
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => estat,
    () => estat,
  );
}

/** Id del panell de comentaris a l'inspector */
export const PANELL_COMENTARIS = "p7.comentaris";
export const PANELL_REVISIO = "p7.revisio";

export function estatColabActual(): EstatColab {
  return estat;
}
