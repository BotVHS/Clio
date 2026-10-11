"use client";

/**
 * B1 · Roda de color (lift / gamma / gain / offset): arrossega el punt per
 * desplaçar el balanç cap a un to (angle) amb una força (radi); la
 * lluminositat (Y) va en un camp numèric a sota. Els desplaçaments R, G, B
 * són les projeccions del vector sobre els eixos de to (0°, 120°, 240°).
 */

import { useRef } from "react";
import { FOCUS } from "../ui";

const EIXOS = [0, (2 * Math.PI) / 3, (4 * Math.PI) / 3];
/** força màxima d'un canal quan el punt és a la vora */
const ESCALA = 0.5;

export function rgbDeVector(x: number, y: number): [number, number, number] {
  return EIXOS.map((a) => +(ESCALA * (x * Math.cos(a) + y * Math.sin(a))).toFixed(4)) as [number, number, number];
}
export function vectorDeRgb(r: number, g: number, b: number): [number, number] {
  const c = [r, g, b];
  const x = (2 / 3) * c.reduce((s, v, i) => s + v * Math.cos(EIXOS[i]), 0) / ESCALA;
  const y = (2 / 3) * c.reduce((s, v, i) => s + v * Math.sin(EIXOS[i]), 0) / ESCALA;
  return [x, y];
}

export function RodaColor({ nom, rgb, onChange, onFinal, disabled }: { nom: string; rgb: [number, number, number]; onChange: (rgb: [number, number, number]) => void; onFinal: () => void; disabled?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const arr = useRef<number | null>(null);
  const [vx, vy] = vectorDeRgb(...rgb);
  const fixa = (ev: { clientX: number; clientY: number }) => {
    const r = ref.current!.getBoundingClientRect();
    let x = ((ev.clientX - r.left) / r.width) * 2 - 1;
    let y = -(((ev.clientY - r.top) / r.height) * 2 - 1);
    const l = Math.hypot(x, y);
    if (l > 1) {
      x /= l;
      y /= l;
    }
    onChange(rgbDeVector(x, y));
  };
  // Vermell a 0° (dreta), verd a 120°, blau a 240° en sentit antihorari (el conic-gradient va en sentit horari)
  const fons = "conic-gradient(from 90deg, #c84040, #c840c8 60deg, #4040c8 120deg, #40c8c8 180deg, #40c840 240deg, #c8c840 300deg, #c84040 360deg)";
  return (
    <div className="flex flex-col items-center gap-4">
      <div
        ref={ref}
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-label={`${nom}: balanç de color`}
        aria-valuenow={Math.round(Math.hypot(vx, vy) * 100)}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuetext={`R ${rgb[0].toFixed(2)}, G ${rgb[1].toFixed(2)}, B ${rgb[2].toFixed(2)}`}
        className={`relative w-[84px] h-[84px] rounded-full touch-none ${disabled ? "opacity-50" : "cursor-crosshair"} ${FOCUS}`}
        style={{ background: fons }}
        onPointerDown={(ev) => {
          if (disabled || ev.button !== 0) return;
          arr.current = ev.pointerId;
          ref.current?.setPointerCapture(ev.pointerId);
          fixa(ev);
        }}
        onPointerMove={(ev) => arr.current === ev.pointerId && fixa(ev)}
        onPointerUp={(ev) => {
          if (arr.current !== ev.pointerId) return;
          arr.current = null;
          onFinal();
        }}
        onDoubleClick={() => {
          if (disabled) return;
          onChange([0, 0, 0]);
          onFinal();
        }}
        onKeyDown={(ev) => {
          if (disabled) return;
          const p = ev.shiftKey ? 0.1 : 0.02;
          const d = ev.key === "ArrowLeft" ? [-p, 0] : ev.key === "ArrowRight" ? [p, 0] : ev.key === "ArrowUp" ? [0, p] : ev.key === "ArrowDown" ? [0, -p] : null;
          if (!d) return;
          ev.preventDefault();
          onChange(rgbDeVector(Math.max(-1, Math.min(1, vx + d[0])), Math.max(-1, Math.min(1, vy + d[1]))));
          onFinal();
        }}
      >
        <div className="absolute inset-[6px] rounded-full bg-studio-1/70" aria-hidden />
        <div className="absolute left-1/2 top-1/2 w-[1px] h-[1px]" aria-hidden>
          <span className="absolute -left-[5px] -top-[5px] w-[10px] h-[10px] rounded-full border border-studio-text bg-studio-0" style={{ transform: `translate(${vx * 36}px, ${-vy * 36}px)` }} />
        </div>
      </div>
      <span className="text-[11px] text-studio-text-2">{nom}</span>
    </div>
  );
}
