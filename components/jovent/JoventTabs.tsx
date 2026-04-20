"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutDashboard, Users, Map, Upload, BarChart3, ShieldCheck, Landmark, Target } from "lucide-react";

const TABS = [
  { href: "/jovent",            label: "Dashboard",  icon: LayoutDashboard, exact: true },
  { href: "/jovent/militants",  label: "Militants",  icon: Users           },
  { href: "/jovent/territori",  label: "Territori",  icon: Map             },
  { href: "/jovent/importacio", label: "Importació", icon: Upload, assessorOnly: true },
  { href: "/jovent/comarques",  label: "Comarques",  icon: Landmark, assessorOnly: true },
  { href: "/jovent/informes",   label: "Informes",   icon: BarChart3       },
  { href: "/jovent/objectius",  label: "Objectius",  icon: Target, adminOnly: true },
  { href: "/jovent/permisos",   label: "Permisos",   icon: ShieldCheck, adminOnly: true },
];

interface JoventTabsProps {
  isAdmin?: boolean;
  territori?: string | null;
  rol?: string | null;
}

export function JoventTabs({ isAdmin, territori, rol }: JoventTabsProps) {
  const pathname = usePathname();

  const isAssessor = isAdmin || rol === "ASSESSOR_GENERAL";
  const visible = TABS.filter((t) => {
    if (t.adminOnly)    return isAdmin;
    if (t.assessorOnly) return isAssessor;
    return true;
  });

  return (
    <div
      style={{
        position: "sticky", top: 52, zIndex: 30,
        background: "var(--surface, #fff)", borderBottom: "1px solid var(--border, #E8EDF3)",
        padding: "0 16px", display: "flex", alignItems: "center", justifyContent: "space-between",
        gap: 8,
      }}
    >
      <div className="jv-tabs-scroll" style={{ display: "flex", alignItems: "center", gap: 2, flex: 1 }}>
        {visible.map((tab) => {
          const isActive = tab.exact ? pathname === tab.href : pathname.startsWith(tab.href) && tab.href !== "/jovent";
          const exactMatch = tab.exact && pathname === tab.href;
          const active = isActive || exactMatch || (!tab.exact && pathname.startsWith(tab.href));
          const finalActive = tab.exact ? pathname === tab.href : pathname.startsWith(tab.href);

          return (
            <Link
              key={tab.href}
              href={tab.href}
              style={{
                position: "relative", display: "flex", alignItems: "center", gap: 6,
                padding: "13px 14px", fontSize: 13, fontWeight: finalActive ? 600 : 500,
                color: finalActive ? "var(--brand, #0F4C81)" : "var(--text-secondary, #6B7A8D)",
                borderBottom: finalActive ? "2px solid var(--brand, #0F4C81)" : "2px solid transparent",
                marginBottom: -1, textDecoration: "none",
              }}
            >
              <tab.icon size={14} strokeWidth={finalActive ? 2.2 : 1.8} />
              {tab.label}
            </Link>
          );
        })}
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 6, color: "var(--text-tertiary, #9AAABB)", fontSize: 11, flexShrink: 0, whiteSpace: "nowrap" }}>
        <Map size={11} />
        <span style={{ fontWeight: 600, color: "var(--text-secondary, #6B7A8D)" }}>Àmbit:</span>
        <span style={{ color: "var(--text-primary, #0D1B2A)", fontWeight: 500 }}>
          {rol === "ASSESSOR_GENERAL" || isAdmin ? "Tota Catalunya" : (territori ?? "—")}
        </span>
      </div>
    </div>
  );
}
