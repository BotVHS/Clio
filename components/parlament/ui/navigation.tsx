"use client";

/**
 * Navegació i filtres del mòdul Parlament: barra de pestanyes (enllaços amb
 * fletxes de teclat i tractament «Properament»), control segmentat, barra de
 * filtres, selector de filtre i xip de filtre.
 */

import { useEffect, useRef } from "react";
import Link from "next/link";
import { ChevronDown, X, type LucideIcon } from "lucide-react";
import { ProperamentBadge } from "./badges";

export interface TabItem {
  key: string;
  href: string;
  label: string;
  icon?: LucideIcon;
  active?: boolean;
  /** No disponible encara: es mostra apagada i no és navegable */
  properament?: boolean;
  /** Grup visual (les pestanyes d'un grup diferent se separen amb un divisor) */
  group?: string;
  count?: number;
}

/**
 * Barra de pestanyes de navegació. A mòbil fa scroll horitzontal i manté la
 * pestanya activa visible; amb teclat, les fletxes esquerra/dreta i Inici/Fi
 * mouen el focus entre pestanyes.
 */
export function TabNav({ items, label, className = "" }: { items: TabItem[]; label: string; className?: string }) {
  const navRef = useRef<HTMLElement>(null);
  const activeRef = useRef<HTMLAnchorElement>(null);
  const activeKey = items.find((t) => t.active)?.key;
  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [activeKey]);

  function onKeyDown(e: React.KeyboardEvent) {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
    const links = Array.from(navRef.current?.querySelectorAll<HTMLAnchorElement>("a[data-tab]") ?? []);
    const i = links.indexOf(document.activeElement as HTMLAnchorElement);
    if (i < 0) return;
    e.preventDefault();
    const next = e.key === "Home" ? 0 : e.key === "End" ? links.length - 1 : (i + (e.key === "ArrowRight" ? 1 : -1) + links.length) % links.length;
    links[next]?.focus();
  }

  return (
    <nav ref={navRef} aria-label={label} onKeyDown={onKeyDown} className={`relative border-b border-border ${className}`}>
      <ul className="flex items-stretch gap-2 overflow-x-auto hide-scrollbar -mx-16 px-16 sm:mx-0 sm:px-0">
        {items.map((t, i) => {
          const Icon = t.icon;
          const prev = items[i - 1];
          const divider = prev && prev.group !== t.group;
          return (
            <li key={t.key} className="relative flex items-stretch shrink-0">
              {divider && <span aria-hidden className="w-px bg-border my-10 mx-6" />}
              {t.properament ? (
                <span
                  aria-disabled="true"
                  title={`${t.label}: properament`}
                  className="flex items-center gap-6 px-10 h-[40px] text-[13px] whitespace-nowrap font-medium text-text-tertiary cursor-not-allowed select-none"
                >
                  {Icon && <Icon size={14} aria-hidden />}
                  {t.label}
                  <ProperamentBadge compact />
                </span>
              ) : (
                <Link
                  data-tab
                  href={t.href}
                  ref={t.active ? activeRef : undefined}
                  aria-current={t.active ? "page" : undefined}
                  className={`relative flex items-center gap-6 px-10 h-[40px] text-[13px] whitespace-nowrap rounded-t-small transition-colors motion-reduce:transition-none ${
                    t.active ? "text-text-primary font-semibold" : "font-medium text-text-secondary hover:text-text-primary hover:bg-slate-100/70"
                  }`}
                >
                  {Icon && <Icon size={14} className={t.active ? "text-brand" : "text-text-tertiary"} aria-hidden />}
                  {t.label}
                  {t.count !== undefined && (
                    <span className="min-w-[18px] h-[16px] px-4 rounded-pill bg-slate-100 text-[10px] font-semibold text-text-secondary tabular-nums inline-flex items-center justify-center">{t.count}</span>
                  )}
                  <span className={`absolute left-6 right-6 -bottom-px h-[2px] rounded-full ${t.active ? "bg-brand" : "bg-transparent"}`} aria-hidden />
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Control segmentat (vista, mode): grup de botons amb aria-pressed. */
export function SegmentedControl<K extends string>({
  options,
  value,
  onChange,
  label,
  size = "md",
  className = "",
}: {
  options: Array<{ value: K; label: string; icon?: React.ReactNode; count?: number }>;
  value: K;
  onChange: (v: K) => void;
  label: string;
  size?: "sm" | "md";
  className?: string;
}) {
  return (
    <div role="group" aria-label={label} className={`inline-flex p-[3px] gap-2 rounded-small bg-slate-100 border border-border ${className}`}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(o.value)}
            className={`inline-flex items-center gap-6 ${size === "sm" ? "h-[26px] px-10 text-[12px]" : "h-[30px] px-12 text-[12px]"} rounded-[6px] font-semibold whitespace-nowrap transition-colors motion-reduce:transition-none ${
              on ? "bg-surface text-text-primary shadow-card" : "text-text-secondary hover:text-text-primary"
            }`}
          >
            {o.icon}
            {o.label}
            {o.count !== undefined && <span className="text-[11px] font-medium text-text-tertiary tabular-nums">{o.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

/** Barra de filtres: a mòbil els controls ocupen tota l'amplada; `right` queda alineat a la dreta. */
export function FilterBar({ children, right, className = "" }: { children: React.ReactNode; right?: React.ReactNode; className?: string }) {
  return (
    <div className={`flex flex-wrap items-center gap-8 ${className}`}>
      {children}
      {right && <div className="ml-auto flex items-center gap-8">{right}</div>}
    </div>
  );
}

/** Selector de filtre compacte (32px), amb etiqueta accessible i estat actiu. */
export function FilterSelect({
  label,
  value,
  onChange,
  children,
  active,
  className = "",
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  children: React.ReactNode;
  /** Ressalta el selector quan filtra (valor diferent del per defecte) */
  active?: boolean;
  className?: string;
}) {
  return (
    <span className={`relative inline-flex ${className}`}>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-label={label}
        className={`appearance-none w-full h-[32px] pl-10 pr-28 rounded-small border text-[12px] font-medium cursor-pointer transition-colors outline-none focus:ring-[3px] focus:ring-brand/15 focus:border-brand/60 ${
          active ? "border-brand/30 bg-brand-light text-brand" : "border-border bg-surface text-text-primary hover:border-slate-300"
        }`}
      >
        {children}
      </select>
      <ChevronDown size={14} className={`absolute right-8 top-1/2 -translate-y-1/2 pointer-events-none ${active ? "text-brand" : "text-text-tertiary"}`} aria-hidden />
    </span>
  );
}

/** Xip de filtre activable (aria-pressed). Amb `onRemove`, mostra una creu per treure'l. */
export function FilterChip({
  active,
  onClick,
  onRemove,
  children,
}: {
  active?: boolean;
  onClick?: () => void;
  onRemove?: () => void;
  children: React.ReactNode;
}) {
  return (
    <span className={`inline-flex items-center h-[32px] rounded-small border text-[12px] font-medium transition-colors ${active ? "border-brand/30 bg-brand-light text-brand" : "border-border bg-surface text-text-secondary hover:text-text-primary hover:border-slate-300"}`}>
      <button type="button" aria-pressed={active} onClick={onClick} className="inline-flex items-center gap-6 h-full px-10 rounded-small">
        {children}
      </button>
      {onRemove && (
        <button type="button" onClick={onRemove} aria-label="Treure el filtre" className="h-full pr-8 pl-2 rounded-small opacity-70 hover:opacity-100">
          <X size={12} aria-hidden />
        </button>
      )}
    </span>
  );
}
