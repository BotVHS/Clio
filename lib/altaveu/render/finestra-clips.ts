/**
 * Altaveu — quins clips cal preparar (pre-renders, efectes GL, finestres de
 * transició) per renderitzar només una FINESTRA de la línia de temps (fotograma
 * de comprovació, render/fotograma.ts). Pur.
 *
 * Els clips de primer nivell compten si toquen la finestra (amb `marge` segons
 * abans, per a les transicions que hi entren); els de dins de les seqüències
 * niades, si algun clip de seqüència de primer nivell hi és actiu.
 */

import type { Clip, Edicio } from "../edicio";
import { fiClip } from "../temps";

export interface FinestraTemps {
  de: number;
  a: number;
}

export const MARGE_FINESTRA = 5;

export function clipDinsFinestra(e: Edicio, f: FinestraTemps, marge = MARGE_FINESTRA): (c: Pick<Clip, "id">) => boolean {
  const de = f.de - marge;
  const a = f.a;
  const primerNivell = new Map<string, boolean>();
  let seqActiva = false;
  for (const p of e.pistes) {
    for (const c of p.clips as Clip[]) {
      const dins = c.inici < a && fiClip(c) > de;
      primerNivell.set(c.id, dins);
      if (dins && c.tipus === "sequencia") seqActiva = true;
    }
  }
  return (c) => primerNivell.get(c.id) ?? seqActiva;
}
