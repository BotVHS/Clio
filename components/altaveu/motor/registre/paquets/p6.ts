/**
 * Contribució del paquet P6 als registres del MOTOR de previsualització
 * (vegeu ../tipus.ts). Només el paquet P6 edita aquest fitxer.
 */

import type { PaquetMotor } from "../tipus";
import { resolTransicioBiblioteca } from "../transicions/biblioteca";

export const PAQUET_MOTOR_P6: PaquetMotor = {
  resolTransicio: [resolTransicioBiblioteca],
};
