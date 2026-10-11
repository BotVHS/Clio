/**
 * Ordres BASE de l'editor (v2), migrades al registre (contracte v3): les
 * dreceres que abans eren a useDreceres.ts (v2-pla.md §11.1), amb el mateix
 * comportament. Propietari: coordinació.
 *
 * Nota F9: la paleta d'ordres (P6) farà servir «mod+k»; quan s'implementi,
 * «edicio.divideix» passa a «mod+shift+k» (canvi coordinat, aquest fitxer).
 */

import { retallaClip } from "@/lib/altaveu/accions-edicio";
import { trobaClip } from "@/lib/altaveu/edicio";
import { fiClip } from "@/lib/altaveu/temps";
import type { CtxOrdre, OrdreReg } from "../tipus";

/** Estat de la drecera L (més ràpid si es repeteix) */
const l = { n: 0, ts: 0 };

const retalla = (costat: "inici" | "fi") => ({ c }: CtxOrdre) => {
  const { rep, seleccio, ed } = c;
  const fps = c.e.fps || 30;
  const id = seleccio[0];
  const f = id ? trobaClip(c.e, id) : null;
  if (!f) return;
  const t = Math.round(rep.t * fps) / fps;
  if (t <= f.clip.inici || t >= fiClip(f.clip)) return;
  ed.canvia(costat === "inici" ? "Retalla l'inici" : "Retalla el final", (x) => retallaClip(x, id, costat, t, { ripple: true, limits: c.limits }));
};

export const ORDRES_BASE: OrdreReg[] = [
  // ─── Historial ───
  {
    id: "edicio.desfes",
    nom: "Desfés",
    grup: "Edició",
    drecera: "mod+z",
    executa: ({ c }) => {
      const et = c.ed.desfes();
      if (et) c.avisa(`Desfet: ${et}`);
    },
  },
  {
    id: "edicio.refes",
    nom: "Refés",
    grup: "Edició",
    drecera: ["mod+shift+z", "mod+y"],
    executa: ({ c }) => {
      const et = c.ed.refes();
      if (et) c.avisa(`Refet: ${et}`);
    },
  },
  // ─── Edició ───
  { id: "edicio.divideix", nom: "Divideix al capçal", grup: "Edició", drecera: "mod+k", edita: true, executa: ({ ops }) => ops.divideix() },
  { id: "edicio.duplica", nom: "Duplica", grup: "Edició", drecera: "mod+d", edita: true, executa: ({ ops }) => ops.duplica() },
  { id: "edicio.puja-pista", nom: "Mou el clip a la pista de sobre", grup: "Edició", drecera: "alt+arrowup", edita: true, executa: ({ ops }) => ops.mouDePista(1) },
  { id: "edicio.baixa-pista", nom: "Mou el clip a la pista de sota", grup: "Edició", drecera: "alt+arrowdown", edita: true, executa: ({ ops }) => ops.mouDePista(-1) },
  { id: "edicio.keyframes", nom: "Fotograma clau al capçal", grup: "Edició", drecera: "alt+k", edita: true, executa: ({ ops }) => ops.keyframesAlCapcal() },
  { id: "edicio.marcador", nom: "Afegeix un marcador", grup: "Edició", drecera: "m", edita: true, executa: ({ ops }) => ops.marcador() },
  { id: "edicio.retalla-inici", nom: "Retalla l'inici fins al capçal", grup: "Edició", drecera: "q", edita: true, executa: retalla("inici") },
  { id: "edicio.retalla-fi", nom: "Retalla el final fins al capçal", grup: "Edició", drecera: "w", edita: true, executa: retalla("fi") },
  {
    id: "edicio.elimina",
    nom: "Elimina",
    grup: "Edició",
    drecera: ["delete", "backspace"],
    edita: true,
    disponible: ({ c }) => c.seleccio.length > 0,
    executa: ({ c, ops }) => ops.elimina(c.seleccio, c.ripple),
  },
  {
    id: "edicio.elimina-amb-forat",
    nom: "Elimina deixant el forat",
    grup: "Edició",
    drecera: ["shift+delete", "shift+backspace"],
    edita: true,
    disponible: ({ c }) => c.seleccio.length > 0,
    executa: ({ c, ops }) => ops.elimina(c.seleccio, false),
  },
  // ─── Reproducció ───
  { id: "reproduccio.alterna", nom: "Reprodueix o pausa", grup: "Reproducció", drecera: [" ", "k"], executa: ({ c }) => c.rep.alterna() },
  {
    id: "reproduccio.endavant",
    nom: "Reprodueix (més ràpid si es repeteix)",
    grup: "Reproducció",
    drecera: "l",
    executa: ({ c }) => {
      const ara = performance.now();
      if (ara - l.ts < 800) {
        l.n = Math.min(3, l.n + 1);
        l.ts = ara;
      } else {
        l.n = 1;
        l.ts = ara;
      }
      c.rep.setRate([1, 1, 1.5, 2][l.n]);
      if (!c.rep.estatActual.reproduint) c.rep.reprodueix();
    },
  },
  { id: "reproduccio.enrere", nom: "Enrere 1 s", grup: "Reproducció", drecera: "j", executa: ({ c }) => c.rep.seek(Math.max(0, c.rep.t - 1)) },
  { id: "reproduccio.fotograma-enrere", nom: "Fotograma anterior", grup: "Reproducció", drecera: "arrowleft", executa: ({ c }) => c.rep.pas(-1) },
  { id: "reproduccio.fotograma-endavant", nom: "Fotograma següent", grup: "Reproducció", drecera: "arrowright", executa: ({ c }) => c.rep.pas(1) },
  { id: "reproduccio.segon-enrere", nom: "1 s enrere", grup: "Reproducció", drecera: "shift+arrowleft", executa: ({ c }) => c.rep.seek(Math.max(0, c.rep.t - 1)) },
  { id: "reproduccio.segon-endavant", nom: "1 s endavant", grup: "Reproducció", drecera: "shift+arrowright", executa: ({ c }) => c.rep.seek(c.rep.t + 1) },
  { id: "reproduccio.inici", nom: "Ves a l'inici", grup: "Reproducció", drecera: "home", executa: ({ c }) => c.rep.seek(0) },
  { id: "reproduccio.fi", nom: "Ves al final", grup: "Reproducció", drecera: "end", executa: ({ c }) => c.rep.seek(c.rep.durada) },
  {
    id: "reproduccio.bucle-inici",
    nom: "Inici del bucle",
    grup: "Reproducció",
    drecera: "i",
    executa: ({ c }) => {
      c.rep.setBucle({ de: c.rep.t, a: Math.max(c.rep.t + 0.5, c.rep.durada) });
      c.avisa("Inici del bucle");
    },
  },
  {
    id: "reproduccio.bucle-fi",
    nom: "Final del bucle",
    grup: "Reproducció",
    drecera: "o",
    executa: ({ c }) => {
      c.rep.setBucle({ de: 0, a: Math.max(0.5, c.rep.t) });
      c.avisa("Final del bucle");
    },
  },
  // ─── Eines ───
  { id: "eina.seleccio", nom: "Eina de selecció", grup: "Eines", drecera: "v", executa: ({ c }) => c.setEina("seleccio") },
  { id: "eina.tall", nom: "Eina de tall", grup: "Eines", drecera: "b", executa: ({ c }) => c.setEina("tall") },
  { id: "eina.roll", nom: "Eina roll", grup: "Eines", drecera: "n", executa: ({ c }) => c.setEina("roll") },
  { id: "eina.slip", nom: "Eina slip", grup: "Eines", drecera: "y", executa: ({ c }) => c.setEina("slip") },
  { id: "eines.imantacio", nom: "Imantació", grup: "Eines", drecera: "s", executa: ({ c }) => c.setImantacio(!c.imantacio) },
  // ─── Selecció i ajuda ───
  {
    id: "seleccio.treu",
    nom: "Treu la selecció",
    grup: "Selecció",
    drecera: "escape",
    executa: ({ c }) => {
      c.selecciona([]);
      c.seleccionaTransicio(null);
      // Escape no impedeix el comportament per defecte (tancar menús…)
      return false;
    },
  },
  { id: "ajuda.dreceres", nom: "Dreceres de teclat", grup: "Altres", drecera: "?", executa: ({ c }) => c.dialegs.obre("dreceres") },
];
