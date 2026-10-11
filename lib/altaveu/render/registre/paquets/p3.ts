/**
 * Contribució del paquet P3 als registres del RENDER (vegeu ../tipus.ts).
 * Només el paquet P3 edita aquest fitxer: hi llista les implementacions dels
 * seus fitxers ../efectes/*, ../audio/*, ../transicions/*, ../clips/*.
 */

import type { PaquetRender } from "../tipus";
import { clipSequencia } from "../clips/sequencia";

export const PAQUET_P3: PaquetRender = {
  clips: [clipSequencia],
};
