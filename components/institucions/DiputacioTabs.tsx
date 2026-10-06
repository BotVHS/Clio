"use client";

import {
  LayoutDashboard, Users, Wallet, Gavel, BadgeEuro, ScrollText, CalendarDays, Sparkles, HandCoins, Handshake, ShieldAlert,
} from "lucide-react";
import { Breadcrumbs, InstitucioLogo, InstitucioTabs, type InstitucioTab } from "./ui";

const TABS: InstitucioTab[] = [
  { seg: "resum",        label: "Resum",        icon: LayoutDashboard, group: "dades" },
  { seg: "composicio",   label: "Composició",   icon: Users, group: "dades" },
  { seg: "pressupostos", label: "Pressupostos", icon: Wallet, group: "dades" },
  { seg: "licitacions",  label: "Contractes",   icon: Gavel, group: "dades" },
  { seg: "subvencions",  label: "Subvencions",  icon: HandCoins, group: "dades" },
  { seg: "convenis",     label: "Convenis",     icon: Handshake, group: "dades" },
  { seg: "retribucions", label: "Retribucions", icon: BadgeEuro, group: "dades" },
  { seg: "actes",        label: "Actes",        icon: ScrollText, group: "dades" },
  { seg: "agenda",       label: "Agenda",       icon: CalendarDays, group: "dades" },
  { seg: "alertes",      label: "Alertes",      icon: ShieldAlert, group: "analisi" },
  { seg: "ia",           label: "Pregunta a la IA", icon: Sparkles, group: "analisi" },
];

interface DiputacioTabsProps {
  slug: string;
  nom: string;
  colorPrimari?: string | null;
}

/** Barra enganxosa d'una diputació: identitat (logotip amb el color corporatiu), ruta i pestanyes. */
export function DiputacioTabs({ slug, nom, colorPrimari }: DiputacioTabsProps) {
  const base = `/institucions/diputacions/${slug}`;
  return (
    <div className="sticky top-[52px] z-30 bg-surface/95 backdrop-blur-sm border-b border-border">
      <span aria-hidden className="absolute inset-x-0 top-0 h-[2px]" style={{ background: colorPrimari || "#0f4c81" }} />
      <div className="flex items-center gap-8 px-16 sm:px-28 pt-10 min-w-0">
        <InstitucioLogo nom={nom} color={colorPrimari} size={22} className="!shadow-none" />
        <Breadcrumbs items={[{ label: "Institucions", href: "/institucions" }, { label: "Diputacions", href: "/institucions/diputacions" }, { label: nom }]} />
      </div>
      <InstitucioTabs base={base} tabs={TABS} label={`Seccions de ${nom}`} className="px-16 sm:px-28 [&]:border-b-0" />
    </div>
  );
}
