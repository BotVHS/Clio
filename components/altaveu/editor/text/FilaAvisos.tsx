"use client";

/** A8 · Fila «Avisos» de la línia de temps: ordre alterat, frases tallades, velocitat i revers. */

import { useMemo } from "react";
import { NOMS_AVIS, avisosManipulacio } from "@/lib/altaveu/text/manipulacio";
import type { CtxFilaTimeline } from "../registre/tipus";
import { useTranscripcions } from "./transcripcions";

export function FilaAvisos({ c, pps }: CtxFilaTimeline) {
  const trans = useTranscripcions();
  const avisos = useMemo(() => avisosManipulacio(c.e, trans), [c.e, trans]);
  return (
    <>
      {avisos.map((a, i) => (
        <button
          key={`${a.tipus}-${a.inici}-${i}`}
          type="button"
          onClick={() => {
            c.rep.seek(a.inici);
            c.selecciona(a.clips);
          }}
          title={`${NOMS_AVIS[a.tipus]}: ${a.text}`}
          aria-label={`${NOMS_AVIS[a.tipus]}: ${a.text}`}
          className={`absolute top-3 bottom-3 rounded-[2px] ${a.tipus === "frase-tallada" || a.tipus === "ordre" ? "bg-warn/70" : "bg-studio-text-3/60"}`}
          style={{ left: a.inici * pps, width: Math.max(3, (a.fi - a.inici) * pps) }}
        />
      ))}
    </>
  );
}
