/**
 * Tipus de capa del paquet P5 (títols i gràfics): forma (E6), gràfic de dades
 * i comptadors (E2, E10), Lottie (E3), document (E8) i targeta (E9).
 */

import { capaDocument } from "../document";
import { capaForma } from "../forma";
import { capaGraficDades } from "../grafic-dades";
import { capaLottie } from "../lottie";
import { capaTargeta } from "../targeta";
import type { TipusCapa } from "../tipus";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const CAPES_P5: Array<TipusCapa<any>> = [capaForma, capaGraficDades, capaLottie, capaDocument, capaTargeta];
