"use client";

/**
 * Contenidors del panell de selecció:
 *  - Escriptori (≥1024 px): columna lateral de 380 px amb scroll intern.
 *  - Mòbil: full inferior amb tres alçades (resum 96 px · mitjà 50 % · ple), nansa
 *    arrossegable i botons; en mode ple és un diàleg modal (Esc el tanca).
 */

import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronUp, X } from "lucide-react";

export function PanellLateral({ titol, children, onTanca }: { titol: string; children: React.ReactNode; onTanca?: () => void }) {
  return (
    <aside aria-label={titol} className="hidden lg:flex flex-col w-[380px] shrink-0 border-l border-border bg-surface min-h-0">
      {onTanca && (
        <div className="flex justify-end px-8 pt-8 -mb-36 relative z-10">
          <button type="button" onClick={onTanca} aria-label="Tanca el panell" className="w-32 h-32 rounded-small flex items-center justify-center text-text-tertiary hover:text-text-primary hover:bg-background">
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      )}
      <div className="flex-1 min-h-0 overflow-y-auto">{children}</div>
    </aside>
  );
}

export type AlcadaFull = "peek" | "mitja" | "ple";

const ALCADES: Record<AlcadaFull, string> = {
  peek: "96px",
  mitja: "50dvh",
  ple: "calc(100dvh - 56px - 48px - 8px)",
};

export function FullInferior({
  titol,
  resum,
  children,
  alcada,
  onAlcada,
  onTanca,
}: {
  titol: string;
  /** Contingut de la franja visible en mode «peek» */
  resum: React.ReactNode;
  children: React.ReactNode;
  alcada: AlcadaFull;
  onAlcada: (a: AlcadaFull) => void;
  onTanca?: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const arrossega = useRef<{ y: number; h: number } | null>(null);
  const [dh, setDh] = useState<number | null>(null);

  useEffect(() => {
    if (alcada !== "ple") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onAlcada("mitja");
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [alcada, onAlcada]);

  const onDown = (e: React.PointerEvent) => {
    arrossega.current = { y: e.clientY, h: ref.current?.getBoundingClientRect().height ?? 0 };
    (e.target as Element).setPointerCapture?.(e.pointerId);
  };
  const onMove = (e: React.PointerEvent) => {
    if (!arrossega.current) return;
    setDh(Math.max(72, arrossega.current.h + (arrossega.current.y - e.clientY)));
  };
  const onUp = (e: React.PointerEvent) => {
    const a = arrossega.current;
    arrossega.current = null;
    if (!a) return;
    const delta = a.y - e.clientY;
    setDh(null);
    if (Math.abs(delta) < 6) {
      onAlcada(alcada === "peek" ? "mitja" : alcada === "mitja" ? "ple" : "mitja");
      return;
    }
    const h = a.h + delta;
    const vh = window.innerHeight;
    if (h < 150) onAlcada("peek");
    else if (h < vh * 0.72) onAlcada("mitja");
    else onAlcada("ple");
  };

  return (
    <div
      ref={ref}
      role={alcada === "ple" ? "dialog" : "region"}
      aria-modal={alcada === "ple" ? true : undefined}
      aria-label={titol}
      className={`lg:hidden fixed left-0 right-0 bottom-[56px] z-40 flex flex-col bg-surface rounded-t-card border-t border-border shadow-[0_-4px_16px_rgba(13,27,42,0.12)] ${dh === null ? "transition-[height] duration-200 motion-reduce:transition-none" : ""}`}
      style={{ height: dh !== null ? `${dh}px` : ALCADES[alcada] }}
    >
      <div className="flex items-center gap-4 px-8 pt-4">
        <div
          role="button"
          tabIndex={0}
          aria-label={alcada === "ple" ? "Redueix el panell" : "Amplia el panell"}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              onAlcada(alcada === "ple" ? "mitja" : alcada === "mitja" ? "ple" : "mitja");
            }
          }}
          className="flex-1 flex justify-center py-6 touch-none cursor-grab"
        >
          <span className="w-40 h-[4px] rounded-pill bg-border" aria-hidden="true" />
        </div>
        <button type="button" aria-label={alcada === "ple" ? "Redueix" : "Amplia"} onClick={() => onAlcada(alcada === "ple" ? "mitja" : "ple")} className="w-32 h-32 rounded-small flex items-center justify-center text-text-tertiary">
          {alcada === "ple" ? <ChevronDown size={16} aria-hidden="true" /> : <ChevronUp size={16} aria-hidden="true" />}
        </button>
        {onTanca && (
          <button type="button" aria-label="Tanca" onClick={onTanca} className="w-32 h-32 rounded-small flex items-center justify-center text-text-tertiary">
            <X size={16} aria-hidden="true" />
          </button>
        )}
      </div>
      {alcada === "peek" ? <div className="px-16 pb-8 min-h-0 overflow-hidden">{resum}</div> : <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">{children}</div>}
    </div>
  );
}
