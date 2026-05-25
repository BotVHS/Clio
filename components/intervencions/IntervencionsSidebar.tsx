"use client";

import { List, Calendar, Search, Sparkles, ChevronRight, X, FileText } from "lucide-react";

export type IntervencionView = "totes" | "calendari" | "propostes" | "cerca" | "cerca-ia";

interface IntervencionsSidebarProps {
  activeView: IntervencionView;
  onViewChange: (view: IntervencionView) => void;
  mobileOpen?: boolean;
  onMobileClose?: () => void;
}

const INTERVENCIONS_ITEMS: { id: IntervencionView; label: string; icon: React.ElementType }[] = [
  { id: "totes",     label: "Totes",     icon: List     },
  { id: "calendari", label: "Calendari", icon: Calendar },
];

const PROPOSTES_ITEMS: { id: IntervencionView; label: string; icon: React.ElementType }[] = [
  { id: "propostes", label: "Propostes de Resolució", icon: FileText },
];

const CERCA_ITEMS: { id: IntervencionView; label: string; icon: React.ElementType }[] = [
  { id: "cerca",    label: "Cerca",    icon: Search   },
  { id: "cerca-ia", label: "Cerca IA", icon: Sparkles },
];

function NavItem({
  id,
  label,
  icon: Icon,
  active,
  onClick,
}: {
  id: IntervencionView;
  label: string;
  icon: React.ElementType;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={`
        w-full flex items-center gap-8 px-10 py-[9px] rounded-small text-[13px] lg:text-[12px]
        font-medium transition-all group
        ${active
          ? "bg-brand/10 text-brand"
          : "text-text-tertiary hover:text-text-secondary hover:bg-surface"
        }
      `}
    >
      <Icon size={14} className={`shrink-0 transition-colors ${active ? "text-brand" : ""}`} />
      <span className="flex-1 text-left leading-tight">{label}</span>
      {active && <ChevronRight size={12} className="text-brand/50 shrink-0" />}
    </button>
  );
}

export function IntervencionsSidebar({
  activeView,
  onViewChange,
  mobileOpen = false,
  onMobileClose,
}: IntervencionsSidebarProps) {
  return (
    <aside
      className={`
        fixed lg:relative top-[56px] lg:top-0 bottom-0 left-0 z-[36]
        flex flex-col w-[220px] lg:w-[200px] shrink-0 border-r border-border bg-surface
        transition-transform duration-200 lg:translate-x-0
        ${mobileOpen ? "translate-x-0" : "-translate-x-full"}
      `}
    >
      {/* Mobile close */}
      {onMobileClose && (
        <button
          onClick={onMobileClose}
          className="lg:hidden absolute top-12 right-12 p-6 rounded-small text-text-tertiary hover:text-text-primary hover:bg-background transition-colors"
        >
          <X size={16} />
        </button>
      )}

      <nav className="flex-1 px-8 py-12 space-y-[2px] mt-8 lg:mt-0 overflow-y-auto">
        {/* Intervencions section */}
        <div className="px-10 mb-4">
          <p className="text-[10px] uppercase font-semibold tracking-[0.8px] text-text-tertiary/60">
            Intervencions
          </p>
        </div>
        <div className="space-y-[2px]">
          {INTERVENCIONS_ITEMS.map(({ id, label, icon }) => (
            <NavItem key={id} id={id} label={label} icon={icon} active={activeView === id} onClick={() => onViewChange(id)} />
          ))}
        </div>

        {/* Propostes de Resolució section */}
        <div className="!mt-10 px-10 mb-4">
          <p className="text-[10px] uppercase font-semibold tracking-[0.8px] text-text-tertiary/60">
            Propostes de Resolució
          </p>
        </div>
        <div className="space-y-[2px]">
          {PROPOSTES_ITEMS.map(({ id, label, icon }) => (
            <NavItem key={id} id={id} label={label} icon={icon} active={activeView === id} onClick={() => onViewChange(id)} />
          ))}
        </div>

        {/* Cerca section */}
        <div className="!mt-10 px-10 mb-4">
          <p className="text-[10px] uppercase font-semibold tracking-[0.8px] text-text-tertiary/60">
            Cerca
          </p>
        </div>
        <div className="space-y-[2px]">
          {CERCA_ITEMS.map(({ id, label, icon }) => (
            <NavItem key={id} id={id} label={label} icon={icon} active={activeView === id} onClick={() => onViewChange(id)} />
          ))}
        </div>

      </nav>
    </aside>
  );
}
