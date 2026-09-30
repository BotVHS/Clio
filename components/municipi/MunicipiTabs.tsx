"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ScrollText, Users, ShieldCheck, KanbanSquare } from "lucide-react";
import { useMunicipi } from "./MunicipiContext";

/** Pestanyes de l'espai municipal, segons els permisos del rol de l'usuari. */
export function MunicipiTabs() {
  const { basePath, can } = useMunicipi();
  const pathname = usePathname();
  // Amb el subdomini, usePathname retorna la ruta visible (/decrets...); a l'host principal, /municipi/{slug}/...
  const current = basePath && pathname.startsWith(basePath) ? pathname.slice(basePath.length) || "/" : pathname;

  const tabs = [
    ...(can("tauler") ? [{ href: "/tauler", label: "Tauler", icon: KanbanSquare }] : []),
    ...(can("decrets") ? [{ href: "/decrets", label: "Decrets", icon: ScrollText }] : []),
    ...(can("membres") ? [{ href: "/usuaris", label: "Usuaris", icon: Users }] : []),
    ...(can("permisos", "EDIT") ? [{ href: "/permisos", label: "Rols i permisos", icon: ShieldCheck }] : []),
  ];
  if (tabs.length <= 1) return null;

  return (
    <nav className="flex items-end gap-0 border-b border-border overflow-x-auto">
      {tabs.map(({ href, label, icon: Icon }) => {
        const active = current === href || current.startsWith(`${href}/`);
        return (
          <Link
            key={href}
            href={`${basePath}${href}`}
            className={`flex items-center gap-6 px-12 py-10 text-[13px] font-medium whitespace-nowrap transition-colors border-b-2 -mb-px ${
              active ? "border-text-primary text-text-primary" : "border-transparent text-text-tertiary hover:text-text-secondary"
            }`}
          >
            <Icon size={14} />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
