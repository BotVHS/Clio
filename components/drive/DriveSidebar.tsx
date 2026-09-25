"use client";

import { Home, Star, Clock, Globe, Trash2, X, BarChart3, ChevronRight, Settings, Users, Link2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { DriveQuotaBar } from "./DriveQuotaBar";

export type SidebarView = "privat" | "estelat" | "recent" | "compartits" | "comú" | "paperera";

interface DriveSidebarProps {
  activeView: SidebarView;
  onViewChange: (view: SidebarView) => void;
  mobileOpen?: boolean;
  onMobileClose?: () => void;
}

const PRIMARY_ITEMS: { id: SidebarView; label: string; icon: React.ElementType }[] = [
  { id: "privat",   label: "Els meus arxius", icon: Home  },
  { id: "estelat",  label: "Destacats",        icon: Star  },
  { id: "recent",   label: "Recent",           icon: Clock },
];

const SECONDARY_ITEMS: { id: SidebarView; label: string; icon: React.ElementType }[] = [
  { id: "compartits", label: "Compartit amb mi", icon: Users },
  { id: "comú",     label: "Espai Comú",       icon: Globe  },
  { id: "paperera", label: "Paperera",          icon: Trash2 },
];

function NavItem({
  label,
  icon: Icon,
  active,
  onClick,
  danger,
}: {
  id: SidebarView;
  label: string;
  icon: React.ElementType;
  active: boolean;
  onClick: () => void;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={`
        w-full flex items-center gap-8 px-10 py-[9px] rounded-small text-[13px] lg:text-[12px]
        font-medium transition-all group
        ${active
          ? danger
            ? "bg-red-500/10 text-red-500"
            : "bg-brand/10 text-brand"
          : danger
            ? "text-text-tertiary hover:text-red-400 hover:bg-red-500/5"
            : "text-text-tertiary hover:text-text-secondary hover:bg-surface"
        }
      `}
    >
      <Icon
        size={14}
        className={`shrink-0 transition-colors ${active ? (danger ? "text-red-500" : "text-brand") : ""}`}
      />
      <span className="flex-1 text-left">{label}</span>
      {active && !danger && (
        <ChevronRight size={12} className="text-brand/50 shrink-0" />
      )}
    </button>
  );
}

export function DriveSidebar({ activeView, onViewChange, mobileOpen = false, onMobileClose }: DriveSidebarProps) {
  const router = useRouter();

  return (
    <aside
      aria-label="Navegació del Drive"
      className={`
        fixed lg:relative top-[56px] lg:top-0 bottom-0 left-0 z-[36]
        flex flex-col w-[220px] lg:w-[190px] shrink-0 border-r border-border bg-surface
        transition-transform duration-200 lg:translate-x-0
        ${mobileOpen ? "translate-x-0" : "-translate-x-full"}
      `}
    >
      {/* Mobile close */}
      {onMobileClose && (
        <button
          type="button"
          onClick={onMobileClose}
          aria-label="Tancar menú"
          className="lg:hidden absolute top-12 right-12 p-6 rounded-small text-text-tertiary hover:text-text-primary hover:bg-background transition-colors"
        >
          <X size={16} />
        </button>
      )}

      <nav className="flex-1 px-8 py-12 space-y-[2px] mt-8 lg:mt-0 overflow-y-auto">
        {/* Primary section */}
        <div className="space-y-[2px]">
          {PRIMARY_ITEMS.map(({ id, label, icon }) => (
            <NavItem
              key={id}
              id={id}
              label={label}
              icon={icon}
              active={activeView === id}
              onClick={() => onViewChange(id)}
            />
          ))}
        </div>

        {/* Divider with label */}
        <div className="!mt-12 !mb-6 px-10">
          <p className="text-[10px] uppercase font-semibold tracking-[0.8px] text-text-tertiary/60">
            Col·laboratiu
          </p>
        </div>

        {/* Secondary section */}
        <div className="space-y-[2px]">
          {SECONDARY_ITEMS.map(({ id, label, icon }) => (
            <NavItem
              key={id}
              id={id}
              label={label}
              icon={icon}
              active={activeView === id}
              onClick={() => onViewChange(id)}
              danger={id === "paperera"}
            />
          ))}
        </div>

        {/* Bottom tools */}
        <div className="!mt-12 border-t border-border pt-8 space-y-[2px]">
          <button
            onClick={() => router.push("/arxius/enllacos")}
            className="w-full flex items-center gap-8 px-10 py-[9px] rounded-small text-[12px] text-text-tertiary hover:text-text-secondary hover:bg-background transition-colors"
          >
            <Link2 size={14} />
            Enllaços compartits
          </button>
          <button
            onClick={() => router.push("/arxius/estadistiques")}
            className="w-full flex items-center gap-8 px-10 py-[9px] rounded-small text-[12px] text-text-tertiary hover:text-text-secondary hover:bg-background transition-colors"
          >
            <BarChart3 size={14} />
            Estadístiques
          </button>
          <button
            onClick={() => router.push("/arxius/configuracio")}
            className="w-full flex items-center gap-8 px-10 py-[9px] rounded-small text-[12px] text-text-tertiary hover:text-text-secondary hover:bg-background transition-colors"
          >
            <Settings size={14} />
            Configuració
          </button>
        </div>
      </nav>

      {/* Quota bar at bottom */}
      <div className="border-t border-border">
        <DriveQuotaBar />
      </div>
    </aside>
  );
}
