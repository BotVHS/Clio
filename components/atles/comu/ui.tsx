"use client";

/**
 * Atles (client) — peces d'interfície compartides: etiqueta de secció, barra de progrés
 * accessible, estats de càrrega/buit/error/parcial, diàleg amb focus atrapat i botó
 * d'icona. Sistema visual de Clio (tailwind.config.ts: 1 unitat = 1 px).
 */

import { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, RefreshCw, X, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { missatgeError } from "./api";

export function Etiqueta({ children, className = "", as: Tag = "p", id }: { children: React.ReactNode; className?: string; as?: "p" | "h2" | "h3" | "span"; id?: string }) {
  return (
    <Tag id={id} className={`text-[11px] font-bold uppercase tracking-[1.5px] text-text-secondary ${className}`}>
      {children}
    </Tag>
  );
}

export function BarraProgres({
  valor,
  max = 100,
  etiqueta,
  textValor,
  color = "bg-brand",
  alcada = "h-[6px]",
  className = "",
}: {
  valor: number;
  max?: number;
  /** Nom accessible: què mesura */
  etiqueta: string;
  textValor?: string;
  color?: string;
  alcada?: string;
  className?: string;
}) {
  const p = max > 0 ? Math.max(0, Math.min(100, (valor / max) * 100)) : 0;
  return (
    <div
      role="progressbar"
      aria-label={etiqueta}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={Math.round(valor)}
      aria-valuetext={textValor}
      className={`w-full ${alcada} rounded-pill bg-border overflow-hidden ${className}`}
    >
      <div className={`h-full rounded-pill ${color} transition-all duration-300 motion-reduce:transition-none`} style={{ width: `${p}%` }} />
    </div>
  );
}

export function BotoIcona({
  icona: Icona,
  etiqueta,
  onClick,
  actiu,
  className = "",
  mida = 16,
  disabled,
}: {
  icona: LucideIcon;
  etiqueta: string;
  onClick?: () => void;
  actiu?: boolean;
  className?: string;
  mida?: number;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={etiqueta}
      title={etiqueta}
      aria-pressed={actiu}
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex items-center justify-center w-36 h-36 rounded-small border transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-40 ${
        actiu ? "bg-brand-light border-brand/40 text-brand" : "bg-surface border-border text-text-secondary hover:text-text-primary hover:bg-background"
      } ${className}`}
    >
      <Icona size={mida} aria-hidden="true" />
    </button>
  );
}

export function EstatError({ error, titol = "No s'han pogut carregar les dades", onReintenta, compacte, children }: { error?: unknown; titol?: string; onReintenta?: () => void; compacte?: boolean; children?: React.ReactNode }) {
  return (
    <div role="alert" className={`rounded-card border border-red-200 bg-red-50 text-red-800 ${compacte ? "px-12 py-10" : "px-16 py-14"}`}>
      <div className="flex items-start gap-10">
        <AlertTriangle size={16} className="mt-2 shrink-0" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-semibold">{titol}</p>
          {error !== undefined && <p className="text-[12px] mt-2">{missatgeError(error)}</p>}
          {children}
          {onReintenta && (
            <button type="button" onClick={onReintenta} className="mt-8 inline-flex items-center gap-6 text-[12px] font-semibold underline underline-offset-2 hover:no-underline min-h-[32px]">
              <RefreshCw size={12} aria-hidden="true" /> Torna-ho a provar
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/** Bàner d'estat parcial (dades d'un bloc no disponibles; la resta funciona). */
export function AvisParcial({ children, onReintenta }: { children: React.ReactNode; onReintenta?: () => void }) {
  return (
    <div role="status" className="flex flex-wrap items-center gap-x-12 gap-y-4 rounded-small border border-amber-200 bg-amber-50 px-12 py-8 text-[12px] text-amber-800">
      <AlertTriangle size={14} className="shrink-0" aria-hidden="true" />
      <span className="flex-1 min-w-[200px]">{children}</span>
      {onReintenta && (
        <button type="button" onClick={onReintenta} className="inline-flex items-center gap-4 font-semibold underline underline-offset-2 hover:no-underline min-h-[32px]">
          <RefreshCw size={12} aria-hidden="true" /> Torna-ho a provar
        </button>
      )}
    </div>
  );
}

export function EstatBuit({ icona: Icona, titol, text, accio }: { icona?: LucideIcon; titol: string; text?: string; accio?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center text-center px-16 py-28 gap-8">
      {Icona && (
        <span className="w-40 h-40 rounded-pill bg-background border border-border flex items-center justify-center text-text-tertiary">
          <Icona size={18} aria-hidden="true" />
        </span>
      )}
      <p className="text-[14px] font-semibold text-text-primary">{titol}</p>
      {text && <p className="text-[13px] text-text-secondary max-w-[360px]">{text}</p>}
      {accio && <div className="mt-4">{accio}</div>}
    </div>
  );
}

/**
 * Diàleg modal amb focus atrapat, Esc per tancar i retorn del focus a l'element que
 * l'ha obert. A mòbil s'obre com a full inferior.
 */
export function Dialeg({
  obert,
  onTanca,
  titol,
  descripcio,
  children,
  peu,
  amplada = "max-w-[460px]",
}: {
  obert: boolean;
  onTanca: () => void;
  titol: string;
  descripcio?: string;
  children: React.ReactNode;
  peu?: React.ReactNode;
  amplada?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();
  useEffect(() => {
    if (!obert) return;
    const anterior = document.activeElement as HTMLElement | null;
    const el = ref.current;
    const focusables = () =>
      Array.from(el?.querySelectorAll<HTMLElement>('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])') ?? []);
    (focusables()[1] ?? focusables()[0])?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onTanca();
      } else if (e.key === "Tab") {
        const f = focusables();
        if (!f.length) return;
        const primer = f[0];
        const darrer = f[f.length - 1];
        if (e.shiftKey && document.activeElement === primer) {
          e.preventDefault();
          darrer.focus();
        } else if (!e.shiftKey && document.activeElement === darrer) {
          e.preventDefault();
          primer.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      anterior?.focus?.();
    };
  }, [obert, onTanca]);

  if (!obert || typeof document === "undefined") return null;
  return createPortal(
    <div className="fixed inset-0 z-[200] flex items-end sm:items-center justify-center">
      <div className="absolute inset-0 bg-text-primary/40" onClick={onTanca} aria-hidden="true" />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-t`}
        aria-describedby={descripcio ? `${id}-d` : undefined}
        className={`relative w-full ${amplada} bg-surface rounded-t-card sm:rounded-card shadow-card-hover max-h-[90dvh] flex flex-col`}
      >
        <div className="flex items-start gap-12 px-20 pt-16 pb-12 border-b border-border">
          <div className="flex-1 min-w-0">
            <h2 id={`${id}-t`} className="text-[16px] font-bold text-text-primary">
              {titol}
            </h2>
            {descripcio && (
              <p id={`${id}-d`} className="text-[12px] text-text-secondary mt-2">
                {descripcio}
              </p>
            )}
          </div>
          <button type="button" onClick={onTanca} aria-label="Tanca" className="w-32 h-32 -mr-6 rounded-small flex items-center justify-center text-text-tertiary hover:text-text-primary hover:bg-background">
            <X size={16} aria-hidden="true" />
          </button>
        </div>
        <div className="px-20 py-16 overflow-y-auto">{children}</div>
        {peu && <div className="px-20 py-12 border-t border-border flex flex-wrap justify-end gap-8">{peu}</div>}
      </div>
    </div>,
    document.body
  );
}

export { Button };

/** Text només per a lectors de pantalla. */
export function NomesLector({ children, id }: { children: React.ReactNode; id?: string }) {
  return (
    <span id={id} className="sr-only">
      {children}
    </span>
  );
}
