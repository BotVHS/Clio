/**
 * Contribució del paquet P5 als registres del RENDER (vegeu ../tipus.ts).
 * Només el paquet P5 edita aquest fitxer: hi llista les implementacions dels
 * seus fitxers ../efectes/*, ../audio/*, ../transicions/*, ../clips/*.
 *
 * Ordre: les implementacions amb `reclama` (text ric, formes noves) es
 * consulten abans que les altres (registre/index.ts: implClip).
 */

import type { PaquetRender } from "../tipus";
import { clipDocument, clipFormaPintor, clipGraficDades, clipLottie, clipTargeta } from "../clips/capa-canvas";
import { clipForma } from "../clips/forma";
import { clipTextRic } from "../clips/text-ric";

export const PAQUET_P5: PaquetRender = {
  clips: [clipTextRic, clipFormaPintor, clipForma, clipGraficDades, clipLottie, clipDocument, clipTargeta],
};
