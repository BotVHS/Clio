"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ScrollText, Users, Settings, KanbanSquare, Mic, Search, ClipboardList, Gavel, Flag, BookOpen, Megaphone, Network, MessagesSquare } from "lucide-react";
import { useMunicipi } from "./MunicipiContext";
import { AltaveuInsignia, hrefAltaveuMunicipi } from "@/components/altaveu/pestanya";

/** Pestanyes de l'espai municipal, segons els permisos del rol de l'usuari. */
export function MunicipiTabs() {
  const { slug, basePath, can, clioUser, clioAdmin } = useMunicipi();
  const pathname = usePathname();
  // Amb el subdomini, usePathname retorna la ruta visible (/decrets...); a l'host principal, /municipi/{slug}/...
  const current = basePath && pathname.startsWith(basePath) ? pathname.slice(basePath.length) || "/" : pathname;
  // A mòbil les pestanyes fan scroll horitzontal: la pestanya activa ha de quedar a la vista
  const activeRef = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [current]);

  // Cercador universal i preparació del ple primer; el tauler kanban, al final
  const potCercar = can("plens") || can("decrets") || can("juntes");
  const tabs = [
    ...(potCercar ? [{ href: "/cerca", label: "Cerca", icon: Search }] : []),
    ...(can("preparacio") ? [{ href: "/preparacio", label: "Preparar el ple", icon: ClipboardList }] : []),
    ...(can("reunions") ? [{ href: "/reunions", label: "Reunions", icon: MessagesSquare }] : []),
    ...(can("programa") ? [{ href: "/programa", label: "Programa electoral", icon: Flag }] : []),
    ...(can("coneixement") ? [{ href: "/coneixement", label: "Base de Coneixement", icon: BookOpen }] : []),
    ...(can("plens") ? [{ href: "/plens", label: "Plens", icon: Mic }] : []),
    // Vídeos per a xarxes: just després de Plens (l'origen dels talls). Al domini
    // principal (comptes de Clio) porta a la secció global filtrada a l'espai;
    // al subdomini o per a comptes municipiOnly, al muntatge acotat de l'espai.
    ...(can("altaveu") ? [{ href: "/altaveu", label: "Altaveu", icon: Megaphone }] : []),
    ...(can("decrets") ? [{ href: "/decrets", label: "Decrets", icon: ScrollText }] : []),
    ...(can("juntes") ? [{ href: "/juntes", label: "Junta de Govern", icon: Gavel }] : []),
    // Organització del partit al municipi (Atles), limitada al municipi vinculat
    ...(can("atles") || can("atles.vincle", "EDIT") || clioAdmin ? [{ href: "/atles", label: "Organització", icon: Network }] : []),
    ...(can("membres") ? [{ href: "/usuaris", label: "Usuaris", icon: Users }] : []),
    ...(can("tauler") ? [{ href: "/tauler", label: "Tauler", icon: KanbanSquare }] : []),
    // Rols i permisos, model d'IA, auditoria...: al final, com a configuració de l'espai
    ...(can("permisos", "EDIT") || can("auditoria") ? [{ href: "/configuracio", label: "Configuració", icon: Settings }] : []),
  ];
  if (tabs.length <= 1) return null;

  return (
    <nav className="flex items-end gap-0 border-b border-border overflow-x-auto hide-scrollbar -mx-16 px-16 sm:mx-0 sm:px-0 print:hidden" aria-label="Seccions del municipi">
      {tabs.map(({ href, label, icon: Icon }) => {
        const active = current === href || current.startsWith(`${href}/`);
        const desti = href === "/altaveu" ? hrefAltaveuMunicipi(slug, !clioUser, !basePath) : `${basePath}${href}`;
        return (
          <Link
            key={href}
            href={desti}
            ref={active ? activeRef : undefined}
            aria-current={active ? "page" : undefined}
            className={`flex items-center gap-6 px-12 py-10 text-[13px] whitespace-nowrap transition-colors border-b-2 -mb-px ${
              active ? "border-brand text-text-primary font-semibold" : "border-transparent font-medium text-text-secondary hover:text-text-primary hover:border-slate-300"
            }`}
          >
            <Icon size={14} className={active ? "text-brand" : "text-text-tertiary"} />
            {label}
            {href === "/altaveu" && <AltaveuInsignia espaiSlug={slug} />}
          </Link>
        );
      })}
    </nav>
  );
}
