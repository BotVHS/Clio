/**
 * Contribució del paquet P5 als registres del MOTOR de previsualització
 * (vegeu ../tipus.ts). Només el paquet P5 edita aquest fitxer.
 */

import type { PaquetMotor } from "../tipus";
import { documentPreview } from "../capes/document";
import { formaPreview } from "../capes/forma";
import { graficDadesPreview } from "../capes/grafic-dades";
import { lottiePreview } from "../capes/lottie";
import { targetaPreview } from "../capes/targeta";

export const PAQUET_MOTOR_P5: PaquetMotor = {
  capes: [formaPreview, graficDadesPreview, lottiePreview, documentPreview, targetaPreview],
};
