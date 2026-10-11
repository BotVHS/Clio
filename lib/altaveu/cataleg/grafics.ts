/**
 * Altaveu v3 — catàleg de TÍTOLS I GRÀFICS (E1-E12). NOMÉS DADES.
 * Propietari: paquet P5.
 *
 * - Animacions d'entrada/sortida noves: són dades (fotogrames clau relatius) i
 *   les avaluen igual l'escena, les expressions d'ffmpeg i l'ASS: no cal codi.
 * - Animacions per lletra (E1): `ClipText.animLletra.id`.
 * - Els tipus de capa (forma, gràfic de dades, Lottie…) són al registre de
 *   capes (lib/altaveu/capes/**), no aquí.
 */

import type { AnimacioDef } from "../cataleg";

export const ANIMACIO_IDS_V3 = ["rebota", "gira", "llisca-d", "llisca-a", "estira", "esborra"] as const;
export type AnimacioIdV3 = (typeof ANIMACIO_IDS_V3)[number];

export const ANIMACIONS_V3: Record<AnimacioIdV3, AnimacioDef<AnimacioIdV3>> = {
  rebota: {
    id: "rebota",
    nom: "Rebota",
    pistes: {
      opacitat: [{ p: 0, v: 0, interp: "lineal" }, { p: 0.2, v: 1, interp: "lineal" }],
      dy: [
        { p: 0, v: 0.12, interp: "entrada" },
        { p: 0.55, v: 0, interp: "sortida" },
        { p: 0.75, v: 0.025, interp: "entrada" },
        { p: 1, v: 0, interp: "lineal" },
      ],
    },
    ass: "combinat",
    fase: "mvp",
  },
  gira: {
    id: "gira",
    nom: "Gira",
    pistes: {
      opacitat: [{ p: 0, v: 0, interp: "lineal" }, { p: 0.5, v: 1, interp: "lineal" }],
      rotacio: [{ p: 0, v: -90, interp: "sortida" }, { p: 1, v: 0, interp: "lineal" }],
      escala: [{ p: 0, v: 0.5, interp: "sortida" }, { p: 1, v: 1, interp: "lineal" }],
    },
    ass: "combinat",
    fase: "mvp",
  },
  "llisca-d": {
    id: "llisca-d",
    nom: "Llisca des de la dreta",
    pistes: {
      opacitat: [{ p: 0, v: 0, interp: "lineal" }, { p: 0.5, v: 1, interp: "lineal" }],
      dx: [{ p: 0, v: 0.15, interp: "sortida" }, { p: 1, v: 0, interp: "lineal" }],
    },
    ass: "move",
    fase: "mvp",
  },
  "llisca-a": {
    id: "llisca-a",
    nom: "Llisca des de baix",
    pistes: {
      opacitat: [{ p: 0, v: 0, interp: "lineal" }, { p: 0.5, v: 1, interp: "lineal" }],
      dy: [{ p: 0, v: 0.2, interp: "sortida" }, { p: 1, v: 0, interp: "lineal" }],
    },
    ass: "move",
    fase: "mvp",
  },
  estira: {
    id: "estira",
    nom: "Estira",
    pistes: {
      opacitat: [{ p: 0, v: 0, interp: "lineal" }, { p: 0.3, v: 1, interp: "lineal" }],
      escala: [
        { p: 0, v: 1.6, interp: "sortida" },
        { p: 0.6, v: 0.95, interp: "suau" },
        { p: 1, v: 1, interp: "lineal" },
      ],
    },
    ass: "combinat",
    fase: "mvp",
  },
  esborra: {
    id: "esborra",
    nom: "Escriu ràpid",
    pistes: { revela: [{ p: 0, v: 0, interp: "sortida" }, { p: 1, v: 1, interp: "lineal" }] },
    ass: "revela",
    fase: "mvp",
  },
};

/**
 * E1: animacions per lletra / paraula / línia (ClipText.animLletra.id). Les
 * avalua el pintor del text ric (lib/altaveu/capes/pintura/text-ric.ts) igual
 * a la previsualització i al render. `base` = animació de bloc equivalent.
 */
export const ANIMACIONS_LLETRA: Array<{ id: string; nom: string; base: string }> = [
  { id: "onada", nom: "Onada", base: "puja" },
  { id: "apareix", nom: "Apareix", base: "fosa" },
  { id: "pop-lletra", nom: "Pop", base: "pop" },
  { id: "maquina", nom: "Màquina d'escriure", base: "escriu" },
  { id: "cau", nom: "Cau", base: "baixa" },
  { id: "gira-lletra", nom: "Gira", base: "gira" },
  { id: "llisca-lletra", nom: "Llisca", base: "llisca-e" },
];
export type AnimacioLletraId = "onada" | "apareix" | "pop-lletra" | "maquina" | "cau" | "gira-lletra" | "llisca-lletra";

/** E6: formes vectorials (props de la capa «forma») */
export const FORMES = ["rectangle", "el·lipse", "linia", "fletxa", "poligon", "estrella", "cami"] as const;
export type FormaId = (typeof FORMES)[number];
export const NOMS_FORMES: Record<FormaId, string> = { rectangle: "Rectangle", "el·lipse": "El·lipse", linia: "Línia", fletxa: "Fletxa", poligon: "Polígon", estrella: "Estrella", cami: "Camí" };

/** E2/E10: gràfics de dades i comptadors (props de la capa «grafic-dades») */
export const GRAFICS_DADES = ["columnes", "barres", "donut", "pastis", "comptador", "percentatge", "votacio", "compte-enrere", "cronometre", "intervencio", "rellotge"] as const;
export type GraficDadesId = (typeof GRAFICS_DADES)[number];
export const NOMS_GRAFICS_DADES: Record<GraficDadesId, string> = {
  columnes: "Columnes",
  barres: "Barres",
  donut: "Donut",
  pastis: "Pastís",
  comptador: "Comptador",
  percentatge: "Percentatge",
  votacio: "Votació",
  "compte-enrere": "Compte enrere",
  cronometre: "Cronòmetre",
  intervencio: "Temps d'intervenció",
  rellotge: "Rellotge",
};

/** E9: plantilles de targeta (props de la capa «targeta») */
export const PLANTILLES_TARGETA = ["titular", "tuit", "cita-premsa", "dada"] as const;
export type PlantillaTargetaId = (typeof PLANTILLES_TARGETA)[number];
export const NOMS_PLANTILLES_TARGETA: Record<PlantillaTargetaId, string> = { titular: "Titular", tuit: "Publicació", "cita-premsa": "Cita de premsa", dada: "Dada" };
