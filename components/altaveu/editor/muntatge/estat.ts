"use client";

/**
 * Estat de l'editor del paquet P3 que no és de l'edició (no es desa ni entra a
 * l'historial): marques In/Out de font i de seqüència (C3), mode de marcatge
 * del seguiment (C5) i pas de fotogrames. Magatzem mínim amb
 * useSyncExternalStore (sense dependències).
 */

import { useSyncExternalStore } from "react";

export interface EstatMuntatge {
  /** marques de la font (temps del recurs) */
  font: { recursId: string | null; in: number | null; out: number | null };
  /** marques de la seqüència (temps de línia) */
  seq: { in: number | null; out: number | null };
  /** 4 punts amb durades diferents: ajusta la velocitat o retalla */
  ajust4: "velocitat" | "retalla";
  /** C5: seguiment que s'està marcant al visor (null = cap) */
  seguimentActiu: string | null;
  /** fotogrames que avança el capçal després de marcar un punt */
  pasSeguiment: number;
  /** C7: mostra el camí de moviment del clip seleccionat */
  mostraCami: boolean;
}

let estat: EstatMuntatge = {
  font: { recursId: null, in: null, out: null },
  seq: { in: null, out: null },
  ajust4: "velocitat",
  seguimentActiu: null,
  pasSeguiment: 5,
  mostraCami: true,
};
const oients = new Set<() => void>();

export function estatMuntatge(): EstatMuntatge {
  return estat;
}

export function posaEstatMuntatge(p: Partial<EstatMuntatge> | ((e: EstatMuntatge) => Partial<EstatMuntatge>)): void {
  const canvi = typeof p === "function" ? p(estat) : p;
  estat = { ...estat, ...canvi };
  for (const f of Array.from(oients)) f();
}

function subscriu(f: () => void): () => void {
  oients.add(f);
  return () => oients.delete(f);
}

export function useEstatMuntatge(): EstatMuntatge {
  return useSyncExternalStore(subscriu, estatMuntatge, estatMuntatge);
}
