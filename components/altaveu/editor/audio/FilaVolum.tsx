"use client";

/**
 * D7 — fila «Volum» de la línia de temps: la corba de volum del clip
 * seleccionat (fotogrames clau «volum») dibuixada sobre el temps, amb punts
 * arrossegables (x = temps, y = dB). Clic a la corba: afegeix un punt; doble
 * clic o Alt+clic en un punt: el treu. Si el clip és música amb ducking, es
 * mostra a sota (discontínua) el volum resultant amb la corba de ducking.
 */

import { useMemo, useRef } from "react";
import { mouKeyframe, posaKeyframe, treuKeyframe } from "@/lib/altaveu/accions";
import type { Clip, ClipAudio, ClipVideo, Edicio } from "@/lib/altaveu/edicio";
import { trobaClip } from "@/lib/altaveu/edicio";
import { avaluaCorba, corbaDucking, duradaClip, valorAnimat } from "@/lib/altaveu/temps";
import type { EditorCtxValue } from "../EditorContext";
import type { CtxFilaTimeline, FilaTimeline } from "../registre/tipus";

export const ALCADA_FILA_VOLUM = 56;
const DB_MAX = 12;
const DB_MIN = -40;

const yDeDb = (db: number, h: number) => 4 + (1 - (Math.max(DB_MIN, Math.min(DB_MAX, db)) - DB_MIN) / (DB_MAX - DB_MIN)) * (h - 8);
const dbDeY = (y: number, h: number) => DB_MAX - ((y - 4) / (h - 8)) * (DB_MAX - DB_MIN);

/** Clip amb àudio seleccionat (únic) */
export function clipAudioSeleccionat(c: Pick<EditorCtxValue, "e" | "seleccio">): { clip: ClipVideo | ClipAudio; rol: string } | null {
  if (c.seleccio.length !== 1) return null;
  const f = trobaClip(c.e, c.seleccio[0]);
  if (!f || (f.clip.tipus !== "audio" && f.clip.tipus !== "video")) return null;
  return { clip: f.clip, rol: f.pista.tipus === "audio" ? f.pista.rol : f.clip.audio.rol };
}

function CorbaVolum({ c, pps }: CtxFilaTimeline) {
  const sel = clipAudioSeleccionat(c);
  const svg = useRef<SVGSVGElement>(null);
  const H = ALCADA_FILA_VOLUM;
  const clip = sel?.clip;
  const dur = clip ? duradaClip(clip as Clip) : 0;
  const ducking = useMemo(() => (sel && sel.rol === "musica" && c.e.ducking.activat ? corbaDucking(c.e, c.metes) : null), [sel, c.e, c.metes]);
  if (!clip || !sel) return null;
  const x0 = clip.inici * pps;
  const w = Math.max(1, dur * pps);
  const kfs = clip.keyframes?.volum ?? [];
  const n = Math.min(400, Math.max(8, Math.round(w / 3)));
  const punts: string[] = [];
  const puntsDuck: string[] = [];
  for (let i = 0; i <= n; i++) {
    const tRel = (dur * i) / n;
    const v = valorAnimat(clip.keyframes, "volum", tRel, clip.audio.volum);
    punts.push(`${i ? "L" : "M"}${((tRel / dur) * w).toFixed(1)},${yDeDb(v, H).toFixed(1)}`);
    if (ducking?.length) puntsDuck.push(`${i ? "L" : "M"}${((tRel / dur) * w).toFixed(1)},${yDeDb(v + avaluaCorba(ducking, clip.inici + tRel), H).toFixed(1)}`);
  }
  const id = clip.id;
  const editable = c.editable;

  const coordenades = (ev: { clientX: number; clientY: number }) => {
    const r = svg.current!.getBoundingClientRect();
    const tRel = Math.max(0, Math.min(dur, ((ev.clientX - r.left) / r.width) * dur));
    const db = Math.round(Math.max(-60, Math.min(DB_MAX, dbDeY(((ev.clientY - r.top) / r.height) * H, H))) * 2) / 2;
    return { tRel, db };
  };

  const afegeix = (ev: React.PointerEvent) => {
    if (!editable || ev.target !== ev.currentTarget) return;
    const { tRel } = coordenades(ev);
    const v = valorAnimat(clip.keyframes, "volum", tRel, clip.audio.volum);
    c.ed.canvia("Punt de volum", (x) => posaKeyframe(x, id, "volum", tRel, Math.round(v * 2) / 2));
  };

  const arrossega = (t0: number) => (ev: React.PointerEvent) => {
    ev.stopPropagation();
    if (!editable) return;
    if (ev.altKey || ev.detail >= 2) {
      c.ed.canvia("Treu el punt de volum", (x) => treuKeyframe(x, id, "volum", t0));
      return;
    }
    (ev.target as Element).setPointerCapture?.(ev.pointerId);
    const snapshot: Edicio = c.e;
    const clau = `p4-vol:${id}:${t0}`;
    const mov = (e: PointerEvent) => {
      const { tRel, db } = coordenades(e);
      c.ed.canvia("Mou el punt de volum", () => posaKeyframe(mouKeyframe(snapshot, id, "volum", t0, tRel), id, "volum", tRel, db), clau);
    };
    const fi = () => {
      window.removeEventListener("pointermove", mov);
      window.removeEventListener("pointerup", fi);
      c.ed.tancaGrup();
    };
    window.addEventListener("pointermove", mov);
    window.addEventListener("pointerup", fi);
  };

  return (
    <svg ref={svg} className="absolute top-0 touch-none" style={{ left: x0, width: w, height: H }} viewBox={`0 0 ${w} ${H}`} preserveAspectRatio="none" onPointerDown={afegeix} role="group" aria-label="Corba de volum del clip">
      <rect x={0} y={0} width={w} height={H} fill="#1F2A26" opacity={0.6} pointerEvents="none" />
      <line x1={0} x2={w} y1={yDeDb(0, H)} y2={yDeDb(0, H)} stroke="#3F4A46" strokeWidth={1} pointerEvents="none" />
      {puntsDuck.length > 0 && <path d={puntsDuck.join(" ")} fill="none" stroke="#7FA597" strokeWidth={1} strokeDasharray="3 3" pointerEvents="none" vectorEffect="non-scaling-stroke" />}
      <path d={punts.join(" ")} fill="none" stroke="#E2B93B" strokeWidth={1.5} pointerEvents="none" vectorEffect="non-scaling-stroke" />
      {kfs.map((k) => (
        <circle
          key={k.t}
          cx={(k.t / dur) * w}
          cy={yDeDb(k.v, H)}
          r={4}
          fill="#E2B93B"
          stroke="#141414"
          className={editable ? "cursor-grab" : undefined}
          onPointerDown={arrossega(k.t)}
          onDoubleClick={() => editable && c.ed.canvia("Treu el punt de volum", (x) => treuKeyframe(x, id, "volum", k.t))}
        >
          <title>{`${k.v.toFixed(1).replace(".", ",")} dB`}</title>
        </circle>
      ))}
    </svg>
  );
}

export const FILA_VOLUM: FilaTimeline = {
  id: "p4.volum",
  nom: "Volum",
  alcada: ALCADA_FILA_VOLUM,
  posicio: "baix",
  ordre: 40,
  visible: (c) => !!clipAudioSeleccionat(c),
  Component: CorbaVolum,
};
