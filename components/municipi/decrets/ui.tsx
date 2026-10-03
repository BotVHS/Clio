"use client";

/**
 * Peces compartides de la pestanya Decrets: insígnies (categoria, rellevància,
 * alertes) i gràfics fets a mà (SVG/CSS, sense dependències): barres
 * horitzontals, columnes mensuals i mini-sèries. Un sol to per a magnituds;
 * el color de categoria només identifica (punt al costat de l'etiqueta).
 */

import { useId, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { categoriaInfo, fmtEuros } from "@/lib/municipi-decrets-ia";
import { labelMes } from "@/lib/municipi-decrets-stats";

export function formatDia(d: string | Date): string {
  return new Date(d).toLocaleDateString("ca-ES", { day: "numeric", month: "short", year: "numeric" });
}

export function eurosCurts(n: number | null | undefined): string {
  if (n == null) return "—";
  if (n >= 1_000_000) return `${(n / 1_000_000).toLocaleString("ca-ES", { maximumFractionDigits: 1 })} M€`;
  if (n >= 10_000) return `${Math.round(n / 1000).toLocaleString("ca-ES")} k€`;
  return fmtEuros(n);
}

export function CategoriaBadge({ categoria, size = "md" }: { categoria: string | null | undefined; size?: "sm" | "md" }) {
  if (!categoria) return null;
  const c = categoriaInfo(categoria);
  return (
    <span
      className={`inline-flex items-center gap-5 rounded-pill border border-border bg-surface font-semibold text-text-primary whitespace-nowrap ${
        size === "sm" ? "text-[10px] px-6 py-[1px]" : "text-[11px] px-8 py-[2px]"
      }`}
    >
      <span className="w-[7px] h-[7px] rounded-full shrink-0" style={{ background: c.color }} aria-hidden />
      {c.label}
    </span>
  );
}

/** Rellevància política 1-5 com a punts (amb text accessible). */
export function RellevanciaPips({ valor, className = "" }: { valor: number | null | undefined; className?: string }) {
  if (!valor) return null;
  return (
    <span className={`inline-flex items-center gap-[3px] ${className}`} title={`Rellevància ${valor}/5`}>
      <span className="sr-only">Rellevància {valor} de 5</span>
      {[1, 2, 3, 4, 5].map((i) => (
        <span
          key={i}
          aria-hidden
          className={`w-[6px] h-[6px] rounded-full ${i <= valor ? (valor >= 4 ? "bg-red-500" : valor === 3 ? "bg-amber-500" : "bg-slate-500") : "bg-slate-200"}`}
        />
      ))}
    </span>
  );
}

export function AlertesBadge({ n }: { n: number }) {
  if (!n) return null;
  return (
    <span className="inline-flex items-center gap-4 text-[11px] font-semibold px-8 py-[2px] rounded-pill border border-red-200 text-red-700 bg-red-50 whitespace-nowrap">
      <AlertTriangle size={10} aria-hidden />
      {n} {n === 1 ? "alerta" : "alertes"}
    </span>
  );
}

export const GRAVETAT_CLS: Record<number, string> = {
  3: "border-red-200 bg-red-50 text-red-800",
  2: "border-amber-200 bg-amber-50 text-amber-800",
  1: "border-slate-200 bg-slate-50 text-slate-700",
};

export function GravetatBadge({ gravetat }: { gravetat: number }) {
  const label = gravetat >= 3 ? "Alta" : gravetat === 2 ? "Mitjana" : "Baixa";
  return (
    <span className={`inline-flex items-center gap-4 text-[10px] font-bold uppercase tracking-wide px-6 py-[1px] rounded-pill border ${GRAVETAT_CLS[gravetat] ?? GRAVETAT_CLS[1]}`}>
      <AlertTriangle size={9} aria-hidden /> {label}
    </span>
  );
}

export function KpiTile({ label, valor, detall, tone = "default" }: { label: string; valor: React.ReactNode; detall?: React.ReactNode; tone?: "default" | "alerta" }) {
  return (
    <div className="rounded-card border border-border bg-surface shadow-card px-14 py-12 min-w-0">
      <p className="text-[10px] font-bold uppercase tracking-[1px] text-text-tertiary truncate">{label}</p>
      <p className={`text-[22px] font-bold leading-tight tabular-nums mt-2 ${tone === "alerta" ? "text-red-700" : "text-text-primary"}`}>{valor}</p>
      {detall && <p className="text-[11px] text-text-secondary mt-2 truncate">{detall}</p>}
    </div>
  );
}

export function SeccioCard({ titol, icon, dreta, children, className = "" }: { titol: string; icon?: React.ReactNode; dreta?: React.ReactNode; children: React.ReactNode; className?: string }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={`rounded-card border border-border bg-surface shadow-card p-14 sm:p-16 min-w-0 ${className}`}>
      <div className="flex items-center gap-8 mb-12">
        {icon && <span className="text-text-tertiary shrink-0">{icon}</span>}
        <h3 id={id} className="text-[12px] font-bold uppercase tracking-[1px] text-text-secondary flex-1 min-w-0 truncate">{titol}</h3>
        {dreta}
      </div>
      {children}
    </section>
  );
}

// ─── Gràfics ─────────────────────────────────────────────────────────────────

export interface FilaBarra {
  clau: string;
  label: string;
  valor: number;
  /** Text secundari (p. ex. import) */
  detall?: string;
  /** Punt de color d'identitat (categoria) */
  color?: string;
  onClick?: () => void;
  avis?: React.ReactNode;
}

/** Barres horitzontals: etiqueta, barra (un sol to) i valor. Accessible com a llista. */
export function BarresHoritzontals({ files, max: maxFiles = 12, unitat = "", barCls = "bg-slate-600" }: { files: FilaBarra[]; max?: number; unitat?: string; barCls?: string }) {
  const vis = files.slice(0, maxFiles);
  const max = vis.reduce((m, f) => Math.max(m, f.valor), 0) || 1;
  if (!vis.length) return <p className="text-[12px] text-text-tertiary py-8">Sense dades.</p>;
  return (
    <ul className="space-y-8">
      {vis.map((f) => {
        const contingut = (
          <>
            <div className="flex items-baseline gap-8 text-[12px]">
              {f.color && <span className="w-[8px] h-[8px] rounded-full shrink-0 self-center" style={{ background: f.color }} aria-hidden />}
              <span className="flex-1 min-w-0 truncate text-text-primary font-medium">{f.label}</span>
              {f.avis}
              <span className="tabular-nums text-text-primary font-semibold">{f.valor.toLocaleString("ca-ES")}{unitat}</span>
              {f.detall && <span className="tabular-nums text-text-tertiary text-[11px] w-[64px] text-right shrink-0">{f.detall}</span>}
            </div>
            <div className="h-[6px] mt-4 rounded-full bg-slate-100 overflow-hidden" aria-hidden>
              <div className={`h-full rounded-full ${barCls}`} style={{ width: `${Math.max(2, (f.valor / max) * 100)}%` }} />
            </div>
          </>
        );
        return (
          <li key={f.clau}>
            {f.onClick ? (
              <button type="button" onClick={f.onClick} className="w-full text-left rounded-[6px] -mx-4 px-4 py-2 hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40">
                {contingut}
              </button>
            ) : (
              contingut
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Columnes per mes (SVG) amb tooltip en passar-hi per sobre o enfocar-les. */
export function ColumnesMensuals({
  serie,
  valor = "n",
  alcada = 140,
  etiqueta = "decrets",
}: {
  serie: { mes: string; n: number; euros?: number }[];
  valor?: "n" | "euros";
  alcada?: number;
  etiqueta?: string;
}) {
  const [actiu, setActiu] = useState<number | null>(null);
  if (!serie.length) return <p className="text-[12px] text-text-tertiary py-8">Sense dades.</p>;
  const vals = serie.map((s) => (valor === "euros" ? s.euros ?? 0 : s.n));
  const max = vals.reduce((m, v) => Math.max(m, v), 0) || 1;
  const W = Math.max(serie.length * 18, 200);
  const H = alcada;
  const pas = W / serie.length;
  const amplada = Math.max(3, Math.min(22, pas - 3));
  const fmt = (v: number) => (valor === "euros" ? eurosCurts(v) : `${v.toLocaleString("ca-ES")} ${etiqueta}`);
  const etiquetaCada = Math.ceil(serie.length / 8);
  const sel = actiu != null ? serie[actiu] : null;

  return (
    <figure className="relative">
      <div className="h-[18px] text-[11px] text-text-secondary tabular-nums" aria-live="polite">
        {sel ? (
          <>
            <span className="font-semibold text-text-primary">{labelMes(sel.mes)}</span> · {fmt(valor === "euros" ? sel.euros ?? 0 : sel.n)}
            {valor === "n" && sel.euros ? ` · ${eurosCurts(sel.euros)}` : ""}
          </>
        ) : (
          <span className="text-text-tertiary">Màxim: {fmt(max)}</span>
        )}
      </div>
      <svg viewBox={`0 0 ${W} ${H + 18}`} className="w-full h-auto" role="img" aria-label={`Evolució mensual (${etiqueta})`} preserveAspectRatio="none">
        <line x1={0} x2={W} y1={H} y2={H} className="stroke-slate-200" strokeWidth={1} />
        {serie.map((s, i) => {
          const v = vals[i];
          const h = v ? Math.max(2, (v / max) * (H - 8)) : 0;
          const x = i * pas + (pas - amplada) / 2;
          return (
            <g key={s.mes}>
              <rect
                x={i * pas}
                y={0}
                width={pas}
                height={H}
                fill="transparent"
                tabIndex={0}
                onMouseEnter={() => setActiu(i)}
                onMouseLeave={() => setActiu(null)}
                onFocus={() => setActiu(i)}
                onBlur={() => setActiu(null)}
                aria-label={`${labelMes(s.mes)}: ${fmt(v)}`}
                className="outline-none"
              />
              <rect x={x} y={H - h} width={amplada} height={h} rx={Math.min(3, amplada / 2)} className={actiu === i ? "fill-brand" : "fill-slate-500"} pointerEvents="none" />
              {i % etiquetaCada === 0 && (
                <text x={i * pas + pas / 2} y={H + 13} textAnchor="middle" className="fill-slate-400" fontSize={9}>
                  {labelMes(s.mes)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </figure>
  );
}

/** Mini-sèrie (sparkline) per a una tendència. */
export function Sparkline({ punts, ample = 80, alt = 22 }: { punts: number[]; ample?: number; alt?: number }) {
  if (punts.length < 2) return null;
  const max = punts.reduce((m, v) => Math.max(m, v), 0) || 1;
  const pas = ample / (punts.length - 1);
  const d = punts.map((v, i) => `${i ? "L" : "M"}${(i * pas).toFixed(1)},${(alt - 2 - (v / max) * (alt - 4)).toFixed(1)}`).join(" ");
  return (
    <svg width={ample} height={alt} viewBox={`0 0 ${ample} ${alt}`} aria-hidden className="shrink-0">
      <path d={d} fill="none" className="stroke-slate-500" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Barra de progrés accessible (0-100). */
export function BarraProgres({ value, label, barCls = "bg-brand", height = 6 }: { value: number; label: string; barCls?: string; height?: number }) {
  const v = Math.max(0, Math.min(100, Math.round(value || 0)));
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={v} className="w-full rounded-full bg-slate-100 overflow-hidden" style={{ height }}>
      <div className={`h-full rounded-full transition-[width] duration-500 ${barCls}`} style={{ width: `${v}%` }} />
    </div>
  );
}
