/**
 * Contribució del paquet P6 als registres del MOTOR de previsualització
 * (vegeu ../tipus.ts). Només el paquet P6 edita aquest fitxer.
 */

import { resolEfecteBiblioteca } from "../efectes/biblioteca";
import type { PaquetMotor } from "../tipus";
import { resolTransicioBiblioteca } from "../transicions/biblioteca";
import { transicioGlitch } from "../transicions/glitch";
import { TRANSICIONS_V3_GLSL } from "../transicions/v3";

export const PAQUET_MOTOR_P6: PaquetMotor = {
  transicions: [...TRANSICIONS_V3_GLSL, transicioGlitch],
  resolTransicio: [resolTransicioBiblioteca],
  resolEfecte: [resolEfecteBiblioteca],
};
