"use client";

import { ChevronRight, Home } from "lucide-react";

export interface BreadcrumbItem {
  id: string | null;
  nom: string;
}

interface DriveBreadcrumbProps {
  items: BreadcrumbItem[];
  onNavigate: (id: string | null) => void;
  /** Etiqueta de l'arrel (p.ex. "Els meus arxius" o "Espai Comú") */
  rootLabel?: string;
}

export function DriveBreadcrumb({ items, onNavigate, rootLabel = "Arrel" }: DriveBreadcrumbProps) {
  return (
    <nav aria-label="Ruta de carpetes" className="flex items-center gap-4 flex-wrap min-w-0">
      <button
        type="button"
        onClick={() => onNavigate(null)}
        aria-label={rootLabel}
        title={rootLabel}
        className="flex items-center gap-4 text-[13px] text-text-tertiary hover:text-text-primary transition-colors"
      >
        <Home size={14} />
        {items.length === 0 && <span className="text-[13px] font-medium text-text-primary">{rootLabel}</span>}
      </button>
      {items.map((item, i) => (
        <span key={`${item.id ?? "root"}-${i}`} className="flex items-center gap-4 min-w-0">
          <ChevronRight size={12} className="text-text-tertiary shrink-0" />
          {i === items.length - 1 ? (
            <span aria-current="page" className="text-[13px] font-medium text-text-primary truncate max-w-[200px]" title={item.nom}>{item.nom}</span>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate(item.id)}
              title={item.nom}
              className="text-[13px] text-text-tertiary hover:text-text-primary transition-colors truncate max-w-[140px]"
            >
              {item.nom}
            </button>
          )}
        </span>
      ))}
    </nav>
  );
}
