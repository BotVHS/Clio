/**
 * Capa «forma» (E6, exemple migrat del contracte v3): rectangle o el·lipse amb
 * farciment i contorn. P5 l'amplia (fletxa, línia, polígon, camí, traç
 * animable…) sense tocar res fora de lib/altaveu/capes/forma.ts i els seus
 * fitxers de render i previsualització.
 */

import { z } from "zod";
import { colorSchema } from "../base";
import type { TipusCapa } from "./tipus";

export const propsFormaSchema = z.object({
  forma: z.enum(["rectangle", "el·lipse"]),
  /** px de referència */
  w: z.number().min(2).max(4000),
  h: z.number().min(2).max(4000),
  farciment: colorSchema.nullable(),
  opacitatFarciment: z.number().min(0).max(1),
  contorn: colorSchema.nullable(),
  gruix: z.number().min(0).max(200),
  /** radi de les cantonades (rectangle) */
  radi: z.number().min(0).max(2000),
});
export type PropsForma = z.infer<typeof propsFormaSchema>;

export const capaForma: TipusCapa<PropsForma> = {
  id: "forma",
  nom: "Forma",
  funcio: "E6",
  props: propsFormaSchema,
  defecte: () => ({ forma: "rectangle", w: 600, h: 200, farciment: "#FACC15", opacitatFarciment: 1, contorn: null, gruix: 0, radi: 16 }),
  duradaDefecte: 4,
  mida: (p) => ({ w: p.w, h: p.h }),
  pista: "grafics",
  galeria: true,
  fase: "mvp",
};
