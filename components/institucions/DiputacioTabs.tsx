"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard, Users, Wallet, Gavel, BadgeEuro, ScrollText, CalendarDays, Sparkles, HandCoins, Handshake, ShieldAlert,
} from "lucide-react";

const TABS = [
  { seg: "resum",        label: "Resum",        icon: LayoutDashboard },
  { seg: "composicio",   label: "Composició",   icon: Users },
  { seg: "pressupostos", label: "Pressupostos", icon: Wallet },
  { seg: "licitacions",  label: "Contractes",   icon: Gavel },
  { seg: "subvencions",  label: "Subvencions",  icon: HandCoins },
  { seg: "convenis",     label: "Convenis",     icon: Handshake },
  { seg: "retribucions", label: "Retribucions", icon: BadgeEuro },
  { seg: "actes",        label: "Actes",        icon: ScrollText },
  { seg: "agenda",       label: "Agenda",       icon: CalendarDays },
  { seg: "alertes",      label: "Alertes",      icon: ShieldAlert },
  { seg: "ia",           label: "Pregunta a la IA", icon: Sparkles },
];

interface DiputacioTabsProps {
  slug: string;
  nom: string;
  colorPrimari?: string | null;
}

export function DiputacioTabs({ slug, nom, colorPrimari }: DiputacioTabsProps) {
  const pathname = usePathname();
  const base = `/institucions/diputacions/${slug}`;
  const brand = colorPrimari || "#B0001A";

  return (
    <div
      style={{
        position: "sticky", top: 52, zIndex: 30,
        background: "var(--surface, #fff)", borderBottom: "1px solid var(--border, #E8EDF3)",
      }}
    >
      <div style={{ padding: "10px 16px 0", fontSize: 12, fontWeight: 600, color: "var(--text-tertiary, #9AAABB)" }}>
        <Link href="/institucions" style={{ color: "inherit" }}>Institucions</Link> / <span style={{ color: brand }}>{nom}</span>
      </div>
      <div
        className="jv-tabs-scroll"
        style={{ display: "flex", alignItems: "center", gap: 2, padding: "0 16px", overflowX: "auto" }}
      >
        {TABS.map((tab) => {
          const href = `${base}/${tab.seg}`;
          const active = pathname.startsWith(href);
          return (
            <Link
              key={tab.seg}
              href={href}
              style={{
                position: "relative", display: "flex", alignItems: "center", gap: 6,
                padding: "13px 14px", fontSize: 13, fontWeight: active ? 600 : 500,
                color: active ? brand : "var(--text-secondary, #6B7A8D)",
                borderBottom: active ? `2px solid ${brand}` : "2px solid transparent",
                marginBottom: -1, textDecoration: "none", whiteSpace: "nowrap",
              }}
            >
              <tab.icon size={14} strokeWidth={active ? 2.2 : 1.8} />
              {tab.label}
            </Link>
          );
        })}
      </div>
    </div>
  );
}
