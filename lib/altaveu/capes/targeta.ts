/**
 * Capa «targeta» (E9): targetes de titulars de premsa, publicacions de xarxes,
 * cites de premsa i dades, a partir de les dades de Premsa i Xarxes de Clio
 * (lib/altaveu/fonts/premsa.ts) o escrites a mà.
 */

import { z } from "zod";
import { colorSchema, fontRefSchema } from "../base";
import { PLANTILLES_TARGETA, type PlantillaTargetaId } from "../cataleg/grafics";
import type { TipusCapa } from "./tipus";

export const propsTargetaSchema = z.object({
  plantilla: z.enum(PLANTILLES_TARGETA),
  w: z.number().min(200).max(4000),
  h: z.number().min(100).max(4000),
  /** titular, xifra de la dada o text de la publicació */
  titol: z.string().max(400),
  /** resum, peu o text secundari */
  text: z.string().max(1200),
  /** mitjà (diari, compte) */
  mitja: z.string().max(120),
  /** autoria o @compte */
  autor: z.string().max(120),
  /** data ja formatada («12 d'octubre de 2026») */
  data: z.string().max(60),
  /** enllaç mostrat (sense https://) */
  url: z.string().max(200),
  metriques: z.object({ respostes: z.number().int().min(0), comparticions: z.number().int().min(0), likes: z.number().int().min(0) }).nullable(),
  accent: colorSchema,
  fons: colorSchema,
  colorText: colorSchema,
  font: fontRefSchema,
  fontActiu: z.string().min(1).max(60).nullable().optional(),
  /** aparició escalonada dels elements (s) */
  entrada: z.number().min(0).max(5),
  /** origen de les dades (per a la procedència) */
  origen: z.object({ tipus: z.enum(["noticia", "post", "manual"]), id: z.string().max(64).nullable() }).nullable(),
});
export type PropsTargeta = z.infer<typeof propsTargetaSchema>;

export function propsTargetaDe(plantilla: PlantillaTargetaId): PropsTargeta {
  const base: PropsTargeta = {
    plantilla,
    w: 900,
    h: 520,
    titol: "",
    text: "",
    mitja: "",
    autor: "",
    data: "",
    url: "",
    metriques: null,
    accent: "#E5484D",
    fons: "#FFFFFF",
    colorText: "#141414",
    font: "inter",
    entrada: 0.6,
    origen: { tipus: "manual", id: null },
  };
  switch (plantilla) {
    case "tuit":
      return { ...base, titol: "Text de la publicació", mitja: "Nom del compte", autor: "@compte", h: 480, accent: "#4C8BD9", metriques: { respostes: 0, comparticions: 0, likes: 0 } };
    case "cita-premsa":
      return { ...base, titol: "«Una frase destacada d'un article»", mitja: "Diari", h: 460, fons: "#141414", colorText: "#FFFFFF", accent: "#FACC15" };
    case "dada":
      return { ...base, titol: "1.250", text: "habitatges nous", mitja: "Font: Ajuntament", w: 760, h: 420, fons: "#141414", colorText: "#FFFFFF", accent: "#FACC15" };
    default:
      return { ...base, titol: "Titular de la notícia", text: "Resum de la notícia.", mitja: "Diari" };
  }
}

export const capaTargeta: TipusCapa<PropsTargeta> = {
  id: "targeta",
  nom: "Targeta",
  funcio: "E9",
  props: propsTargetaSchema,
  defecte: () => propsTargetaDe("titular"),
  duradaDefecte: 5,
  mida: (p) => ({ w: p.w, h: p.h }),
  pista: "grafics",
  galeria: true,
  fase: "mvp",
};
