/**
 * Alertes i senyals d'alerta («red flags») de les institucions: severitat
 * (crítica → informativa), targeta d'alerta amb evidències i font, i resum
 * per severitat que fa de filtre. View models independents de Prisma.
 */

import { ArrowUpRight, ChevronDown, CircleAlert, Info, OctagonAlert, Sparkles, TriangleAlert, type LucideIcon } from "lucide-react";
import { formatData, formatRelatiu } from "@/components/parlament/ui/viz/format";
import { InstitucioLogo } from "./identitat";

// ─── Severitat ────────────────────────────────────────────────────────────────

export type Severitat = "CRITICA" | "ALTA" | "MITJANA" | "BAIXA" | "INFO";

export const SEVERITATS: Record<Severitat, { label: string; icon: LucideIcon; color: string; badge: string; bar: string; icona: string; ordre: number }> = {
  CRITICA: { label: "Crítica", icon: OctagonAlert, color: "#b91c1c", badge: "bg-red-600 text-white border-red-600", bar: "bg-red-600", icona: "bg-red-600 text-white", ordre: 0 },
  ALTA: { label: "Alta", icon: TriangleAlert, color: "#dc2626", badge: "bg-red-50 text-red-700 border-red-200", bar: "bg-red-500", icona: "bg-red-50 text-red-700", ordre: 1 },
  MITJANA: { label: "Mitjana", icon: CircleAlert, color: "#d97706", badge: "bg-amber-50 text-amber-800 border-amber-200", bar: "bg-amber-500", icona: "bg-amber-50 text-amber-700", ordre: 2 },
  BAIXA: { label: "Baixa", icon: Info, color: "#0284c7", badge: "bg-sky-50 text-sky-800 border-sky-200", bar: "bg-sky-500", icona: "bg-sky-50 text-sky-700", ordre: 3 },
  INFO: { label: "Informativa", icon: Info, color: "#64748b", badge: "bg-slate-50 text-slate-700 border-slate-200", bar: "bg-slate-400", icona: "bg-slate-100 text-slate-600", ordre: 4 },
};

export const SEVERITATS_ORDRE: Severitat[] = ["CRITICA", "ALTA", "MITJANA", "BAIXA", "INFO"];

/** Accepta claus en majúscules/minúscules i sinònims habituals (high, medium...). */
export function severitat(v: string | null | undefined): Severitat {
  const k = (v ?? "").toUpperCase();
  if (k in SEVERITATS) return k as Severitat;
  const map: Record<string, Severitat> = { CRITICAL: "CRITICA", CRÍTICA: "CRITICA", HIGH: "ALTA", MEDIUM: "MITJANA", MITJA: "MITJANA", LOW: "BAIXA" };
  return map[k] ?? "INFO";
}

export function SeverityBadge({ valor, size = "sm", className = "" }: { valor: Severitat | string; size?: "xs" | "sm"; className?: string }) {
  const s = SEVERITATS[severitat(valor)];
  const Icon = s.icon;
  const sz = size === "xs" ? "h-[18px] px-6 text-[10px] gap-3" : "h-[22px] px-8 text-[11px] gap-4";
  return (
    <span className={`inline-flex items-center rounded-pill border font-semibold whitespace-nowrap ${sz} ${s.badge} ${className}`}>
      <Icon size={size === "xs" ? 10 : 11} aria-hidden />
      <span className="sr-only">Severitat </span>
      {s.label}
    </span>
  );
}

// ─── Estats de revisió ────────────────────────────────────────────────────────

export type EstatAlerta = "NOVA" | "DESTACADA" | "REVISADA" | "REVISANT" | "CONFIRMADA" | "DESCARTADA";

export const ESTATS_ALERTA: Record<EstatAlerta, { label: string; cls: string }> = {
  NOVA: { label: "Nova", cls: "text-brand bg-brand-light border-brand/20" },
  DESTACADA: { label: "Destacada", cls: "text-amber-800 bg-amber-50 border-amber-200" },
  REVISADA: { label: "Revisada", cls: "text-emerald-800 bg-emerald-50 border-emerald-200" },
  REVISANT: { label: "En revisió", cls: "text-indigo-700 bg-indigo-50 border-indigo-200" },
  CONFIRMADA: { label: "Confirmada", cls: "text-red-700 bg-red-50 border-red-200" },
  DESCARTADA: { label: "Descartada", cls: "text-slate-600 bg-slate-50 border-slate-200" },
};

// ─── Targeta ──────────────────────────────────────────────────────────────────

export interface AlertaView {
  id: string;
  titol: string;
  descripcio?: string | null;
  severitat: Severitat | string;
  /** «Fraccionament de contractes», «Adjudicatari recurrent»... */
  categoria?: string | null;
  institucio?: { nom: string; color?: string | null; sigla?: string | null; logo?: string | null; href?: string | null } | null;
  data?: string | Date | null;
  /** Import implicat (ja formatat) */
  import?: string | null;
  /** Dades que sostenen l'alerta (3-4 com a màxim) */
  evidencies?: Array<{ label: string; value: React.ReactNode; href?: string | null }>;
  font?: { label: string; href?: string | null } | null;
  estat?: EstatAlerta | string;
  /** Generada o redactada per IA */
  ia?: boolean;
  href?: string | null;
}

/**
 * Targeta d'alerta: franja i icona de severitat, títol, categoria,
 * institució, descripció, evidències (graella), font i accions.
 * `compact` per a llistes denses i taulers.
 */
export function AlertCard({
  alerta,
  actions,
  compact,
  ara,
  expanded,
  onToggle,
  children,
  className = "",
}: {
  alerta: AlertaView;
  /** Detall desplegable: el títol esdevé un botó (aria-expanded) i `children` es mostra obert */
  expanded?: boolean;
  onToggle?: () => void;
  children?: React.ReactNode;
  /** Accions (Revisa, Descarta...). Les destructives han de demanar confirmació. */
  actions?: React.ReactNode;
  compact?: boolean;
  ara?: Date;
  className?: string;
}) {
  const sev = severitat(alerta.severitat);
  const s = SEVERITATS[sev];
  const Icon = s.icon;
  const descartada = alerta.estat === "DESCARTADA";
  const Titol = alerta.href && !onToggle ? "a" : "span";
  return (
    <article
      className={`relative rounded-card border bg-surface min-w-0 overflow-hidden ${sev === "CRITICA" ? "border-red-300 shadow-card-md" : "border-border shadow-card"} ${descartada ? "opacity-70" : ""} ${className}`}
      aria-label={`Alerta ${s.label.toLowerCase()}: ${alerta.titol}`}
    >
      <span aria-hidden className={`absolute left-0 inset-y-0 w-[3px] ${s.bar}`} />
      <div className={`flex items-start gap-12 ${compact ? "pl-14 pr-12 py-10" : "pl-16 sm:pl-20 pr-14 sm:pr-16 py-14"}`}>
        <span className={`${compact ? "w-[28px] h-[28px]" : "w-[32px] h-[32px]"} rounded-small hidden sm:flex items-center justify-center shrink-0 ${s.icona}`} aria-hidden>
          <Icon size={compact ? 14 : 16} />
        </span>
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
            <SeverityBadge valor={sev} size="xs" />
            {alerta.categoria && <span className="text-[11px] font-medium text-text-secondary">{alerta.categoria}</span>}
            {alerta.estat && alerta.estat in ESTATS_ALERTA && (
              <span className={`inline-flex items-center h-[18px] px-6 rounded-pill border text-[10px] font-semibold ${ESTATS_ALERTA[alerta.estat as EstatAlerta].cls}`}>
                {ESTATS_ALERTA[alerta.estat as EstatAlerta].label}
              </span>
            )}
            {alerta.ia && (
              <span className="inline-flex items-center gap-3 text-[10.5px] font-medium text-violet-700" title="Detectada o redactada amb IA: verifica-la amb la font">
                <Sparkles size={10} aria-hidden /> IA
              </span>
            )}
          </div>
          {onToggle ? (
            <button
              type="button"
              onClick={onToggle}
              aria-expanded={!!expanded}
              className={`group/t flex items-start gap-6 w-full text-left mt-6 ${compact ? "text-[13px]" : "text-[14px]"} font-semibold text-text-primary leading-snug hover:text-brand transition-colors ${descartada ? "line-through decoration-slate-300" : ""}`}
            >
              <span className="flex-1">{alerta.titol}</span>
              <ChevronDown size={15} className={`mt-[2px] shrink-0 text-text-tertiary group-hover/t:text-brand transition-transform motion-reduce:transition-none ${expanded ? "rotate-180" : ""}`} aria-hidden />
            </button>
          ) : (
            <Titol
              {...(alerta.href ? { href: alerta.href } : {})}
              className={`block mt-6 ${compact ? "text-[13px]" : "text-[14px]"} font-semibold text-text-primary leading-snug ${alerta.href ? "hover:text-brand transition-colors" : ""} ${descartada ? "line-through decoration-slate-300" : ""}`}
            >
              {alerta.titol}
            </Titol>
          )}
          {alerta.descripcio && (
            <p className={`text-[12.5px] text-text-secondary leading-relaxed mt-4 ${expanded ? "" : compact ? "line-clamp-2" : "line-clamp-3"}`}>{alerta.descripcio}</p>
          )}

          {!compact && alerta.evidencies && alerta.evidencies.length > 0 && (
            <dl className="grid grid-cols-2 sm:grid-cols-4 gap-x-12 gap-y-8 mt-12 rounded-small bg-background/70 border border-border px-12 py-10">
              {alerta.evidencies.slice(0, 4).map((e) => (
                <div key={e.label} className="min-w-0">
                  <dt className="text-[10.5px] text-text-secondary truncate">{e.label}</dt>
                  <dd className="text-[13px] font-semibold text-text-primary tabular-nums truncate mt-1">
                    {e.href ? (
                      <a href={e.href} className="hover:text-brand underline decoration-border underline-offset-2">
                        {e.value}
                      </a>
                    ) : (
                      e.value
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          )}

          <div className="flex flex-wrap items-center gap-x-10 gap-y-6 mt-10 text-[11px] text-text-tertiary">
            {alerta.institucio && (
              <span className="inline-flex items-center gap-5 text-text-secondary font-medium min-w-0">
                <InstitucioLogo nom={alerta.institucio.nom} color={alerta.institucio.color} sigla={alerta.institucio.sigla} logo={alerta.institucio.logo} size={18} className="!shadow-none" />
                <span className="truncate max-w-[200px]">{alerta.institucio.nom}</span>
              </span>
            )}
            {alerta.import && <span className={`font-semibold text-text-primary tabular-nums ${compact ? "" : "md:hidden"}`}>{alerta.import}</span>}
            {alerta.data && (
              <time dateTime={new Date(alerta.data).toISOString()} title={formatData(alerta.data, { any: true })} suppressHydrationWarning>
                {formatRelatiu(alerta.data, ara)}
              </time>
            )}
            {alerta.font &&
              (alerta.font.href ? (
                <a href={alerta.font.href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 hover:text-text-primary transition-colors">
                  Font: {alerta.font.label} <ArrowUpRight size={10} aria-hidden />
                </a>
              ) : (
                <span>Font: {alerta.font.label}</span>
              ))}
            {actions && <span className="ml-auto flex flex-wrap items-center gap-4">{actions}</span>}
          </div>
          {expanded && children && <div className="mt-12 pt-12 border-t border-border">{children}</div>}
        </div>
        {!compact && alerta.import && (
          <span className="hidden md:block text-right shrink-0">
            <span className="block text-[10.5px] text-text-secondary">Import</span>
            <span className="block text-[16px] font-semibold text-text-primary tabular-nums">{alerta.import}</span>
          </span>
        )}
      </div>
    </article>
  );
}

// ─── Resum per severitat ──────────────────────────────────────────────────────

/**
 * Resum de les alertes per severitat. Amb `onSelect` cada severitat és un
 * botó de filtre (aria-pressed); `actiu` marca el filtre actual.
 */
export function AlertSummary({
  comptes,
  actiu,
  onSelect,
  className = "",
}: {
  comptes: Partial<Record<Severitat, number>>;
  actiu?: Severitat | null;
  onSelect?: (s: Severitat | null) => void;
  className?: string;
}) {
  const total = SEVERITATS_ORDRE.reduce((s, k) => s + (comptes[k] ?? 0), 0);
  return (
    <div className={`rounded-card border border-border bg-surface shadow-card px-14 sm:px-16 py-12 ${className}`}>
      <div className="flex items-baseline justify-between gap-8">
        <p className="text-[10px] font-bold uppercase tracking-[1.5px] text-text-secondary">Alertes obertes</p>
        <p className="text-[12px] text-text-secondary tabular-nums">
          <span className="text-[18px] font-semibold text-text-primary mr-4">{total}</span>en total
        </p>
      </div>
      <div className="mt-10 flex h-[6px] w-full rounded-full overflow-hidden bg-slate-100 gap-[2px]" aria-hidden>
        {SEVERITATS_ORDRE.filter((k) => comptes[k]).map((k) => (
          <span key={k} className={`h-full ${SEVERITATS[k].bar}`} style={{ width: `${((comptes[k] ?? 0) / Math.max(1, total)) * 100}%` }} />
        ))}
      </div>
      <div className="mt-10 grid grid-cols-3 sm:grid-cols-5 gap-6" role={onSelect ? "group" : undefined} aria-label={onSelect ? "Filtra per severitat" : undefined}>
        {SEVERITATS_ORDRE.map((k) => {
          const s = SEVERITATS[k];
          const n = comptes[k] ?? 0;
          const on = actiu === k;
          const inner = (
            <>
              <span className="flex items-center gap-5 text-[11px] text-text-secondary">
                <span className={`w-[7px] h-[7px] rounded-full ${s.bar}`} aria-hidden />
                {s.label}
              </span>
              <span className={`block text-[16px] font-semibold tabular-nums mt-2 ${n ? "text-text-primary" : "text-text-tertiary"}`}>{n}</span>
            </>
          );
          return onSelect ? (
            <button
              key={k}
              type="button"
              aria-pressed={on}
              onClick={() => onSelect(on ? null : k)}
              className={`text-left rounded-small border px-10 py-6 min-h-[44px] transition-colors motion-reduce:transition-none ${
                on ? "border-text-primary/60 bg-background ring-1 ring-text-primary/20" : "border-transparent hover:bg-background"
              }`}
            >
              {inner}
            </button>
          ) : (
            <div key={k} className="px-10 py-6">
              {inner}
            </div>
          );
        })}
      </div>
    </div>
  );
}
