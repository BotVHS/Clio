"use client";

/**
 * Primitives de taula de dades del mòdul Parlament: contenidor amb capçalera
 * enganxosa, capçaleres ordenables (aria-sort), files clicables accessibles i
 * llista de targetes per a mòbil. Patró: <DataTable> a partir de `md`, i
 * <CardList> a mòbil amb les mateixes dades.
 */

import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";

export type SortDir = "asc" | "desc";
export interface SortState<K extends string = string> {
  key: K;
  dir: SortDir;
}

const collator = new Intl.Collator("ca", { sensitivity: "base", numeric: true });

/**
 * Ordenació de files al client. `accessors` dona el valor comparable de cada
 * columna; els buits (null/"") van sempre al final.
 */
export function useSort<T, K extends string>(
  rows: T[],
  accessors: Record<K, (row: T) => string | number | null | undefined>,
  initial: SortState<K>
) {
  const [sort, setSort] = useState<SortState<K>>(initial);
  const sorted = useMemo(() => {
    const get = accessors[sort.key];
    if (!get) return rows;
    const mult = sort.dir === "asc" ? 1 : -1;
    return [...rows].sort((a, b) => {
      const va = get(a);
      const vb = get(b);
      const ea = va === null || va === undefined || va === "";
      const eb = vb === null || vb === undefined || vb === "";
      if (ea || eb) return ea === eb ? 0 : ea ? 1 : -1;
      if (typeof va === "number" && typeof vb === "number") return (va - vb) * mult;
      return collator.compare(String(va), String(vb)) * mult;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, sort]);
  const toggle = (key: K) => setSort((s) => (s.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: "asc" }));
  return { sorted, sort, setSort, toggle };
}

/** Contenidor de taula: vora, ombra, scroll horitzontal i (opcional) vertical amb capçalera enganxosa. */
export function DataTable({
  children,
  maxHeight,
  label,
  className = "",
}: {
  children: React.ReactNode;
  /** Alçada màxima (CSS) per fer scroll vertical intern amb la capçalera fixa */
  maxHeight?: string;
  /** Nom accessible de la taula */
  label?: string;
  className?: string;
}) {
  return (
    <div className={`rounded-card border border-border bg-surface shadow-card overflow-auto overscroll-contain ${className}`} style={maxHeight ? { maxHeight } : undefined}>
      <table className="w-full text-[13px] border-separate border-spacing-0" aria-label={label}>
        {children}
      </table>
    </div>
  );
}

/** Capçalera enganxosa (thead). */
export function THead({ children }: { children: React.ReactNode }) {
  return <thead className="sticky top-0 z-[1] bg-background/95 backdrop-blur-sm">{children}</thead>;
}

const TH_CLS = "text-left text-[11px] font-semibold text-text-secondary px-12 h-[36px] border-b border-border whitespace-nowrap first:pl-16 last:pr-16";

/** Cel·la de capçalera simple. */
export function Th({ children, className = "", align = "left" }: { children?: React.ReactNode; className?: string; align?: "left" | "right" | "center" }) {
  return (
    <th scope="col" className={`${TH_CLS} ${align === "right" ? "text-right" : align === "center" ? "text-center" : ""} ${className}`}>
      {children}
    </th>
  );
}

/** Cel·la de capçalera ordenable: botó accessible amb aria-sort a la cel·la. */
export function SortTh<K extends string>({
  label,
  sortKey,
  sort,
  onSort,
  className = "",
  align = "left",
}: {
  label: string;
  sortKey: K;
  sort: SortState<K>;
  onSort: (key: K) => void;
  className?: string;
  align?: "left" | "right";
}) {
  const active = sort.key === sortKey;
  const Icon = !active ? ArrowUpDown : sort.dir === "asc" ? ArrowUp : ArrowDown;
  return (
    <th
      scope="col"
      aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}
      className={`${TH_CLS} ${align === "right" ? "text-right" : ""} ${className}`}
    >
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        className={`group inline-flex items-center gap-4 -mx-4 px-4 h-[24px] rounded-[6px] hover:text-text-primary hover:bg-slate-100 transition-colors ${active ? "text-text-primary" : ""}`}
      >
        {label}
        <Icon size={12} className={active ? "text-brand" : "text-text-tertiary opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100"} aria-hidden />
      </button>
    </th>
  );
}

/**
 * Fila de dades. Amb `onActivate` és clicable i accessible amb teclat
 * (Enter/Espai) i mostra el focus.
 */
export function Tr({
  children,
  onActivate,
  selected,
  muted,
  label,
  className = "",
}: {
  children: React.ReactNode;
  onActivate?: () => void;
  selected?: boolean;
  muted?: boolean;
  /** Nom accessible de la fila quan és clicable */
  label?: string;
  className?: string;
}) {
  return (
    <tr
      onClick={onActivate}
      onKeyDown={
        onActivate
          ? (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onActivate();
              }
            }
          : undefined
      }
      tabIndex={onActivate ? 0 : undefined}
      aria-label={label}
      aria-selected={selected || undefined}
      className={`group/row ${onActivate ? "cursor-pointer" : ""} ${selected ? "bg-brand-light/60" : "hover:bg-slate-50"} focus-visible:outline-none focus-visible:bg-brand-light/50 focus-visible:shadow-[inset_3px_0_0_#0f4c81] transition-colors ${
        muted ? "text-text-secondary" : ""
      } ${className}`}
    >
      {children}
    </tr>
  );
}

/** Cel·la de dades. */
export function Td({ children, className = "", align = "left" }: { children?: React.ReactNode; className?: string; align?: "left" | "right" | "center" }) {
  return (
    <td className={`px-12 py-10 border-b border-border group-last/row:border-b-0 first:pl-16 last:pr-16 align-middle ${align === "right" ? "text-right" : align === "center" ? "text-center" : ""} ${className}`}>
      {children}
    </td>
  );
}

/** Llista de targetes (alternativa mòbil a la taula). */
export function CardList({ children, label, className = "" }: { children: React.ReactNode; label?: string; className?: string }) {
  return (
    <ul aria-label={label} className={`rounded-card border border-border bg-surface shadow-card divide-y divide-border overflow-hidden ${className}`}>
      {children}
    </ul>
  );
}

/** Element de la llista de targetes; amb `onActivate` és un botó a tota l'amplada. */
export function CardListItem({ children, onActivate, muted, label }: { children: React.ReactNode; onActivate?: () => void; muted?: boolean; label?: string }) {
  if (!onActivate) return <li className={`px-14 py-12 ${muted ? "opacity-70" : ""}`}>{children}</li>;
  return (
    <li>
      <button
        type="button"
        onClick={onActivate}
        aria-label={label}
        className={`w-full text-left px-14 py-12 min-h-[56px] hover:bg-slate-50 active:bg-slate-100 focus-visible:outline-none focus-visible:bg-brand-light/50 transition-colors ${muted ? "opacity-70" : ""}`}
      >
        {children}
      </button>
    </li>
  );
}

/** Text de recompte de resultats ("24 de 135"), anunciat als lectors de pantalla. */
export function ResultCount({ shown, total, noun, className = "" }: { shown: number; total: number; noun?: string; className?: string }) {
  return (
    <p className={`text-[12px] text-text-secondary tabular-nums whitespace-nowrap ${className}`} aria-live="polite">
      {shown === total ? (
        <>{total.toLocaleString("ca-ES")}{noun ? ` ${noun}` : ""}</>
      ) : (
        <>
          <span className="font-semibold text-text-primary">{shown.toLocaleString("ca-ES")}</span> de {total.toLocaleString("ca-ES")}{noun ? ` ${noun}` : ""}
        </>
      )}
    </p>
  );
}
