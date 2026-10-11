"use client";

/** Ordres (dreceres i paleta) del paquet P3 */

import { alternaRevers } from "@/lib/altaveu/accions/muntatge";
import { SEQUENCIA_PRINCIPAL, trobaClip } from "@/lib/altaveu/edicio";
import type { CtxOrdre, OrdreReg } from "../registre/tipus";
import {
  agrupaSeleccionats,
  desagrupaSeleccionats,
  desenllacaSeleccionats,
  desniaSeleccionat,
  editaAmbMarques,
  enllacaSeleccionats,
  marcaFont,
  marcaSeq,
  niaSeleccionats,
  obreSequencia,
  separaAudioSeleccionat,
  tallJLSeleccionat,
} from "./accions";

const ambSel = ({ c }: CtxOrdre) => c.seleccio.length > 0;
const unVideo = ({ c }: CtxOrdre) => c.seleccio.length === 1 && trobaClip(c.e, c.seleccio[0])?.clip.tipus === "video";

export const ORDRES_P3: OrdreReg[] = [
  { id: "p3.insereix", nom: "Insereix la font (3/4 punts)", grup: "Edició", drecera: ",", edita: true, executa: ({ c }) => editaAmbMarques(c, "insert") },
  { id: "p3.sobreescriu", nom: "Sobreescriu amb la font (3/4 punts)", grup: "Edició", drecera: ".", edita: true, executa: ({ c }) => editaAmbMarques(c, "overwrite") },
  { id: "p3.font-in", nom: "Marca l'In de la font", grup: "Edició", drecera: "shift+i", executa: ({ c }) => marcaFont(c, "in") },
  { id: "p3.font-out", nom: "Marca l'Out de la font", grup: "Edició", drecera: "shift+o", executa: ({ c }) => marcaFont(c, "out") },
  { id: "p3.seq-in", nom: "Marca l'In de la seqüència", grup: "Edició", drecera: "alt+i", executa: ({ c }) => marcaSeq(c, "in") },
  { id: "p3.seq-out", nom: "Marca l'Out de la seqüència", grup: "Edició", drecera: "alt+o", executa: ({ c }) => marcaSeq(c, "out") },
  { id: "p3.nia", nom: "Nia la selecció en una seqüència", grup: "Edició", drecera: "alt+n", edita: true, disponible: ambSel, executa: ({ c }) => niaSeleccionats(c) },
  {
    id: "p3.desnia",
    nom: "Desnia el clip niat",
    grup: "Edició",
    edita: true,
    disponible: ({ c }) => c.seleccio.length === 1 && trobaClip(c.e, c.seleccio[0])?.clip.tipus === "sequencia",
    executa: ({ c }) => desniaSeleccionat(c),
  },
  { id: "p3.principal", nom: "Torna a la seqüència principal", grup: "Visualització", executa: ({ c }) => obreSequencia(c, SEQUENCIA_PRINCIPAL) },
  { id: "p3.agrupa", nom: "Agrupa", grup: "Edició", drecera: "mod+g", edita: true, disponible: ambSel, executa: ({ c }) => agrupaSeleccionats(c) },
  { id: "p3.desagrupa", nom: "Desagrupa", grup: "Edició", drecera: "mod+shift+g", edita: true, disponible: ambSel, executa: ({ c }) => desagrupaSeleccionats(c) },
  { id: "p3.enllaca", nom: "Enllaça els clips", grup: "Edició", edita: true, disponible: ambSel, executa: ({ c }) => enllacaSeleccionats(c) },
  { id: "p3.desenllaca", nom: "Desenllaça els clips", grup: "Edició", edita: true, disponible: ambSel, executa: ({ c }) => desenllacaSeleccionats(c) },
  { id: "p3.separa-audio", nom: "Separa l'àudio del vídeo", grup: "Àudio", edita: true, disponible: unVideo, executa: ({ c }) => separaAudioSeleccionat(c) },
  { id: "p3.tall-j", nom: "Tall J (l'àudio entra abans)", grup: "Edició", drecera: "alt+j", edita: true, disponible: unVideo, executa: ({ c, ev }) => tallJLSeleccionat(c, "J", ev?.shiftKey ? 1 : 0.5) },
  { id: "p3.tall-l", nom: "Tall L (l'àudio continua després)", grup: "Edició", drecera: "alt+l", edita: true, disponible: unVideo, executa: ({ c, ev }) => tallJLSeleccionat(c, "L", ev?.shiftKey ? 1 : 0.5) },
  {
    id: "p3.revers",
    nom: "Reprodueix al revés",
    grup: "Edició",
    edita: true,
    disponible: ({ c }) => c.seleccio.length === 1 && ["video", "audio", "sequencia"].includes(trobaClip(c.e, c.seleccio[0])?.clip.tipus ?? ""),
    executa: ({ c }) => c.ed.canvia("Revers", (x) => alternaRevers(x, c.seleccio[0])),
  },
  { id: "p3.congela-zoom", nom: "Congela amb zoom i destacat…", grup: "Edició", edita: true, disponible: unVideo, executa: ({ c }) => c.dialegs.obre("p3.congela-zoom") },
  { id: "p3.pantalla-dividida", nom: "Pantalla dividida…", grup: "Edició", edita: true, disponible: ({ c }) => c.seleccio.length >= 2, executa: ({ c }) => c.dialegs.obre("p3.pantalla-dividida") },
  { id: "p3.eina-slide", nom: "Eina slide", grup: "Eines", drecera: "u", executa: ({ c }) => c.setEina("p3.slide") },
  { id: "p3.eina-jl", nom: "Eina de tall J/L", grup: "Eines", drecera: "shift+u", executa: ({ c }) => c.setEina("p3.jl") },
  { id: "p3.eina-reemplaca", nom: "Eina de reemplaçar", grup: "Eines", executa: ({ c }) => c.setEina("p3.reemplaca") },
];
