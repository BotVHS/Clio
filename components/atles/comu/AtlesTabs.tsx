"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Bell, ListOrdered, Map as MapIcon, Settings, Table2, Upload, type LucideIcon } from "lucide-react";

interface Pestanya {
  href: string;
  label: string;
  icon: LucideIcon;
  exact?: boolean;
  /** Conserva la consulta (capa i filtres) en passar entre Mapa i Taula */
  conservaFiltres?: boolean;
  /** Altres rutes que marquen la pestanya com a activa */
  tambe?: string[];
}

/** Pestanyes de l'Atles. Les de Mapa i Taula comparteixen els filtres de la URL. */
export function AtlesTabs({ importar, configuracio, candidatures = true }: { importar: boolean; configuracio: boolean; candidatures?: boolean }) {
  const pathname = usePathname() ?? "/atles";
  const sp = useSearchParams();
  const activeRef = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [pathname]);

  const tabs: Pestanya[] = [
    { href: "/atles", label: "Mapa", icon: MapIcon, exact: true, conservaFiltres: true },
    { href: "/atles/taula", label: "Taula", icon: Table2, conservaFiltres: true },
    { href: "/atles/alertes", label: "Alertes", icon: Bell },
    ...(candidatures ? [{ href: "/atles/candidatures", label: "Candidatures", icon: ListOrdered }] : []),
    ...(importar ? [{ href: "/atles/importacio", label: "Importació", icon: Upload }] : []),
    // Eleccions és una subpàgina de Configuració (s'hi arriba des d'allà)
    ...(configuracio ? [{ href: "/atles/configuracio", label: "Configuració", icon: Settings, tambe: ["/atles/eleccions"] }] : []),
  ];
  // La selecció (sel) i la vista de Barcelona són pròpies del mapa; la resta es comparteix
  const filtres = new URLSearchParams(sp?.toString() ?? "");
  filtres.delete("sel");
  filtres.delete("bcn");
  const q = filtres.toString();

  return (
    <nav className="flex items-end border-b border-border overflow-x-auto hide-scrollbar -mx-16 px-16 lg:mx-0 lg:px-0 print:hidden" aria-label="Seccions de l'Atles">
      {tabs.map(({ href, label, icon: Icon, exact, conservaFiltres, tambe }) => {
        const active = exact ? pathname === href : [href, ...(tambe ?? [])].some((r) => pathname === r || pathname.startsWith(`${r}/`));
        const desti = conservaFiltres && q ? `${href}?${q}` : href;
        return (
          <Link
            key={href}
            href={desti}
            ref={active ? activeRef : undefined}
            aria-current={active ? "page" : undefined}
            className={`flex items-center gap-6 px-12 py-10 text-[13px] whitespace-nowrap transition-colors border-b-2 -mb-px focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand ${
              active ? "border-brand text-text-primary font-semibold" : "border-transparent font-medium text-text-secondary hover:text-text-primary hover:border-slate-300"
            }`}
          >
            <Icon size={14} className={active ? "text-brand" : "text-text-tertiary"} aria-hidden="true" />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
