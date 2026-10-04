/**
 * Informes PDF (v2) — sistema visual compartit.
 *
 * Manté la identitat de Clio dels informes v1 (lib/informe-ple/estils.ts):
 * Source Serif 4 + IBM Plex Sans, el blau corporatiu #0f4c81 i els grisos
 * càlids. Hi afegeix el que la v1 no tenia: tons semàntics (els mateixos de la
 * UI: emerald, rose, amber, sky, violet, indigo, orange, slate) per a xips,
 * rails i requadres, una escala tipogràfica més marcada i una graella d'una
 * sola columna ampla pensada per a "fitxes" de lectura ràpida.
 *
 * Els informes v1 (ple, regidor) NO fan servir aquest fitxer: no canvien.
 */

import { StyleSheet } from "@react-pdf/renderer";
import { A4, C } from "../informe-ple/estils";

export { A4, C };
export type { Estil } from "../informe-ple/estils";

/** Marges de les pàgines interiors */
export const MX = 50;
export const AMPLE = A4.w - MX * 2; // ≈ 495

/** Tons semàntics (Tailwind 50 / 200 / 500 / 700): fons, filet, sòlid i text. */
export interface To {
  fons: string;
  filet: string;
  solid: string;
  text: string;
}

export const TONS = {
  emerald: { fons: "#ecfdf5", filet: "#a7f3d0", solid: "#10b981", text: "#047857" },
  rose: { fons: "#fff1f2", filet: "#fecdd3", solid: "#f43f5e", text: "#be123c" },
  amber: { fons: "#fffbeb", filet: "#fde68a", solid: "#f59e0b", text: "#b45309" },
  slate: { fons: "#f8fafc", filet: "#e2e8f0", solid: "#94a3b8", text: "#334155" },
  sky: { fons: "#f0f9ff", filet: "#bae6fd", solid: "#0ea5e9", text: "#0369a1" },
  violet: { fons: "#f5f3ff", filet: "#ddd6fe", solid: "#8b5cf6", text: "#6d28d9" },
  orange: { fons: "#fff7ed", filet: "#fed7aa", solid: "#f97316", text: "#c2410c" },
  indigo: { fons: "#eef2ff", filet: "#c7d2fe", solid: "#6366f1", text: "#4338ca" },
  marca: { fons: "#e8f0f9", filet: "#9fbbd9", solid: "#0f4c81", text: "#0a3a63" },
} satisfies Record<string, To>;

export type NomTo = keyof typeof TONS;

/** Fons de les files alternes de les taules (zebra) */
export const ZEBRA = "#f7f6f2";

export const v2 = StyleSheet.create({
  pagina: {
    paddingTop: 74,
    paddingBottom: 66,
    paddingHorizontal: MX,
    fontFamily: "Serif",
    fontSize: 9.6,
    color: C.tinta,
    backgroundColor: C.blanc,
  },

  // ── Tipografia ──
  kicker: {
    fontFamily: "Sans",
    fontWeight: 600,
    fontSize: 7,
    letterSpacing: 1.6,
    textTransform: "uppercase",
    color: C.blau,
  },
  h1: {
    fontFamily: "Serif",
    fontWeight: 400,
    fontSize: 25,
    lineHeight: 1.12,
    letterSpacing: -0.3,
    color: C.tinta,
  },
  h2: {
    fontFamily: "Serif",
    fontWeight: 600,
    fontSize: 14.5,
    lineHeight: 1.22,
    color: C.tinta,
  },
  h3: {
    fontFamily: "Serif",
    fontWeight: 600,
    fontSize: 11.2,
    lineHeight: 1.3,
    color: C.tinta,
  },
  etiqueta: {
    fontFamily: "Sans",
    fontWeight: 600,
    fontSize: 6.5,
    letterSpacing: 1.2,
    textTransform: "uppercase",
    color: C.gris,
  },
  cos: { fontFamily: "Serif", fontSize: 9.6, lineHeight: 1.5, color: C.tinta },
  cosPetit: {
    fontFamily: "Serif",
    fontSize: 8.8,
    lineHeight: 1.45,
    color: C.tinta2,
  },
  entradeta: {
    fontFamily: "Serif",
    fontStyle: "italic",
    fontSize: 10,
    lineHeight: 1.45,
    color: C.gris,
  },
  meta: { fontFamily: "Sans", fontSize: 7.3, lineHeight: 1.4, color: C.gris },
  metaFort: {
    fontFamily: "Sans",
    fontWeight: 500,
    fontSize: 7.3,
    color: C.tinta2,
  },
  dada: { fontFamily: "Sans", fontSize: 8, color: C.tinta },
  xifra: {
    fontFamily: "Sans",
    fontWeight: 500,
    fontSize: 8,
    color: C.tinta,
    textAlign: "right",
  },

  // ── Taules ──
  taulaCap: {
    flexDirection: "row",
    borderBottomWidth: 0.8,
    borderBottomColor: C.tinta,
    paddingBottom: 4,
    paddingHorizontal: 5,
    alignItems: "flex-end",
  },
  taulaCapText: {
    fontFamily: "Sans",
    fontWeight: 600,
    fontSize: 6.2,
    letterSpacing: 1,
    textTransform: "uppercase",
    color: C.gris,
  },
  taulaFila: {
    flexDirection: "row",
    paddingVertical: 5,
    paddingHorizontal: 5,
    alignItems: "flex-start",
  },
  taulaPeu: {
    flexDirection: "row",
    borderTopWidth: 0.8,
    borderTopColor: C.tinta,
    paddingTop: 4,
    paddingHorizontal: 5,
    alignItems: "center",
  },

  enllac: { color: C.blau, textDecoration: "none" },
});
