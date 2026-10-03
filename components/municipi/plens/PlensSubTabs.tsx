"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BarChart3, Gavel, Search, Sparkles, Users } from "lucide-react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";

const TABS = [
  { href: "/plens", label: "Cerca global", icon: Search },
  { href: "/plens/llista", label: "Plens", icon: Gavel },
  { href: "/plens/grups", label: "Grups municipals", icon: Users },
  { href: "/plens/estadistiques", label: "Estadístiques", icon: BarChart3 },
  { href: "/plens/ia", label: "Anàlisi IA", icon: Sparkles },
] as const;

/** Subrutes fixes de /plens: qualsevol altre segment és l'id d'un ple. */
const SUBRUTES = new Set(["llista", "grups", "estadistiques", "ia"]);

/** Pestanya activa a partir de la ruta relativa a l'espai ("/plens/...") */
function tabActiva(current: string): string {
  const m = current.match(/^\/plens(?:\/([^/?#]+))?/);
  if (!m) return "/plens";
  const seg = m[1];
  if (!seg) return "/plens";
  if (SUBRUTES.has(seg)) return `/plens/${seg}`;
  // /plens/regidors/{id}: la fitxa d'un regidor penja dels grups municipals
  if (seg === "regidors") return "/plens/grups";
  // /plens/{id}: el detall d'un ple penja de la llista
  return "/plens/llista";
}

/**
 * Subseccions de la pestanya «Plens» (control segmentat, subordinat a les
 * pestanyes principals del municipi). La «Cerca global» és la porta d'entrada;
 * «Plens» queda actiu també al detall d'un ple (/plens/{id}).
 */
export function PlensSubTabs() {
  const { basePath, can } = useMunicipi();
  const pathname = usePathname();
  if (!can("plens")) return null;
  // Amb el subdomini, usePathname retorna la ruta visible; a l'host principal, /municipi/{slug}/...
  const current = basePath && pathname.startsWith(basePath) ? pathname.slice(basePath.length) || "/" : pathname;
  const actiu = tabActiva(current);

  return (
    <nav aria-label="Seccions dels plens" className="-mx-16 px-16 sm:mx-0 sm:px-0 overflow-x-auto hide-scrollbar">
      <div className="inline-flex items-center gap-2 p-3 rounded-[10px] bg-slate-200/60 border border-border">
        {TABS.map(({ href, label, icon: Icon }) => {
          const on = actiu === href;
          return (
            <Link
              key={href}
              href={`${basePath}${href}`}
              aria-current={on ? "page" : undefined}
              className={`inline-flex items-center gap-6 h-[32px] px-12 rounded-[7px] text-[12px] whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${
                on ? "bg-surface text-text-primary font-semibold shadow-card" : "font-medium text-text-secondary hover:text-text-primary hover:bg-white/60"
              }`}
            >
              <Icon size={13} className={on ? "text-brand" : "text-text-tertiary"} aria-hidden />
              {label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
