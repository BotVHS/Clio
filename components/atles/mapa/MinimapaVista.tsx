"use client";

/**
 * Minimapa de situació (cantonada del mapa): silueta de Catalunya amb el rectangle del
 * viewport, que s'actualitza directament al DOM a cada frame. Clic = centra-hi el mapa.
 */

import { forwardRef, memo, useImperativeHandle, useRef } from "react";
import type { Transformacio } from "@/lib/atles-geo";
import type { GeoCatalunya } from "../comu/geometria";

export interface MinimapaHandle {
  actualitza: (t: Transformacio, w: number, h: number) => void;
}

const AMPLADA = 132;

export const MinimapaVista = memo(
  forwardRef<MinimapaHandle, { geo: GeoCatalunya; onCentra: (mx: number, my: number) => void }>(function MinimapaVista({ geo, onCentra }, ref) {
    const rect = useRef<SVGRectElement>(null);
    const svg = useRef<SVGSVGElement>(null);
    const [vx, vy, vw, vh] = geo.viewBox;
    useImperativeHandle(ref, () => ({
      actualitza: (t, w, h) => {
        const r = rect.current;
        if (!r) return;
        const x0 = Math.max(vx, -t.x / t.k);
        const y0 = Math.max(vy, -t.y / t.k);
        const x1 = Math.min(vx + vw, (w - t.x) / t.k);
        const y1 = Math.min(vy + vh, (h - t.y) / t.k);
        r.setAttribute("x", String(x0));
        r.setAttribute("y", String(y0));
        r.setAttribute("width", String(Math.max(0, x1 - x0)));
        r.setAttribute("height", String(Math.max(0, y1 - y0)));
      },
    }));
    return (
      <svg
        ref={svg}
        viewBox={`${vx} ${vy} ${vw} ${vh}`}
        width={AMPLADA}
        height={(AMPLADA * vh) / vw}
        className="block rounded-small bg-surface/95 border border-border shadow-card cursor-pointer"
        role="img"
        aria-label="Minimapa de situació. Fes-hi clic per centrar el mapa."
        onClick={(e) => {
          const r = svg.current!.getBoundingClientRect();
          onCentra(vx + ((e.clientX - r.left) / r.width) * vw, vy + ((e.clientY - r.top) / r.height) * vh);
        }}
      >
        <path d={geo.malles.contorn} fill="#E8EDF3" stroke="#6B7A8D" strokeWidth={1} vectorEffect="non-scaling-stroke" />
        <path d={geo.malles.vegueries} fill="none" stroke="#9AAABB" strokeWidth={0.6} vectorEffect="non-scaling-stroke" />
        <rect ref={rect} fill="#0f4c81" fillOpacity={0.12} stroke="#0f4c81" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
      </svg>
    );
  })
);
