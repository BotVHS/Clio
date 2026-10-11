/**
 * Contribució del paquet P6 als registres del RENDER (vegeu ../tipus.ts).
 * Només el paquet P6 edita aquest fitxer: hi llista les implementacions dels
 * seus fitxers ../efectes/*, ../audio/*, ../transicions/*, ../clips/*.
 */

import type { PaquetRender } from "../tipus";
import { resolTransicioBiblioteca } from "../transicions/biblioteca";

export const PAQUET_P6: PaquetRender = {
  resolTransicio: [resolTransicioBiblioteca],
};
