/**
 * Indicadors (KPI) i barres de progrés del mòdul Parlament.
 */

import Link from "next/link";
import { ArrowUpRight } from "lucide-react";

type StatTone = "default" | "success" | "warning" | "danger";

const VALUE_TONE: Record<StatTone, string> = {
  default: "text-text-primary",
  success: "text-emerald-700",
  warning: "text-amber-700",
  danger: "text-red-700",
};

/**
 * Rajola d'indicador: etiqueta, valor gran (xifres tabulars), unitat, detall i
 * enllaç opcional. `value === null` mostra un skeleton (carregant).
 * `accent` pinta una franja de color a l'esquerra (p. ex. el color del grup).
 */
export function StatTile({
  label,
  value,
  unit,
  detail,
  icon,
  href,
  tone = "default",
  accent,
  children,
  className = "",
}: {
  label: string;
  value: React.ReactNode | null;
  unit?: React.ReactNode;
  detail?: React.ReactNode;
  icon?: React.ReactNode;
  href?: string;
  tone?: StatTone;
  accent?: string;
  /** Contingut extra sota el valor (barra de progrés, mini gràfic...) */
  children?: React.ReactNode;
  className?: string;
}) {
  const body = (
    <>
      {accent && <span className="absolute inset-y-[10px] left-0 w-[3px] rounded-r-full" style={{ background: accent }} aria-hidden />}
      <div className="flex items-center gap-6 text-text-secondary">
        {icon && <span className="text-text-tertiary shrink-0" aria-hidden>{icon}</span>}
        <span className="text-[12px] font-medium truncate">{label}</span>
        {href && <ArrowUpRight size={13} className="ml-auto text-text-tertiary opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity shrink-0" aria-hidden />}
      </div>
      {value === null ? (
        <span className="block h-[28px] w-[64px] rounded-small bg-slate-100 animate-pulse motion-reduce:animate-none mt-8" aria-hidden />
      ) : (
        <p className="flex items-baseline gap-5 mt-6 min-w-0">
          <span className={`text-[24px] font-semibold tracking-[-0.5px] tabular-nums leading-none truncate ${VALUE_TONE[tone]}`}>{value}</span>
          {unit && <span className="text-[12px] text-text-secondary whitespace-nowrap">{unit}</span>}
        </p>
      )}
      {children && <div className="mt-10">{children}</div>}
      {detail && <p className="text-[11px] text-text-secondary mt-6 truncate">{detail}</p>}
    </>
  );
  const cls = `group relative block min-w-0 px-16 py-14 rounded-card border border-border bg-surface shadow-card ${className}`;
  return href ? (
    <Link href={href} className={`${cls} hover:border-slate-300 hover:shadow-card-hover transition-[border-color,box-shadow] motion-reduce:transition-none`}>
      {body}
    </Link>
  ) : (
    <div className={cls} aria-busy={value === null || undefined}>{body}</div>
  );
}

/** Graella responsiva de rajoles (2 columnes a mòbil, n a escriptori). */
export function StatGrid({ children, cols = 4, className = "" }: { children: React.ReactNode; cols?: 2 | 3 | 4 | 5; className?: string }) {
  const c = { 2: "sm:grid-cols-2", 3: "sm:grid-cols-3", 4: "sm:grid-cols-2 lg:grid-cols-4", 5: "sm:grid-cols-3 lg:grid-cols-5" } as const;
  return <div className={`grid grid-cols-2 ${c[cols]} gap-10 ${className}`}>{children}</div>;
}

/** Barra de progrés accessible (role="progressbar"). */
export function Meter({
  value,
  max = 100,
  label,
  color,
  className = "",
  height = 6,
  marker,
}: {
  value: number;
  max?: number;
  /** Etiqueta accessible */
  label: string;
  /** Color de la barra (CSS); per defecte, brand */
  color?: string;
  className?: string;
  height?: number;
  /** Marca vertical (p. ex. majoria absoluta), en les mateixes unitats que value */
  marker?: { value: number; label: string };
}) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  return (
    <div className={`relative ${className}`}>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={value}
        className="w-full rounded-full bg-slate-100 overflow-hidden"
        style={{ height }}
      >
        <div className="h-full rounded-full transition-all duration-500 motion-reduce:transition-none" style={{ width: `${pct}%`, background: color ?? "#0f4c81" }} />
      </div>
      {marker && max > 0 && (
        <span
          className="absolute -top-[3px] w-[2px] rounded-full bg-text-primary"
          style={{ left: `calc(${(marker.value / max) * 100}% - 1px)`, height: height + 6 }}
          title={marker.label}
          aria-hidden
        />
      )}
    </div>
  );
}
