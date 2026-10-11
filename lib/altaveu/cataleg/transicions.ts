/**
 * Altaveu v3 — transicions xfade addicionals (ffmpeg 6.1). NOMÉS DADES.
 * Propietari: paquet P6 (integració de la biblioteca de transicions).
 *
 * L'ffmpeg ja les implementa de manera genèrica (TRANSICIONS_FFMPEG fa servir
 * `xfade`); falta el shader de previsualització
 * (components/altaveu/motor/registre/transicions/<id>.ts): mentre no hi sigui,
 * `fase: "3"` les amaga i la previsualització faria un fos.
 */

import type { TransicioDef } from "../cataleg";

export const TRANSICIO_IDS_V3 = ["radial", "cercle-tanca", "obre-v", "obre-h", "diagonal", "persiana", "estreny", "suau-e", "grisos", "distancia"] as const;
export type TransicioIdV3 = (typeof TRANSICIO_IDS_V3)[number];

const tr = (id: TransicioIdV3, nom: string, xfade: string): TransicioDef<TransicioIdV3> => ({ id, nom, xfade, duradaDefecte: 0.5, duradaMin: 0.1, duradaMax: 2, audio: "acrossfade", fase: "3" });

export const TRANSICIONS_V3: Record<TransicioIdV3, TransicioDef<TransicioIdV3>> = {
  radial: tr("radial", "Radial", "radial"),
  "cercle-tanca": tr("cercle-tanca", "Cercle que es tanca", "circleclose"),
  "obre-v": tr("obre-v", "Obertura vertical", "vertopen"),
  "obre-h": tr("obre-h", "Obertura horitzontal", "horzopen"),
  diagonal: tr("diagonal", "Diagonal", "diagtl"),
  persiana: tr("persiana", "Persiana", "hlslice"),
  estreny: tr("estreny", "Estreny", "squeezeh"),
  "suau-e": tr("suau-e", "Lliscament suau", "smoothleft"),
  grisos: tr("grisos", "Fos en grisos", "fadegrays"),
  distancia: tr("distancia", "Distància", "distance"),
};
