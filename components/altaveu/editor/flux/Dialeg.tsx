"use client";

/** Diàleg modal dels diàlegs de P6 (mateix aspecte que els base de Sortida.tsx) amb focus inicial i Esc. */

import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import { useEditor } from "../EditorContext";
import { BotoIcona } from "../ui";

export function Dialeg({ titol, children, onTanca, ample = "w-[520px]", peu }: { titol: string; children: React.ReactNode; onTanca: () => void; ample?: string; peu?: React.ReactNode }) {
  const { mobil } = useEditor();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onTanca();
      }
    };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onTanca]);
  useEffect(() => {
    const anterior = document.activeElement as HTMLElement | null;
    const primer = ref.current?.querySelector<HTMLElement>("[data-focus-inicial], input, button, [tabindex='0']");
    primer?.focus();
    return () => anterior?.focus?.();
  }, []);
  return (
    <div role="dialog" aria-modal="true" aria-label={titol} className={`fixed inset-0 z-[80] flex ${mobil ? "items-end" : "items-center justify-center"} bg-black/50`} onPointerDown={(e) => e.target === e.currentTarget && onTanca()}>
      <div ref={ref} className={`${mobil ? "w-full max-h-[85vh] rounded-t-[8px]" : `${ample} max-w-[calc(100vw-32px)] max-h-[85vh] rounded-[6px]`} flex flex-col bg-studio-2 border border-studio-line-strong shadow-[0_6px_20px_rgba(0,0,0,0.45)]`}>
        <div className="h-36 px-12 flex items-center gap-8 border-b border-studio-line shrink-0">
          <h2 className="flex-1 text-[13px] font-semibold text-studio-text">{titol}</h2>
          <BotoIcona icona={X} label="Tanca" onClick={onTanca} />
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto">{children}</div>
        {peu && <div className="px-12 py-8 border-t border-studio-line flex items-center justify-end gap-8 shrink-0">{peu}</div>}
      </div>
    </div>
  );
}
