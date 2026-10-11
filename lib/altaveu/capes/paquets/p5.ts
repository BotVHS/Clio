/**
 * Tipus de capa del paquet P5 (títols i gràfics): forma (E6), gràfic de dades
 * i comptadors (E2, E10), Lottie (E3), document (E8), targeta (E9) i la capa
 * interna «text-ric» (E1/E7, la crea l'expansor de render).
 */

import { capaDocument } from "../document";
import { capaForma } from "../forma";
import { capaGraficDades } from "../grafic-dades";
import { capaLottie } from "../lottie";
import { capaTargeta } from "../targeta";
import { capaTextRic } from "../text-ric";
import type { TipusCapa } from "../tipus";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const CAPES_P5: Array<TipusCapa<any>> = [capaForma, capaGraficDades, capaLottie, capaDocument, capaTargeta, capaTextRic];
