/**
 * Contribució del paquet P5 als registres del RENDER (vegeu ../tipus.ts).
 * Només el paquet P5 edita aquest fitxer: hi llista les implementacions dels
 * seus fitxers ../efectes/*, ../audio/*, ../transicions/*, ../clips/*.
 */

import type { PaquetRender } from "../tipus";
import { clipForma } from "../clips/forma";

export const PAQUET_P5: PaquetRender = {
  clips: [clipForma],
};
