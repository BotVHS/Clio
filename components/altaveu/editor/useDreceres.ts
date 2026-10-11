"use client";

/**
 * Dreceres de teclat de l'editor. v3: el dispatcher busca l'ordre al registre
 * (components/altaveu/editor/registre: ORDRES); cada funció hi afegeix les
 * seves ordres en fitxers propis. Desactivades quan el focus és en un camp de
 * text (llevat de les ordres `enCamps`) o hi ha un diàleg modal obert.
 */

import { useEffect, useMemo, useRef } from "react";
import { ORDRES, comboDe, taulaDreceres } from "./registre";
import type { EditorCtxValue } from "./EditorContext";
import type { Operacions } from "./operacions";

/** Llista per al diàleg d'ajuda (agrupada a mà, com a la v2) */
export const DRECERES: Array<{ tecles: string; accio: string }> = [
  { tecles: "Espai · K", accio: "Reprodueix o pausa" },
  { tecles: "J · L", accio: "Enrere 1 s · reprodueix (més ràpid si es repeteix)" },
  { tecles: "← →", accio: "Fotograma anterior o següent (Maj: 1 s)" },
  { tecles: "Inici · Fi", accio: "Ves a l'inici o al final" },
  { tecles: "I · O", accio: "Inici i final del bucle" },
  { tecles: "V · B · N · Y", accio: "Selecció · Talla · Roll · Slip" },
  { tecles: "S", accio: "Imantació" },
  { tecles: "Ctrl+Maj+K", accio: "Divideix al capçal" },
  { tecles: "Ctrl+K", accio: "Paleta d'ordres" },
  { tecles: "Q · W", accio: "Retalla fins al capçal (inici · final)" },
  { tecles: "Supr", accio: "Elimina (Maj: deixa forat)" },
  { tecles: "Ctrl+D", accio: "Duplica" },
  { tecles: "Alt+↑ · Alt+↓", accio: "Mou el clip de pista" },
  { tecles: "Alt+K", accio: "Fotograma clau al capçal" },
  { tecles: "M", accio: "Afegeix un marcador" },
  { tecles: "Ctrl+Z · Ctrl+Maj+Z", accio: "Desfés · refés" },
  { tecles: "Esc", accio: "Treu la selecció" },
];

/** Ordres dels paquets v3 amb drecera (s'afegeixen a l'ajuda) */
export const DRECERES_V3 = ORDRES.filter((o) => !o.id.match(/^(edicio|reproduccio|eina|eines|seleccio|ajuda)\./) && o.drecera);

export function useDreceres(c: EditorCtxValue, ops: Operacions, personalitzades?: Record<string, string[]>) {
  const ref = useRef({ c, ops });
  ref.current = { c, ops };
  const taula = useMemo(() => taulaDreceres(personalitzades), [personalitzades]);
  const taulaRef = useRef(taula);
  taulaRef.current = taula;

  useEffect(() => {
    const enCamp = (el: EventTarget | null) => {
      const h = el as HTMLElement | null;
      if (!h) return false;
      return h.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(h.tagName) || h.getAttribute("role") === "spinbutton";
    };
    const modalObert = () => !!document.querySelector('[role="dialog"][aria-modal="true"]');

    const onKey = (ev: KeyboardEvent) => {
      const { c, ops } = ref.current;
      if (modalObert()) return;
      const t = taulaRef.current;
      // Amb Maj: primer la combinació exacta; per als caràcters que ja la porten («?»), sense Maj
      let o = t.get(comboDe(ev));
      if (!o && ev.shiftKey && ev.key.length === 1 && !/[a-z]/i.test(ev.key)) o = t.get(comboDe(ev, false));
      if (!o) return;
      const tecla = ev.key.length === 1 ? ev.key.toLowerCase() : ev.key;
      if (enCamp(ev.target) && !o.enCamps && !(tecla === " " && (ev.target as HTMLElement).getAttribute("role") === "spinbutton")) return;
      const ctx = { c, ops, ev };
      if (o.edita && !c.editable) return;
      if (o.disponible && !o.disponible(ctx)) return;
      const r = o.executa(ctx);
      if (r === false) return;
      ev.preventDefault();
      ev.stopPropagation();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
