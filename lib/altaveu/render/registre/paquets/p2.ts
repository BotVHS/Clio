/**
 * Contribució del paquet P2 als registres del RENDER (vegeu ../tipus.ts).
 * Només el paquet P2 edita aquest fitxer: hi llista les implementacions dels
 * seus fitxers ../efectes/*, ../audio/*, ../transicions/*, ../clips/*.
 * (Màscares v3 i fusió: ../mascares/**, cridades des de filtres.ts.)
 */

import type { PaquetRender } from "../tipus";
import { clipAjust } from "../clips/ajust";
import { clipEstabilitza } from "../clips/estabilitza";
import { corbesRgb } from "../efectes/corbes-rgb";
import { estabilitzaDeshake } from "../efectes/estabilitza-deshake";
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

export const PAQUET_P2: PaquetRender = {
  efectesVideo: [vinyeta, corbesRgb, rodesColor, temperaturaTint, hsl, igualaColor, lutPropia, estabilitzaDeshake, fusioCroma, perspectiva, gra, redueixSorollImatge, nitidesaAvancada],
  // l'estabilització (vidstab) reclama els ClipVideo abans que P3 (rampa/revers, que exclou)
  clips: [clipAjust, clipEstabilitza],
};
