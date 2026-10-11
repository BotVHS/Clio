"use client";

/**
 * Altaveu v3 (F5, P6) — MINI-MAPA de la línia de temps (fila especial «dalt»):
 * tot el projecte en l'amplada visible (clips de cada pista com a franges de
 * color, marcadors i capçal) amb el rectangle de la part visible. Clic o
 * arrossegar: desplaça la vista; doble clic: mou el capçal. Teclat: ← → mouen
 * la vista, Intro hi porta el capçal. Queda fix (sticky) mentre la línia de
 * temps es desplaça.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import type { Clip } from "@/lib/altaveu/edicio";
import { duradaClip } from "@/lib/altaveu/temps";
import { useTemps } from "../EditorContext";
import type { CtxFilaTimeline } from "../registre/tipus";
import { FOCUS } from "../ui";

const COLORS: Record<string, string> = { video: "#4C8BD9", imatge: "#5B9A8B", audio: "#7FA597", text: "#A08BC9", retol: "#A08BC9", capa: "#C99A5B", adhesiu: "#C9C25B", color: "#6B6B6B" };

export function Minimapa({ c, pps }: CtxFilaTimeline) {
  const arrel = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const t = useTemps(c.rep, 15);
  const [vista, setVista] = useState({ x0: 0, w: 1, ample: 300, capcalera: 0, scroll: null as HTMLElement | null });
  const D = Math.max(1, c.rep.durada);

  // Ancoratge: contenidor amb desplaçament i amplada visible
  useEffect(() => {
    const el = arrel.current;
    if (!el) return;
    let sc: HTMLElement | null = el.parentElement;
    while (sc && !/(auto|scroll)/.test(getComputedStyle(sc).overflowX)) sc = sc.parentElement;
    if (!sc) return;
    // La fila és [capçalera fixa | contingut]: el contingut comença a offsetLeft
    const capcalera = el.parentElement?.parentElement?.offsetLeft ?? 0;
    const actualitza = () => setVista({ x0: sc!.scrollLeft, w: Math.max(1, sc!.clientWidth - capcalera), ample: Math.max(60, sc!.clientWidth - capcalera - 4), capcalera, scroll: sc });
    actualitza();
    sc.addEventListener("scroll", actualitza, { passive: true });
    const ro = new ResizeObserver(actualitza);
    ro.observe(sc);
    return () => {
      sc!.removeEventListener("scroll", actualitza);
      ro.disconnect();
    };
  }, []);

  const k = vista.ample / D; // px del mini-mapa per segon
  const dpr = typeof window !== "undefined" ? Math.min(2, window.devicePixelRatio || 1) : 1;

  // Pinta les pistes (només quan canvia l'edició o la mida)
  useEffect(() => {
    const canvas = cv.current;
    if (!canvas) return;
    canvas.width = Math.round(vista.ample * dpr);
    canvas.height = Math.round(14 * dpr);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, vista.ample, 14);
    const pistes = c.e.pistes;
    const hp = Math.max(1, 12 / Math.max(1, pistes.length));
    pistes.forEach((p, i) => {
      for (const cl of p.clips as Clip[]) {
        ctx.fillStyle = cl.etiquetaColor ?? COLORS[cl.tipus] ?? "#8A8A8A";
        ctx.globalAlpha = p.tipus === "video" && p.principal ? 0.95 : 0.7;
        ctx.fillRect(cl.inici * k, 1 + i * hp, Math.max(1, duradaClip(cl) * k), Math.max(1, hp - 0.5));
      }
    });
    ctx.globalAlpha = 1;
    for (const m of c.e.marcadors) {
      ctx.fillStyle = m.color;
      ctx.fillRect(m.t * k - 0.5, 0, 1.5, 14);
    }
  }, [c.e, k, vista.ample, dpr]);

  const visible0 = vista.x0 / pps;
  const visibleD = vista.w / pps;
  const centra = useCallback(
    (tc: number) => {
      if (!vista.scroll) return;
      vista.scroll.scrollLeft = Math.max(0, (tc - visibleD / 2) * pps);
    },
    [vista.scroll, visibleD, pps],
  );
  const tDe = (clientX: number) => {
    const r = arrel.current!.getBoundingClientRect();
    return Math.max(0, Math.min(D, (clientX - r.left) / k));
  };

  return (
    <div className="sticky top-0 h-full" style={{ left: vista.capcalera, width: vista.ample + 4 }}>
      <div
        ref={arrel}
        role="slider"
        tabIndex={0}
        aria-label="Mini-mapa de la línia de temps"
        aria-valuemin={0}
        aria-valuemax={Math.round(D)}
        aria-valuenow={Math.round(visible0)}
        aria-valuetext={`Vista des de ${visible0.toFixed(1)} s fins a ${(visible0 + visibleD).toFixed(1)} s`}
        className={`relative h-full mx-2 cursor-pointer touch-none ${FOCUS}`}
        onPointerDown={(ev) => {
          (ev.target as Element).setPointerCapture?.(ev.pointerId);
          centra(tDe(ev.clientX));
        }}
        onPointerMove={(ev) => {
          if (ev.buttons & 1) centra(tDe(ev.clientX));
        }}
        onDoubleClick={(ev) => c.rep.seek(tDe(ev.clientX))}
        onKeyDown={(ev) => {
          if (ev.key === "ArrowRight" || ev.key === "ArrowLeft") {
            ev.preventDefault();
            ev.stopPropagation();
            centra(visible0 + visibleD / 2 + (ev.key === "ArrowRight" ? 1 : -1) * visibleD * 0.5);
          } else if (ev.key === "Enter") {
            ev.preventDefault();
            c.rep.seek(visible0 + visibleD / 2);
          }
        }}
      >
        <canvas ref={cv} className="absolute left-0 top-1/2 -translate-y-1/2 h-[14px]" style={{ width: vista.ample }} aria-hidden />
        <span className="absolute top-0 bottom-0 rounded-[2px] border border-accent bg-accent/10 pointer-events-none" style={{ left: visible0 * k, width: Math.max(4, Math.min(vista.ample, visibleD * k)) }} aria-hidden />
        <span className="absolute top-0 bottom-0 w-[1px] bg-studio-text pointer-events-none" style={{ left: t * k }} aria-hidden />
      </div>
    </div>
  );
}
