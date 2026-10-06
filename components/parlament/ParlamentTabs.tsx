"use client";

import { usePathname } from "next/navigation";
import {
  Armchair, CalendarDays, ClipboardList, FileText, Gavel, Home, KanbanSquare, Landmark, KeyRound, RefreshCw, Route, ScrollText, Search, Settings, ShieldCheck, Sparkles, Users, UsersRound,
} from "lucide-react";
import { useParlament } from "./ParlamentContext";
import { TabNav, type TabItem } from "./ui";

/**
 * Pestanyes d'un espai parlamentari, segons els permisos del rol, en tres
 * grups: treball (Inici, Tauler, Agenda, Plens, Comissions, Composició, Iniciatives, Cerca), administració de l'espai i, al
 * final i apagades, les funcionalitats encara no construïdes («Properament»)
 * a qui ja hi té permís, perquè es vegi el que vindrà.
 */
export function ParlamentTabs() {
  const { basePath, can, pot } = useParlament();
  const pathname = usePathname();
  const current = pathname.startsWith(basePath) ? pathname.slice(basePath.length) || "/" : pathname;

  const tab = (href: string, label: string, icon: TabItem["icon"], group: string, properament = false): TabItem => ({
    key: href,
    href: href === "/" ? basePath : `${basePath}${href}`,
    label,
    icon,
    group,
    properament,
    active: !properament && (href === "/" ? current === "/" : current === href || current.startsWith(`${href}/`)),
  });

  const items: TabItem[] = [
    tab("/", "Inici", Home, "treball"),
    ...(can("tauler") ? [tab("/tauler", "Tauler", KanbanSquare, "treball")] : []),
    ...(can("agenda") ? [tab("/agenda", "Agenda", CalendarDays, "treball")] : []),
    ...(can("plens") ? [tab("/plens", "Plens", Landmark, "treball")] : []),
    ...(can("comissions") ? [tab("/comissions", "Comissions", UsersRound, "treball")] : []),
    ...(can("composicio") ? [tab("/composicio", "Composició", Armchair, "treball")] : []),
    ...(can("iniciatives") ? [tab("/iniciatives", "Iniciatives", FileText, "treball")] : []),
    ...(pot("cerca.veure") ? [tab("/cerca", "Cerca", Search, "treball")] : []),
    ...(pot("plens.veure") || pot("comissions.veure") ? [tab("/analisi", "Anàlisi IA", Sparkles, "treball")] : []),
    ...(can("membres") ? [tab("/membres", "Membres", Users, "admin")] : []),
    ...(pot("rols.veure") ? [tab("/rols", "Rols", ShieldCheck, "admin")] : []),
    ...(pot("rols.veure") || pot("membres.excepcions") ? [tab("/permisos", "Permisos", KeyRound, "admin")] : []),
    ...(can("configuracio") ? [tab("/configuracio", "Configuració", Settings, "admin")] : []),
    ...(can("sincronitzacio") ? [tab("/sincronitzacio", "Sincronització", RefreshCw, "admin")] : []),
    ...(pot("auditoria.veure") || pot("rols.editar") ? [tab("/auditoria", "Auditoria", ScrollText, "admin")] : []),
    ...(can("tramitacio") ? [tab("/tramitacio", "Tramitació", Route, "properament", true)] : []),
    ...(can("govern") ? [tab("/govern", "Govern", Gavel, "properament", true)] : []),
    ...(can("preparacio") ? [tab("/preparacio", "Preparació", ClipboardList, "properament", true)] : []),
  ];

  return <TabNav items={items} label="Seccions de l'espai parlamentari" />;
}
