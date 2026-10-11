"use client";

/**
 * B1 · Editor de corbes amb punts (SVG). Arrossega un punt per moure'l, clic
 * a la corba o al fons per afegir-ne un, doble clic (o Supr amb el punt
 * enfocat) per treure'l; ↑ ↓ ← → mouen el punt enfocat (Maj ×10). La corba
 * dibuixada és la mateixa spline natural que el render (`curves` d'ffmpeg).
 */

import { useRef, useState } from "react";
import { MAX_PUNTS_CORBA, avaluaCorba, trams, type PuntCorba } from "@/lib/altaveu/color/corbes";
import { FOCUS } from "../ui";

const M = 256;

export function EditorCorbes({ punts, color, onChange, onFinal, disabled, label }: { punts: PuntCorba[]; color: string; onChange: (p: PuntCorba[]) => void; onFinal: () => void; disabled?: boolean; label: string }) {
  const svg = useRef<SVGSVGElement>(null);
  const [actiu, setActiu] = useState<number | null>(null);
  const arr = useRef<{ i: number; id: number } | null>(null);
  const ts = trams(punts);
  let d = "";
  for (let k = 0; k <= 128; k++) {
    const x = k / 128;
    d += `${k ? "L" : "M"}${(x * M).toFixed(1)},${((1 - avaluaCorba(punts, x, ts)) * M).toFixed(1)}`;
  }
  const aPunt = (ev: { clientX: number; clientY: number }): PuntCorba => {
    const r = svg.current!.getBoundingClientRect();
    return [Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)), Math.min(1, Math.max(0, 1 - (ev.clientY - r.top) / r.height))];
  };
  const mou = (i: number, p: PuntCorba) => {
    const out = punts.map((q) => [...q] as PuntCorba);
    // Un punt no pot passar els seus veïns (x estrictament creixent)
    const xmin = i > 0 ? out[i - 1][0] + 1 / 255 : 0;
    const xmax = i < out.length - 1 ? out[i + 1][0] - 1 / 255 : 1;
    out[i] = [Math.min(xmax, Math.max(xmin, p[0])), p[1]];
    onChange(out);
  };
  const treu = (i: number) => {
    if (punts.length <= 2) return;
    onChange(punts.filter((_, j) => j !== i));
    onFinal();
    setActiu(null);
  };
  return (
    <div className="relative w-full aspect-square bg-studio-0 border border-studio-line rounded-[4px] select-none touch-none">
      <svg
        ref={svg}
        viewBox={`0 0 ${M} ${M}`}
        className="absolute inset-0 w-full h-full"
        role="group"
        aria-label={label}
        onPointerDown={(ev) => {
          if (disabled || ev.button !== 0 || (ev.target as Element).getAttribute("data-punt")) return;
          if (punts.length >= MAX_PUNTS_CORBA) return;
          const p = aPunt(ev);
          const i = punts.findIndex((q) => q[0] > p[0]);
          const idx = i < 0 ? punts.length : i;
          const nous = [...punts.slice(0, idx), p, ...punts.slice(idx)];
          onChange(nous);
          setActiu(idx);
          arr.current = { i: idx, id: ev.pointerId };
          svg.current?.setPointerCapture(ev.pointerId);
        }}
        onPointerMove={(ev) => {
          if (!arr.current || arr.current.id !== ev.pointerId) return;
          mou(arr.current.i, aPunt(ev));
        }}
        onPointerUp={(ev) => {
          if (!arr.current || arr.current.id !== ev.pointerId) return;
          arr.current = null;
          onFinal();
        }}
      >
        {[0.25, 0.5, 0.75].map((g) => (
          <g key={g} className="stroke-studio-line" strokeWidth={1}>
            <line x1={g * M} y1={0} x2={g * M} y2={M} />
            <line x1={0} y1={g * M} x2={M} y2={g * M} />
          </g>
        ))}
        <line x1={0} y1={M} x2={M} y2={0} className="stroke-studio-line-strong" strokeWidth={1} strokeDasharray="3 3" />
        <path d={d} fill="none" stroke={color} strokeWidth={1.75} />
        {punts.map(([x, y], i) => (
          <circle
            key={i}
            data-punt="1"
            cx={x * M}
            cy={(1 - y) * M}
            r={actiu === i ? 6 : 5}
            tabIndex={disabled ? -1 : 0}
            role="slider"
            aria-label={`Punt ${i + 1}: entrada ${Math.round(x * 255)}, sortida ${Math.round(y * 255)}`}
            aria-valuenow={Math.round(y * 255)}
            aria-valuemin={0}
            aria-valuemax={255}
            className={`cursor-grab ${FOCUS}`}
            fill={actiu === i ? color : "#141414"}
            stroke={color}
            strokeWidth={1.5}
            onFocus={() => setActiu(i)}
            onPointerDown={(ev) => {
              if (disabled || ev.button !== 0) return;
              ev.stopPropagation();
              setActiu(i);
              arr.current = { i, id: ev.pointerId };
              svg.current?.setPointerCapture(ev.pointerId);
            }}
            onDoubleClick={() => !disabled && treu(i)}
            onKeyDown={(ev) => {
              if (disabled) return;
              const pas = (ev.shiftKey ? 10 : 1) / 255;
              const dx = ev.key === "ArrowLeft" ? -pas : ev.key === "ArrowRight" ? pas : 0;
              const dy = ev.key === "ArrowDown" ? -pas : ev.key === "ArrowUp" ? pas : 0;
              if (dx || dy) {
                ev.preventDefault();
                mou(i, [x + dx, Math.min(1, Math.max(0, y + dy))]);
                onFinal();
              } else if (ev.key === "Delete" || ev.key === "Backspace") {
                ev.preventDefault();
                treu(i);
              }
            }}
          />
        ))}
      </svg>
    </div>
  );
}
