/**
 * Expansor «marca-talls» (A8, opcional): si l'edició té
 * `transparencia.marcaTalls`, cada salt dins d'un mateix recurs a la pista
 * principal (material tret) mostra una marca discreta «tall» durant 0,6 s a
 * la cantonada superior esquerra. Afegeix una pista de gràfics generada; no
 * toca cap clip existent. Propietari: P1.
 */

import { ESTIL_GANXO } from "../base";
import type { ClipText, Edicio, PistaGrafics } from "../edicio";
import { tallsAmbSalt } from "../text/manipulacio";
import type { Expansor } from "./tipus";

export const DURADA_MARCA_TALL = 0.6;

export function clipsMarcaTalls(e: Edicio): ClipText[] {
  return tallsAmbSalt(e).map((t, i) => ({
    id: `p1-tall-${i}`,
    tipus: "text",
    inici: t,
    durada: DURADA_MARCA_TALL,
    text: "tall",
    funcio: "lliure",
    estil: { ...ESTIL_GANXO, font: "inter", mida: 30, color: "#FFFFFF", caixa: { color: "#000000", opacitat: 0.6, farciment: 10, radi: 4 } },
    ampladaMax: 0.3,
    transform: { x: 0.12, y: 0.07, escala: 1, rotacio: 0, opacitat: 1 },
    animEntrada: null,
    animSortida: null,
  }));
}

export const expansorMarcaTalls: Expansor = {
  id: "marca-talls",
  ambits: ["render", "previsualitzacio"],
  // després de multicam (10) i abans de la marca (100), que ho desplaça tot
  ordre: 60,
  aplica: (e) => {
    if (!e.transparencia?.marcaTalls) return e;
    const clips = clipsMarcaTalls(e);
    if (!clips.length) return e;
    const pista: PistaGrafics = { id: "p1-marca-talls", nom: "Talls", tipus: "grafics", clips };
    return { ...e, pistes: [...e.pistes, pista] };
  },
};
