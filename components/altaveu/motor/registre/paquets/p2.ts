/**
 * Contribució del paquet P2 als registres del MOTOR de previsualització
 * (vegeu ../tipus.ts). Només el paquet P2 edita aquest fitxer.
 */

import type { PaquetMotor } from "../tipus";
import { vinyeta } from "../efectes/vinyeta";

export const PAQUET_MOTOR_P2: PaquetMotor = {
  efectes: [vinyeta],
};
