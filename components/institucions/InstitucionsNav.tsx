"use client";

import { usePathname } from "next/navigation";
import { Building2, Search, ShieldAlert, Trophy, Columns3, History, Settings2 } from "lucide-react";
import { TabNav } from "./ui";

const ENLLACOS = [
  { href: "/institucions", label: "Institucions", icon: Building2, exacte: true, group: "a" },
  { href: "/institucions/cerca", label: "Cerca", icon: Search, group: "a" },
  { href: "/institucions/alertes", label: "Alertes", icon: ShieldAlert, group: "a" },
  { href: "/institucions/rankings", label: "Rànquings", icon: Trophy, group: "a" },
  { href: "/institucions/comparativa", label: "Comparativa", icon: Columns3, group: "a" },
  { href: "/institucions/cronologia", label: "Cronologia", icon: History, group: "a" },
  { href: "/institucions/configuracio", label: "Configuració", icon: Settings2, group: "b" },
];

/** Navegació de les pàgines transversals d'Institucions. */
export function InstitucionsNav() {
  const pathname = usePathname() ?? "";
  return (
    <div className="sticky top-[52px] z-30 bg-surface/95 backdrop-blur-sm border-b border-border">
      <TabNav
        label="Institucions"
        className="px-16 sm:px-28 [&]:border-b-0"
        items={ENLLACOS.map((e) => ({
          key: e.href,
          href: e.href,
          label: e.label,
          icon: e.icon,
          group: e.group,
          active: e.exacte ? pathname === e.href : pathname.startsWith(e.href),
        }))}
      />
    </div>
  );
}
