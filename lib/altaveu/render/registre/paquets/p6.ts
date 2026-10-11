/**
 * Contribució del paquet P6 als registres del RENDER (vegeu ../tipus.ts).
 * Només el paquet P6 edita aquest fitxer: hi llista les implementacions dels
 * seus fitxers ../efectes/*, ../audio/*, ../transicions/*, ../clips/*.
 */

import { resolEfecteBiblioteca } from "../biblioteca-efectes";
import type { PaquetRender } from "../tipus";
import { resolTransicioBiblioteca } from "../transicions/biblioteca";
import { resolTransicioGl, transicioGlitchGl } from "../transicions/gl";

export const PAQUET_P6: PaquetRender = {
  // glitch: de `xfade=custom` (~1,75 s/fotograma) al camí GL per CPU (altaveu-gl)
  transicions: [transicioGlitchGl],
  // primer les `bib:*` amb expressió d'xfade (barates), després les GL
  resolTransicio: [resolTransicioBiblioteca, resolTransicioGl],
  resolEfecteVideo: [resolEfecteBiblioteca],
};
