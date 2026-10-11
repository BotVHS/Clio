"use client";

/**
 * Dreceres de teclat de l'editor (V1 + v2-pla.md §11.1). Desactivades quan el
 * focus és en un camp de text o hi ha un diàleg modal obert.
 */

import { useEffect, useRef } from "react";
import { retallaClip } from "@/lib/altaveu/accions-edicio";
import { trobaClip } from "@/lib/altaveu/edicio";
import { fiClip } from "@/lib/altaveu/temps";
import type { EditorCtxValue } from "./EditorContext";
import type { Operacions } from "./operacions";

export const DRECERES: Array<{ tecles: string; accio: string }> = [
  { tecles: "Espai · K", accio: "Reprodueix o pausa" },
  { tecles: "J · L", accio: "Enrere 1 s · reprodueix (més ràpid si es repeteix)" },
  { tecles: "← →", accio: "Fotograma anterior o següent (Maj: 1 s)" },
  { tecles: "Inici · Fi", accio: "Ves a l'inici o al final" },
  { tecles: "I · O", accio: "Inici i final del bucle" },
  { tecles: "V · B · N · Y", accio: "Selecció · Talla · Roll · Slip" },
  { tecles: "S", accio: "Imantació" },
  { tecles: "Ctrl+K", accio: "Divideix al capçal" },
  { tecles: "Q · W", accio: "Retalla fins al capçal (inici · final)" },
  { tecles: "Supr", accio: "Elimina (Maj: deixa forat)" },
  { tecles: "Ctrl+D", accio: "Duplica" },
  { tecles: "Alt+↑ · Alt+↓", accio: "Mou el clip de pista" },
  { tecles: "Alt+K", accio: "Fotograma clau al capçal" },
  { tecles: "M", accio: "Afegeix un marcador" },
  { tecles: "Ctrl+Z · Ctrl+Maj+Z", accio: "Desfés · refés" },
  { tecles: "Esc", accio: "Treu la selecció" },
];

export function useDreceres(c: EditorCtxValue, ops: Operacions, opcions: { onAjuda: () => void }) {
  const ref = useRef({ c, ops, opcions });
  ref.current = { c, ops, opcions };
  const l = useRef({ n: 0, ts: 0 });

  useEffect(() => {
    const enCamp = (el: EventTarget | null) => {
      const h = el as HTMLElement | null;
      if (!h) return false;
      return h.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(h.tagName) || h.getAttribute("role") === "spinbutton";
    };
    const modalObert = () => !!document.querySelector('[role="dialog"][aria-modal="true"]');

    const onKey = (ev: KeyboardEvent) => {
      const { c, ops, opcions } = ref.current;
      if (modalObert()) return;
      const tecla = ev.key.length === 1 ? ev.key.toLowerCase() : ev.key;
      if (enCamp(ev.target) && !(tecla === " " && (ev.target as HTMLElement).getAttribute("role") === "spinbutton")) return;
      const mod = ev.ctrlKey || ev.metaKey;
      const { rep, ed, seleccio } = c;
      const fet = () => {
        ev.preventDefault();
        ev.stopPropagation();
      };
      const fps = c.e.fps || 30;

      if (mod && tecla === "z") {
        fet();
        const et = ev.shiftKey ? ed.refes() : ed.desfes();
        if (et) c.avisa(`${ev.shiftKey ? "Refet" : "Desfet"}: ${et}`);
        return;
      }
      if (mod && tecla === "y") {
        fet();
        const et = ed.refes();
        if (et) c.avisa(`Refet: ${et}`);
        return;
      }
      if (mod && tecla === "k") {
        fet();
        ops.divideix();
        return;
      }
      if (mod && tecla === "d") {
        fet();
        ops.duplica();
        return;
      }
      if (mod) return;

      if (ev.altKey && (tecla === "ArrowUp" || tecla === "ArrowDown")) {
        fet();
        ops.mouDePista(tecla === "ArrowUp" ? 1 : -1);
        return;
      }
      if (ev.altKey && tecla === "k") {
        fet();
        ops.keyframesAlCapcal();
        return;
      }
      switch (tecla) {
        case " ":
        case "k":
          fet();
          rep.alterna();
          return;
        case "l": {
          fet();
          const ara = performance.now();
          l.current = ara - l.current.ts < 800 ? { n: Math.min(3, l.current.n + 1), ts: ara } : { n: 1, ts: ara };
          rep.setRate([1, 1, 1.5, 2][l.current.n]);
          if (!rep.estatActual.reproduint) rep.reprodueix();
          return;
        }
        case "j":
          fet();
          rep.seek(Math.max(0, rep.t - 1));
          return;
        case "ArrowLeft":
          fet();
          if (ev.shiftKey) rep.seek(Math.max(0, rep.t - 1));
          else rep.pas(-1);
          return;
        case "ArrowRight":
          fet();
          if (ev.shiftKey) rep.seek(rep.t + 1);
          else rep.pas(1);
          return;
        case "Home":
          fet();
          rep.seek(0);
          return;
        case "End":
          fet();
          rep.seek(rep.durada);
          return;
        case "i":
          fet();
          rep.setBucle({ de: rep.t, a: Math.max(rep.t + 0.5, rep.estatActual.bucle ? rep.durada : rep.durada) });
          c.avisa("Inici del bucle");
          return;
        case "o":
          fet();
          rep.setBucle({ de: 0, a: Math.max(0.5, rep.t) });
          c.avisa("Final del bucle");
          return;
        case "v":
          fet();
          c.setEina("seleccio");
          return;
        case "b":
          fet();
          c.setEina("tall");
          return;
        case "n":
          fet();
          c.setEina("roll");
          return;
        case "y":
          fet();
          c.setEina("slip");
          return;
        case "s":
          fet();
          c.setImantacio(!c.imantacio);
          return;
        case "m":
          fet();
          ops.marcador();
          return;
        case "q":
        case "w": {
          fet();
          const id = seleccio[0];
          const f = id ? trobaClip(c.e, id) : null;
          if (!f) return;
          const t = Math.round(rep.t * fps) / fps;
          if (t <= f.clip.inici || t >= fiClip(f.clip)) return;
          ed.canvia(tecla === "q" ? "Retalla l'inici" : "Retalla el final", (x) => retallaClip(x, id, tecla === "q" ? "inici" : "fi", t, { ripple: true, limits: c.limits }));
          return;
        }
        case "Delete":
        case "Backspace":
          if (!seleccio.length) return;
          fet();
          ops.elimina(seleccio, ev.shiftKey ? false : c.ripple);
          return;
        case "Escape":
          c.selecciona([]);
          c.seleccionaTransicio(null);
          return;
        case "?":
          fet();
          opcions.onAjuda();
          return;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
