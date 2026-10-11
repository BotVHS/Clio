/**
 * Capa «document» (E8): una pàgina d'un PDF del Drive (convertida a imatge al
 * servidor amb pdf-to-img: lib/altaveu/preparacio/pdf.ts → VideoRecurs IMATGE)
 * amb zoom/panoràmica animats i el ressaltat d'un rectangle.
 */

import { z } from "zod";
import { colorSchema } from "../base";
import type { TipusCapa } from "./tipus";

const vista = z.object({
  /** centre de la vista (fracció de la pàgina) */
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  /** 1 = la pàgina sencera hi cap */
  escala: z.number().min(0.5).max(12),
});

export const propsDocumentSchema = z.object({
  recursId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/).nullable(),
  /** nom del document i pàgina (informatiu) */
  nom: z.string().max(200),
  pagina: z.number().int().min(1).max(5000),
  /** caixa (px de referència) */
  w: z.number().min(40).max(4000),
  h: z.number().min(40).max(4000),
  zoom: z.object({ de: vista, a: vista, inici: z.number().min(0).max(600), durada: z.number().min(0).max(600) }),
  ressaltat: z
    .object({
      /** rectangle (fracció de la pàgina) */
      x: z.number().min(0).max(1),
      y: z.number().min(0).max(1),
      w: z.number().min(0.001).max(1),
      h: z.number().min(0.001).max(1),
      color: colorSchema,
      mode: z.enum(["marc", "marcador", "focus"]),
      /** quan apareix (s) i quant dura l'aparició */
      aparicio: z.number().min(0).max(600),
      durada: z.number().min(0).max(10),
    })
    .nullable(),
  fons: colorSchema.nullable(),
  radi: z.number().min(0).max(200),
  ombra: z.boolean(),
});
export type PropsDocument = z.infer<typeof propsDocumentSchema>;

export const capaDocument: TipusCapa<PropsDocument> = {
  id: "document",
  nom: "Document",
  funcio: "E8",
  props: propsDocumentSchema,
  defecte: (format) => {
    const vertical = format === "9:16" || format === "4:5";
    return {
      recursId: null,
      nom: "",
      pagina: 1,
      w: vertical ? 960 : 1000,
      h: vertical ? 1240 : 900,
      zoom: { de: { x: 0.5, y: 0.5, escala: 1 }, a: { x: 0.5, y: 0.35, escala: 1.6 }, inici: 0.5, durada: 3 },
      ressaltat: null,
      fons: "#FFFFFF",
      radi: 12,
      ombra: true,
    };
  },
  duradaDefecte: 6,
  mida: (p) => ({ w: p.w, h: p.h }),
  recursos: (p) => (p.recursId ? [p.recursId] : []),
  pista: "grafics",
  galeria: true,
  fase: "mvp",
};
