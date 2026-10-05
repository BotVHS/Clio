"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Armchair, ClipboardList, FileText, Gavel, Home, KanbanSquare, Landmark, Route, ScrollText, Search, Settings, ShieldCheck, Users, UsersRound,
  type LucideIcon,
} from "lucide-react";
import { useParlament } from "./ParlamentContext";

interface Tab {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Encara no disponible: es mostra desactivada amb l'etiqueta «Properament» */
  properament?: boolean;
}

/**
 * Pestanyes d'un espai parlamentari, segons els permisos del rol. Les
 * funcionalitats encara no construïdes surten desactivades («Properament») a
 * qui ja hi té permís, perquè es vegi el que vindrà.
 */
export function ParlamentTabs() {
  const { basePath, can } = useParlament();
  const pathname = usePathname();
  const current = pathname.startsWith(basePath) ? pathname.slice(basePath.length) || "/" : pathname;
  const activeRef = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [current]);

  const tabs: Tab[] = [
    { href: "/", label: "Inici", icon: Home },
    ...(can("tauler") ? [{ href: "/tauler", label: "Tauler", icon: KanbanSquare }] : []),
    ...(can("composicio") ? [{ href: "/composicio", label: "Composició", icon: Armchair }] : []),
    ...(can("plens") ? [{ href: "/plens", label: "Plens", icon: Landmark, properament: true }] : []),
    ...(can("comissions") ? [{ href: "/comissions", label: "Comissions", icon: UsersRound, properament: true }] : []),
    ...(can("iniciatives") ? [{ href: "/iniciatives", label: "Iniciatives", icon: FileText, properament: true }] : []),
    ...(can("tramitacio") ? [{ href: "/tramitacio", label: "Tramitació", icon: Route, properament: true }] : []),
    ...(can("govern") ? [{ href: "/govern", label: "Govern", icon: Gavel, properament: true }] : []),
    ...(can("preparacio") ? [{ href: "/preparacio", label: "Preparació", icon: ClipboardList, properament: true }] : []),
    ...(can("cerca") ? [{ href: "/cerca", label: "Cerca", icon: Search, properament: true }] : []),
    ...(can("membres") ? [{ href: "/membres", label: "Membres", icon: Users }] : []),
    ...(can("rols", "EDIT") ? [{ href: "/rols", label: "Rols", icon: ShieldCheck }] : []),
    ...(can("configuracio") ? [{ href: "/configuracio", label: "Configuració", icon: Settings }] : []),
    ...(can("auditoria") || can("rols", "EDIT") ? [{ href: "/auditoria", label: "Auditoria", icon: ScrollText }] : []),
  ];

  return (
    <nav className="flex items-end gap-0 border-b border-border overflow-x-auto hide-scrollbar -mx-16 px-16 sm:mx-0 sm:px-0" aria-label="Seccions de l'espai parlamentari">
      {tabs.map(({ href, label, icon: Icon, properament }) => {
        if (properament) {
          return (
            <span
              key={href}
              aria-disabled="true"
              title={`${label}: properament`}
              className="flex items-center gap-6 px-12 py-10 text-[13px] whitespace-nowrap border-b-2 border-transparent -mb-px font-medium text-text-tertiary cursor-not-allowed select-none"
            >
              <Icon size={14} className="text-text-tertiary/70" />
              {label}
              <span className="text-[9px] font-bold uppercase tracking-[0.5px] px-5 py-[1px] rounded-pill bg-slate-100 text-slate-500">Properament</span>
            </span>
          );
        }
        const active = href === "/" ? current === "/" : current === href || current.startsWith(`${href}/`);
        return (
          <Link
            key={href}
            href={href === "/" ? basePath : `${basePath}${href}`}
            ref={active ? activeRef : undefined}
            aria-current={active ? "page" : undefined}
            className={`flex items-center gap-6 px-12 py-10 text-[13px] whitespace-nowrap transition-colors border-b-2 -mb-px ${
              active ? "border-brand text-text-primary font-semibold" : "border-transparent font-medium text-text-secondary hover:text-text-primary hover:border-slate-300"
            }`}
          >
            <Icon size={14} className={active ? "text-brand" : "text-text-tertiary"} />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
