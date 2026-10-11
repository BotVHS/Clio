/**
 * Contribució del paquet P2 als registres del MOTOR de previsualització
 * (vegeu ../tipus.ts). Només el paquet P2 edita aquest fitxer.
 * (Màscares v3 i fusió: ../mascares/**, que el Compositor crida.)
 */

import type { PaquetMotor } from "../tipus";
import { corbesRgb } from "../efectes/corbes-rgb";
import { fusioCroma } from "../efectes/fusio-croma";
import { gra } from "../efectes/gra";
import { hsl } from "../efectes/hsl";
import { igualaColor } from "../efectes/iguala-color";
import { lutPropia } from "../efectes/lut-propia";
import { nitidesaAvancada } from "../efectes/nitidesa-avancada";
import { perspectiva } from "../efectes/perspectiva";
import { redueixSorollImatge } from "../efectes/redueix-soroll-imatge";
import { rodesColor } from "../efectes/rodes-color";
import { temperaturaTint } from "../efectes/temperatura-tint";
import { vinyeta } from "../efectes/vinyeta";

export const PAQUET_MOTOR_P2: PaquetMotor = {
  efectes: [vinyeta, corbesRgb, rodesColor, temperaturaTint, hsl, igualaColor, lutPropia, fusioCroma, perspectiva, gra, redueixSorollImatge, nitidesaAvancada],
};
