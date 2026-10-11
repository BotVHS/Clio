/**
 * Contribució del paquet P4 als registres del MOTOR de previsualització
 * (vegeu ../tipus.ts). Només el paquet P4 edita aquest fitxer.
 */

import type { PaquetMotor } from "../tipus";
import { compressor } from "../audio/compressor";
import { deEsser } from "../audio/de-esser";
import { eqParametric } from "../audio/eq-parametric";
import { guany } from "../audio/guany";
import { limitador } from "../audio/limitador";
import { passaAlts } from "../audio/passa-alts";
import { redueixSorollFft } from "../audio/redueix-soroll-fft";

export const PAQUET_MOTOR_P4: PaquetMotor = {
  audio: [passaAlts, redueixSorollFft, eqParametric, compressor, deEsser, limitador, guany],
};
