/**
 * Informe PDF — sistema visual: color, graella i estils tipogràfics.
 *
 * Graella (A4, 595 × 842 pt):
 *   marges laterals 56 pt · columna de marge 92 pt (números, marques de temps,
 *   notes) · mitger 17 pt · columna de lectura 374 pt (~75 caràcters).
 *   Les taules i els gràfics poden ocupar tota l'amplada (483 pt).
 */

import type { ComponentProps } from "react";
import { StyleSheet, type View } from "@react-pdf/renderer";

/** Estil d'un sol objecte (per combinar en arrays) */
export type Estil = Exclude<NonNullable<ComponentProps<typeof View>["style"]>, readonly unknown[]>;

export const C = {
  tinta: "#141414",
  tinta2: "#34312d",
  gris: "#66615a",
  gris2: "#99938a",
  filet: "#cbc5bb",
  filet2: "#e4dfd6",
  paper: "#f6f4ef",
  blau: "#0f4c81",
  blauFosc: "#0a3a63",
  blauClar: "#e8f0f9",
  blauMig: "#9fbbd9",
  blanc: "#ffffff",
};

/** Tintes del blau per a escales (afinitat, intensitat) */
export const ESCALA_BLAU = ["#f1f5fa", "#dde8f4", "#bcd0e7", "#8eb0d5", "#5684b5", "#0f4c81"];

export const A4 = { w: 595.28, h: 841.89 };
export const MARGE_X = 56;
export const AMPLE = A4.w - MARGE_X * 2; // 483
export const COL_MARGE = 92;
export const MITGER = 17;
export const COL_TEXT = AMPLE - COL_MARGE - MITGER; // 374

export const s = StyleSheet.create({
  pagina: {
    paddingTop: 70,
    paddingBottom: 64,
    paddingHorizontal: MARGE_X,
    fontFamily: "Serif",
    fontSize: 9.6,
    color: C.tinta,
    backgroundColor: C.blanc,
  },

  // ── Capçalera i peu corrents ──
  capcalera: {
    position: "absolute",
    top: 30,
    left: MARGE_X,
    right: MARGE_X,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-end",
    paddingBottom: 5,
    borderBottomWidth: 0.4,
    borderBottomColor: C.filet,
  },
  capText: { fontFamily: "Sans", fontSize: 6.6, letterSpacing: 1.1, textTransform: "uppercase", color: C.gris },
  capMarca: { fontFamily: "Sans", fontWeight: 600, fontSize: 6.6, letterSpacing: 2.2, color: C.blau },
  peu: {
    position: "absolute",
    bottom: 30,
    left: MARGE_X,
    right: MARGE_X,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-end",
  },
  peuText: { fontFamily: "Sans", fontSize: 6.8, color: C.gris, letterSpacing: 0.2 },
  peuConf: { fontFamily: "Sans", fontWeight: 600, fontSize: 6.4, color: C.blau, letterSpacing: 1.4, textTransform: "uppercase" },
  peuNum: { fontFamily: "Sans", fontWeight: 500, fontSize: 7.4, color: C.tinta },

  // ── Graella ──
  fila: { flexDirection: "row" },
  marge: { width: COL_MARGE, paddingRight: 6 },
  text: { width: COL_TEXT, marginLeft: MITGER },

  // ── Seccions ──
  seccio: { marginTop: 26 },
  seccioCap: {
    flexDirection: "row",
    borderTopWidth: 1.2,
    borderTopColor: C.tinta,
    paddingTop: 9,
    marginBottom: 18,
  },
  seccioNum: { fontFamily: "Sans", fontWeight: 600, fontSize: 9, color: C.blau, letterSpacing: 1.5, paddingTop: 6 },
  seccioTitol: { fontFamily: "Serif", fontWeight: 400, fontSize: 21, lineHeight: 1.15, color: C.tinta, letterSpacing: -0.2 },
  seccioEntradeta: { fontFamily: "Serif", fontStyle: "italic", fontSize: 9.6, color: C.gris, marginTop: 4, lineHeight: 1.4 },

  subTitol: { flexDirection: "row", alignItems: "flex-end", marginTop: 20, marginBottom: 8, paddingBottom: 4, borderBottomWidth: 0.4, borderBottomColor: C.filet },
  subTitolText: { fontFamily: "Sans", fontWeight: 600, fontSize: 7, letterSpacing: 1.4, textTransform: "uppercase", color: C.tinta },
  subTitolNota: { fontFamily: "Sans", fontSize: 7, color: C.gris, marginLeft: 8 },

  // ── Tipografia ──
  etiqueta: { fontFamily: "Sans", fontWeight: 600, fontSize: 6.4, letterSpacing: 1.3, textTransform: "uppercase", color: C.gris },
  etiquetaBlau: { fontFamily: "Sans", fontWeight: 600, fontSize: 6.4, letterSpacing: 1.3, textTransform: "uppercase", color: C.blau },
  meta: { fontFamily: "Sans", fontSize: 7.4, color: C.gris, lineHeight: 1.4 },
  metaFort: { fontFamily: "Sans", fontWeight: 500, fontSize: 7.4, color: C.tinta2 },
  dada: { fontFamily: "Sans", fontSize: 8, color: C.tinta },
  cos: { fontFamily: "Serif", fontSize: 9.6, lineHeight: 1.5, color: C.tinta },
  cosPetit: { fontFamily: "Serif", fontSize: 8.8, lineHeight: 1.45, color: C.tinta2 },
  entradeta: { fontFamily: "Serif", fontWeight: 300, fontSize: 13, lineHeight: 1.45, color: C.tinta },
  titolItem: { fontFamily: "Serif", fontWeight: 600, fontSize: 10.4, lineHeight: 1.3, color: C.tinta },

  // ── Marques de temps al marge ──
  temps: { fontFamily: "Sans", fontWeight: 500, fontSize: 7.2, color: C.blau, textDecoration: "none", letterSpacing: 0.3 },
  tempsGris: { fontFamily: "Sans", fontSize: 6.8, color: C.gris2 },

  // ── Cites ──
  cita: { borderLeftWidth: 1.4, borderLeftColor: C.blau, paddingLeft: 9, marginTop: 5, marginBottom: 2 },
  citaText: { fontFamily: "Serif", fontStyle: "italic", fontSize: 9.6, lineHeight: 1.45, color: C.tinta2 },

  // ── Taules ──
  taulaCap: { flexDirection: "row", borderBottomWidth: 0.8, borderBottomColor: C.tinta, paddingBottom: 4, alignItems: "flex-end" },
  taulaCapText: { fontFamily: "Sans", fontWeight: 600, fontSize: 6.3, letterSpacing: 1.1, textTransform: "uppercase", color: C.gris },
  taulaFila: { flexDirection: "row", borderBottomWidth: 0.4, borderBottomColor: C.filet2, paddingVertical: 4.5, alignItems: "center" },
  taulaPeu: { flexDirection: "row", borderTopWidth: 0.8, borderTopColor: C.tinta, paddingTop: 4, alignItems: "center" },

  marcaGrup: { width: 6, height: 6, marginRight: 5 },
  enllac: { color: C.blau, textDecoration: "none" },
});
