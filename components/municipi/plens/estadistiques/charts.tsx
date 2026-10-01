"use client";

/**
 * Peces de visualització de la pestanya «Estadístiques», fetes a mà (div/SVG,
 * sense dependències): panell amb alternativa en taula, KPI, barres
 * horitzontals, barra apilada al 100%, columnes apilades amb tooltip, línia,
 * mapa de calor i taula ordenable. Els valors s'etiqueten directament perquè
 * res no depengui del hover (mòbil).
 */

import { useId, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowDown, ArrowUp, ChevronsUpDown, Download, Info, Table2, BarChart3 } from "lucide-react";
import { aCsv } from "@/lib/municipi-plens-stats";
import { descarregaText } from "../ui";

// ─── Panell ──────────────────────────────────────────────────────────────────

export function Panell({
  titol,
  subtitol,
  accions,
  taula,
  csv,
  nota,
  className = "",
  children,
}: {
  /** Pregunta o conclusió */
  titol: React.ReactNode;
  /** Denominador / definició */
  subtitol?: React.ReactNode;
  accions?: React.ReactNode;
  /** Alternativa accessible en taula (botó Gràfic/Taula) */
  taula?: React.ReactNode;
  csv?: { nom: string; capcalera: string[]; files: unknown[][] };
  nota?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  const [veureTaula, setVeureTaula] = useState(false);
  const id = useId();
  return (
    <section aria-labelledby={`${id}-t`} className={`bg-surface border border-border rounded-card shadow-card min-w-0 ${className}`}>
      <header className="flex flex-wrap items-start gap-x-10 gap-y-6 px-16 pt-14 pb-10">
        <div className="min-w-0 flex-1">
          <h3 id={`${id}-t`} className="text-[14px] font-semibold text-text-primary leading-snug">{titol}</h3>
          {subtitol && <p className="text-[11px] text-text-secondary mt-2 leading-relaxed">{subtitol}</p>}
        </div>
        <div className="flex items-center gap-4 shrink-0">
          {accions}
          {taula && (
            <button
              type="button"
              onClick={() => setVeureTaula((v) => !v)}
              aria-pressed={veureTaula}
              className="inline-flex items-center gap-4 h-[26px] px-8 rounded-small border border-border text-[11px] font-medium text-text-secondary hover:text-text-primary hover:bg-slate-50"
            >
              {veureTaula ? <BarChart3 size={12} aria-hidden /> : <Table2 size={12} aria-hidden />}
              {veureTaula ? "Gràfic" : "Taula"}
            </button>
          )}
          {csv && <BotoCsv {...csv} />}
        </div>
      </header>
      <div className="px-16 pb-14">{veureTaula && taula ? taula : children}</div>
      {nota && (
        <p className="flex items-start gap-5 px-16 pb-12 -mt-4 text-[11px] text-text-tertiary leading-relaxed">
          <Info size={11} className="mt-[2px] shrink-0" aria-hidden />
          <span>{nota}</span>
        </p>
      )}
    </section>
  );
}

export function BotoCsv({ nom, capcalera, files }: { nom: string; capcalera: string[]; files: unknown[][] }) {
  return (
    <button
      type="button"
      onClick={() => descarregaText(nom, aCsv(capcalera, files), "text/csv")}
      disabled={files.length === 0}
      title="Descarrega en CSV"
      aria-label={`Descarrega ${nom}`}
      className="inline-flex items-center gap-4 h-[26px] px-8 rounded-small border border-border text-[11px] font-medium text-text-secondary hover:text-text-primary hover:bg-slate-50 disabled:opacity-40"
    >
      <Download size={12} aria-hidden /> CSV
    </button>
  );
}

// ─── KPI ─────────────────────────────────────────────────────────────────────

export function Kpi({
  label,
  valor,
  detall,
  icon,
  avis,
}: {
  label: string;
  valor: React.ReactNode;
  detall?: React.ReactNode;
  icon?: React.ReactNode;
  avis?: boolean;
}) {
  return (
    <div className={`rounded-card border px-14 py-12 min-w-0 ${avis ? "bg-amber-50/60 border-amber-200" : "bg-surface border-border shadow-card"}`}>
      <p className="flex items-center gap-5 text-[10px] font-semibold uppercase tracking-[0.8px] text-text-secondary">
        {icon && <span className="text-text-tertiary" aria-hidden>{icon}</span>}
        <span className="truncate">{label}</span>
      </p>
      <p className="text-[22px] font-bold text-text-primary tabular-nums leading-tight mt-4 truncate">{valor}</p>
      {detall && <p className="text-[11px] text-text-secondary mt-2 leading-snug">{detall}</p>}
    </div>
  );
}

// ─── Llegenda ────────────────────────────────────────────────────────────────

export interface ItemLlegenda {
  key: string;
  label: string;
  color: string;
  ratllat?: boolean;
}

export function Llegenda({ items, className = "" }: { items: ItemLlegenda[]; className?: string }) {
  return (
    <ul className={`flex flex-wrap gap-x-12 gap-y-4 text-[11px] text-text-secondary ${className}`} aria-label="Llegenda">
      {items.map((i) => (
        <li key={i.key} className="inline-flex items-center gap-5">
          <span aria-hidden className="w-[10px] h-[10px] rounded-[3px] shrink-0" style={fonsSerie(i.color, i.ratllat)} />
          {i.label}
        </li>
      ))}
    </ul>
  );
}

/** Fons d'una sèrie; ratllat per a "no identificat" (no depèn només del color). */
export function fonsSerie(color: string, ratllat?: boolean): React.CSSProperties {
  return ratllat
    ? { backgroundColor: color, backgroundImage: "repeating-linear-gradient(45deg, rgba(255,255,255,.55) 0 2px, transparent 2px 5px)" }
    : { backgroundColor: color };
}

// ─── Barres horitzontals (rànquing) ──────────────────────────────────────────

export interface ItemBarra {
  key: string;
  label: React.ReactNode;
  /** Text pla per a aria-label */
  labelText: string;
  sublabel?: React.ReactNode;
  value: number;
  valorText: string;
  color: string;
  ratllat?: boolean;
  href?: string;
  /** Marca de referència (p. ex. % escons) en les mateixes unitats que value */
  referencia?: number;
}

export function BarresH({
  items,
  max,
  ariaLabel,
  buit = "Sense dades",
  amplada = 150,
}: {
  items: ItemBarra[];
  max?: number;
  ariaLabel: string;
  buit?: string;
  /** Amplada de la columna d'etiquetes en px (≥ sm) */
  amplada?: number;
}) {
  const m = max ?? Math.max(0, ...items.map((i) => Math.max(i.value, i.referencia ?? 0)));
  if (items.length === 0) return <p className="text-[12px] text-text-tertiary py-12">{buit}</p>;
  return (
    <ul className="space-y-6" aria-label={ariaLabel}>
      {items.map((i) => {
        const w = m > 0 ? (i.value / m) * 100 : 0;
        const label = (
          <span className="block min-w-0">
            <span className="block truncate text-[12px] text-text-primary font-medium">{i.label}</span>
            {i.sublabel && <span className="block truncate text-[10px] text-text-tertiary">{i.sublabel}</span>}
          </span>
        );
        return (
          <li key={i.key} className="grid grid-cols-1 sm:grid-cols-[var(--w)_1fr] gap-x-10 gap-y-2 items-center" style={{ ["--w" as string]: `${amplada}px` }}>
            {i.href ? (
              <Link href={i.href} className="min-w-0 hover:underline underline-offset-2">{label}</Link>
            ) : (
              label
            )}
            <div className="flex items-center gap-8 min-w-0" aria-label={`${i.labelText}: ${i.valorText}`} role="img">
              <div className="relative flex-1 h-[14px] rounded-r-[4px] bg-slate-100/70">
                <div className="absolute inset-y-0 left-0 rounded-r-[4px]" style={{ width: `${Math.max(w, i.value > 0 ? 0.8 : 0)}%`, ...fonsSerie(i.color, i.ratllat) }} />
                {i.referencia !== undefined && m > 0 && (
                  <div
                    aria-hidden
                    className="absolute -top-[3px] -bottom-[3px] w-[2px] bg-text-primary/70 rounded-full"
                    style={{ left: `calc(${(i.referencia / m) * 100}% - 1px)` }}
                  />
                )}
              </div>
              <span className="text-[11px] tabular-nums text-text-secondary w-[72px] text-right shrink-0">{i.valorText}</span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

// ─── Barra apilada al 100% ───────────────────────────────────────────────────

export interface Segment {
  key: string;
  label: string;
  value: number;
  color: string;
  ratllat?: boolean;
}

export function Barra100({
  segments,
  ariaLabel,
  height = 28,
  etiquetes = true,
  format = (p: number) => `${Math.round(p)} %`,
}: {
  segments: Segment[];
  ariaLabel: string;
  height?: number;
  etiquetes?: boolean;
  format?: (pct: number, value: number) => string;
}) {
  const total = segments.reduce((a, s) => a + Math.max(0, s.value), 0);
  const visibles = segments.filter((s) => s.value > 0);
  const resum = visibles.map((s) => `${s.label} ${format((s.value / (total || 1)) * 100, s.value)}`).join(", ");
  return (
    <div role="img" aria-label={`${ariaLabel}: ${resum || "sense dades"}`}>
      <div className="flex w-full gap-[2px] rounded-[6px] overflow-hidden bg-slate-100" style={{ height }}>
        {visibles.map((s) => {
          const p = (s.value / total) * 100;
          return (
            <div
              key={s.key}
              title={`${s.label}: ${format(p, s.value)}`}
              className="h-full flex items-center justify-center min-w-0"
              style={{ width: `${p}%`, ...fonsSerie(s.color, s.ratllat) }}
            >
              {etiquetes && p >= 9 && (
                <span className="text-[10px] font-semibold text-white tabular-nums truncate px-2 [text-shadow:0_1px_1px_rgba(0,0,0,.35)]">{Math.round(p)}%</span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ─── Columnes apilades (per ple, histograma...) ─────────────────────────────

export interface Columna {
  key: string;
  label: string;
  sublabel?: string;
  segments: Segment[];
  href?: string;
  /** Sense dades (cap ple, fora del mandat...): es dibuixa un marcador buit, no un zero */
  buit?: boolean;
  /** Motiu del buit per a aria/tooltip */
  motiuBuit?: string;
}

export function ColumnesApilades({
  columnes,
  ariaLabel,
  format,
  normalitzar = false,
  alcada = 180,
  ampladaMin = 28,
  etiquetaTotal = true,
}: {
  columnes: Columna[];
  ariaLabel: string;
  /** Format d'un valor absolut */
  format: (v: number) => string;
  /** Mostra cada columna al 100% (part d'un tot per columna) */
  normalitzar?: boolean;
  alcada?: number;
  ampladaMin?: number;
  etiquetaTotal?: boolean;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const totals = columnes.map((c) => c.segments.reduce((a, s) => a + Math.max(0, s.value), 0));
  const max = normalitzar ? 1 : Math.max(0, ...totals);
  if (columnes.length === 0) return <p className="text-[12px] text-text-tertiary py-12">Sense dades</p>;
  const h = hover !== null ? columnes[hover] : null;
  return (
    <div className="relative" role="img" aria-label={ariaLabel}>
      <div className="overflow-x-auto -mx-4 px-4 pb-2">
        <div className="flex items-end gap-[4px]" style={{ minWidth: columnes.length * (ampladaMin + 4) }} onMouseLeave={() => setHover(null)}>
          {columnes.map((c, ci) => {
            const tot = totals[ci];
            const hCol = max > 0 ? (normalitzar ? (tot > 0 ? 1 : 0) : tot / max) * alcada : 0;
            const contingut = (
              <>
                {etiquetaTotal && !normalitzar && (
                  <span className="block text-[9px] tabular-nums text-text-secondary text-center mb-2 whitespace-nowrap overflow-hidden">{tot > 0 ? format(tot) : ""}</span>
                )}
                {c.buit ? (
                  <div className="w-full h-[6px] rounded-[2px] border border-dashed border-slate-300" title={c.motiuBuit ?? "Sense dades"} />
                ) : (
                  <div className="flex flex-col-reverse gap-[2px] w-full rounded-t-[4px] overflow-hidden" style={{ height: Math.max(hCol, tot > 0 ? 2 : 0) }}>
                    {c.segments.filter((s) => s.value > 0).map((s) => (
                      <div key={s.key} style={{ height: `${(s.value / (tot || 1)) * 100}%`, ...fonsSerie(s.color, s.ratllat) }} className="w-full shrink-0" />
                    ))}
                  </div>
                )}
                <span className={`block text-[9px] text-center mt-4 truncate ${c.buit ? "text-text-tertiary/60" : "text-text-tertiary"}`}>{c.label}</span>
              </>
            );
            const cls = `flex-1 flex flex-col justify-end min-w-0 rounded-[4px] transition-opacity ${hover !== null && hover !== ci ? "opacity-60" : ""}`;
            const props = {
              className: cls,
              style: { minWidth: ampladaMin, height: alcada + 34 },
              onMouseEnter: () => setHover(ci),
              onFocus: () => setHover(ci),
              onBlur: () => setHover(null),
              "aria-label": `${c.label}${c.sublabel ? ` (${c.sublabel})` : ""}: ${c.buit ? c.motiuBuit ?? "sense dades" : format(tot)}`,
            };
            return c.href ? (
              <Link key={c.key} {...props} href={c.href}>{contingut}</Link>
            ) : (
              <div key={c.key} {...props}>{contingut}</div>
            );
          })}
        </div>
      </div>
      {h && (
        <div className="pointer-events-none absolute top-0 right-0 z-10 max-w-[260px] rounded-small border border-border bg-surface shadow-card-md px-10 py-8 text-[11px]">
          <p className="font-semibold text-text-primary">{h.label}{h.sublabel ? <span className="font-normal text-text-tertiary"> · {h.sublabel}</span> : null}</p>
          {h.buit && <p className="mt-2 text-text-tertiary">{h.motiuBuit ?? "Sense dades"}</p>}
          <ul className="mt-4 space-y-2">
            {h.segments.filter((s) => s.value > 0).map((s) => {
              const tot = h.segments.reduce((a, x) => a + x.value, 0);
              return (
                <li key={s.key} className="flex items-center gap-6">
                  <span className="w-[8px] h-[8px] rounded-[2px] shrink-0" style={fonsSerie(s.color, s.ratllat)} aria-hidden />
                  <span className="truncate text-text-secondary">{s.label}</span>
                  <span className="ml-auto tabular-nums text-text-primary">{format(s.value)} · {Math.round((s.value / (tot || 1)) * 100)}%</span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}

// ─── Barres comparades (any actual vs anterior, abans vs després) ───────────

export interface FilaComparada {
  key: string;
  label: React.ReactNode;
  labelText: string;
  sublabel?: React.ReactNode;
  color: string;
  a: number;
  b: number;
  aText: string;
  bText: string;
  /** Diferència a mostrar a la dreta ("+3 pp") */
  dif?: string;
  difSigne?: number;
}

/** Dues barres per fila: `a` massissa (actual) i `b` clara (referència). Mateixa unitat i eix des de zero. */
export function BarresComparades({
  files,
  etiquetaA,
  etiquetaB,
  ariaLabel,
  max,
  amplada = 120,
}: {
  files: FilaComparada[];
  etiquetaA: string;
  etiquetaB: string;
  ariaLabel: string;
  max?: number;
  amplada?: number;
}) {
  const m = max ?? Math.max(0, ...files.map((f) => Math.max(f.a, f.b)));
  if (files.length === 0) return <p className="text-[12px] text-text-tertiary py-12">Sense dades</p>;
  return (
    <div>
      <ul className="space-y-10" aria-label={ariaLabel}>
        {files.map((f) => (
          <li key={f.key} className="grid grid-cols-1 sm:grid-cols-[var(--w)_1fr_56px] gap-x-10 gap-y-2 items-center" style={{ ["--w" as string]: `${amplada}px` }}>
            <span className="block min-w-0">
              <span className="block truncate text-[12px] font-medium text-text-primary">{f.label}</span>
              {f.sublabel && <span className="block truncate text-[10px] text-text-tertiary">{f.sublabel}</span>}
            </span>
            <div className="space-y-2 min-w-0" role="img" aria-label={`${f.labelText}: ${etiquetaA} ${f.aText}, ${etiquetaB} ${f.bText}${f.dif ? ` (${f.dif})` : ""}`}>
              {([
                [f.a, f.aText, 1],
                [f.b, f.bText, 0.35],
              ] as const).map(([v, txt, op], i) => (
                <div key={i} className="flex items-center gap-8">
                  <div className="relative flex-1 h-[10px] rounded-r-[3px] bg-slate-100/70">
                    <div className="absolute inset-y-0 left-0 rounded-r-[3px]" style={{ width: `${m > 0 ? Math.max((v / m) * 100, v > 0 ? 0.8 : 0) : 0}%`, backgroundColor: f.color, opacity: op }} />
                  </div>
                  <span className={`text-[10px] tabular-nums w-[64px] text-right shrink-0 ${i ? "text-text-tertiary" : "text-text-secondary"}`}>{txt}</span>
                </div>
              ))}
            </div>
            <span
              className={`text-[11px] tabular-nums sm:text-right ${f.difSigne && f.difSigne > 0 ? "text-emerald-700" : f.difSigne && f.difSigne < 0 ? "text-rose-700" : "text-text-secondary"}`}
            >
              {f.dif ?? ""}
            </span>
          </li>
        ))}
      </ul>
      <ul className="flex flex-wrap gap-x-12 gap-y-4 mt-10 text-[11px] text-text-secondary" aria-label="Llegenda">
        <li className="inline-flex items-center gap-5"><span aria-hidden className="w-[14px] h-[8px] rounded-[2px] bg-slate-600" />{etiquetaA}</li>
        <li className="inline-flex items-center gap-5"><span aria-hidden className="w-[14px] h-[8px] rounded-[2px] bg-slate-600 opacity-35" />{etiquetaB}</li>
      </ul>
    </div>
  );
}

// ─── Línia ───────────────────────────────────────────────────────────────────

export function Linia({
  punts,
  ariaLabel,
  format,
  color = "#0f4c81",
  alcada = 140,
}: {
  punts: { key: string; label: string; value: number }[];
  ariaLabel: string;
  format: (v: number) => string;
  color?: string;
  alcada?: number;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 600;
  const pad = 8;
  const max = Math.max(0, ...punts.map((p) => p.value));
  const x = (i: number) => (punts.length <= 1 ? W / 2 : pad + (i * (W - 2 * pad)) / (punts.length - 1));
  const y = (v: number) => alcada - pad - (max > 0 ? (v / max) * (alcada - 2 * pad) : 0);
  const d = punts.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(" ");
  const iMax = punts.reduce((b, p, i) => (p.value > (punts[b]?.value ?? -1) ? i : b), 0);
  if (punts.length === 0) return <p className="text-[12px] text-text-tertiary py-12">Sense dades</p>;
  const hp = hover !== null ? punts[hover] : null;
  return (
    <div className="relative" role="img" aria-label={`${ariaLabel}. Màxim: ${punts[iMax].label}, ${format(punts[iMax].value)}`}>
      <svg viewBox={`0 0 ${W} ${alcada}`} preserveAspectRatio="none" className="w-full block" style={{ height: alcada }} onMouseLeave={() => setHover(null)}>
        <line x1={0} x2={W} y1={alcada - pad} y2={alcada - pad} stroke="#E8EDF3" strokeWidth={1} vectorEffect="non-scaling-stroke" />
        <path d={`${d} L${x(punts.length - 1)},${alcada - pad} L${x(0)},${alcada - pad} Z`} fill={color} opacity={0.08} />
        <path d={d} fill="none" stroke={color} strokeWidth={2} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
        {punts.map((p, i) => (
          <rect
            key={p.key}
            x={x(i) - W / Math.max(punts.length, 1) / 2}
            width={W / Math.max(punts.length, 1)}
            y={0}
            height={alcada}
            fill="transparent"
            onMouseEnter={() => setHover(i)}
          />
        ))}
        {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={0} y2={alcada - pad} stroke="#9AAABB" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />}
      </svg>
      {/* Marcadors en HTML perquè no es deformin amb preserveAspectRatio="none" */}
      {punts.map((p, i) => (
        <span
          key={p.key}
          aria-hidden
          className="absolute w-[8px] h-[8px] rounded-full border-2 border-white -translate-x-1/2 -translate-y-1/2 pointer-events-none"
          style={{ left: `${(x(i) / W) * 100}%`, top: y(p.value), backgroundColor: color, opacity: hover === null || hover === i ? 1 : 0.4 }}
        />
      ))}
      <div className="flex justify-between text-[9px] text-text-tertiary mt-4 gap-8">
        <span className="truncate">{punts[0].label}</span>
        <span className="tabular-nums text-text-secondary">màx. {format(max)} ({punts[iMax].label})</span>
        <span className="truncate">{punts[punts.length - 1].label}</span>
      </div>
      {hp && (
        <div className="pointer-events-none absolute top-0 right-0 rounded-small border border-border bg-surface shadow-card-md px-10 py-6 text-[11px]">
          <span className="text-text-secondary">{hp.label}</span> · <span className="font-semibold tabular-nums text-text-primary">{format(hp.value)}</span>
        </div>
      )}
    </div>
  );
}

// ─── Mapa de calor ───────────────────────────────────────────────────────────

export function MapaCalor({
  files,
  columnes,
  valors,
  format,
  ariaLabel,
  etiquetaFiles,
  etiquetaColumnes,
  normalitzarPerFila = false,
  color = "15, 76, 129",
}: {
  files: { key: string; label: string; color?: string }[];
  columnes: { key: string; label: string }[];
  valors: number[][];
  format: (v: number, fila: number, col: number) => string;
  ariaLabel: string;
  etiquetaFiles?: string;
  etiquetaColumnes?: string;
  normalitzarPerFila?: boolean;
  /** r, g, b de la tinta */
  color?: string;
}) {
  const maxGlobal = Math.max(0, ...valors.flat());
  return (
    <div className="overflow-x-auto">
      <table className="border-separate border-spacing-[2px] text-[11px]" aria-label={ariaLabel}>
        <thead>
          <tr>
            <th scope="col" className="text-left text-[10px] font-semibold text-text-tertiary pr-6 align-bottom">
              {etiquetaFiles && etiquetaColumnes ? `${etiquetaFiles} ↓ · ${etiquetaColumnes} →` : ""}
            </th>
            {columnes.map((c) => (
              <th key={c.key} scope="col" className="font-medium text-text-secondary text-center px-2 min-w-[40px] whitespace-nowrap">{c.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {files.map((f, fi) => {
            const maxFila = Math.max(0, ...(valors[fi] ?? []));
            const m = normalitzarPerFila ? maxFila : maxGlobal;
            return (
              <tr key={f.key}>
                <th scope="row" className="text-left font-medium text-text-primary pr-8 whitespace-nowrap">
                  <span className="inline-flex items-center gap-5">
                    {f.color && <span aria-hidden className="w-[8px] h-[8px] rounded-[2px]" style={{ backgroundColor: f.color }} />}
                    {f.label}
                  </span>
                </th>
                {columnes.map((c, ci) => {
                  const v = valors[fi]?.[ci] ?? 0;
                  const a = m > 0 ? v / m : 0;
                  return (
                    <td
                      key={c.key}
                      title={`${f.label} → ${c.label}: ${format(v, fi, ci)}`}
                      className="h-[30px] min-w-[40px] text-center tabular-nums rounded-[4px]"
                      style={{ backgroundColor: v > 0 ? `rgba(${color}, ${0.08 + a * 0.82})` : "#F5F7FA", color: a > 0.55 ? "#fff" : "#0D1B2A" }}
                    >
                      {v > 0 ? format(v, fi, ci) : <span className="text-text-tertiary">·</span>}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ─── Taula ordenable ─────────────────────────────────────────────────────────

export interface ColumnaTaula<T> {
  key: string;
  label: React.ReactNode;
  /** Text pla del títol (per a aria) */
  title?: string;
  align?: "left" | "right" | "center";
  render: (row: T) => React.ReactNode;
  sortValue?: (row: T) => number | string | null;
  className?: string;
}

export function TaulaOrdenable<T>({
  columnes,
  files,
  rowKey,
  ordreInicial,
  ariaLabel,
  maxFiles,
  buit = "Sense dades",
}: {
  columnes: ColumnaTaula<T>[];
  files: T[];
  rowKey: (row: T) => string;
  ordreInicial?: { key: string; dir: "asc" | "desc" };
  ariaLabel: string;
  maxFiles?: number;
  buit?: string;
}) {
  const [ordre, setOrdre] = useState(ordreInicial ?? null);
  const [totes, setTotes] = useState(false);
  const ordenades = useMemo(() => {
    if (!ordre) return files;
    const col = columnes.find((c) => c.key === ordre.key);
    if (!col?.sortValue) return files;
    const sv = col.sortValue;
    return [...files].sort((a, b) => {
      const va = sv(a);
      const vb = sv(b);
      if (va === vb) return 0;
      if (va === null) return 1;
      if (vb === null) return -1;
      const r = typeof va === "number" && typeof vb === "number" ? va - vb : String(va).localeCompare(String(vb), "ca");
      return ordre.dir === "asc" ? r : -r;
    });
  }, [files, ordre, columnes]);
  const visibles = maxFiles && !totes ? ordenades.slice(0, maxFiles) : ordenades;
  if (files.length === 0) return <p className="text-[12px] text-text-tertiary py-12">{buit}</p>;
  return (
    <div>
      <div className="overflow-x-auto -mx-16 px-16">
        <table className="w-full text-[12px]" aria-label={ariaLabel}>
          <thead>
            <tr className="border-b border-border">
              {columnes.map((c) => {
                const actiu = ordre?.key === c.key;
                const al = c.align === "right" ? "text-right" : c.align === "center" ? "text-center" : "text-left";
                return (
                  <th
                    key={c.key}
                    scope="col"
                    aria-sort={actiu ? (ordre!.dir === "asc" ? "ascending" : "descending") : undefined}
                    className={`py-6 px-6 first:pl-0 font-semibold text-[10px] uppercase tracking-[0.5px] text-text-secondary whitespace-nowrap ${al}`}
                  >
                    {c.sortValue ? (
                      <button
                        type="button"
                        title={c.title}
                        onClick={() => setOrdre({ key: c.key, dir: actiu && ordre!.dir === "desc" ? "asc" : "desc" })}
                        className={`inline-flex items-center gap-2 hover:text-text-primary ${actiu ? "text-text-primary" : ""}`}
                      >
                        {c.label}
                        {actiu ? (ordre!.dir === "asc" ? <ArrowUp size={10} aria-hidden /> : <ArrowDown size={10} aria-hidden />) : <ChevronsUpDown size={10} className="opacity-40" aria-hidden />}
                      </button>
                    ) : (
                      <span title={c.title}>{c.label}</span>
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {visibles.map((row) => (
              <tr key={rowKey(row)} className="border-b border-border/70 last:border-0 hover:bg-slate-50/70">
                {columnes.map((c) => (
                  <td
                    key={c.key}
                    className={`py-6 px-6 first:pl-0 ${c.align === "right" ? "text-right tabular-nums" : c.align === "center" ? "text-center" : "text-left"} ${c.className ?? ""}`}
                  >
                    {c.render(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {maxFiles && ordenades.length > maxFiles && (
        <button type="button" onClick={() => setTotes((v) => !v)} className="mt-8 text-[12px] font-medium text-brand hover:underline">
          {totes ? "Mostra'n menys" : `Mostra'ls tots (${ordenades.length})`}
        </button>
      )}
    </div>
  );
}

// ─── Petites peces ───────────────────────────────────────────────────────────

export function PuntColor({ color, ratllat, size = 8 }: { color: string; ratllat?: boolean; size?: number }) {
  return <span aria-hidden className="inline-block rounded-[2px] shrink-0" style={{ width: size, height: size, ...fonsSerie(color, ratllat) }} />;
}

export function Segmentat<T extends string>({
  opcions,
  valor,
  onChange,
  ariaLabel,
}: {
  opcions: { id: T; label: string }[];
  valor: T;
  onChange: (v: T) => void;
  ariaLabel: string;
}) {
  return (
    <div role="group" aria-label={ariaLabel} className="inline-flex rounded-small border border-border bg-background p-2 gap-2">
      {opcions.map((o) => (
        <button
          key={o.id}
          type="button"
          aria-pressed={valor === o.id}
          onClick={() => onChange(o.id)}
          className={`h-[24px] px-8 rounded-[6px] text-[11px] font-medium whitespace-nowrap ${valor === o.id ? "bg-surface text-text-primary shadow-sm" : "text-text-secondary hover:text-text-primary"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
