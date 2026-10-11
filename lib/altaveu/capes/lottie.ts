/**
 * Capa «lottie» (E3): adhesiu animat Lottie de la col·lecció inclosa (CC0) o
 * d'un actiu LOTTIE pujat (VideoActiu). Reproductor lleuger propi
 * (./lottie/reproductor.ts) al navegador i al servidor (rasterització per CPU).
 */

import { z } from "zod";
import { colorSchema } from "../base";
import type { TipusCapa } from "./tipus";

export const propsLottieSchema = z.object({
  origen: z.enum(["coleccio", "actiu"]),
  /** id de la col·lecció o id del VideoActiu LOTTIE */
  ref: z.string().min(1).max(64),
  /** px de referència */
  w: z.number().min(16).max(4000),
  h: z.number().min(16).max(4000),
  velocitat: z.number().min(0.1).max(4),
  bucle: z.boolean(),
  /** recoloreja l'adhesiu (colors de la marca); null = colors originals */
  color: colorSchema.nullable(),
});
export type PropsLottie = z.infer<typeof propsLottieSchema>;

export const capaLottie: TipusCapa<PropsLottie> = {
  id: "lottie",
  nom: "Adhesiu animat",
  funcio: "E3",
  props: propsLottieSchema,
  defecte: () => ({ origen: "coleccio", ref: "fet", w: 360, h: 360, velocitat: 1, bucle: false, color: null }),
  duradaDefecte: 3,
  mida: (p) => ({ w: p.w, h: p.h }),
  pista: "grafics",
  galeria: true,
  fase: "mvp",
};
