"use client";

import { ShieldAlert, ShieldCheck, Globe } from "lucide-react";
import { CLASSIFICACIO_DESCRIPCIONS, CLASSIFICACIO_LABELS, isClassificacio } from "@/lib/drive-classificacio";

const STYLES = {
  PUBLIC: "text-emerald-800 bg-emerald-50 border-emerald-100",
  CONFIDENCIAL: "text-orange-800 bg-orange-50 border-orange-200",
  SECRET: "text-red-800 bg-red-50 border-red-200",
} as const;

/**
 * Insígnia de l'etiqueta de confidencialitat EXPLÍCITA d'un node (INTERN, el
 * valor per defecte, i les heretades no es mostren a les llistes).
 * `compact`: només la icona (targetes); si no, icona + text a partir de sm.
 */
export function DriveClassificacioBadge({ value, compact = false }: { value?: string | null; compact?: boolean }) {
  if (!isClassificacio(value) || value === "INTERN") return null;
  const Icon = value === "PUBLIC" ? Globe : value === "SECRET" ? ShieldAlert : ShieldCheck;
  const label = CLASSIFICACIO_LABELS[value];
  const title = `${label}: ${CLASSIFICACIO_DESCRIPCIONS[value]}`;
  if (compact) {
    return (
      <span className={`flex items-center justify-center w-[22px] h-[22px] rounded-full border shadow-sm ${STYLES[value]}`} title={title}>
        <Icon size={11} aria-label={label} />
      </span>
    );
  }
  return (
    <span className={`shrink-0 inline-flex items-center gap-3 text-[10px] font-medium border px-6 h-[18px] rounded-pill ${STYLES[value]}`} title={title}>
      <Icon size={10} aria-hidden /> <span className="hidden sm:inline">{label}</span>
    </span>
  );
}
