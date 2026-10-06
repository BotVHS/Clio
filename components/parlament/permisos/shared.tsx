"use client";

/**
 * Peces compartides de les pantalles de permisos que ja coneixen el contracte:
 * subnavegació (Rols · Membres · Permisos), selector de color, editor d'àmbit,
 * «empremta» d'accés d'un rol i estat d'error/permís de les càrregues.
 */

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useId, useMemo, useState } from "react";
import { Check, HelpCircle, ShieldCheck, Users } from "lucide-react";
import { COLORS_ROL, NIVELL_INFO, type Ambit, type AreaDef, type ColorRol, type NivellPermis } from "@/lib/parlament-permisos-contracte";
import { ErrorState, NoPermission, SearchInput } from "../ui";
import { ApiError } from "./api";
import { normalitza } from "./format";
import { COLOR_HEX, COLOR_LABEL, rangNivell, type OrganOpt, type TipologiaOpt } from "./model";
import { rampa } from "./primitives";

// ─── Subnavegació ────────────────────────────────────────────────────────────

export function PermisosNav({ basePath }: { basePath: string }) {
  const path = usePathname() ?? "";
  const items = [
    { href: `${basePath}/rols`, label: "Rols", icon: ShieldCheck },
    { href: `${basePath}/membres`, label: "Membres", icon: Users },
    { href: `${basePath}/permisos`, label: "Per què? i permisos efectius", short: "Per què?", icon: HelpCircle },
  ];
  return (
    <nav aria-label="Seccions de permisos" className="-mx-4 overflow-x-auto">
      <ul className="inline-flex p-[3px] mx-4 gap-2 rounded-small bg-slate-100 border border-border">
        {items.map((it) => {
          const on = path === it.href || path.startsWith(`${it.href}/`);
          const Icon = it.icon;
          return (
            <li key={it.href}>
              <Link
                href={it.href}
                aria-current={on ? "page" : undefined}
                className={`inline-flex items-center gap-6 h-[30px] px-12 rounded-[6px] text-[12px] font-semibold whitespace-nowrap transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 ${
                  on ? "bg-surface text-text-primary shadow-card" : "text-text-secondary hover:text-text-primary"
                }`}
              >
                <Icon size={13} className={on ? "text-brand" : "text-text-tertiary"} aria-hidden />
                {it.short ? (
                  <>
                    <span className="sm:hidden">{it.short}</span>
                    <span className="hidden sm:inline">{it.label}</span>
                  </>
                ) : (
                  it.label
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

// ─── Color ───────────────────────────────────────────────────────────────────

export function ColorPicker({ value, onChange, label = "Color" }: { value: ColorRol | null; onChange: (c: ColorRol) => void; label?: string }) {
  const id = useId();
  return (
    <div>
      <span id={id} className="block text-[11px] font-semibold uppercase tracking-[0.6px] text-text-secondary mb-5">{label}</span>
      <div role="radiogroup" aria-labelledby={id} className="flex flex-wrap gap-6">
        {COLORS_ROL.map((c, i) => {
          const on = value === c;
          return (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={COLOR_LABEL[c]}
              title={COLOR_LABEL[c]}
              tabIndex={on || (!value && i === 0) ? 0 : -1}
              onClick={() => onChange(c)}
              onKeyDown={(e) => {
                const d = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
                if (!d) return;
                e.preventDefault();
                const n = (i + d + COLORS_ROL.length) % COLORS_ROL.length;
                onChange(COLORS_ROL[n]);
                (e.currentTarget.parentElement?.children[n] as HTMLElement | undefined)?.focus();
              }}
              className={`w-[32px] h-[32px] rounded-small flex items-center justify-center transition-shadow motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60 focus-visible:ring-offset-2 ${on ? "ring-2 ring-offset-2 ring-slate-800" : ""}`}
              style={{ background: COLOR_HEX[c] }}
            >
              {on && <Check size={14} className="text-white" strokeWidth={3} aria-hidden />}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ─── Àmbit ───────────────────────────────────────────────────────────────────

/** Editor d'àmbit: xips commutables d'òrgans i tipologies, amb cerca. Buit = tot. */
export function AmbitEditor({
  value,
  onChange,
  organs,
  tipologies,
  dimensions = ["organ", "tipologia"],
  disabled,
}: {
  value: Ambit | null;
  onChange: (a: Ambit | null) => void;
  organs: OrganOpt[];
  tipologies: TipologiaOpt[];
  dimensions?: Array<"organ" | "tipologia">;
  disabled?: boolean;
}) {
  const [q, setQ] = useState("");
  const nq = normalitza(q);
  const selO = new Set(value?.organs ?? []);
  const selT = new Set(value?.tipologies ?? []);
  const fo = useMemo(() => organs.filter((o) => !nq || normalitza(`${o.nom} ${o.sigla ?? ""} ${o.codi}`).includes(nq)), [organs, nq]);
  const ft = useMemo(() => tipologies.filter((t) => !nq || normalitza(`${t.codi} ${t.nom ?? ""}`).includes(nq)), [tipologies, nq]);

  function set(o: Set<string>, t: Set<string>) {
    const a: Ambit = {};
    if (o.size) a.organs = Array.from(o);
    if (t.size) a.tipologies = Array.from(t);
    onChange(o.size || t.size ? a : null);
  }
  const toggle = (s: Set<string>, k: string) => {
    const n = new Set(s);
    if (n.has(k)) n.delete(k);
    else n.add(k);
    return n;
  };

  const chip = (on: boolean, label: string, title: string, onClick: () => void, key: string) => (
    <button
      key={key}
      type="button"
      aria-pressed={on}
      title={title}
      disabled={disabled}
      onClick={onClick}
      className={`inline-flex items-center gap-4 h-[28px] px-8 rounded-[6px] border text-[12px] font-medium max-w-full transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 disabled:opacity-50 ${
        on ? "bg-brand-light border-brand/40 text-brand" : "bg-surface border-border text-text-secondary hover:border-slate-300 hover:text-text-primary"
      }`}
    >
      {on && <Check size={11} strokeWidth={3} aria-hidden />}
      <span className="truncate">{label}</span>
    </button>
  );

  return (
    <div className="space-y-10">
      <div className="flex flex-wrap items-center gap-8">
        <SearchInput value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filtra òrgans o tipologies" aria-label="Filtra òrgans o tipologies" wrapperClassName="flex-1 min-w-[180px]" />
        <span className="text-[12px] text-text-secondary">
          {selO.size + selT.size === 0 ? "Sense restricció: tot l'espai" : `${selO.size + selT.size} seleccionats`}
        </span>
        {selO.size + selT.size > 0 && !disabled && (
          <button type="button" onClick={() => onChange(null)} className="text-[12px] font-medium text-brand hover:underline">
            Treure la restricció
          </button>
        )}
      </div>
      {dimensions.includes("organ") && (
        <fieldset>
          <legend className="text-[10px] font-bold uppercase tracking-[1.5px] text-text-tertiary mb-6">Òrgans i comissions</legend>
          <div className="flex flex-wrap gap-6 max-h-[160px] overflow-y-auto p-1">
            {fo.length === 0 ? <span className="text-[12px] text-text-tertiary">Cap òrgan coincideix.</span> : fo.map((o) => chip(selO.has(o.codi), o.sigla || o.nom, o.nom, () => set(toggle(selO, o.codi), selT), o.codi))}
          </div>
        </fieldset>
      )}
      {dimensions.includes("tipologia") && tipologies.length > 0 && (
        <fieldset>
          <legend className="text-[10px] font-bold uppercase tracking-[1.5px] text-text-tertiary mb-6">Tipologies d&apos;iniciativa</legend>
          <div className="flex flex-wrap gap-6 max-h-[120px] overflow-y-auto p-1">
            {ft.map((t) => chip(selT.has(t.codi), t.codi, t.nom ?? t.codi, () => set(selO, toggle(selT, t.codi)), t.codi))}
          </div>
        </fieldset>
      )}
    </div>
  );
}

// ─── Empremta d'accés ────────────────────────────────────────────────────────

/** Tira de quadrets (un per funcionalitat, agrupats per àrea) amb la rampa de nivells. */
export function AccessStrip({ cataleg, nivells, className = "" }: { cataleg: AreaDef[]; nivells: Record<string, NivellPermis>; className?: string }) {
  const total = cataleg.reduce((n, a) => n + a.funcionalitats.length, 0);
  const amb = cataleg.reduce((n, a) => n + a.funcionalitats.filter((f) => rangNivell(nivells[f.clau]) > 0).length, 0);
  return (
    <span className={`inline-flex items-center gap-8 ${className}`}>
      <span className="inline-flex items-center gap-3" role="img" aria-label={`${amb} de ${total} funcionalitats amb accés`}>
        {cataleg.map((a) => (
          <span key={a.clau} className="inline-flex gap-[2px]">
            {a.funcionalitats.map((f) => {
              const n = nivells[f.clau] ?? "CAP";
              return <span key={f.clau} title={`${f.label}: ${NIVELL_INFO[n].label}`} className={`w-[6px] h-[14px] rounded-[2px] ${rampa(rangNivell(n)).cell} ${n === "CAP" ? "border border-slate-200" : ""}`} />;
            })}
          </span>
        ))}
      </span>
      <span className="text-[11px] text-text-secondary tabular-nums whitespace-nowrap">
        {amb}/{total}
      </span>
    </span>
  );
}

// ─── Error de càrrega ────────────────────────────────────────────────────────

export function LoadError({ error, onRetry, what }: { error: Error; onRetry: () => void; what: string }) {
  if (error instanceof ApiError && (error.code === "FORBIDDEN" || error.status === 403)) {
    return <NoPermission>{error.message || `El teu rol no permet veure ${what}.`}</NoPermission>;
  }
  return <ErrorState title={`No s'han pogut carregar ${what}`} message={error.message} onRetry={onRetry} />;
}
