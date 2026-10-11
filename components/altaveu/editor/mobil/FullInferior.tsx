"use client";

/** Full inferior (bottom sheet) del mòbil: arrossegar la nansa cap avall el tanca. */

import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { BotoIcona } from "../ui";

export function FullInferior({ titol, children, onTanca, alt = "60vh" }: { titol: string; children: React.ReactNode; onTanca: () => void; alt?: string }) {
  const [dy, setDy] = useState(0);
  const ini = useRef<number | null>(null);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onTanca();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onTanca]);
  return (
    <div role="dialog" aria-modal="true" aria-label={titol} className="fixed inset-0 z-[70] flex items-end bg-black/40" onPointerDown={(e) => e.target === e.currentTarget && onTanca()}>
      <div
        className="w-full flex flex-col bg-studio-1 border-t border-studio-line-strong rounded-t-[8px] transition-transform motion-reduce:transition-none"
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
            if (dy > 80) onTanca();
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
    </div>
  );
}
