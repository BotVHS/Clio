"use client";

import Link from "next/link";
import { Home, Star, Clock, Globe, Trash2, X, BarChart3, Settings, Users, Link2, HardDrive, Inbox, Bell } from "lucide-react";
import { DriveQuotaBar } from "./DriveQuotaBar";
import { Copy } from "lucide-react";
import { DrivePinnedFolders } from "./DrivePinnedFolders";
import { DriveColleccionsSidebar } from "./DriveColleccionsSidebar";

export type SidebarView = "privat" | "estelat" | "recent" | "compartits" | "comú" | "paperera" | "permi";

interface DriveSidebarProps {
  activeView: SidebarView;
  onViewChange: (view: SidebarView) => void;
  mobileOpen?: boolean;
  onMobileClose?: () => void;
  /** Recomptes opcionals per mostrar al costat de cada vista (només si són barats d'obtenir) */
  counts?: Partial<Record<SidebarView, number>>;
}

type NavEntry = { id: SidebarView; label: string; icon: React.ElementType };

const SECTIONS: { title: string; items: NavEntry[] }[] = [
  {
    title: "El meu espai",
    items: [
      { id: "privat", label: "Els meus arxius", icon: Home },
      { id: "permi", label: "Per a mi", icon: Inbox },
      { id: "recent", label: "Recent", icon: Clock },
      { id: "estelat", label: "Destacats", icon: Star },
      { id: "paperera", label: "Paperera", icon: Trash2 },
    ],
  },
  {
    title: "Compartit",
    items: [
      { id: "compartits", label: "Compartit amb mi", icon: Users },
      { id: "comú", label: "Espai Comú", icon: Globe },
    ],
  },
];

const TOOLS: { href: string; label: string; icon: React.ElementType }[] = [
  { href: "/arxius/enllacos", label: "Enllaços compartits", icon: Link2 },
  { href: "/arxius/estadistiques", label: "Estadístiques", icon: BarChart3 },
  { href: "/arxius/duplicats", label: "Duplicats", icon: Copy },
  { href: "/arxius/vigilancies", label: "Vigilàncies", icon: Bell },
  { href: "/arxius/configuracio", label: "Configuració", icon: Settings },
];

const ITEM_BASE =
  "relative w-full flex items-center gap-10 pl-12 pr-10 min-h-[44px] lg:min-h-[36px] rounded-small text-[14px] lg:text-[13px] " +
  "transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/50";

function SectionTitle({ children }: { children: React.ReactNode }) {
  return <p className="px-12 pt-16 pb-6 text-section-label uppercase text-text-tertiary">{children}</p>;
}

export function DriveSidebar({ activeView, onViewChange, mobileOpen = false, onMobileClose, counts }: DriveSidebarProps) {
  return (
    <aside
      aria-label="Navegació del Drive"
      className={`
        fixed lg:relative top-[48px] lg:top-0 bottom-[56px] lg:bottom-0 left-0 z-[36]
        flex flex-col w-[264px] lg:w-[220px] shrink-0 border-r border-border bg-surface
        shadow-2xl lg:shadow-none
        transition-transform duration-200 ease-out lg:translate-x-0
        ${mobileOpen ? "translate-x-0" : "-translate-x-full"}
      `}
    >
      {/* Capçalera */}
      <div className="flex items-center gap-10 px-16 h-[56px] lg:h-[60px] shrink-0">
        <span className="flex items-center justify-center w-[32px] h-[32px] rounded-small bg-brand-light text-brand" aria-hidden>
          <HardDrive size={17} />
        </span>
        <span className="flex-1 text-[15px] font-semibold text-text-primary tracking-[-0.2px]">Arxius</span>
        {onMobileClose && (
          <button
            type="button"
            onClick={onMobileClose}
            aria-label="Tancar menú"
            className="lg:hidden inline-flex items-center justify-center w-[40px] h-[40px] -mr-8 rounded-small text-text-tertiary hover:text-text-primary hover:bg-background transition-colors"
          >
            <X size={18} aria-hidden />
          </button>
        )}
      </div>

      <nav className="flex-1 min-h-0 px-8 pb-12 overflow-y-auto">
        {SECTIONS.map((section, si) => (
          <div key={section.title} role="group" aria-labelledby={`drive-nav-${si}`}>
            <p id={`drive-nav-${si}`} className={`px-12 ${si === 0 ? "pt-4" : "pt-16"} pb-6 text-section-label uppercase text-text-tertiary`}>
              {section.title}
            </p>
            <ul className="space-y-2">
              {section.items.map(({ id, label, icon: Icon }) => {
                const active = activeView === id;
                const count = counts?.[id];
                return (
                  <li key={id}>
                    <button
                      type="button"
                      onClick={() => onViewChange(id)}
                      aria-current={active ? "page" : undefined}
                      className={`${ITEM_BASE} ${
                        active
                          ? "bg-brand-light text-brand font-semibold"
                          : "text-text-secondary font-medium hover:bg-background hover:text-text-primary"
                      }`}
                    >
                      {active && <span aria-hidden className="absolute left-0 top-[8px] bottom-[8px] w-[3px] rounded-r-full bg-brand" />}
                      <Icon size={17} aria-hidden className={`shrink-0 ${active ? "text-brand" : "text-text-tertiary"}`} />
                      <span className="flex-1 text-left truncate">{label}</span>
                      {typeof count === "number" && count > 0 && (
                        <span className={`shrink-0 min-w-[20px] h-[20px] px-6 inline-flex items-center justify-center rounded-pill text-[11px] font-medium tabular-nums ${
                          active ? "bg-brand text-white" : "bg-background text-text-tertiary"
                        }`}>
                          {count > 999 ? "999+" : count}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}

        <DrivePinnedFolders onNavigate={onMobileClose} />
        <DriveColleccionsSidebar onNavigate={onMobileClose} />

        <SectionTitle>Eines</SectionTitle>
        <ul className="space-y-2">
          {TOOLS.map(({ href, label, icon: Icon }) => (
            <li key={href}>
              <Link
                href={href}
                onClick={onMobileClose}
                className={`${ITEM_BASE} font-medium text-text-secondary hover:bg-background hover:text-text-primary`}
              >
                <Icon size={17} aria-hidden className="shrink-0 text-text-tertiary" />
                <span className="flex-1 truncate">{label}</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      {/* Espai d'emmagatzematge */}
      <div className="shrink-0 border-t border-border pb-[env(safe-area-inset-bottom)]">
        <DriveQuotaBar />
      </div>
    </aside>
  );
}
