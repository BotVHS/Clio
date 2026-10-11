"use client";

import { useCallback } from "react";
import { arrodoneix, tallDe } from "@/lib/altaveu";
import { useEditor } from "./EditorContext";
import { ajustaAFrase, clamp, mouEntrada, mouSortida } from "./util";

/**
 * Ajustos del tall compartits pel panell Retall, les barres contextuals de
 * mòbil i les dreceres: posar entrada/sortida i desplaçar-les (si cal material
 * que no s'ha descarregat, es demana ampliar la font automàticament).
 */
export function useAjustTall() {
  const { clip, e, ed, material, paraules, amplia, avisa } = useEditor();
  const tall = tallDe(e.trams);
  const limitPle = clip.duradaPle ?? Infinity;

  const posaEntrada = useCallback(
    (t: number, clau?: string) => ed.canvia("Mou l'entrada", (x) => ({ ...x, trams: mouEntrada(x.trams, arrodoneix(clamp(t, material.inici, material.fi))) }), clau),
    [ed, material.inici, material.fi],
  );
  const posaSortida = useCallback(
    (t: number, clau?: string) => ed.canvia("Mou la sortida", (x) => ({ ...x, trams: mouSortida(x.trams, arrodoneix(clamp(t, material.inici, material.fi))) }), clau),
    [ed, material.inici, material.fi],
  );

  const necessitaAmpliar = (extrem: "entrada" | "sortida", d: number) => {
    const t = (extrem === "entrada" ? tall.inici : tall.fi) + d;
    return (t < material.inici - 0.01 && material.inici > 0.01) || (t > material.fi + 0.01 && material.fi < limitPle - 0.01);
  };

  /** Desplaça un extrem `d` segons (amb ajust a frases opcional). */
  const desplaca = (extrem: "entrada" | "sortida", d: number, frases = false) => {
    const base = extrem === "entrada" ? tall.inici : tall.fi;
    let t = base + d;
    if (frases && Math.abs(d) >= 1) t = ajustaAFrase(clip.context.segments, paraules.totes, t, extrem === "entrada" ? "inici" : "fi", Math.min(3, Math.abs(d) / 2));
    if (t < material.inici - 0.01 && material.inici > 0.01 && clip.font) {
      amplia("abans", Math.max(30, Math.ceil(material.inici - t + 5)));
      avisa("Recuperant material anterior…");
    } else if (t > material.fi + 0.01 && material.fi < limitPle - 0.01 && clip.font) {
      amplia("despres", Math.max(30, Math.ceil(t - material.fi + 5)));
      avisa("Recuperant material posterior…");
    }
    if (extrem === "entrada") posaEntrada(t);
    else posaSortida(t);
  };

  return { tall, posaEntrada, posaSortida, desplaca, necessitaAmpliar };
}
