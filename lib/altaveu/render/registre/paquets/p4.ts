/**
 * Contribució del paquet P4 als registres del RENDER (vegeu ../tipus.ts).
 * Només el paquet P4 edita aquest fitxer: hi llista les implementacions dels
 * seus fitxers ../efectes/*, ../audio/*, ../transicions/*, ../clips/*.
 */

import type { PaquetRender } from "../tipus";
import { passaAlts } from "../audio/passa-alts";

export const PAQUET_P4: PaquetRender = {
  efectesAudio: [passaAlts],
};
