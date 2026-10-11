"use client";

/**
 * G1 · Marques de comentaris: fila especial de la línia de temps (punt o tram
 * per fil obert) i capa del visor amb els comentaris del moment actual.
 */

import { useEffect, useMemo } from "react";
import type { ComentariResum } from "@/lib/altaveu/api-v3";
import type { EditorCtxValue } from "../EditorContext";
import { useEditor, useTemps } from "../EditorContext";
import { formatTC } from "../format";
import type { CtxFilaTimeline } from "../registre/tipus";
import { useComentaris } from "./api";
import { PANELL_COMENTARIS, posaEstatColab, useEstatColab } from "./estat";
import { comentarisDeSequencia } from "./PanellComentaris";

function useArrelsObertes(c: EditorCtxValue): ComentariResum[] {
  const q = useComentaris(c.projecte.id, c.dades.mode === "api");
  return useMemo(() => comentarisDeSequencia(q.data ?? [], c.sequenciaActiva).filter((x) => !x.pareId && !x.resolt), [q.data, c.sequenciaActiva]);
}

export function obreComentari(c: EditorCtxValue, cm: { id: string; t: number }) {
  c.rep.seek(cm.t);
  c.selecciona([]);
  c.setPestanya(PANELL_COMENTARIS);
  posaEstatColab({ actiu: cm.id });
}

export function FilaComentaris({ c, pps }: CtxFilaTimeline) {
  const arrels = useArrelsObertes(c);
  const { actiu, rangInici } = useEstatColab();
  useObreComentariDeLUrl(c);
  return (
    <>
      {rangInici != null && <span aria-hidden className="absolute top-0 bottom-0 w-px bg-accent/60" style={{ left: rangInici * pps }} />}
      {arrels.map((cm) => {
        const nom = cm.autor?.name || cm.nomExtern || "Algú";
        const ample = cm.tFi != null ? Math.max(6, (cm.tFi - cm.t) * pps) : 6;
        return (
          <button
            key={cm.id}
            type="button"
            title={`${nom} · ${formatTC(cm.t)}: ${cm.text.slice(0, 120)}`}
            aria-label={`Comentari de ${nom} a ${formatTC(cm.t)}`}
            onClick={() => obreComentari(c, cm)}
            className={`absolute top-3 h-10 rounded-[2px] ${actiu === cm.id ? "bg-accent" : "bg-studio-text-2/70 hover:bg-studio-text"}`}
            style={{ left: cm.t * pps - (cm.tFi != null ? 0 : 3), width: ample }}
          />
        );
      })}
    </>
  );
}

export function filaComentarisVisible(c: EditorCtxValue): boolean {
  return c.dades.mode === "api";
}

/** Capa del visor: bombolles dels comentaris oberts al moment actual (fins a 3). */
export function CapaComentaris() {
  const c = useEditor();
  const t = useTemps(c.rep, 8);
  const arrels = useArrelsObertes(c);
  const ara = arrels.filter((cm) => t >= cm.t - 0.05 && t <= (cm.tFi ?? cm.t + 2)).slice(0, 3);
  if (!ara.length) return null;
  return (
    <div className="absolute left-8 bottom-8 right-8 flex flex-col items-start gap-4 pointer-events-none">
      {ara.map((cm) => (
        <button
          key={cm.id}
          type="button"
          onClick={() => obreComentari(c, cm)}
          className="pointer-events-auto max-w-[80%] text-left px-8 py-4 rounded-[4px] bg-black/70 text-[11px] text-white"
        >
          <span className="font-medium">{cm.autor?.name || cm.nomExtern || "Algú"}</span> <span className="opacity-80 line-clamp-2">{cm.text}</span>
        </button>
      ))}
    </div>
  );
}

let urlAtesa: string | null = null;

/** Notificacions: «…/p/<id>?comentari=<cid>» obre el panell amb aquell fil (un sol cop). */
function useObreComentariDeLUrl(c: EditorCtxValue) {
  const q = useComentaris(c.projecte.id, c.dades.mode === "api");
  useEffect(() => {
    if (!q.data) return;
    const cid = new URLSearchParams(window.location.search).get("comentari");
    if (!cid || urlAtesa === cid) return;
    urlAtesa = cid;
    const cm = q.data.find((x) => x.id === cid);
    const arrel = cm?.pareId ? q.data.find((x) => x.id === cm.pareId) ?? cm : cm;
    if (arrel) obreComentari(c, arrel);
  }, [q.data, c]);
}
