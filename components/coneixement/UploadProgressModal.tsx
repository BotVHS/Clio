"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { X, CheckCircle2, XCircle, Loader2 } from "lucide-react";
import { processProgress, type EstatDoc, type PasDoc } from "./shared";

interface TrackedDoc {
  id: string;
  fitxerNom: string;
}

interface StatusDoc {
  id: string;
  processatEstat: EstatDoc;
  processatPas: PasDoc;
  processatError: string | null;
}

interface UploadProgressModalProps {
  docs: TrackedDoc[];
  onClose: () => void;
}

/**
 * Modal centrat que mostra el progrés de processament (extracció de text,
 * OCR, interpretació del tipus, embeddings) dels documents que s'acaben de
 * pujar a la Base de Coneixement. Fa polling curt mentre estigui obert;
 * el processament continua en background encara que es tanqui.
 */
export function UploadProgressModal({ docs, onClose }: UploadProgressModalProps) {
  const [statuses, setStatuses] = useState<Record<string, StatusDoc>>({});
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const poll = useCallback(async () => {
    if (!docs.length) return;
    try {
      const ids = docs.map((d) => d.id).join(",");
      const res = await fetch(`/api/coneixement?ids=${encodeURIComponent(ids)}`);
      if (!res.ok) return;
      const data: StatusDoc[] = await res.json();
      setStatuses((prev) => {
        const next = { ...prev };
        for (const d of data) next[d.id] = d;
        return next;
      });
    } catch {
      // Error transitori de xarxa: es reintenta al pròxim interval
    }
  }, [docs]);

  useEffect(() => {
    poll();
    pollRef.current = setInterval(poll, 1500);
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, [poll]);

  const allDone = docs.length > 0 && docs.every((d) => {
    const estat = statuses[d.id]?.processatEstat;
    return estat === "PROCESSAT" || estat === "ERROR";
  });

  useEffect(() => {
    if (!allDone) return;
    closeTimerRef.current = setTimeout(onClose, 1600);
    return () => {
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    };
  }, [allDone, onClose]);

  const overallPercent = docs.length
    ? Math.round(
        docs.reduce((sum, d) => {
          const s = statuses[d.id];
          return sum + processProgress(s?.processatEstat ?? "NO_PROCESSAT", s?.processatPas ?? null).percent;
        }, 0) / docs.length
      )
    : 0;

  return (
    <div
      className="fixed inset-0 z-[300] flex items-center justify-center bg-black/40 p-16"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="bg-surface border border-border rounded-card shadow-card-hover w-full max-w-md overflow-hidden">
        <div className="px-20 py-16 border-b border-border flex items-center justify-between gap-12">
          <h2 className="text-[14px] font-medium text-text-primary">
            {allDone
              ? "Processament completat"
              : `Processant ${docs.length} document${docs.length > 1 ? "s" : ""}...`}
          </h2>
          <button
            onClick={onClose}
            className="text-text-tertiary hover:text-text-primary transition-colors p-4 rounded-small hover:bg-background shrink-0"
          >
            <X size={15} />
          </button>
        </div>

        <div className="px-20 pt-16">
          <div className="h-[6px] bg-background rounded-full overflow-hidden">
            <div
              className="h-full bg-brand transition-all duration-300 ease-out"
              style={{ width: `${overallPercent}%` }}
            />
          </div>
          <p className="text-[11px] text-text-tertiary mt-6 text-right">{overallPercent}%</p>
        </div>

        <div className="max-h-[280px] overflow-y-auto px-20 pb-16 space-y-8">
          {docs.map((d) => {
            const s = statuses[d.id];
            const estat = s?.processatEstat ?? "NO_PROCESSAT";
            const { percent, label } = processProgress(estat, s?.processatPas ?? null);
            return (
              <div key={d.id} className="flex items-center gap-10">
                {estat === "PROCESSAT" ? (
                  <CheckCircle2 size={15} className="text-green-600 shrink-0" />
                ) : estat === "ERROR" ? (
                  <XCircle size={15} className="text-red-500 shrink-0" />
                ) : (
                  <Loader2 size={15} className="text-brand animate-spin shrink-0" />
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-[12px] text-text-primary truncate">{d.fitxerNom}</p>
                  <p className="text-[11px] text-text-tertiary truncate" title={estat === "ERROR" ? s?.processatError ?? undefined : undefined}>
                    {estat === "ERROR" && s?.processatError ? s.processatError : label}
                  </p>
                </div>
                <span className="text-[11px] text-text-tertiary shrink-0 tabular-nums">{percent}%</span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
