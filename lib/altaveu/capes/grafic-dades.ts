/**
 * Capa «grafic-dades» (E2 i E10): gràfics de dades animats (columnes, barres,
 * donut, pastís, comptador de xifres, percentatge, resultat de votació amb els
 * colors dels grups) i comptadors de temps (compte enrere, cronòmetre, temps
 * d'intervenció amb límit, rellotge).
 *
 * Pintor: ./pintura/grafic-dades.ts (navegador i servidor).
 */

import { z } from "zod";
import { colorSchema, fontRefSchema } from "../base";
import { GRAFICS_DADES, type GraficDadesId } from "../cataleg/grafics";
import type { TipusCapa } from "./tipus";

const finit = z.number().finite();

export const SENTITS_VOT = ["FAVOR", "CONTRA", "ABSTENCIO", "ABSENT"] as const;
export type SentitVot = (typeof SENTITS_VOT)[number];

export const propsGraficDadesSchema = z.object({
  tipus: z.enum(GRAFICS_DADES),
  /** px de referència */
  w: z.number().min(40).max(4000),
  h: z.number().min(40).max(4000),
  titol: z.string().max(140),
  dades: z.array(z.object({ etiqueta: z.string().max(60), valor: finit.min(-1e12).max(1e12), color: colorSchema.nullable() })).max(16),
  /** colors per defecte de les sèries (per ordre) */
  paleta: z.array(colorSchema).min(1).max(16),
  colorText: colorSchema,
  /** fons de la targeta (null = transparent) */
  fons: colorSchema.nullable(),
  opacitatFons: z.number().min(0).max(1),
  font: fontRefSchema,
  fontActiu: z.string().min(1).max(60).nullable().optional(),
  /** comptador / percentatge: valor inicial i final */
  de: finit.min(-1e12).max(1e12),
  a: finit.min(-1e12).max(1e12),
  decimals: z.number().int().min(0).max(3),
  prefix: z.string().max(12),
  sufix: z.string().max(12),
  /** animació d'entrada de les dades (s) i retard escalonat entre elements */
  durAnim: z.number().min(0).max(10),
  retard: z.number().min(0).max(2),
  mostraValors: z.boolean(),
  /** màxim de l'eix (null = el valor més gran) */
  maxim: finit.min(0).max(1e12).nullable(),
  /** E2: resultat d'una votació (lector de l'anàlisi del ple) */
  votacio: z
    .object({
      punt: z.string().max(200),
      resultat: z.enum(["APROVAT", "REBUTJAT", "RETIRAT", "ALTRE"]),
      grups: z.array(z.object({ nom: z.string().max(60), color: colorSchema, vot: z.enum(SENTITS_VOT), vots: z.number().int().min(0).max(100).optional() })).max(20),
    })
    .nullable()
    .optional(),
  /** E10: comptadors de temps (s) */
  temps: z
    .object({
      /** compte enrere: des d'on; cronòmetre i intervenció: valor inicial */
      inici: finit.min(0).max(36000),
      /** intervenció: temps assignat (es posa en vermell si se supera) */
      limit: finit.min(0).max(36000),
      format: z.enum(["mm:ss", "hh:mm:ss", "ss", "mm:ss,d"]),
      /** rellotge: hora d'inici (s des de mitjanit) */
      hora: finit.min(0).max(86400).optional(),
      colorAvis: colorSchema,
    })
    .nullable()
    .optional(),
});
export type PropsGraficDades = z.infer<typeof propsGraficDadesSchema>;

const PALETA = ["#4C8BD9", "#E2B93B", "#E5484D", "#3FA37A", "#9B6BD6", "#E07B39", "#5BB5C9", "#A3A3A3"];

/** Mida per defecte segons el tipus */
export function midaGrafic(tipus: GraficDadesId): { w: number; h: number } {
  switch (tipus) {
    case "donut":
    case "pastis":
      return { w: 760, h: 620 };
    case "comptador":
    case "percentatge":
      return { w: 760, h: 300 };
    case "compte-enrere":
    case "cronometre":
    case "rellotge":
      return { w: 560, h: 220 };
    case "intervencio":
      return { w: 620, h: 260 };
    case "votacio":
      return { w: 900, h: 720 };
    default:
      return { w: 900, h: 620 };
  }
}

export function propsGraficDe(tipus: GraficDadesId): PropsGraficDades {
  const m = midaGrafic(tipus);
  const base: PropsGraficDades = {
    tipus,
    ...m,
    titol: "",
    dades: [
      { etiqueta: "2023", valor: 42, color: null },
      { etiqueta: "2024", valor: 58, color: null },
      { etiqueta: "2025", valor: 71, color: null },
    ],
    paleta: PALETA,
    colorText: "#FFFFFF",
    fons: "#141414",
    opacitatFons: 0.85,
    font: "inter",
    de: 0,
    a: 100,
    decimals: 0,
    prefix: "",
    sufix: "",
    durAnim: 1.2,
    retard: 0.15,
    mostraValors: true,
    maxim: null,
    votacio: null,
    temps: null,
  };
  switch (tipus) {
    case "comptador":
      return { ...base, titol: "Habitatges nous", de: 0, a: 1250, fons: null };
    case "percentatge":
      return { ...base, titol: "Execució del pressupost", de: 0, a: 64, sufix: " %", fons: null };
    case "donut":
    case "pastis":
      return { ...base, titol: "Distribució", dades: [{ etiqueta: "Habitatge", valor: 45, color: null }, { etiqueta: "Mobilitat", valor: 30, color: null }, { etiqueta: "Altres", valor: 25, color: null }] };
    case "votacio":
      return {
        ...base,
        titol: "Votació",
        votacio: {
          punt: "Moció",
          resultat: "APROVAT",
          grups: [
            { nom: "Grup A", color: "#E5484D", vot: "FAVOR", vots: 5 },
            { nom: "Grup B", color: "#4C8BD9", vot: "CONTRA", vots: 4 },
            { nom: "Grup C", color: "#3FA37A", vot: "ABSTENCIO", vots: 2 },
          ],
        },
      };
    case "compte-enrere":
      return { ...base, titol: "", fons: "#141414", temps: { inici: 10, limit: 0, format: "mm:ss", colorAvis: "#E5484D" } };
    case "cronometre":
      return { ...base, titol: "", temps: { inici: 0, limit: 0, format: "mm:ss,d", colorAvis: "#E5484D" } };
    case "intervencio":
      return { ...base, titol: "Temps d'intervenció", temps: { inici: 0, limit: 180, format: "mm:ss", colorAvis: "#E5484D" } };
    case "rellotge":
      return { ...base, titol: "", temps: { inici: 0, limit: 0, format: "hh:mm:ss", hora: 19 * 3600, colorAvis: "#E5484D" } };
    default:
      return base;
  }
}

export const capaGraficDades: TipusCapa<PropsGraficDades> = {
  id: "grafic-dades",
  nom: "Gràfic de dades",
  funcio: "E2",
  props: propsGraficDadesSchema,
  defecte: () => propsGraficDe("columnes"),
  duradaDefecte: 5,
  mida: (p) => ({ w: p.w, h: p.h }),
  pista: "grafics",
  galeria: true,
  fase: "mvp",
};

/** Comptadors de temps (E10) */
export function esComptadorTemps(t: GraficDadesId): boolean {
  return t === "compte-enrere" || t === "cronometre" || t === "intervencio" || t === "rellotge";
}
