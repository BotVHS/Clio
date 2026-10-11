"use client";

/** Peces d'interfície compartides pels components del paquet P1 (edició per text, multicàmera). */

import { useEffect } from "react";
import { X } from "lucide-react";
import { SEQUENCIA_PRINCIPAL } from "@/lib/altaveu/edicio";
import { useEditor, type EditorCtxValue } from "../EditorContext";
import { BotoIcona } from "../ui";

/** Diàleg modal de l'estudi (mateix aspecte que els de Sortida) */
export function DialegP1({ titol, children, onTanca, ample = "w-[520px]", peu }: { titol: string; children: React.ReactNode; onTanca: () => void; ample?: string; peu?: React.ReactNode }) {
  const { mobil } = useEditor();
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onTanca();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onTanca]);
  return (
    <div role="dialog" aria-modal="true" aria-label={titol} className={`fixed inset-0 z-[80] flex ${mobil ? "items-end" : "items-center justify-center"} bg-black/50`} onPointerDown={(e) => e.target === e.currentTarget && onTanca()}>
      <div className={`${mobil ? "w-full max-h-[85vh] rounded-t-[8px]" : `${ample} max-w-[calc(100vw-32px)] max-h-[85vh] rounded-[6px]`} flex flex-col bg-studio-2 border border-studio-line-strong shadow-[0_6px_20px_rgba(0,0,0,0.45)] text-studio-text`}>
        <div className="h-36 px-12 flex items-center gap-8 border-b border-studio-line shrink-0">
          <h2 className="flex-1 text-[13px] font-semibold">{titol}</h2>
          <BotoIcona icona={X} label="Tanca" onClick={onTanca} />
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto">{children}</div>
        {peu && <div className="h-44 px-12 flex items-center justify-end gap-8 border-t border-studio-line shrink-0">{peu}</div>}
      </div>
    </div>
  );
}

/** Les accions que creen seqüències necessiten l'edició sencera: només des de la principal */
export function aLaPrincipal(c: EditorCtxValue): boolean {
  return c.sequenciaActiva === SEQUENCIA_PRINCIPAL;
}

/** Descarrega un text com a fitxer */
export function descarregaText(nom: string, text: string, mime = "text/plain"): void {
  const url = URL.createObjectURL(new Blob([text], { type: `${mime};charset=utf-8` }));
  const a = document.createElement("a");
  a.href = url;
  a.download = nom;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** Obre el selector de fitxers i en retorna el primer (o null) */
export function triaFitxer(accept: string): Promise<File | null> {
  return new Promise((resolve) => {
    const i = document.createElement("input");
    i.type = "file";
    i.accept = accept;
    i.onchange = () => resolve(i.files?.[0] ?? null);
    i.click();
  });
}

export const CLASSE_CAMP = "h-24 px-6 text-[12px] bg-studio-3 text-studio-text placeholder:text-studio-mute border border-studio-line-strong rounded-[4px]";
