"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Library, ListVideo } from "lucide-react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { useAltaveuEstat } from "./useAltaveu";

const TABS = [
  { href: "/altaveu", label: "Cua", icon: ListVideo },
  { href: "/altaveu/biblioteca", label: "Biblioteca", icon: Library },
] as const;

/** Subrutes fixes d'Altaveu: qualsevol altre segment és l'id d'un clip (editor). */
const SUBRUTES = new Set(["biblioteca"]);

/** Ruta relativa a l'espai ("/altaveu/...") */
export function rutaRelativa(pathname: string, basePath: string): string {
  return basePath && pathname.startsWith(basePath) ? pathname.slice(basePath.length) || "/" : pathname;
}

/** És la pantalla de l'editor (/altaveu/{id})? */
export function esRutaEditor(current: string): boolean {
  const m = current.match(/^\/altaveu\/([^/?#]+)/);
  return !!m && !SUBRUTES.has(m[1]);
}

/**
 * Subseccions d'Altaveu (control segmentat, mateix patró que PlensSubTabs).
 * A l'editor (pantalla completa) no es mostren.
 */
export function AltaveuSubTabs() {
  const { basePath, can } = useMunicipi();
  const pathname = usePathname();
  if (!can("altaveu")) return null;
  const current = rutaRelativa(pathname, basePath);
  if (esRutaEditor(current)) return null;
  const actiu = current.startsWith("/altaveu/biblioteca") ? "/altaveu/biblioteca" : "/altaveu";

  return (
    <nav aria-label="Seccions d'Altaveu" className="-mx-16 px-16 sm:mx-0 sm:px-0 overflow-x-auto hide-scrollbar">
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

/** Insígnia de feines actives per a la pestanya «Altaveu» (sondeig lleuger). */
export function AltaveuInsignia({ enabled }: { enabled: boolean }) {
  return enabled ? <InsigniaActiva /> : null;
}

function InsigniaActiva() {
  const { data } = useAltaveuEstat(true);
  const n = data?.actius ?? 0;
  if (n <= 0) return null;
  return (
    <span
      className="ml-2 min-w-[16px] h-[16px] px-4 rounded-pill bg-indigo-50 text-indigo-700 text-[10px] font-semibold tabular-nums inline-flex items-center justify-center"
      aria-label={`${n} ${n === 1 ? "feina en curs" : "feines en curs"}`}
    >
      {n}
    </span>
  );
}
