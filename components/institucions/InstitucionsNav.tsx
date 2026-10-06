"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Building2, Search, ShieldAlert, Trophy, Columns3, History, Settings2 } from "lucide-react";

const ENLLACOS = [
  { href: "/institucions", label: "Institucions", icon: Building2, exacte: true },
  { href: "/institucions/cerca", label: "Cerca", icon: Search },
  { href: "/institucions/alertes", label: "Alertes", icon: ShieldAlert },
  { href: "/institucions/rankings", label: "Rànquings", icon: Trophy },
  { href: "/institucions/comparativa", label: "Comparativa", icon: Columns3 },
  { href: "/institucions/cronologia", label: "Cronologia", icon: History },
  { href: "/institucions/configuracio", label: "Configuració", icon: Settings2 },
];

/** Navegació de les pàgines transversals d'Institucions. */
export function InstitucionsNav() {
  const pathname = usePathname();
  return (
    <div className="sticky top-[52px] z-30 bg-surface border-b border-border">
      <div className="jv-tabs-scroll flex items-center gap-2 px-16 overflow-x-auto">
        {ENLLACOS.map((e) => {
          const actiu = e.exacte ? pathname === e.href : pathname.startsWith(e.href);
          return (
            <Link
              key={e.href}
              href={e.href}
              className={`flex items-center gap-6 px-14 py-[13px] text-[13px] whitespace-nowrap border-b-2 -mb-px ${
                actiu ? "border-brand text-brand font-semibold" : "border-transparent text-text-secondary hover:text-text-primary"
              }`}
            >
              <e.icon size={14} />
              {e.label}
            </Link>
          );
        })}
      </div>
    </div>
  );
}
