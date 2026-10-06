"use client";

/**
 * Matriu de permisos jeràrquica: àrea → funcionalitat (nivell) → accions
 * (excepcions per acció). Genèrica sobre un model de vista (`MatrixArea`):
 * l'adaptador del contracte de l'API la construeix a partir del catàleg.
 *
 * - Escriptori: graella amb una columna per nivell (cel·les de ràdio).
 * - Mòbil: acordió per àrea i control segmentat a tota l'amplada.
 * - Cerca, accions massives per àrea, marques de canvis (diff) i guarda
 *   d'escalada (`maxRank`).
 */

import { useMemo, useState } from "react";
import { Check, ChevronDown, ChevronRight, Lock, MoreHorizontal, RotateCcw, SearchX } from "lucide-react";
import { MenuItem, MenuLabel, Popover, ProperamentBadge } from "../ui";
import { normalitza } from "./format";
import { LevelControl, rampa, type LevelOption } from "./primitives";

export type ActionOverride = "allow" | "deny";

export interface MatrixAction {
  key: string;
  label: string;
  description?: string;
  /** Nivell de la funcionalitat que ja inclou l'acció */
  level: string;
}

export interface MatrixFeature<K extends string = string> {
  key: string;
  label: string;
  description?: string;
  /** Nivells aplicables a la funcionalitat (subconjunt ordenat de `levels`) */
  levels: K[];
  actions?: MatrixAction[];
  properament?: boolean;
}

export interface MatrixArea<K extends string = string> {
  key: string;
  label: string;
  description?: string;
  features: MatrixFeature<K>[];
}

export interface PermissionMatrixProps<K extends string> {
  areas: MatrixArea<K>[];
  /** Tots els nivells, ordenats per rang (Cap, Veure, Editar, Gestionar) */
  levels: LevelOption<K>[];
  value: Record<string, K>;
  /** Valor desat (per marcar els canvis) */
  baseline?: Record<string, K>;
  onChange?: (patch: Record<string, K>) => void;
  actionOverrides?: Record<string, ActionOverride>;
  baselineOverrides?: Record<string, ActionOverride>;
  onActionOverride?: (actionKey: string, v: ActionOverride | null) => void;
  /** Rang màxim concedible per funcionalitat (guarda d'escalada) */
  maxRank?: (featureKey: string) => number | undefined;
  readOnly?: boolean;
  query?: string;
  /** Àrees obertes inicialment (per defecte, la primera) */
  defaultOpen?: string[];
}

export function PermissionMatrix<K extends string>({
  areas,
  levels,
  value,
  baseline,
  onChange,
  actionOverrides = {},
  baselineOverrides,
  onActionOverride,
  maxRank,
  readOnly,
  query = "",
  defaultOpen,
}: PermissionMatrixProps<K>) {
  const [open, setOpen] = useState<Set<string>>(() => new Set(defaultOpen ?? (areas[0] ? [areas[0].key] : [])));
  const [openActions, setOpenActions] = useState<Set<string>>(new Set());
  const q = normalitza(query.trim());
  const rank = useMemo(() => Object.fromEntries(levels.map((l) => [l.key, l.rank])) as Record<string, number>, [levels]);

  const filtered = useMemo(() => {
    if (!q) return areas;
    return areas
      .map((a) => {
        if (normalitza(a.label).includes(q)) return a;
        const features = a.features.filter(
          (f) => normalitza(`${f.label} ${f.description ?? ""}`).includes(q) || f.actions?.some((x) => normalitza(x.label).includes(q))
        );
        return { ...a, features };
      })
      .filter((a) => a.features.length > 0);
  }, [areas, q]);

  if (filtered.length === 0) {
    return (
      <div className="flex flex-col items-center gap-8 py-36 text-center rounded-card border border-dashed border-border bg-surface">
        <SearchX size={20} className="text-text-tertiary" aria-hidden />
        <p className="text-[13px] font-semibold text-text-primary">Cap permís coincideix amb «{query}»</p>
        <p className="text-[12px] text-text-secondary">Prova amb el nom d&apos;una àrea, d&apos;una funcionalitat o d&apos;una acció.</p>
      </div>
    );
  }

  const toggle = (set: Set<string>, key: string) => {
    const n = new Set(set);
    if (n.has(key)) n.delete(key);
    else n.add(key);
    return n;
  };

  return (
    <div className="space-y-10">
      {filtered.map((area) => {
        const isOpen = !!q || open.has(area.key);
        const ambAcces = area.features.filter((f) => (rank[value[f.key]] ?? 0) > 0).length;
        const canvis = baseline ? area.features.filter((f) => value[f.key] !== baseline[f.key]).length : 0;
        const panelId = `area-${area.key}`;
        return (
          <section key={area.key} className="rounded-card border border-border bg-surface shadow-card overflow-hidden">
            <div className="flex items-center gap-8 pr-8">
              <button
                type="button"
                aria-expanded={isOpen}
                aria-controls={panelId}
                onClick={() => setOpen((s) => toggle(s, area.key))}
                className="flex-1 min-w-0 flex items-center gap-10 px-14 py-12 text-left hover:bg-slate-50/70 transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand/50"
              >
                <ChevronDown size={15} className={`text-text-tertiary shrink-0 transition-transform motion-reduce:transition-none ${isOpen ? "" : "-rotate-90"}`} aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-8 flex-wrap">
                    <span className="text-[14px] font-semibold text-text-primary">{area.label}</span>
                    {canvis > 0 && (
                      <span className="inline-flex items-center h-[18px] px-6 rounded-pill bg-amber-50 border border-amber-200 text-[10px] font-semibold text-amber-800 tabular-nums">
                        {canvis} {canvis === 1 ? "canvi" : "canvis"}
                      </span>
                    )}
                  </span>
                  {area.description && <span className="block text-[12px] text-text-secondary truncate">{area.description}</span>}
                </span>
                <AreaMeter n={ambAcces} total={area.features.length} />
              </button>
              {!readOnly && onChange && (
                <Popover
                  align="right"
                  width={220}
                  trigger={(o, t) => (
                    <button
                      type="button"
                      onClick={t}
                      aria-expanded={o}
                      aria-haspopup="menu"
                      aria-label={`Accions massives: ${area.label}`}
                      title="Accions massives"
                      className="w-[32px] h-[32px] rounded-small inline-flex items-center justify-center text-text-tertiary hover:text-text-primary hover:bg-background shrink-0"
                    >
                      <MoreHorizontal size={16} aria-hidden />
                    </button>
                  )}
                >
                  {(close) => (
                    <div role="menu">
                      <MenuLabel>Tota l&apos;àrea a…</MenuLabel>
                      {levels.map((l) => {
                        const bloquejat = maxRank ? area.features.some((f) => f.levels.includes(l.key) && (maxRank(f.key) ?? Infinity) < l.rank) : false;
                        return (
                          <MenuItem
                            key={l.key}
                            role="menuitem"
                            onClick={() => {
                              const patch: Record<string, K> = {};
                              for (const f of area.features) {
                                // Cada funcionalitat pren el nivell demanat o el màxim que admet (i que es pot concedir)
                                const cap = maxRank?.(f.key) ?? Infinity;
                                const aplicables = levels.filter((x) => f.levels.includes(x.key) && x.rank <= Math.min(l.rank, cap));
                                const triat = aplicables[aplicables.length - 1];
                                if (triat) patch[f.key] = triat.key;
                              }
                              onChange(patch);
                              setOpen((s) => new Set(s).add(area.key));
                              close();
                            }}
                          >
                            <span className={`w-[10px] h-[10px] rounded-[3px] ${rampa(Math.round((l.rank / Math.max(1, levels.length - 1)) * 3)).cell}`} aria-hidden />
                            {l.label}
                            {bloquejat && <Lock size={11} className="ml-auto text-text-tertiary" aria-label="Limitat pel teu accés" />}
                          </MenuItem>
                        );
                      })}
                      {baseline && canvis > 0 && (
                        <>
                          <div className="my-4 h-px bg-border" />
                          <MenuItem
                            role="menuitem"
                            onClick={() => {
                              const patch: Record<string, K> = {};
                              for (const f of area.features) if (baseline[f.key] !== undefined) patch[f.key] = baseline[f.key];
                              onChange(patch);
                              close();
                            }}
                          >
                            <RotateCcw size={13} className="text-text-tertiary" aria-hidden /> Desfer els canvis de l&apos;àrea
                          </MenuItem>
                        </>
                      )}
                    </div>
                  )}
                </Popover>
              )}
            </div>

            {isOpen && (
              <div id={panelId} className="border-t border-border">
                {/* Capçalera de columnes (escriptori) */}
                <div className="hidden md:grid grid-cols-[minmax(0,1fr)_repeat(var(--n),76px)] gap-x-4 items-center px-14 h-[32px] bg-background border-b border-border" style={{ ["--n" as string]: levels.length }}>
                  <span className="text-[10px] font-bold uppercase tracking-[1.2px] text-text-tertiary">Funcionalitat</span>
                  {levels.map((l) => (
                    <span key={l.key} className="text-center text-[10px] font-bold uppercase tracking-[1.2px] text-text-tertiary" title={l.hint}>
                      {l.label}
                    </span>
                  ))}
                </div>
                <ul className="divide-y divide-border">
                  {area.features.map((f) => {
                    const v = value[f.key] ?? (f.levels[0] as K);
                    const changed = !!baseline && baseline[f.key] !== undefined && baseline[f.key] !== v;
                    const opts = levels.filter((l) => f.levels.includes(l.key));
                    const cap = maxRank?.(f.key);
                    const showActions = !!q || openActions.has(f.key);
                    const nOverrides = (f.actions ?? []).filter((a) => actionOverrides[a.key]).length;
                    return (
                      <li key={f.key} className={`relative ${changed ? "bg-amber-50/40" : ""}`}>
                        {changed && <span className="absolute left-0 top-0 bottom-0 w-[3px] bg-amber-500" aria-hidden />}
                        <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_auto] gap-x-12 gap-y-8 items-center px-14 py-10">
                          <div className="min-w-0">
                            <p className="flex items-center gap-6 flex-wrap text-[13px] font-medium text-text-primary">
                              {f.label}
                              {f.properament && <ProperamentBadge />}
                              {changed && baseline && (
                                <span className="text-[11px] font-normal text-amber-800">
                                  abans: {levels.find((l) => l.key === baseline[f.key])?.label}
                                  <span className="sr-only">, canvi pendent</span>
                                </span>
                              )}
                            </p>
                            {f.description && <p className="text-[12px] text-text-secondary leading-snug">{f.description}</p>}
                            {f.actions && f.actions.length > 0 && (
                              <button
                                type="button"
                                onClick={() => setOpenActions((s) => toggle(s, f.key))}
                                aria-expanded={showActions}
                                className="mt-4 inline-flex items-center gap-4 h-[24px] -ml-4 px-4 rounded-[6px] text-[12px] font-medium text-brand hover:bg-brand-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50"
                              >
                                <ChevronRight size={12} className={`transition-transform motion-reduce:transition-none ${showActions ? "rotate-90" : ""}`} aria-hidden />
                                {f.actions.length} {f.actions.length === 1 ? "acció" : "accions"}
                                {nOverrides > 0 && <span className="text-text-secondary">· {nOverrides} {nOverrides === 1 ? "excepció" : "excepcions"}</span>}
                              </button>
                            )}
                          </div>
                          {/* Mòbil: segmentat a tota l'amplada */}
                          <div className="md:hidden">
                            <LevelControl
                              options={opts}
                              value={v}
                              onChange={(nv) => onChange?.({ [f.key]: nv } as Record<string, K>)}
                              label={`Nivell d'accés: ${f.label}`}
                              max={cap}
                              disabled={readOnly || !onChange}
                              fullWidth
                            />
                          </div>
                          {/* Escriptori: cel·les alineades amb les columnes */}
                          <div className="hidden md:block">
                            <LevelCells
                              columns={levels}
                              applicable={f.levels}
                              value={v}
                              onChange={(nv) => onChange?.({ [f.key]: nv } as Record<string, K>)}
                              label={`Nivell d'accés: ${f.label}`}
                              max={cap}
                              disabled={readOnly || !onChange}
                            />
                          </div>
                        </div>
                        {showActions && f.actions && (
                          <ActionList
                            actions={f.actions}
                            featureRank={rank[v] ?? 0}
                            levels={levels}
                            overrides={actionOverrides}
                            baseline={baselineOverrides}
                            onChange={readOnly ? undefined : onActionOverride}
                          />
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}

function AreaMeter({ n, total }: { n: number; total: number }) {
  const pct = total ? Math.round((n / total) * 100) : 0;
  return (
    <span className="hidden sm:flex items-center gap-8 shrink-0" title={`${n} de ${total} funcionalitats amb accés`}>
      <span className="text-[11px] text-text-secondary tabular-nums">
        {n}/{total}
      </span>
      <span className="w-[56px] h-[5px] rounded-full bg-slate-100 overflow-hidden" aria-hidden>
        <span className="block h-full rounded-full bg-brand transition-all motion-reduce:transition-none" style={{ width: `${pct}%` }} />
      </span>
    </span>
  );
}

/** Cel·les de ràdio alineades amb les columnes de nivell (escriptori). */
function LevelCells<K extends string>({
  columns,
  applicable,
  value,
  onChange,
  label,
  max,
  disabled,
}: {
  columns: LevelOption<K>[];
  applicable: K[];
  value: K;
  onChange: (v: K) => void;
  label: string;
  max?: number;
  disabled?: boolean;
}) {
  const enabled = (c: LevelOption<K>) => applicable.includes(c.key) && !disabled && (max === undefined || c.rank <= max);
  const move = (from: number, dir: 1 | -1, root: HTMLElement | null) => {
    for (let i = from + dir; i >= 0 && i < columns.length; i += dir) {
      if (enabled(columns[i])) {
        onChange(columns[i].key);
        root?.querySelectorAll<HTMLButtonElement>("[role=radio]")[i]?.focus();
        return;
      }
    }
  };
  return (
    <div role="radiogroup" aria-label={label} className="grid gap-x-4" style={{ gridTemplateColumns: `repeat(${columns.length}, 76px)` }}>
      {columns.map((c, i) => {
        const aplica = applicable.includes(c.key);
        const on = c.key === value;
        const ok = enabled(c);
        const blocked = aplica && !disabled && max !== undefined && c.rank > max;
        const r = rampa(Math.round((c.rank / Math.max(1, columns.length - 1)) * 3));
        if (!aplica) {
          return (
            <span key={c.key} role="radio" aria-checked={false} aria-disabled="true" aria-label={`${c.label}: no aplicable`} className="flex items-center justify-center h-[30px] text-[12px] text-slate-300">
              —
            </span>
          );
        }
        return (
          <button
            key={c.key}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={c.label}
            tabIndex={on ? 0 : -1}
            disabled={!ok && !on}
            title={blocked ? `${c.label}: no pots concedir més accés del que tens` : c.label}
            onClick={() => ok && onChange(c.key)}
            onKeyDown={(e) => {
              const root = (e.currentTarget.parentElement as HTMLElement) ?? null;
              if (e.key === "ArrowRight" || e.key === "ArrowDown") {
                e.preventDefault();
                move(i, 1, root);
              } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
                e.preventDefault();
                move(i, -1, root);
              }
            }}
            className={`group flex items-center justify-center h-[30px] rounded-[6px] transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 ${
              ok ? "hover:bg-slate-100 cursor-pointer" : on ? "cursor-default" : "cursor-not-allowed"
            }`}
          >
            {on ? (
              <span className={`inline-flex items-center justify-center gap-3 h-[22px] min-w-[22px] px-6 rounded-pill text-[10px] font-bold ${c.rank === 0 ? "bg-slate-200 text-slate-700" : r.cell}`}>
                <Check size={11} strokeWidth={3} aria-hidden />
              </span>
            ) : blocked ? (
              <Lock size={11} className="text-text-tertiary" aria-hidden />
            ) : (
              <span className={`w-[14px] h-[14px] rounded-full border-2 ${ok ? "border-slate-300 group-hover:border-brand/60" : "border-slate-200"}`} aria-hidden />
            )}
          </button>
        );
      })}
    </div>
  );
}

/** Excepcions per acció dins d'una funcionalitat: Heretat · Permetre · Denegar. */
function ActionList<K extends string>({
  actions,
  featureRank,
  levels,
  overrides,
  baseline,
  onChange,
}: {
  actions: MatrixAction[];
  featureRank: number;
  levels: LevelOption<K>[];
  overrides: Record<string, ActionOverride>;
  baseline?: Record<string, ActionOverride>;
  onChange?: (key: string, v: ActionOverride | null) => void;
}) {
  type Opt = "inherit" | ActionOverride;
  return (
    <ul className="mx-14 mb-12 rounded-small border border-border bg-background/70 divide-y divide-border">
      {actions.map((a) => {
        const lvl = levels.find((l) => l.key === a.level);
        const perNivell = featureRank >= (lvl?.rank ?? Infinity);
        const ov = overrides[a.key];
        const efectiu = ov ? ov === "allow" : perNivell;
        const changed = !!baseline && (baseline[a.key] ?? null) !== (ov ?? null);
        return (
          <li key={a.key} className="flex flex-col sm:flex-row sm:items-center gap-8 px-12 py-8">
            <div className="flex-1 min-w-0">
              <p className="flex items-center gap-6 text-[12px] font-medium text-text-primary">
                <span className={`w-[16px] h-[16px] rounded-full inline-flex items-center justify-center shrink-0 ${efectiu ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-400"}`} aria-hidden>
                  {efectiu ? <Check size={10} strokeWidth={3} /> : <span className="w-[6px] h-[2px] bg-current rounded" />}
                </span>
                {a.label}
                <span className="sr-only">{efectiu ? "(permesa)" : "(no permesa)"}</span>
                {changed && <span className="text-[10px] font-semibold text-amber-800">· modificat</span>}
              </p>
              <p className="text-[11px] text-text-secondary pl-[22px]">
                {ov ? (ov === "allow" ? "Permesa expressament" : "Denegada expressament") : `Inclosa a partir de «${lvl?.label ?? a.level}»`}
                {a.description ? ` · ${a.description}` : ""}
              </p>
            </div>
            <OverrideControl
              value={(ov ?? "inherit") as Opt}
              disabled={!onChange}
              label={`Excepció per a l'acció ${a.label}`}
              onChange={(v) => onChange?.(a.key, v === "inherit" ? null : v)}
            />
          </li>
        );
      })}
    </ul>
  );
}

function OverrideControl({ value, onChange, label, disabled }: { value: "inherit" | ActionOverride; onChange: (v: "inherit" | ActionOverride) => void; label: string; disabled?: boolean }) {
  const opts: Array<{ v: "inherit" | ActionOverride; l: string; on: string }> = [
    { v: "inherit", l: "Heretat", on: "bg-surface text-text-primary shadow-card" },
    { v: "allow", l: "Permetre", on: "bg-emerald-600 text-white shadow-card" },
    { v: "deny", l: "Denegar", on: "bg-red-600 text-white shadow-card" },
  ];
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex self-start sm:self-auto p-[3px] gap-2 rounded-small border border-border bg-slate-100 shrink-0">
      {opts.map((o, i) => {
        const on = o.v === value;
        return (
          <button
            key={o.v}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on ? 0 : -1}
            disabled={disabled && !on}
            onClick={() => !disabled && onChange(o.v)}
            onKeyDown={(e) => {
              if (disabled) return;
              const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
              if (!d) return;
              e.preventDefault();
              const n = opts[(i + d + opts.length) % opts.length];
              onChange(n.v);
              (e.currentTarget.parentElement?.children[(i + d + opts.length) % opts.length] as HTMLElement | undefined)?.focus();
            }}
            className={`h-[24px] px-8 rounded-[5px] text-[11px] font-semibold transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 ${
              on ? o.on : "text-text-secondary hover:text-text-primary disabled:opacity-50"
            }`}
          >
            {o.l}
          </button>
        );
      })}
    </div>
  );
}

/** Calcula el resum de canvis entre dos mapes de nivells (+ excepcions). */
export function diffNivells<K extends string>(
  base: Record<string, K>,
  next: Record<string, K>,
  rank: (k: K) => number,
  baseOv: Record<string, ActionOverride> = {},
  nextOv: Record<string, ActionOverride> = {}
) {
  let added = 0;
  let removed = 0;
  let changed = 0;
  for (const key of Array.from(new Set([...Object.keys(base), ...Object.keys(next)]))) {
    const a = base[key] ? rank(base[key]) : 0;
    const b = next[key] ? rank(next[key]) : 0;
    if (a === b) continue;
    if (a === 0) added++;
    else if (b === 0) removed++;
    else changed++;
  }
  for (const key of Array.from(new Set([...Object.keys(baseOv), ...Object.keys(nextOv)]))) {
    const a = baseOv[key];
    const b = nextOv[key];
    if (a === b) continue;
    if (b === "allow") added++;
    else if (b === "deny") removed++;
    else changed++;
  }
  return { added, removed, changed };
}
