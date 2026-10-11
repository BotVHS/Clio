"use client";

import { PenLine } from "lucide-react";
import type { EstatVisual } from "./estats";
import { ESTAT_META } from "./estats";

const BASE = "inline-flex items-center gap-4 text-[11px] font-semibold px-8 py-[2px] rounded-pill border whitespace-nowrap transition-colors duration-300 motion-reduce:transition-none";

/** Badge d'estat d'un clip (variant clara per a la cua; fosca per a l'estudi). */
export function ClipEstatBadge({ estat, fosc = false, className = "" }: { estat: EstatVisual; fosc?: boolean; className?: string }) {
  const m = ESTAT_META[estat];
  const Icon = m.icon;
  return (
    <span className={`${BASE} ${fosc ? m.clsFosc : m.cls} ${className}`}>
      <Icon size={11} className={m.spin ? "animate-spin motion-reduce:animate-none" : ""} aria-hidden />
      {m.label}
    </span>
  );
}

/** Marcador «Canvis sense exportar» (exportació desactualitzada). */
export function CanvisSenseExportar({ fosc = false, className = "" }: { fosc?: boolean; className?: string }) {
  return (
    <span
      className={`${BASE} ${fosc ? "bg-amber-500/10 text-amber-200 border-amber-400/30" : "bg-amber-50 text-amber-800 border-amber-200"} ${className}`}
      title="S'ha editat després de l'última exportació"
    >
      <PenLine size={11} aria-hidden />
      Canvis sense exportar
    </span>
  );
}
