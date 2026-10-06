"use client";

/**
 * Gràfics petits en SVG/CSS (sense dependències): sparkline d'activitat,
 * barra de vots apilada, barres horitzontals per categoria i barra de
 * composició (escons per grup). Tots tenen descripció accessible.
 */

import { useId } from "react";
import { VOT_COLORS } from "./tokens";
import { formatNum, formatPct } from "./format";

// ─── Sparkline ────────────────────────────────────────────────────────────────

/**
 * Línia d'activitat (p. ex. tràmits per setmana). L'últim punt es destaca.
 * `variant="bars"` dibuixa columnes (millor per a recomptes petits).
 */
export function Sparkline({
  values,
  width = 72,
  height = 22,
  color = "#0f4c81",
  variant = "line",
  label,
  className = "",
}: {
  values: number[];
  width?: number;
  height?: number;
  color?: string;
  variant?: "line" | "bars";
  /** Descripció accessible; si no n'hi ha, el gràfic és decoratiu */
  label?: string;
  className?: string;
}) {
  const id = useId();
  const n = values.length;
  const max = Math.max(1, ...values);
  const a11y = label ? { role: "img" as const, "aria-label": label } : { "aria-hidden": true as const };
  if (n === 0) return <svg width={width} height={height} className={className} {...a11y} />;

  if (variant === "bars") {
    const gap = 2;
    const bw = Math.max(2, (width - gap * (n - 1)) / n);
    return (
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className={className} {...a11y}>
        {values.map((v, i) => {
          const h = v === 0 ? 2 : Math.max(3, (v / max) * (height - 1));
          return (
            <rect
              key={i}
              x={i * (bw + gap)}
              y={height - h}
              width={bw}
              height={h}
              rx={1.5}
              fill={v === 0 ? "#e2e8f0" : color}
              opacity={v === 0 ? 1 : i === n - 1 ? 1 : 0.45}
            />
          );
        })}
      </svg>
    );
  }

  const pad = 2;
  const x = (i: number) => (n === 1 ? width / 2 : pad + (i / (n - 1)) * (width - pad * 2));
  const y = (v: number) => height - pad - (v / max) * (height - pad * 2);
  const d = values.map((v, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const area = `${d} L${x(n - 1).toFixed(1)},${height} L${x(0).toFixed(1)},${height} Z`;
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className={`overflow-visible ${className}`} {...a11y}>
      <defs>
        <linearGradient id={`${id}-g`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity={0.16} />
          <stop offset="100%" stopColor={color} stopOpacity={0} />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#${id}-g)`} />
      <path d={d} fill="none" stroke={color} strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={x(n - 1)} cy={y(values[n - 1])} r={2.25} fill={color} stroke="#fff" strokeWidth={1} />
    </svg>
  );
}

// ─── Vots ─────────────────────────────────────────────────────────────────────

export interface Vots {
  favor: number;
  contra: number;
  abstencio: number;
  /** Diputats que no voten (opcional) */
  noVoten?: number;
}

/**
 * Barra apilada de vots (a favor / en contra / abstenció) amb els totals.
 * `marker` marca la majoria necessària (p. ex. 68 de 135).
 */
export function VoteBar({
  vots,
  total,
  marker,
  showLegend = true,
  height = 6,
  className = "",
}: {
  vots: Vots;
  /** Total de la cambra; per defecte, la suma dels vots */
  total?: number;
  marker?: { value: number; label: string };
  showLegend?: boolean;
  height?: number;
  className?: string;
}) {
  const sum = vots.favor + vots.contra + vots.abstencio + (vots.noVoten ?? 0);
  const t = Math.max(total ?? sum, 1);
  const seg = [
    { key: "favor", v: vots.favor, c: VOT_COLORS.favor, l: "a favor" },
    { key: "contra", v: vots.contra, c: VOT_COLORS.contra, l: "en contra" },
    { key: "abstencio", v: vots.abstencio, c: VOT_COLORS.abstencio, l: vots.abstencio === 1 ? "abstenció" : "abstencions" },
    ...(vots.noVoten ? [{ key: "noVoten", v: vots.noVoten, c: VOT_COLORS.noVoten, l: "no voten" }] : []),
  ];
  const desc = seg.map((s) => `${formatNum(s.v)} ${s.l}`).join(", ");
  const unanim = vots.contra === 0 && vots.abstencio === 0 && vots.favor > 0;
  return (
    <div className={`min-w-0 ${className}`}>
      <div className="relative">
        <div role="img" aria-label={`Votació: ${desc}`} className="flex w-full overflow-hidden rounded-full bg-slate-100 gap-[1.5px]" style={{ height }}>
          {seg.map((s) =>
            s.v > 0 ? <span key={s.key} className="h-full first:rounded-l-full last:rounded-r-full" style={{ width: `${(s.v / t) * 100}%`, background: s.c }} /> : null
          )}
        </div>
        {marker && (
          <span
            className="absolute -top-[3px] w-[2px] rounded-full bg-text-primary/70"
            style={{ left: `calc(${(marker.value / t) * 100}% - 1px)`, height: height + 6 }}
            title={marker.label}
            aria-hidden
          />
        )}
      </div>
      {showLegend && (
        <p className="flex items-center gap-8 mt-5 text-[11px] tabular-nums text-text-secondary whitespace-nowrap" aria-hidden>
          {unanim ? (
            <span className="font-semibold text-emerald-700">Unanimitat · {formatNum(vots.favor)}</span>
          ) : (
            seg.slice(0, 3).map((s) => (
              <span key={s.key} className="inline-flex items-center gap-3">
                <span className="w-[6px] h-[6px] rounded-full" style={{ background: s.c }} />
                <span className="font-semibold text-text-primary">{formatNum(s.v)}</span>
              </span>
            ))
          )}
        </p>
      )}
    </div>
  );
}

// ─── Barres horitzontals ──────────────────────────────────────────────────────

export interface BarDatum {
  key: string;
  label: string;
  value: number;
  color: string;
  /** Text a la dreta (per defecte, el valor) */
  valueLabel?: string;
  /** Detall sota l'etiqueta o al costat («12 intervencions») */
  detail?: string;
  /** Destaca la fila (p. ex. el grup propi) */
  highlight?: boolean;
}

/** Llista de barres horitzontals ordenades (temps de paraula, recomptes per tipologia...). */
export function HBarList({
  data,
  max,
  label,
  showShare = false,
  className = "",
}: {
  data: BarDatum[];
  max?: number;
  label: string;
  /** Mostra el percentatge sobre el total */
  showShare?: boolean;
  className?: string;
}) {
  const top = max ?? Math.max(1, ...data.map((d) => d.value));
  const total = data.reduce((s, d) => s + d.value, 0) || 1;
  return (
    <ul aria-label={label} className={`space-y-8 ${className}`}>
      {data.map((d) => (
        <li key={d.key} className={`grid grid-cols-[minmax(72px,120px)_1fr_auto] items-center gap-x-10 ${d.highlight ? "-mx-8 px-8 py-4 rounded-small bg-amber-50/70 ring-1 ring-amber-200" : ""}`}>
          <span className="flex items-center gap-6 min-w-0">
            <span className="w-[8px] h-[8px] rounded-full shrink-0" style={{ background: d.color }} aria-hidden />
            <span className={`text-[12px] truncate ${d.highlight ? "font-bold text-text-primary" : "font-medium text-text-primary"}`} title={d.label}>
              {d.label}
            </span>
          </span>
          <span className="relative h-[8px] rounded-full bg-slate-100 overflow-hidden" aria-hidden>
            <span
              className="absolute inset-y-0 left-0 rounded-full transition-[width] duration-500 motion-reduce:transition-none"
              style={{ width: `${Math.max(d.value > 0 ? 2 : 0, (d.value / top) * 100)}%`, background: d.color }}
            />
          </span>
          <span className="text-[12px] tabular-nums text-right whitespace-nowrap">
            <span className="font-semibold text-text-primary">{d.valueLabel ?? formatNum(d.value)}</span>
            {showShare && <span className="text-text-tertiary ml-6">{formatPct(d.value / total)}</span>}
            {d.detail && <span className="block text-[10.5px] text-text-tertiary">{d.detail}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}

// ─── Composició ───────────────────────────────────────────────────────────────

/**
 * Barra de composició: un segment per grup, proporcional als membres o
 * escons, amb llegenda. `propi` es ressalta amb un subratllat.
 */
export function CompositionBar({
  data,
  height = 10,
  showLegend = true,
  marker,
  className = "",
}: {
  data: Array<{ key: string; label: string; value: number; color: string; propi?: boolean }>;
  height?: number;
  showLegend?: boolean;
  marker?: { value: number; label: string };
  className?: string;
}) {
  const total = Math.max(1, data.reduce((s, d) => s + d.value, 0));
  return (
    <div className={className}>
      <div className="relative">
        <div
          role="img"
          aria-label={`Composició: ${data.map((d) => `${d.label} ${d.value}`).join(", ")}`}
          className="flex w-full overflow-hidden rounded-[4px] gap-[2px]"
          style={{ height }}
        >
          {data.map((d) => (
            <span key={d.key} className="h-full relative first:rounded-l-[4px] last:rounded-r-[4px]" style={{ width: `${(d.value / total) * 100}%`, background: d.color }} title={`${d.label}: ${d.value}`}>
              {d.propi && <span className="absolute -bottom-[4px] left-0 right-0 h-[2px] rounded-full bg-amber-500" aria-hidden />}
            </span>
          ))}
        </div>
        {marker && (
          <span className="absolute -top-[4px] w-[2px] bg-text-primary rounded-full" style={{ left: `calc(${(marker.value / total) * 100}% - 1px)`, height: height + 8 }} title={marker.label} aria-hidden />
        )}
      </div>
      {showLegend && (
        <ul className="flex flex-wrap gap-x-12 gap-y-4 mt-10" aria-hidden>
          {data.map((d) => (
            <li key={d.key} className={`inline-flex items-center gap-5 text-[11px] ${d.propi ? "font-bold text-text-primary" : "text-text-secondary"}`}>
              <span className="w-[8px] h-[8px] rounded-[2px]" style={{ background: d.color }} />
              {d.label}
              <span className="tabular-nums font-semibold text-text-primary">{d.value}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Anell de proporció petit (p. ex. % de respostes en termini). */
export function RingStat({ value, max = 100, size = 36, stroke = 4, color = "#0f4c81", label }: { value: number; max?: number; size?: number; stroke?: number; color?: string; label: string }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} className="-rotate-90 shrink-0">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#e2e8f0" strokeWidth={stroke} />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke={color}
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={`${c * pct} ${c}`}
        className="transition-[stroke-dasharray] duration-700 motion-reduce:transition-none"
      />
    </svg>
  );
}
