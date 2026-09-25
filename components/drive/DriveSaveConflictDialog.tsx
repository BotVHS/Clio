"use client";

import { useEffect, useRef } from "react";
import { AlertTriangle, RotateCcw, Copy, Save } from "lucide-react";
import { btn } from "./preview/ui";

export type SaveConflictChoice = "reload" | "copy" | "overwrite" | "cancel";

interface Props {
  /** Qui va desar l'última versió (si se sap) */
  per: { id: string; nom: string } | null;
  /** updatedAt actual del document (ISO) */
  actual: string | null;
  onChoose: (choice: SaveConflictChoice) => void;
}

function formatWhen(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleString("ca-ES", { dateStyle: "short", timeStyle: "short" });
}

/**
 * Conflicte en desar (409): el document ha canviat des que es va obrir l'editor.
 */
export function DriveSaveConflictDialog({ per, actual, onChoose }: Props) {
  const firstRef = useRef<HTMLButtonElement>(null);
  useEffect(() => { firstRef.current?.focus(); }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); onChoose("cancel"); }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onChoose]);

  const when = formatWhen(actual);

  return (
    <div className="fixed inset-0 z-[1100] flex items-end sm:items-center justify-center sm:p-16 bg-black/40 backdrop-blur-[2px]">
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="drive-conflict-title"
        aria-describedby="drive-conflict-desc"
        className="w-full sm:max-w-[480px] bg-surface border border-border rounded-t-[20px] sm:rounded-card shadow-2xl p-20 pb-[max(20px,env(safe-area-inset-bottom))]"
      >
        <div className="flex items-start gap-12">
          <span className="flex items-center justify-center w-[36px] h-[36px] rounded-small bg-amber-50 text-amber-700 shrink-0" aria-hidden>
            <AlertTriangle size={18} />
          </span>
          <div className="min-w-0">
            <h2 id="drive-conflict-title" className="text-[15px] font-semibold text-text-primary">
              El document ha canviat
            </h2>
            <p id="drive-conflict-desc" className="text-[13px] text-text-secondary mt-4 leading-snug">
              {per ? <strong className="font-semibold text-text-primary">{per.nom}</strong> : "Algú altre"} ha desat
              canvis en aquest document{when ? ` (${when})` : ""} després que l&apos;obrissis. Què vols fer amb els teus canvis?
            </p>
          </div>
        </div>
        <div className="flex flex-col gap-8 mt-20">
          <button ref={firstRef} type="button" onClick={() => onChoose("copy")} className={`${btn.primary} justify-center`}>
            <Copy size={14} /> Desar com a còpia
          </button>
          <button type="button" onClick={() => onChoose("overwrite")} className={`${btn.danger} justify-center`}>
            <Save size={14} /> Sobreescriure
          </button>
          <button type="button" onClick={() => onChoose("reload")} className={`${btn.secondary} justify-center`}>
            <RotateCcw size={14} /> Recarregar (perds els teus canvis)
          </button>
          <button type="button" onClick={() => onChoose("cancel")} className={`${btn.ghost} justify-center`}>
            Cancel·lar
          </button>
        </div>
      </div>
    </div>
  );
}
