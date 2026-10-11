/**
 * Contribució del paquet P4 als registres del RENDER (vegeu ../tipus.ts).
 * Només el paquet P4 edita aquest fitxer: hi llista les implementacions dels
 * seus fitxers ../efectes/*, ../audio/*, ../transicions/*, ../clips/*.
 */

import type { PaquetRender } from "../tipus";
import { compressor } from "../audio/compressor";
import { deEsser } from "../audio/de-esser";
import { eqParametric } from "../audio/eq-parametric";
import { guany } from "../audio/guany";
import { limitador } from "../audio/limitador";
import { passaAlts } from "../audio/passa-alts";
import { portaSoroll } from "../audio/porta-soroll";
import { redueixSoroll, redueixSorollFft } from "../audio/redueix-soroll-fft";

export const PAQUET_P4: PaquetRender = {
  efectesAudio: [passaAlts, redueixSorollFft, redueixSoroll, eqParametric, compressor, deEsser, limitador, portaSoroll, guany],
};
