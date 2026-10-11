"use client";

/**
 * Dreceres de teclat de l'editor (docs/altaveu/disseny.md §17.2). Desactivades
 * quan el focus és en un camp de text o hi ha un diàleg modal obert.
 */

import { useEffect, useRef } from "react";
import { arrodoneix, nouId, tallDe } from "@/lib/altaveu";
import type { EditorCtxValue } from "./EditorContext";
import { EINES_INSPECTOR } from "./Inspector";
import { clamp, divideix, mouEntrada, mouSortida } from "./util";

export function useDreceres(c: EditorCtxValue, op: { onEsc: () => void; plegaTranscripcio: () => void; plegaInspector: () => void; ambTranscripcioRail: boolean }) {
  const ref = useRef({ c, op });
  ref.current = { c, op };
  const kPremuda = useRef(false);
  const jl = useRef<{ tecla: string; n: number; ts: number }>({ tecla: "", n: 0, ts: 0 });

  useEffect(() => {
    const enCamp = (el: EventTarget | null) => {
      const h = el as HTMLElement | null;
      if (!h) return false;
      return h.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(h.tagName);
    };
    const modalObert = () => !!document.querySelector('[role="dialog"][aria-modal="true"]');

    const onKeyUp = (ev: KeyboardEvent) => {
      if (ev.key.toLowerCase() === "k") kPremuda.current = false;
    };

    const onKey = (ev: KeyboardEvent) => {
      const { c, op } = ref.current;
      const { player, ed, e } = c;
      if (enCamp(ev.target) || modalObert()) return;
      const mod = ev.ctrlKey || ev.metaKey;
      const key = ev.key;
      const k = key.length === 1 ? key.toLowerCase() : key;
      const fet = () => {
        ev.preventDefault();
        ev.stopPropagation();
      };
      const tall = tallDe(e.trams);
      const frame = 1 / player.fps;

      // Desfer / refer
      if (mod && k === "z") {
        fet();
        const et = ev.shiftKey ? ed.refes() : ed.desfes();
        if (et) c.avisa(`${ev.shiftKey ? "S'ha refet" : "S'ha desfet"}: ${et}`);
        return;
      }
      if (mod && k === "y") {
        fet();
        const et = ed.refes();
        if (et) c.avisa(`S'ha refet: ${et}`);
        return;
      }
      if (mod && k === "e") {
        fet();
        c.exporta();
        return;
      }
      if (mod && k === "f") {
        fet();
        if (op.ambTranscripcioRail || c.mobil) c.setEina("transcripcio");
        window.setTimeout(() => document.querySelector<HTMLButtonElement>("[data-cerca-transcripcio]")?.click(), 30);
        return;
      }
      if (mod && key === "[") {
        fet();
        op.plegaTranscripcio();
        return;
      }
      if (mod && key === "]") {
        fet();
        op.plegaInspector();
        return;
      }
      if (mod) return;

      const potEditar = c.potEditar;
      switch (k) {
        case " ":
          fet();
          player.toggle();
          return;
        case "k":
          fet();
          kPremuda.current = true;
          player.pause();
          player.setRate(1);
          return;
        case "j":
        case "l": {
          fet();
          if (kPremuda.current) {
            player.seekRel(k === "j" ? -frame : frame);
            return;
          }
          const ara = Date.now();
          const n = jl.current.tecla === k && ara - jl.current.ts < 1500 ? jl.current.n + 1 : 1;
          jl.current = { tecla: k, n, ts: ara };
          if (k === "j") {
            // La reproducció inversa no és fiable en HTML5: salts enrere creixents
            player.seekRel(-5 * n);
          } else {
            player.setRate(n >= 3 ? 2 : n === 2 ? 1.5 : 1);
            player.play();
          }
          return;
        }
        case "ArrowLeft":
        case "ArrowRight": {
          fet();
          const dir = k === "ArrowLeft" ? -1 : 1;
          if (ev.altKey) {
            const t = player.getT();
            const ws = c.paraules.totes;
            const w = dir > 0 ? ws.find((x) => x.inici > t + 0.02) : [...ws].reverse().find((x) => x.inici < t - 0.02);
            if (w) player.seek(w.inici);
            return;
          }
          if (player.playing && !ev.shiftKey) player.pause();
          player.seekRel(dir * (ev.shiftKey ? 1 : frame));
          return;
        }
        case "ArrowUp":
        case "ArrowDown": {
          fet();
          const t = player.getT();
          const punts = Array.from(
            new Set([...e.trams.flatMap((x) => [x.inici, x.fi]), ...c.clip.context.segments.map((s) => s.start), ...e.subtitols.linies.map((l) => l.inici)].map((x) => arrodoneix(x, 2))),
          ).sort((a, b) => a - b);
          const p = k === "ArrowDown" ? punts.find((x) => x > t + 0.02) : [...punts].reverse().find((x) => x < t - 0.02);
          if (p != null) player.seek(p);
          return;
        }
        case "i":
        case "o": {
          fet();
          if (ev.shiftKey) {
            player.seek(k === "i" ? tall.inici : Math.max(tall.inici, tall.fi - 0.05));
            return;
          }
          if (!potEditar) return;
          const t = clamp(player.getT(), c.material.inici, c.material.fi);
          ed.canvia(k === "i" ? "Entrada al capçal" : "Sortida al capçal", (x) => ({ ...x, trams: k === "i" ? mouEntrada(x.trams, arrodoneix(t)) : mouSortida(x.trams, arrodoneix(t)) }));
          return;
        }
        case "x":
          if (ev.altKey && potEditar) {
            fet();
            const o = { inici: c.clip.origenInici, fi: c.clip.origenFi };
            ed.canvia("Torna al tall original", (x) => ({ ...x, trams: [{ id: nouId("t"), inici: clamp(o.inici, c.material.inici, c.material.fi), fi: clamp(o.fi, c.material.inici, c.material.fi) }] }));
          }
          return;
        case "s": {
          if (!potEditar) return;
          fet();
          const t = player.getT();
          if (!divideix(e.trams, t)) {
            c.avisa("El capçal ha de ser dins d'un tram per dividir");
            return;
          }
          ed.canvia("Divideix al capçal", (x) => ({ ...x, trams: divideix(x.trams, t) ?? x.trams }));
          return;
        }
        case "Delete":
        case "Backspace": {
          if (!potEditar || !c.seleccio) return;
          fet();
          const s = c.seleccio;
          if (s.tipus === "tram") {
            if (e.trams.length < 2) return c.avisa("No es pot eliminar l'únic tram del clip");
            ed.canvia("Elimina el tram", (x) => ({ ...x, trams: x.trams.filter((t) => t.id !== s.id) }));
          } else if (s.tipus === "linia") ed.canvia("Elimina el subtítol", (x) => ({ ...x, subtitols: { ...x.subtitols, linies: x.subtitols.linies.filter((l) => l.id !== s.id) } }));
          else if (s.tipus === "retol") ed.canvia("Elimina el rètol", (x) => ({ ...x, retols: x.retols.filter((r) => r.id !== s.id) }));
          else if (s.tipus === "text") ed.canvia("Elimina el text", (x) => ({ ...x, textos: x.textos.filter((r) => r.id !== s.id) }));
          c.setSeleccio(null);
          return;
        }
        case "+":
        case "=":
          fet();
          c.zoomTimeline(1.5);
          return;
        case "-":
          fet();
          c.zoomTimeline(1 / 1.5);
          return;
        case "z":
          if (ev.shiftKey) {
            fet();
            c.ajustaTimeline();
          }
          return;
        case "n":
          fet();
          c.setImantacio(!c.imantacio);
          c.avisa(c.imantacio ? "Imantació desactivada" : "Imantació activada");
          return;
        case "g":
          fet();
          c.setGuies(!c.guies);
          return;
        case "v":
          fet();
          if (c.eina !== "format") c.setEina("format");
          c.setVistaFont(!c.vistaFont);
          return;
        case "?":
          fet();
          c.obreDreceres();
          return;
        case "Escape":
          fet();
          if (c.seleccio) c.setSeleccio(null);
          else op.onEsc();
          return;
      }
      if (/^[1-9]$/.test(k) && !c.mobil) {
        const x = EINES_INSPECTOR[Number(k) - 1];
        if (x) {
          fet();
          c.setEina(x.id);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, []);
}

export const DRECERES: Array<{ grup: string; items: Array<[string, string]> }> = [
  {
    grup: "Reproducció",
    items: [
      ["Espai", "Reprodueix / atura"],
      ["J / K / L", "Enrere / atura / endavant (repeteix per accelerar)"],
      ["K + J / K + L", "Un fotograma enrere / endavant"],
      ["← / →", "±1 fotograma"],
      ["Maj + ← / →", "±1 segon"],
      ["Alt + ← / →", "Paraula anterior / següent"],
      ["↑ / ↓", "Punt d'edició anterior / següent"],
    ],
  },
  {
    grup: "Tall",
    items: [
      ["I / O", "Entrada / sortida al capçal"],
      ["Maj + I / O", "Ves a l'entrada / sortida"],
      ["Alt + X", "Torna al tall original"],
      ["S", "Divideix al capçal"],
      ["Supr", "Elimina el tram o la capa seleccionada"],
      ["Alt (mantingut)", "Desactiva la imantació mentre arrossegues"],
      ["N", "Imantació sí / no"],
    ],
  },
  {
    grup: "Vista",
    items: [
      ["+ / −", "Zoom de la línia de temps"],
      ["Maj + Z", "Ajusta la línia de temps al tall"],
      ["G", "Guies de zona segura"],
      ["V", "Vista font / resultat (enquadrament)"],
      ["1 … 9", "Eines de l'inspector"],
      ["Ctrl + [ / ]", "Plega la transcripció / l'inspector"],
    ],
  },
  {
    grup: "Edició",
    items: [
      ["Ctrl + Z", "Desfés"],
      ["Ctrl + Maj + Z", "Refés"],
      ["Ctrl + F", "Cerca a la transcripció"],
      ["Ctrl + E", "Exporta"],
      ["Esc", "Deselecciona / torna a la cua"],
      ["?", "Aquesta ajuda"],
    ],
  },
];
