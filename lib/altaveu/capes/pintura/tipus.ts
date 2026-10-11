/**
 * Altaveu v3 (P5) — PINTURA COMPARTIDA de les capes gràfiques i del text ric.
 *
 * Els pintors (./forma.ts, ./grafic-dades.ts, ./lottie.ts, ./document.ts,
 * ./targeta.ts, ./text-ric.ts) dibuixen amb l'API Canvas 2D i són EL MATEIX
 * codi al navegador (components/altaveu/motor/registre/capes/**, Canvas 2D →
 * textura) i al servidor (lib/altaveu/render/registre/clips/**, @napi-rs/canvas
 * per CPU → PNG o seqüència qtrle amb alfa). Així el resultat és idèntic sense
 * GPU al servidor.
 *
 * El que canvia entre els dos costats és l'ENTORN: com es diu una família de
 * font (al servidor es registren els TTF amb un àlies propi perquè no es
 * barregin amb les fonts del sistema), d'on surten les imatges (PDF, recursos) i
 * les animacions Lottie pujades.
 *
 * NO importis ../../edicio ni ../../escena en temps d'execució des de les
 * definicions de capa (../<id>.ts); els pintors sí que poden (no els importa
 * el registre de capes).
 */

import type { FontId } from "../../base";
import type { AnimacioLottie } from "../lottie/tipus";

/** Context 2D (navegador o @napi-rs/canvas, que en segueix l'API) */
export type Ctx2D = CanvasRenderingContext2D;

/** Imatge dibuixable (HTMLImageElement, ImageBitmap, HTMLVideoElement, Image de @napi-rs/canvas…) */
export type ImatgePintable = CanvasImageSource & { width?: number; height?: number; videoWidth?: number; videoHeight?: number; naturalWidth?: number; naturalHeight?: number };

export interface EntornPintura {
  /** Família CSS (entre cometes si cal) d'una font inclosa o pujada (E11) */
  familia: (font: FontId, fontActiu?: string | null) => string;
  /** Pesos disponibles de la família (per no sintetitzar negretes diferents a cada costat) */
  pesos: (font: FontId, fontActiu?: string | null) => number[];
  /** Imatge d'un recurs (IMATGE) ja carregada, o null si encara no ho és */
  imatge: (recursId: string) => ImatgePintable | null;
  /** Animació Lottie d'un actiu pujat (VideoActiu LOTTIE) ja carregada, o null */
  lottie: (actiuId: string) => AnimacioLottie | null;
}

/** Opcions de pintat d'una capa (les mateixes que CapaPreviewReg.pinta) */
export interface OpcionsPintura {
  /** temps relatiu a l'inici del clip (s) */
  tRel: number;
  /** mida del llenç (px) */
  w: number;
  h: number;
  /** px de llenç per px de referència */
  escala: number;
  /** durada del clip (s), si es coneix (comptadors, compte enrere) */
  durada?: number;
}
