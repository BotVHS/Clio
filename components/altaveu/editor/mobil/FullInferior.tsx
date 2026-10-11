"use client";

/**
 * Full inferior (bottom sheet) del mòbil. Ja no és una capa a sobre de tot:
 * ocupa el lloc de la línia de temps i de la barra d'eines, així el VISOR
 * continua visible (i s'encongeix) mentre s'ajusta un clip. Arrossegar la
 * nansa cap avall (o Escape) el tanca.
 */

import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { BotoIcona } from "../ui";

export function FullInferior({ titol, children, onTanca, alt = "46dvh" }: { titol: string; children: React.ReactNode; onTanca: () => void; alt?: string }) {
  const [dy, setDy] = useState(0);
  const ini = useRef<number | null>(null);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onTanca();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onTanca]);
  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-label={titol}
      data-testid="full-inferior"
      className="w-full shrink-0 flex flex-col bg-studio-1 border-t border-studio-line-strong rounded-t-[8px] transition-transform motion-reduce:transition-none"
      style={{ maxHeight: alt, height: alt, transform: `translateY(${dy}px)` }}
    >
      <div
        className="pt-6 pb-2 flex justify-center touch-none cursor-grab"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          ini.current = e.clientY;
        }}
        onPointerMove={(e) => ini.current != null && setDy(Math.max(0, e.clientY - ini.current))}
        onPointerUp={() => {
          ini.current = null;
          if (dy > 60) onTanca();
          setDy(0);
        }}
        onPointerCancel={() => {
          ini.current = null;
          setDy(0);
        }}
        aria-hidden
      >
        <span className="w-32 h-4 rounded-full bg-studio-4" />
      </div>
      <div className="h-40 pl-12 pr-4 flex items-center border-b border-studio-line shrink-0">
        <h2 className="flex-1 text-[14px] font-semibold text-studio-text truncate">{titol}</h2>
        <BotoIcona icona={X} label="Tanca" mida={40} onClick={onTanca} />
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">{children}</div>
    </div>
  );
}
