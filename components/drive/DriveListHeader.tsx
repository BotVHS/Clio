"use client";

import { ArrowDown, ArrowUp } from "lucide-react";

interface DriveListHeaderProps {
  sortBy: string;
  sortDir: "asc" | "desc";
  onSortChange: (by: string, dir: "asc" | "desc") => void;
  /** Mostra la columna "Propietari" (vista "Compartit amb mi") */
  showOwner?: boolean;
}

/**
 * Plantilla de columnes compartida entre la capçalera i les files (DriveListItem):
 * casella · nom · [propietari] · modificat · mida · accions.
 * En mòbil només hi ha casella · nom · accions (la mida i la data van sota el nom).
 * Les classes són literals perquè Tailwind les detecti.
 */
export function listGridCols(showOwner = false): string {
  return showOwner
    ? "grid-cols-[auto_minmax(0,1fr)_40px] sm:grid-cols-[24px_minmax(0,1fr)_120px_84px_40px] md:grid-cols-[24px_minmax(0,1fr)_150px_120px_84px_40px] lg:grid-cols-[24px_minmax(0,1fr)_170px_128px_88px_108px]"
    : "grid-cols-[auto_minmax(0,1fr)_40px] sm:grid-cols-[24px_minmax(0,1fr)_120px_84px_40px] lg:grid-cols-[24px_minmax(0,1fr)_140px_96px_108px]";
}

// Direcció per defecte en triar una columna nova (com al selector de la barra d'eines)
const DEFAULT_DIR: Record<string, "asc" | "desc"> = { name: "asc", date: "desc", size: "desc" };

/**
 * Capçalera enganxosa de columnes ordenables de la vista de llista (Nom / Modificat / Mida).
 */
export function DriveListHeader({ sortBy, sortDir, onSortChange, showOwner = false }: DriveListHeaderProps) {
  function handleClick(by: string) {
    if (sortBy === by) onSortChange(by, sortDir === "asc" ? "desc" : "asc");
    else onSortChange(by, DEFAULT_DIR[by] ?? "asc");
  }

  function renderColumn(by: string, label: string, className: string) {
    const active = sortBy === by;
    const Arrow = sortDir === "asc" ? ArrowUp : ArrowDown;
    return (
      <div className={className}>
        <button
          type="button"
          onClick={() => handleClick(by)}
          aria-pressed={active}
          aria-label={`Ordenar per ${label.toLowerCase()}${active ? (sortDir === "asc" ? " (ascendent)" : " (descendent)") : ""}`}
          title={`Ordenar per ${label.toLowerCase()}`}
          className={`group/col inline-flex items-center gap-4 h-[28px] -mx-6 px-6 rounded-[6px] text-[12px] font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 ${
            active ? "text-text-primary" : "text-text-secondary hover:text-text-primary hover:bg-background"
          }`}
        >
          <span className="truncate">{label}</span>
          <Arrow
            size={12}
            aria-hidden
            className={`shrink-0 transition-opacity ${active ? "opacity-100 text-brand" : "opacity-0 group-hover/col:opacity-50"}`}
          />
        </button>
      </div>
    );
  }

  return (
    <div
      className={`sticky top-0 z-10 grid ${listGridCols(showOwner)} items-center gap-x-12 px-12 h-[40px] bg-surface/95 backdrop-blur border-b border-border`}
      onClick={(e) => e.stopPropagation()}
    >
      {/* Espai de la casella */}
      <span aria-hidden />
      {renderColumn("name", "Nom", "min-w-0 flex pl-[44px]")}
      {showOwner && (
        <div className="hidden md:block text-[12px] font-medium text-text-secondary">Propietari</div>
      )}
      {renderColumn("date", "Modificat", "hidden sm:flex")}
      {renderColumn("size", "Mida", "hidden sm:flex justify-end")}
      <span aria-hidden />
    </div>
  );
}
