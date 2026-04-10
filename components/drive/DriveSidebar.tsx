"use client";

import { Home, Star, Clock, Globe, Trash2, X, BarChart3 } from "lucide-react";
import { useRouter } from "next/navigation";
import { DriveQuotaBar } from "./DriveQuotaBar";

type SidebarView = "privat" | "estelat" | "recent" | "comú" | "paperera";

interface DriveSidebarProps {
  activeView: SidebarView;
  onViewChange: (view: SidebarView) => void;
  mobileOpen?: boolean;
  onMobileClose?: () => void;
}

const items: { id: SidebarView; label: string; icon: React.ElementType }[] = [
  { id: "privat", label: "Els meus arxius", icon: Home },
  { id: "estelat", label: "Destacats", icon: Star },
  { id: "recent", label: "Recent", icon: Clock },
  { id: "comú", label: "Espai Comú", icon: Globe },
  { id: "paperera", label: "Paperera", icon: Trash2 },
];

export function DriveSidebar({ activeView, onViewChange, mobileOpen = false, onMobileClose }: DriveSidebarProps) {
  const router = useRouter();

  return (
    <aside
      className={`
        fixed lg:relative top-[56px] lg:top-0 bottom-0 left-0 z-[36]
        flex flex-col w-[220px] lg:w-[180px] shrink-0 border-r border-border bg-surface
        transition-transform duration-200 lg:translate-x-0
        ${mobileOpen ? "translate-x-0" : "-translate-x-full"}
      `}
    >
      {/* Mobile close button */}
      {onMobileClose && (
        <button
          onClick={onMobileClose}
          className="lg:hidden absolute top-12 right-12 p-6 rounded-small text-text-tertiary hover:text-text-primary hover:bg-background transition-colors"
        >
          <X size={16} />
        </button>
      )}

      <nav className="flex-1 px-8 py-12 space-y-[2px] mt-8 lg:mt-0">
        {items.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            onClick={() => onViewChange(id)}
            className={`w-full flex items-center gap-8 px-10 py-[9px] rounded-small text-[13px] lg:text-[12px] font-medium transition-all ${
              activeView === id
                ? "bg-white/10 text-text-primary"
                : "text-text-tertiary hover:text-text-secondary hover:bg-surface"
            }`}
          >
            <Icon size={15} />
            {label}
          </button>
        ))}

        {/* Separator */}
        <div className="!mt-8 !mb-4 border-t border-border" />

        {/* Estadístiques — navigates to separate page */}
        <button
          onClick={() => router.push("/arxius/estadistiques")}
          className="w-full flex items-center gap-8 px-12 py-8 rounded-small text-[12px] text-text-secondary hover:text-text-primary hover:bg-background transition-colors"
        >
          <BarChart3 size={14} />
          Estadístiques
        </button>
      </nav>
      <DriveQuotaBar />
    </aside>
  );
}
