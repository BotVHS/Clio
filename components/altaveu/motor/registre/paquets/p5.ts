/**
 * Contribució del paquet P5 als registres del MOTOR de previsualització
 * (vegeu ../tipus.ts). Només el paquet P5 edita aquest fitxer.
 */

import type { PaquetMotor } from "../tipus";
import { formaPreview } from "../capes/forma";

export const PAQUET_MOTOR_P5: PaquetMotor = {
  capes: [formaPreview],
};
