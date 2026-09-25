"use client";

import { ArrowDown, ArrowUp } from "lucide-react";

interface DriveListHeaderProps {
  sortBy: string;
  sortDir: "asc" | "desc";
  onSortChange: (by: string, dir: "asc" | "desc") => void;
}

// Direcció per defecte en triar una columna nova (com al selector de la barra d'eines)
const DEFAULT_DIR: Record<string, "asc" | "desc"> = { name: "asc", date: "desc", size: "desc" };

/**
 * Capçalera de columnes ordenables de la vista de llista (Nom / Mida / Modificat).
 * Les amplades coincideixen amb les de DriveListItem perquè les columnes quedin alineades.
 */
export function DriveListHeader({ sortBy, sortDir, onSortChange }: DriveListHeaderProps) {
  function handleClick(by: string) {
    if (sortBy === by) onSortChange(by, sortDir === "asc" ? "desc" : "asc");
    else onSortChange(by, DEFAULT_DIR[by] ?? "asc");
  }

  function renderColumn(by: string, label: string, className: string) {
    const active = sortBy === by;
    const Arrow = sortDir === "asc" ? ArrowUp : ArrowDown;
    return (
      <button
        type="button"
        key={by}
        onClick={() => handleClick(by)}
        aria-pressed={active}
        aria-label={`Ordenar per ${label.toLowerCase()}${active ? (sortDir === "asc" ? " (ascendent)" : " (descendent)") : ""}`}
        title={`Ordenar per ${label.toLowerCase()}`}
        className={`flex items-center gap-4 text-[11px] font-medium transition-colors ${active ? "text-text-primary" : "text-text-tertiary hover:text-text-secondary"} ${className}`}
      >
        <span className="truncate">{label}</span>
        {active && <Arrow size={11} className="shrink-0" aria-hidden />}
      </button>
    );
  }

  return (
    <div className="flex items-center gap-12 px-12 py-6 mb-4 border-b border-border" onClick={(e) => e.stopPropagation()}>
      {/* Espai de la casella + icona */}
      <span className="w-[16px] shrink-0" aria-hidden />
      <span className="w-[16px] shrink-0" aria-hidden />
      {renderColumn("name", "Nom", "flex-1 min-w-0 justify-start")}
      <div className="flex items-center gap-8 shrink-0">
        {renderColumn("size", "Mida", "w-[64px] sm:w-[80px] justify-end")}
        {renderColumn("date", "Modificat", "hidden sm:flex w-[100px] justify-end")}
      </div>
    </div>
  );
}
