/**
 * Contribució del paquet P2 als registres del RENDER (vegeu ../tipus.ts).
 * Només el paquet P2 edita aquest fitxer: hi llista les implementacions dels
 * seus fitxers ../efectes/*, ../audio/*, ../transicions/*, ../clips/*.
 */

import type { PaquetRender } from "../tipus";
import { clipAjust } from "../clips/ajust";
import { vinyeta } from "../efectes/vinyeta";

export const PAQUET_P2: PaquetRender = {
  efectesVideo: [vinyeta],
  clips: [clipAjust],
};
