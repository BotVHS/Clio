/**
 * Contribució del paquet P4 als registres del MOTOR de previsualització
 * (vegeu ../tipus.ts). Només el paquet P4 edita aquest fitxer.
 */

import type { PaquetMotor } from "../tipus";
import { passaAlts } from "../audio/passa-alts";

export const PAQUET_MOTOR_P4: PaquetMotor = {
  audio: [passaAlts],
};
