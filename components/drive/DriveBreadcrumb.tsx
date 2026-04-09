"use client";

import { ChevronRight, Home } from "lucide-react";

export interface BreadcrumbItem {
  id: string | null;
  nom: string;
}

interface DriveBreadcrumbProps {
  items: BreadcrumbItem[];
  onNavigate: (id: string | null) => void;
}

export function DriveBreadcrumb({ items, onNavigate }: DriveBreadcrumbProps) {
  return (
    <div className="flex items-center gap-4 flex-wrap">
      <button
        onClick={() => onNavigate(null)}
        className="flex items-center gap-4 text-[13px] text-text-tertiary hover:text-text-primary transition-colors"
      >
        <Home size={14} />
      </button>
      {items.map((item, i) => (
        <span key={item.id ?? "root"} className="flex items-center gap-4">
          <ChevronRight size={12} className="text-text-tertiary" />
          {i === items.length - 1 ? (
            <span className="text-[13px] font-medium text-text-primary">{item.nom}</span>
          ) : (
            <button
              onClick={() => onNavigate(item.id)}
              className="text-[13px] text-text-tertiary hover:text-text-primary transition-colors"
            >
              {item.nom}
            </button>
          )}
        </span>
      ))}
    </div>
  );
}
