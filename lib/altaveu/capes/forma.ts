/**
 * Capa «forma» (E6): rectangle, el·lipse, línia, fletxa, polígon, estrella i
 * camí lliure, amb farciment, contorn, arrodoniment, traç discontinu i
 * animació de traç «dibuixa» (el contorn es dibuixa i el farciment apareix).
 *
 * Render: el rectangle i l'el·lipse estàtics sense traç discontinu continuen
 * pel camí «font» (geq RGBA, render/registre/clips/forma.ts); la resta es
 * pre-renderitza amb el mateix pintor que la previsualització
 * (capes/pintura/forma.ts → render/registre/clips/capa-canvas.ts).
 */

import { z } from "zod";
import { colorSchema } from "../base";
import { FORMES } from "../cataleg/grafics";
import type { TipusCapa } from "./tipus";

export const propsFormaSchema = z.object({
  forma: z.enum(FORMES),
  /** px de referència */
  w: z.number().min(2).max(4000),
  h: z.number().min(2).max(4000),
  farciment: colorSchema.nullable(),
  opacitatFarciment: z.number().min(0).max(1),
  contorn: colorSchema.nullable(),
  gruix: z.number().min(0).max(200),
  /** radi de les cantonades (rectangle, polígon) */
  radi: z.number().min(0).max(2000),
  /** polígon i estrella: nombre de costats o puntes */
  costats: z.number().int().min(3).max(16).optional(),
  /** estrella: radi interior relatiu */
  interior: z.number().min(0.1).max(0.95).optional(),
  /** fletxa: on van les puntes */
  puntes: z.enum(["final", "inici", "dues"]).optional(),
  /** camí lliure: punts normalitzats a la caixa (0..1) */
  punts: z.array(z.tuple([z.number().min(-1).max(2), z.number().min(-1).max(2)])).min(2).max(64).optional(),
  tancat: z.boolean().optional(),
  discontinu: z.boolean().optional(),
  /** Animació de traç: el contorn es dibuixa en `durada` s des de `retard`; després apareix el farciment */
  dibuixa: z
    .object({ durada: z.number().min(0.05).max(20), retard: z.number().min(0).max(20), farcimentDespres: z.boolean() })
    .nullable()
    .optional(),
});
export type PropsForma = z.infer<typeof propsFormaSchema>;

/** Necessita el pintor per CPU (si no, el render fa servir el geq de clips/forma.ts) */
export function formaNecessitaPintor(p: PropsForma): boolean {
  return (p.forma !== "rectangle" && p.forma !== "el·lipse") || !!p.dibuixa || !!p.discontinu;
}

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

/** Props per defecte de cada forma (galeria) */
export function propsFormaDe(forma: PropsForma["forma"]): PropsForma {
  const base = capaForma.defecte("9:16");
  switch (forma) {
    case "el·lipse":
      return { ...base, forma, w: 400, h: 400 };
    case "linia":
      return { ...base, forma, w: 600, h: 40, farciment: null, contorn: "#FFFFFF", gruix: 10, radi: 0 };
    case "fletxa":
      return { ...base, forma, w: 520, h: 120, farciment: null, contorn: "#FACC15", gruix: 14, radi: 0, puntes: "final" };
    case "poligon":
      return { ...base, forma, w: 400, h: 400, costats: 6, radi: 0 };
    case "estrella":
      return { ...base, forma, w: 400, h: 400, costats: 5, interior: 0.45, radi: 0 };
    case "cami":
      return { ...base, forma, w: 600, h: 300, farciment: null, contorn: "#FFFFFF", gruix: 10, radi: 0, punts: [[0, 1], [0.3, 0.2], [0.6, 0.8], [1, 0]], tancat: false };
    default:
      return base;
  }
}
