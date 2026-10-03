"use client";

/**
 * Gràfics i peces de presentació de la transversal, fets a mà (SVG/CSS, sense
 * dependències): sparkline, variació (delta), barra apilada, cel·la de mapa de
 * calor, matriu impacte × urgència, gràfic de punts de postura, pestanyes,
 * taula ordenable i targeta d'indicador. Tots amb text alternatiu.
 */

import { useId, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, Minus } from "lucide-react";
import type { RefPle } from "@/lib/municipi-plens-ia";
import { Cita, PleRef, TempsLink, etiquetaCls } from "../comu";
import { num, valorAmbUnitat } from "./etiquetes";

// ─── Referències al vídeo ────────────────────────────────────────────────────

/** Una referència: ple + moment del vídeo (+ cita opcional). */
export function RefVideo({ r, ambCita = true }: { r: RefPle; ambCita?: boolean }) {
  return (
    <div className="space-y-4 min-w-0">
      <div className="flex flex-wrap items-center gap-4">
        <PleRef id={r.pleId} />
        {!(ambCita && r.cita) && <TempsLink s={r.inici} pleId={r.pleId} />}
      </div>
      {ambCita && r.cita && <Cita text={r.cita} inici={r.inici} pleId={r.pleId} />}
    </div>
  );
}

/** Llista compacta de referències (xips de ple + temps). */
export function Refs({ refs, max = 4 }: { refs: RefPle[] | undefined; max?: number }) {
  const [tots, setTots] = useState(false);
  if (!refs?.length) return null;
  const visibles = tots ? refs : refs.slice(0, max);
  return (
    <div className="space-y-6">
      {visibles.map((r, i) => (
        <RefVideo key={i} r={r} />
      ))}
      {refs.length > max && (
        <button type="button" onClick={() => setTots((v) => !v)} aria-expanded={tots} className="min-h-[28px] text-[11px] font-semibold text-text-secondary hover:text-text-primary">
          {tots ? "Menys referències" : `+${refs.length - max} referències`}
        </button>
      )}
    </div>
  );
}

// ─── Variació ────────────────────────────────────────────────────────────────

/** Delta respecte la versió anterior; verd/vermell segons `sentitBo`, amb fletxa i text. */
export function DeltaChip({ delta, sentitBo, unitat, className = "" }: { delta: number | null | undefined; sentitBo?: "PUJA" | "BAIXA"; unitat?: string | null; className?: string }) {
  if (delta == null || !Number.isFinite(delta)) return <span className={`text-[11px] text-text-tertiary ${className}`}>nou</span>;
  const zero = Math.abs(delta) < 1e-9;
  const bo = zero || !sentitBo ? null : (delta > 0) === (sentitBo === "PUJA");
  const cls = bo === null ? "text-text-secondary bg-slate-100" : bo ? "text-emerald-800 bg-emerald-50" : "text-red-700 bg-red-50";
  const Icon = zero ? Minus : delta > 0 ? ArrowUp : ArrowDown;
  const text = `${delta > 0 ? "+" : ""}${num(delta, 1)}${unitat === "%" ? " pp" : unitat ? ` ${unitat}` : ""}`;
  return (
    <span className={`inline-flex items-center gap-2 h-[20px] px-6 rounded-pill text-[11px] font-semibold tabular-nums ${cls} ${className}`} title="Variació respecte la versió anterior">
      <Icon size={11} aria-hidden />
      {zero ? "igual" : text}
      <span className="sr-only">{bo === null ? "" : bo ? " (millora)" : " (empitjora)"}</span>
    </span>
  );
}

// ─── Sparkline ───────────────────────────────────────────────────────────────

export function Sparkline({
  valors,
  etiquetes,
  label,
  color = "#0f4c81",
  alt = 32,
  className = "",
}: {
  valors: number[];
  /** Etiqueta de cada punt (per al text emergent) */
  etiquetes?: string[];
  label: string;
  color?: string;
  alt?: number;
  className?: string;
}) {
  if (valors.length < 2) return null;
  const W = 120;
  const H = alt;
  const min = Math.min(...valors);
  const max = Math.max(...valors);
  const rang = max - min || 1;
  const xy = valors.map((v, i) => [3 + (i / (valors.length - 1)) * (W - 6), H - 4 - ((v - min) / rang) * (H - 8)] as const);
  const darrer = xy[xy.length - 1];
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="none"
      className={`w-full ${className}`}
      style={{ height: H }}
      role="img"
      aria-label={`${label}: de ${num(valors[0])} a ${num(valors[valors.length - 1])} en ${valors.length} punts (mínim ${num(min)}, màxim ${num(max)})`}
    >
      <polyline points={xy.map(([x, y]) => `${x},${y}`).join(" ")} fill="none" stroke={color} strokeWidth={2} vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
      {xy.map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r={i === xy.length - 1 ? 3 : 6} fill={i === xy.length - 1 ? color : "transparent"}>
          <title>{`${etiquetes?.[i] ?? `Punt ${i + 1}`}: ${num(valors[i])}`}</title>
        </circle>
      ))}
      <circle cx={darrer[0]} cy={darrer[1]} r={3} fill={color} aria-hidden />
    </svg>
  );
}

// ─── Indicador (tile) ────────────────────────────────────────────────────────

export function TileKpi({
  titol,
  valor,
  unitat,
  delta,
  sentitBo,
  serie,
  etiquetesSerie,
  nota,
  origen,
  color,
}: {
  titol: string;
  valor: number | null;
  unitat?: string | null;
  delta?: number | null;
  sentitBo?: "PUJA" | "BAIXA";
  serie?: number[];
  etiquetesSerie?: string[];
  nota?: string | null;
  origen?: "IA" | "CLIO";
  color?: string;
}) {
  return (
    <div className="min-w-0 bg-surface border border-border rounded-card shadow-card px-12 py-10 flex flex-col gap-4">
      <p className="text-[11px] font-medium text-text-secondary leading-snug line-clamp-2" title={titol}>
        {titol}
      </p>
      <div className="flex flex-wrap items-baseline gap-x-6 gap-y-2">
        <span className="text-[22px] font-bold tabular-nums text-text-primary leading-none">{valorAmbUnitat(valor, unitat)}</span>
        {delta !== undefined && <DeltaChip delta={delta} sentitBo={sentitBo} unitat={unitat} />}
      </div>
      {serie && serie.length >= 2 && <Sparkline valors={serie} etiquetes={etiquetesSerie} label={titol} color={color} alt={28} className="mt-2" />}
      <div className="mt-auto flex items-center gap-6 text-[10px] text-text-tertiary">
        {origen && <span className="uppercase tracking-[1px] font-semibold">{origen === "CLIO" ? "Calculat per Clio" : "Valoració IA"}</span>}
        {nota && <span className="truncate" title={nota}>· {nota}</span>}
      </div>
    </div>
  );
}

// ─── Barra apilada ───────────────────────────────────────────────────────────

export function BarraApilada({ segments, label, alt = 12 }: { segments: Array<{ clau: string; label: string; valor: number; color: string }>; label: string; alt?: number }) {
  const total = segments.reduce((a, s) => a + s.valor, 0);
  if (!total) return <div className="h-[12px] rounded-full bg-slate-100" aria-label={`${label}: sense dades`} role="img" />;
  const desc = segments.filter((s) => s.valor > 0).map((s) => `${s.label} ${s.valor}`).join(", ");
  return (
    <div className="flex w-full gap-[2px] rounded-full overflow-hidden" style={{ height: alt }} role="img" aria-label={`${label}: ${desc}`}>
      {segments
        .filter((s) => s.valor > 0)
        .map((s) => (
          <span key={s.clau} className="h-full first:rounded-l-full last:rounded-r-full" style={{ width: `${(s.valor / total) * 100}%`, backgroundColor: s.color }} title={`${s.label}: ${s.valor}`} />
        ))}
    </div>
  );
}

export function Llegenda({ items }: { items: Array<{ label: string; color: string }> }) {
  return (
    <ul className="flex flex-wrap gap-x-12 gap-y-4 text-[11px] text-text-secondary">
      {items.map((i) => (
        <li key={i.label} className="inline-flex items-center gap-5">
          <span className="w-[10px] h-[10px] rounded-[3px] shrink-0" style={{ backgroundColor: i.color }} aria-hidden />
          {i.label}
        </li>
      ))}
    </ul>
  );
}

// ─── Mapa de calor ───────────────────────────────────────────────────────────

/** Fons seqüencial (un sol to, de clar a fosc) per a una proporció 0…1. */
export function fonsCalor(t: number): string {
  const v = Math.max(0, Math.min(1, t));
  return `rgba(15, 76, 129, ${(0.06 + v * 0.84).toFixed(2)})`;
}

export function textCalor(t: number): string {
  return t > 0.55 ? "#ffffff" : "#0d1b2a";
}

export function EscalaCalor({ min, max }: { min: string; max: string }) {
  return (
    <div className="flex items-center gap-8 text-[10px] text-text-tertiary" aria-hidden>
      <span>{min}</span>
      <span className="h-[8px] w-[120px] rounded-full" style={{ background: `linear-gradient(to right, ${fonsCalor(0)}, ${fonsCalor(1)})` }} />
      <span>{max}</span>
    </div>
  );
}

// ─── Matriu impacte × urgència ───────────────────────────────────────────────

export function MatriuImpacte<T>({
  items,
  x,
  y,
  label,
  color,
  onTria,
  titolX = "Urgència",
  titolY = "Impacte",
}: {
  items: T[];
  x: (t: T) => number;
  y: (t: T) => number;
  label: (t: T) => string;
  color: (t: T) => string;
  onTria?: (i: number) => void;
  titolX?: string;
  titolY?: string;
}) {
  const S = 240;
  const P = 18;
  return (
    <figure className="w-full max-w-[360px]">
      <svg viewBox={`0 0 ${S} ${S}`} className="w-full h-auto" role="img" aria-label={`Matriu de ${titolY.toLowerCase()} i ${titolX.toLowerCase()} amb ${items.length} elements`}>
        <rect x={P} y={P} width={S - 2 * P} height={S - 2 * P} rx={8} fill="#f8fafc" stroke="#e2e8f0" />
        <rect x={S / 2} y={P} width={S / 2 - P} height={S / 2 - P} fill="rgba(220,38,38,0.06)" />
        <line x1={S / 2} y1={P} x2={S / 2} y2={S - P} stroke="#e2e8f0" strokeDasharray="3 3" />
        <line x1={P} y1={S / 2} x2={S - P} y2={S / 2} stroke="#e2e8f0" strokeDasharray="3 3" />
        <text x={S - P - 4} y={P + 12} textAnchor="end" fontSize={9} fill="#b91c1c" fontWeight={600}>
          Prioritari
        </text>
        <text x={S / 2} y={S - 3} textAnchor="middle" fontSize={9} fill="#64748b">
          {titolX} →
        </text>
        <text x={8} y={S / 2} textAnchor="middle" fontSize={9} fill="#64748b" transform={`rotate(-90 8 ${S / 2})`}>
          {titolY} →
        </text>
        {items.map((it, i) => {
          const cx = P + Math.max(0, Math.min(1, x(it))) * (S - 2 * P);
          const cy = S - P - Math.max(0, Math.min(1, y(it))) * (S - 2 * P);
          return (
            <g key={i} onClick={onTria ? () => onTria(i) : undefined} className={onTria ? "cursor-pointer" : undefined}>
              <circle cx={cx} cy={cy} r={12} fill="transparent" />
              <circle cx={cx} cy={cy} r={6} fill={color(it)} stroke="#ffffff" strokeWidth={2} />
              <text x={cx} y={cy + 3} textAnchor="middle" fontSize={7} fontWeight={700} fill="#ffffff" aria-hidden>
                {i + 1}
              </text>
              <title>{`${i + 1}. ${label(it)} — ${titolY.toLowerCase()} ${num(y(it) * 100, 0)} %, ${titolX.toLowerCase()} ${num(x(it) * 100, 0)} %`}</title>
            </g>
          );
        })}
      </svg>
    </figure>
  );
}

// ─── Postura per tema (gràfic de punts −1…1) ─────────────────────────────────

export function EixPostura({ punts }: { punts: Array<{ id: string; label: string; valor: number; color: string; opacitat?: number }> }) {
  return (
    <div className="relative h-[28px]" role="img" aria-label={punts.map((p) => `${p.label}: ${p.valor > 0 ? "+" : ""}${num(p.valor, 2)}`).join(", ")}>
      <span className="absolute left-0 right-0 top-1/2 h-[2px] -translate-y-1/2 rounded-full bg-gradient-to-r from-red-200 via-slate-200 to-emerald-200" aria-hidden />
      <span className="absolute left-1/2 top-[4px] bottom-[4px] w-[1px] bg-slate-300" aria-hidden />
      {punts.map((p) => (
        <span
          key={p.id}
          className="absolute top-1/2 w-[14px] h-[14px] -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-white"
          style={{ left: `${((Math.max(-1, Math.min(1, p.valor)) + 1) / 2) * 100}%`, backgroundColor: p.color, opacity: p.opacitat ?? 1 }}
          title={`${p.label}: ${p.valor > 0 ? "+" : ""}${num(p.valor, 2)}`}
        />
      ))}
    </div>
  );
}

// ─── Pestanyes ───────────────────────────────────────────────────────────────

export function Pestanyes<K extends string>({
  items,
  actiu,
  onCanvia,
  label,
  idBase,
}: {
  items: Array<{ id: K; label: string; n?: number; icon?: React.ReactNode }>;
  actiu: K;
  onCanvia: (k: K) => void;
  label: string;
  idBase: string;
}) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const tecla = (e: React.KeyboardEvent, i: number) => {
    let j = -1;
    if (e.key === "ArrowRight") j = (i + 1) % items.length;
    if (e.key === "ArrowLeft") j = (i - 1 + items.length) % items.length;
    if (e.key === "Home") j = 0;
    if (e.key === "End") j = items.length - 1;
    if (j < 0) return;
    e.preventDefault();
    onCanvia(items[j].id);
    refs.current[j]?.focus();
  };
  return (
    <div className="-mx-16 px-16 sm:mx-0 sm:px-0 overflow-x-auto hide-scrollbar">
      <div role="tablist" aria-label={label} className="inline-flex items-center gap-2 p-3 rounded-[10px] bg-slate-100 border border-border">
        {items.map((t, i) => {
          const on = t.id === actiu;
          return (
            <button
              key={t.id}
              ref={(el) => {
                refs.current[i] = el;
              }}
              id={`${idBase}-tab-${t.id}`}
              type="button"
              role="tab"
              aria-selected={on}
              aria-controls={`${idBase}-panell`}
              tabIndex={on ? 0 : -1}
              onKeyDown={(e) => tecla(e, i)}
              onClick={() => onCanvia(t.id)}
              className={`inline-flex items-center gap-5 h-[32px] px-10 rounded-[7px] text-[12px] whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${
                on ? "bg-surface text-text-primary font-semibold shadow-card" : "font-medium text-text-secondary hover:text-text-primary hover:bg-white/60"
              }`}
            >
              {t.icon && <span className={on ? "text-brand" : "text-text-tertiary"}>{t.icon}</span>}
              {t.label}
              {t.n != null && t.n > 0 && <span className="text-[10px] font-bold tabular-nums text-text-tertiary">{t.n}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ─── Taula ordenable ─────────────────────────────────────────────────────────

export interface Columna<T> {
  id: string;
  label: string;
  /** Valor per ordenar (null al final) */
  valor: (t: T) => number | string | null;
  render?: (t: T) => React.ReactNode;
  alinea?: "left" | "right";
  ajuda?: string;
}

export function TaulaOrdenable<T>({
  files,
  columnes,
  clau,
  caption,
  ordreInicial,
  destaca,
}: {
  files: T[];
  columnes: Columna<T>[];
  clau: (t: T) => string;
  caption: string;
  ordreInicial?: { col: string; desc: boolean };
  destaca?: (t: T) => boolean;
}) {
  const [ordre, setOrdre] = useState(ordreInicial ?? { col: columnes[0]?.id ?? "", desc: false });
  const ordenades = useMemo(() => {
    const col = columnes.find((c) => c.id === ordre.col);
    if (!col) return files;
    return [...files].sort((a, b) => {
      const va = col.valor(a);
      const vb = col.valor(b);
      if (va == null && vb == null) return 0;
      if (va == null) return 1;
      if (vb == null) return -1;
      const r = typeof va === "number" && typeof vb === "number" ? va - vb : String(va).localeCompare(String(vb), "ca");
      return ordre.desc ? -r : r;
    });
  }, [files, columnes, ordre]);
  return (
    <div className="overflow-x-auto -mx-14 px-14">
      <table className="w-full text-left text-[12px] border-separate border-spacing-0">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            {columnes.map((c, i) => {
              const on = ordre.col === c.id;
              return (
                <th
                  key={c.id}
                  scope="col"
                  aria-sort={on ? (ordre.desc ? "descending" : "ascending") : "none"}
                  className={`py-6 px-6 border-b border-border text-[10px] font-bold uppercase tracking-[0.8px] text-text-tertiary whitespace-nowrap ${i === 0 ? "sticky left-0 bg-surface z-[1]" : ""} ${c.alinea === "right" ? "text-right" : ""}`}
                >
                  <button
                    type="button"
                    onClick={() => setOrdre((o) => ({ col: c.id, desc: o.col === c.id ? !o.desc : typeof c.valor(files[0] as T) === "number" }))}
                    className={`inline-flex items-center gap-3 min-h-[28px] hover:text-text-primary ${on ? "text-text-primary" : ""}`}
                    title={c.ajuda}
                  >
                    {c.label}
                    {on ? ordre.desc ? <ArrowDown size={10} aria-hidden /> : <ArrowUp size={10} aria-hidden /> : <ArrowUpDown size={10} className="opacity-40" aria-hidden />}
                  </button>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {ordenades.map((f) => (
            <tr key={clau(f)} className={destaca?.(f) ? "bg-violet-50/60" : "hover:bg-background/70"}>
              {columnes.map((c, i) => (
                <td
                  key={c.id}
                  className={`py-6 px-6 border-b border-border align-middle ${i === 0 ? `sticky left-0 z-[1] ${destaca?.(f) ? "bg-violet-50" : "bg-surface"}` : ""} ${c.alinea === "right" ? "text-right tabular-nums" : ""}`}
                >
                  {c.render ? c.render(f) : (c.valor(f) ?? "—")}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ─── Bloc amb títol ──────────────────────────────────────────────────────────

export function Bloc({ titol, subtitol, accions, children, className = "" }: { titol: string; subtitol?: React.ReactNode; accions?: React.ReactNode; children: React.ReactNode; className?: string }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={`bg-surface border border-border rounded-card shadow-card px-14 py-12 ${className}`}>
      <div className="flex flex-wrap items-start gap-8 mb-10">
        <div className="min-w-0 flex-1">
          <h3 id={id} className={etiquetaCls}>
            {titol}
          </h3>
          {subtitol && <p className="mt-3 text-[11px] text-text-tertiary leading-relaxed">{subtitol}</p>}
        </div>
        {accions}
      </div>
      {children}
    </section>
  );
}

export function Buit({ text }: { text: string }) {
  return <p className="text-[12px] text-text-tertiary py-8">{text}</p>;
}

/** Barra horitzontal simple (0…max) per a rànquings. */
export function BarraValor({ valor, max, color = "#0f4c81", label }: { valor: number; max: number; color?: string; label: string }) {
  const p = max > 0 ? Math.max(2, (valor / max) * 100) : 0;
  return (
    <div className="h-[8px] rounded-full bg-slate-100 overflow-hidden" role="img" aria-label={label}>
      <span className="block h-full rounded-full" style={{ width: `${p}%`, backgroundColor: color }} />
    </div>
  );
}
