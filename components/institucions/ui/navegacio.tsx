"use client";

/**
 * Pestanyes d'una institució enllaçades a les rutes (`${base}/${seg}`), amb
 * la pestanya activa derivada de la ruta actual. Fa servir <TabNav> de la
 * capa compartida (scroll horitzontal a mòbil, fletxes de teclat).
 */

import { usePathname } from "next/navigation";
import type { LucideIcon } from "lucide-react";
import { TabNav } from "@/components/parlament/ui/navigation";

export interface InstitucioTab {
  seg: string;
  label: string;
  icon?: LucideIcon;
  count?: number;
  /** Grup visual (separador entre grups: dades · anàlisi · configuració) */
  group?: string;
  properament?: boolean;
}

export function InstitucioTabs({ base, tabs, label = "Seccions de la institució", className = "" }: { base: string; tabs: InstitucioTab[]; label?: string; className?: string }) {
  const pathname = usePathname() ?? "";
  return (
    <TabNav
      label={label}
      className={className}
      items={tabs.map((t) => {
        const href = t.seg ? `${base}/${t.seg}` : base;
        return {
          key: t.seg || "inici",
          href,
          label: t.label,
          icon: t.icon,
          count: t.count,
          group: t.group,
          properament: t.properament,
          active: t.seg ? pathname === href || pathname.startsWith(`${href}/`) : pathname === base,
        };
      })}
    />
  );
}
