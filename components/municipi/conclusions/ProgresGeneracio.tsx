"use client";

/**
 * Progrés de la generació de les conclusions en segon pla (fase en paraules,
 * passos, percentatge aproximat i temps transcorregut) o error amb reintent.
 */

import { useEffect, useRef, useState } from "react";
import { AlertCircle, Check, Loader2, RotateCcw } from "lucide-react";
import { ActionButton } from "@/components/municipi/tauler/ui";

const PASSOS = [
  { clau: "dossier", label: "Preparant el material" },
  { clau: "analisi", label: "Comparant amb la IA" },
  { clau: "desa", label: "Validant i desant" },
] as const;

function pasDeFase(fase: string | null): number {
  if (!fase) return 0;
  if (/analitzant|comparant|avaluant|generant/i.test(fase)) return 1;
  if (/corregint|validant|desant/i.test(fase)) return 2;
  return 0;
}

export function ProgresGeneracio({
  enCurs,
  fase,
  error,
  teVersions,
  potReintentar,
  onReintenta,
  reintentant,
}: {
  enCurs: boolean;
  fase: string | null;
  error: string | null;
  teVersions: boolean;
  potReintentar: boolean;
  onReintenta: () => void;
  reintentant: boolean;
}) {
  const inici = useRef<number | null>(null);
  const [ara, setAra] = useState(() => Date.now());
  useEffect(() => {
    if (!enCurs) {
      inici.current = null;
      return;
    }
    if (inici.current == null) inici.current = Date.now();
    const t = window.setInterval(() => setAra(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [enCurs]);

  if (error && !enCurs) {
    return (
      <div role="alert" className="rounded-card border border-red-200 bg-red-50 px-14 py-12 flex flex-col sm:flex-row sm:items-center gap-10">
        <AlertCircle size={16} className="text-red-700 shrink-0" aria-hidden />
        <div className="flex-1 min-w-0">
          <p className="text-[13px] font-semibold text-red-800">No s&apos;han pogut generar les conclusions</p>
          <p className="text-[12px] text-red-800 break-words">{error}</p>
          {teVersions && <p className="text-[11px] text-red-700 mt-2">Es continua mostrant la darrera versió vàlida.</p>}
        </div>
        {potReintentar && (
          <ActionButton variant="secondary" onClick={onReintenta} loading={reintentant}>
            <RotateCcw size={13} aria-hidden /> Torna-ho a provar
          </ActionButton>
        )}
      </div>
    );
  }
  if (!enCurs) return null;

  const pas = pasDeFase(fase);
  const pct = Math.round(((pas + 0.5) / PASSOS.length) * 100);
  const segons = inici.current ? Math.max(0, Math.round((ara - inici.current) / 1000)) : 0;
  const temps = segons < 60 ? `${segons} s` : `${Math.floor(segons / 60)} min ${String(segons % 60).padStart(2, "0")} s`;
  const text = fase ?? PASSOS[pas].label;

  return (
    <section aria-label="Generació de les conclusions" className="rounded-card border border-indigo-200 bg-indigo-50/70 px-14 py-12">
      <div className="flex flex-wrap items-center gap-x-10 gap-y-4">
        <Loader2 size={15} className="text-indigo-700 animate-spin motion-reduce:animate-none shrink-0" aria-hidden />
        <p className="text-[13px] font-semibold text-indigo-900 flex-1 min-w-[200px]" aria-live="polite">
          Generant les conclusions · pas {pas + 1} de {PASSOS.length}: {text}
        </p>
        <span className="text-[12px] text-indigo-800 tabular-nums" title="Temps transcorregut des que has obert la pàgina o has llançat la generació">
          ~{pct} % · {temps}
        </span>
      </div>
      <div
        role="progressbar"
        aria-label="Progrés de la generació de les conclusions"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        aria-valuetext={`Pas ${pas + 1} de ${PASSOS.length}: ${text}`}
        className="mt-10 grid grid-cols-3 gap-4"
      >
        {PASSOS.map((s, i) => (
          <div key={s.clau} className="min-w-0">
            <div className="h-[6px] rounded-full bg-indigo-100 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all motion-reduce:transition-none ${
                  i < pas ? "w-full bg-indigo-600" : i === pas ? "w-1/2 bg-indigo-500 animate-pulse motion-reduce:animate-none" : "w-0"
                }`}
              />
            </div>
            <p className={`mt-4 text-[11px] truncate flex items-center gap-3 ${i <= pas ? "text-indigo-900 font-semibold" : "text-indigo-700/70"}`}>
              {i < pas && <Check size={11} aria-hidden />}
              {s.label}
            </p>
          </div>
        ))}
      </div>
      <p className="mt-8 text-[11px] text-indigo-800">
        Pot trigar uns minuts segons la quantitat de material. Pots continuar treballant o tancar la pàgina: les conclusions es desaran igualment.
      </p>
    </section>
  );
}
