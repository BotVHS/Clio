/**
 * Peces d'estructura de les pàgines del mòdul Parlament: capçalera de pàgina,
 * capçalera de secció, targeta de secció i etiqueta de secció. Sense estat ni
 * hooks: es poden fer servir des de components de servidor.
 */

import Link from "next/link";
import { useId } from "react";
import { ChevronRight } from "lucide-react";

export interface Breadcrumb {
  label: string;
  href?: string;
}

/** Ruta de navegació (Parlament › Espai › Secció). La darrera molla és la pàgina actual. */
export function Breadcrumbs({ items, className = "" }: { items: Breadcrumb[]; className?: string }) {
  if (items.length === 0) return null;
  return (
    <nav aria-label="Ruta de navegació" className={`min-w-0 ${className}`}>
      <ol className="flex items-center gap-4 text-[12px] text-text-secondary min-w-0">
        {items.map((it, i) => {
          const last = i === items.length - 1;
          return (
            <li key={`${it.label}-${i}`} className={`flex items-center gap-4 min-w-0 ${last ? "" : "shrink-0"}`}>
              {it.href && !last ? (
                <Link href={it.href} className="rounded-[4px] hover:text-text-primary transition-colors">
                  {it.label}
                </Link>
              ) : (
                <span aria-current={last ? "page" : undefined} className={`truncate ${last ? "text-text-primary font-medium" : ""}`}>
                  {it.label}
                </span>
              )}
              {!last && <ChevronRight size={12} className="text-text-tertiary shrink-0" aria-hidden />}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/**
 * Capçalera de pàgina: molles, icona, títol, subtítol, metadades (badges) i
 * accions a la dreta. Sobre el fons de la pàgina, sense targeta.
 */
export function PageHeader({
  title,
  subtitle,
  eyebrow,
  icon,
  meta,
  actions,
  breadcrumb,
  as: Titol = "h1",
  className = "",
}: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  eyebrow?: React.ReactNode;
  icon?: React.ReactNode;
  /** Fila de badges / metadades sota el títol */
  meta?: React.ReactNode;
  actions?: React.ReactNode;
  breadcrumb?: Breadcrumb[];
  as?: "h1" | "h2";
  className?: string;
}) {
  return (
    <header className={`space-y-10 ${className}`}>
      {breadcrumb && <Breadcrumbs items={breadcrumb} />}
      <div className="flex flex-wrap items-start gap-x-16 gap-y-12">
        {icon && (
          <span className="w-[40px] h-[40px] rounded-card bg-brand text-white flex items-center justify-center shrink-0 shadow-card" aria-hidden>
            {icon}
          </span>
        )}
        <div className="flex-1 min-w-[200px]">
          {eyebrow && <p className="text-[10px] font-bold uppercase tracking-[1.5px] text-text-secondary mb-2">{eyebrow}</p>}
          <Titol className={`${Titol === "h1" ? "text-[20px] sm:text-[22px]" : "text-[17px]"} font-bold tracking-[-0.3px] text-text-primary leading-tight`}>
            {title}
          </Titol>
          {subtitle && <p className="text-[13px] text-text-secondary mt-4 leading-relaxed max-w-[720px]">{subtitle}</p>}
          {meta && <div className="flex flex-wrap items-center gap-6 mt-8">{meta}</div>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-8 shrink-0 max-w-full">{actions}</div>}
      </div>
    </header>
  );
}

/** Capçalera d'una secció dins d'una pàgina (títol 15px, comptador, descripció i accions). */
export function SectionHeader({
  title,
  count,
  description,
  icon,
  actions,
  id,
  as: Titol = "h2",
  className = "",
}: {
  title: React.ReactNode;
  count?: number | null;
  description?: React.ReactNode;
  icon?: React.ReactNode;
  actions?: React.ReactNode;
  id?: string;
  as?: "h2" | "h3";
  className?: string;
}) {
  return (
    <div className={`flex flex-wrap items-end justify-between gap-x-12 gap-y-10 ${className}`}>
      <div className="min-w-0 max-w-[680px]">
        <Titol id={id} className="flex items-center gap-8 text-[15px] font-semibold text-text-primary leading-snug">
          {icon && <span className="text-text-tertiary shrink-0" aria-hidden>{icon}</span>}
          {title}
          {count !== undefined && count !== null && <CountBadge value={count} />}
        </Titol>
        {description && <p className="text-[12px] text-text-secondary mt-3 leading-relaxed">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-8">{actions}</div>}
    </div>
  );
}

/** Etiqueta de secció petita en majúscules (agrupa blocs de contingut). */
export function SectionLabel({ children, right, className = "" }: { children: React.ReactNode; right?: React.ReactNode; className?: string }) {
  return (
    <div className={`flex items-center gap-8 ${className}`}>
      <p className="flex-1 flex items-center gap-6 text-[11px] font-bold uppercase tracking-[1.2px] text-text-secondary">{children}</p>
      {right}
    </div>
  );
}

/** Comptador en píndola (al costat dels títols). */
export function CountBadge({ value, className = "" }: { value: number; className?: string }) {
  return (
    <span className={`min-w-[22px] h-[20px] px-6 inline-flex items-center justify-center rounded-pill bg-slate-100 border border-border text-[11px] font-semibold text-text-secondary tabular-nums ${className}`}>
      {value.toLocaleString("ca-ES")}
    </span>
  );
}

/**
 * Targeta de secció: superfície blanca amb capçalera opcional (títol, icona,
 * descripció, accions) i peu opcional. `tone="danger"` per a zones perilloses.
 */
export function SectionCard({
  title,
  description,
  icon,
  actions,
  footer,
  children,
  padded = true,
  tone = "default",
  as: Tag = "section",
  className = "",
  bodyClassName = "",
  id,
  onSubmitForm,
}: {
  title?: React.ReactNode;
  description?: React.ReactNode;
  icon?: React.ReactNode;
  actions?: React.ReactNode;
  footer?: React.ReactNode;
  /** Amb as="form": gestor de l'enviament */
  onSubmitForm?: React.FormEventHandler<HTMLFormElement>;
  children?: React.ReactNode;
  /** false: el cos no té marge (taules, llistes de vora a vora) */
  padded?: boolean;
  tone?: "default" | "danger" | "muted";
  as?: "section" | "div" | "form" | "article";
  className?: string;
  bodyClassName?: string;
  id?: string;
}) {
  const tones = {
    default: "border-border bg-surface shadow-card",
    danger: "border-red-200 bg-surface shadow-card",
    muted: "border-border bg-background",
  } as const;
  const autoId = useId();
  const titleId = `${id ?? autoId}-titol`;
  return (
    <Tag
      className={`rounded-card border ${tones[tone]} min-w-0 ${className}`}
      aria-labelledby={title ? titleId : undefined}
      {...((Tag === "form" && onSubmitForm ? { onSubmit: onSubmitForm } : {}) as React.HTMLAttributes<HTMLElement>)}
    >
      {(title || actions) && (
        <div className={`flex flex-wrap items-start justify-between gap-x-12 gap-y-8 px-16 sm:px-20 pt-14 ${padded ? "pb-0" : "pb-12 border-b border-border"}`}>
          <div className="min-w-0 flex-1 basis-[200px]">
            {title && (
              <h2 id={titleId} className={`flex items-center gap-8 text-[14px] font-semibold leading-snug ${tone === "danger" ? "text-red-700" : "text-text-primary"}`}>
                {icon && <span className={tone === "danger" ? "text-red-600" : "text-text-tertiary"} aria-hidden>{icon}</span>}
                {title}
              </h2>
            )}
            {description && <p className="text-[12px] text-text-secondary mt-3 leading-relaxed">{description}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-6 shrink-0">{actions}</div>}
        </div>
      )}
      <div className={`${padded ? "px-16 sm:px-20 py-14" : ""} ${bodyClassName}`}>{children}</div>
      {footer && <div className="flex flex-wrap items-center justify-end gap-8 px-16 sm:px-20 py-12 border-t border-border bg-background/60 rounded-b-card">{footer}</div>}
    </Tag>
  );
}

/** Llista de definicions (etiqueta / valor) en graella. */
export function DescriptionList({
  items,
  columns = 2,
  className = "",
}: {
  items: Array<{ label: string; value: React.ReactNode; full?: boolean } | null | false | undefined>;
  columns?: 1 | 2 | 3;
  className?: string;
}) {
  const cols = { 1: "grid-cols-1", 2: "grid-cols-2", 3: "grid-cols-2 sm:grid-cols-3" } as const;
  return (
    <dl className={`grid ${cols[columns]} gap-x-16 gap-y-12 ${className}`}>
      {items.filter(Boolean).map((it) => {
        const { label, value, full } = it as { label: string; value: React.ReactNode; full?: boolean };
        return (
          <div key={label} className={`min-w-0 ${full ? "col-span-full" : ""}`}>
            <dt className="text-[11px] font-medium text-text-secondary">{label}</dt>
            <dd className="text-[13px] text-text-primary mt-2 break-words">{value === null || value === undefined || value === "" ? <span className="text-text-tertiary">—</span> : value}</dd>
          </div>
        );
      })}
    </dl>
  );
}
