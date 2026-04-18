"use client";

import { useState } from "react";

// ─── BarChart ─────────────────────────────────────────────────────────────────
interface BarDatum { label: string; value: number }
export function BarChart({
  data,
  compare,
  height = 140,
  color = "var(--brand, #0F4C81)",
}: {
  data: BarDatum[];
  compare?: BarDatum[];
  height?: number;
  color?: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((d, i) => Math.max(d.value, compare?.[i]?.value ?? 0)));
  const barW = 100 / (data.length * (compare ? 2.4 : 1.4));
  const gap  = compare ? barW * 0.2 : barW * 0.4;
  const slot = compare ? barW * 2 + gap : barW + gap;

  return (
    <div className="relative w-full">
      <svg
        viewBox={`0 0 100 ${height}`}
        preserveAspectRatio="none"
        style={{ width: "100%", height, display: "block", overflow: "visible" }}
      >
        {[0, 0.25, 0.5, 0.75, 1].map((f) => (
          <line
            key={f}
            x1="0" y1={height * (1 - f)}
            x2="100" y2={height * (1 - f)}
            stroke="#EEF1F5" strokeWidth="1" vectorEffect="non-scaling-stroke"
          />
        ))}
        {data.map((d, i) => {
          const h = (d.value / max) * (height - 16);
          const x = i * slot + gap / 2;
          return (
            <g key={i} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
              <rect
                x={x} y={height - h - 12} width={barW} height={h} fill={color} rx="1"
                style={{ opacity: hover === null || hover === i ? 1 : 0.5, transition: "opacity 100ms" }}
              />
              {compare && (
                <rect
                  x={x + barW}
                  y={height - ((compare[i].value / max) * (height - 16)) - 12}
                  width={barW} height={(compare[i].value / max) * (height - 16)}
                  fill="#9AAABB" rx="1"
                  style={{ opacity: hover === null || hover === i ? 0.85 : 0.4, transition: "opacity 100ms" }}
                />
              )}
            </g>
          );
        })}
      </svg>
      <div className="flex mt-1">
        {data.map((d, i) => (
          <div
            key={i}
            style={{ flex: 1, fontSize: 9, textAlign: "center", color: "var(--text-tertiary, #9AAABB)", fontWeight: hover === i ? 700 : 400 }}
          >{d.label}</div>
        ))}
      </div>
      {hover !== null && (
        <div
          style={{
            position: "absolute", background: "#0D1B2A", color: "#fff",
            fontSize: 11, padding: "5px 8px", borderRadius: 6, pointerEvents: "none",
            whiteSpace: "nowrap", zIndex: 100,
            left: `calc(${((hover + 0.5) / data.length) * 100}% - 40px)`,
            top: -28, width: 80, textAlign: "center",
            boxShadow: "0 4px 14px rgba(13,27,42,0.15)",
          }}
        >
          {data[hover].label}: <b>{data[hover].value}</b>
          {compare && <><br />Anterior: {compare[hover].value}</>}
        </div>
      )}
    </div>
  );
}

// ─── LineChart ────────────────────────────────────────────────────────────────
interface LineDatum { label: string; value: number }
export function LineChart({
  data, height = 160, color = "var(--brand, #0F4C81)", fill = true,
}: {
  data: LineDatum[]; height?: number; color?: string; fill?: boolean;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(...data.map((d) => d.value));
  const min = Math.min(...data.map((d) => d.value));
  const pad = (max - min) * 0.15 || 1;
  const yMax = max + pad;
  const yMin = Math.max(0, min - pad);

  const pts = data.map((d, i) => ({
    x: (i / (data.length - 1)) * 100,
    y: height - ((d.value - yMin) / (yMax - yMin)) * (height - 20) - 12,
    v: d.value, l: d.label,
  }));
  const path = pts.map((p, i) => `${i === 0 ? "M" : "L"}${p.x} ${p.y}`).join(" ");
  const area = `${path} L 100 ${height - 12} L 0 ${height - 12} Z`;

  return (
    <div
      className="relative w-full"
      onMouseLeave={() => setHover(null)}
      onMouseMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        const pct = (e.clientX - r.left) / r.width;
        setHover(Math.max(0, Math.min(data.length - 1, Math.round(pct * (data.length - 1)))));
      }}
    >
      <svg viewBox={`0 0 100 ${height}`} preserveAspectRatio="none"
        style={{ width: "100%", height, display: "block", overflow: "visible" }}>
        {[0, 0.25, 0.5, 0.75, 1].map((f) => (
          <line key={f}
            x1="0" y1={height * (1 - f) * (1 - 12 / height) + 12 * f}
            x2="100" y2={height * (1 - f) * (1 - 12 / height) + 12 * f}
            stroke="#EEF1F5" strokeWidth="1" vectorEffect="non-scaling-stroke"
          />
        ))}
        {fill && <path d={area} fill={color} opacity="0.08" />}
        <path d={path} fill="none" stroke={color} strokeWidth="2"
          vectorEffect="non-scaling-stroke" strokeLinecap="round" strokeLinejoin="round" />
        {pts.map((p, i) => (
          <circle key={i} cx={p.x} cy={p.y} r={hover === i ? 3.5 : 2}
            fill="#fff" stroke={color} strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
        ))}
        {hover !== null && (
          <line x1={pts[hover].x} y1="0" x2={pts[hover].x} y2={height - 12}
            stroke="#9AAABB" strokeDasharray="2 2" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        )}
      </svg>
      <div className="flex mt-1">
        {data.map((d, i) => (
          <div key={i} style={{ flex: 1, fontSize: 9, textAlign: "center", color: "var(--text-tertiary, #9AAABB)", fontWeight: hover === i ? 700 : 400 }}>
            {d.label}
          </div>
        ))}
      </div>
      {hover !== null && (
        <div style={{
          position: "absolute", background: "#0D1B2A", color: "#fff",
          fontSize: 11, padding: "5px 8px", borderRadius: 6, pointerEvents: "none",
          whiteSpace: "nowrap", zIndex: 100, textAlign: "center",
          left: `calc(${pts[hover].x}% - 40px)`, top: -4, width: 80,
          boxShadow: "0 4px 14px rgba(13,27,42,0.15)",
        }}>
          {data[hover].label}: <b>{data[hover].value}</b>
        </div>
      )}
    </div>
  );
}

// ─── Donut ────────────────────────────────────────────────────────────────────
interface DonutDatum { label: string; value: number; color: string }
export function Donut({
  data, size = 140, thickness = 18, center,
}: {
  data: DonutDatum[]; size?: number; thickness?: number; center?: React.ReactNode;
}) {
  const total = data.reduce((s, d) => s + d.value, 0) || 1;
  const R = size / 2 - thickness / 2;
  const C = 2 * Math.PI * R;
  let offset = 0;
  return (
    <div style={{ position: "relative", width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ transform: "rotate(-90deg)" }}>
        <circle cx={size / 2} cy={size / 2} r={R} fill="none" stroke="#E8EDF3" strokeWidth={thickness} />
        {data.map((d, i) => {
          const len = (d.value / total) * C;
          const el = (
            <circle key={i} cx={size / 2} cy={size / 2} r={R} fill="none"
              stroke={d.color} strokeWidth={thickness}
              strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-offset} strokeLinecap="butt"
            />
          );
          offset += len;
          return el;
        })}
      </svg>
      {center && (
        <div style={{
          position: "absolute", inset: 0, display: "flex", flexDirection: "column",
          alignItems: "center", justifyContent: "center", textAlign: "center",
        }}>
          {center}
        </div>
      )}
    </div>
  );
}

// ─── Sparkline ────────────────────────────────────────────────────────────────
export function Sparkline({
  values, color = "var(--brand, #0F4C81)", width = 60, height = 20,
}: {
  values: number[]; color?: string; width?: number; height?: number;
}) {
  if (!values?.length) return null;
  const max = Math.max(...values);
  const min = Math.min(...values);
  const range = max - min || 1;
  const pts = values.map((v, i) => {
    const x = (i / (values.length - 1)) * width;
    const y = height - ((v - min) / range) * (height - 2) - 1;
    return `${x},${y}`;
  }).join(" ");
  return (
    <svg width={width} height={height} style={{ display: "block" }}>
      <polyline points={pts} fill="none" stroke={color} strokeWidth="1.5"
        strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// ─── HBarList ─────────────────────────────────────────────────────────────────
interface HBarItem { label: string; value: number; sub?: string; color?: string }
export function HBarList({
  items, color = "var(--brand, #0F4C81)", onClick,
}: {
  items: HBarItem[]; color?: string; onClick?: (item: HBarItem) => void;
}) {
  const maxVal = Math.max(...items.map((i) => i.value), 1);
  return (
    <div className="flex flex-col gap-2">
      {items.map((it, i) => (
        <div key={i} onClick={onClick ? () => onClick(it) : undefined}
          style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: 10, alignItems: "center", cursor: onClick ? "pointer" : "default" }}
        >
          <div>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
              <span style={{ fontSize: 12, color: "var(--text-primary, #0D1B2A)", fontWeight: 500 }}>{it.label}</span>
              {it.sub && <span style={{ fontSize: 10, color: "var(--text-tertiary, #9AAABB)" }}>{it.sub}</span>}
            </div>
            <div style={{ height: 6, background: "#E8EDF3", borderRadius: 3, overflow: "hidden" }}>
              <div style={{
                height: "100%", width: `${(it.value / maxVal) * 100}%`,
                background: it.color ?? color, borderRadius: 3, transition: "width 250ms",
              }} />
            </div>
          </div>
          <div style={{ fontSize: 13, fontWeight: 700, color: "var(--text-primary, #0D1B2A)", minWidth: 32, textAlign: "right" }}>
            {it.value}
          </div>
        </div>
      ))}
    </div>
  );
}

// ─── Heatmap ──────────────────────────────────────────────────────────────────
export function Heatmap({
  rows, cols, grid,
}: {
  rows: string[]; cols: string[]; grid: number[][];
}) {
  const max = Math.max(...grid.flat(), 0.001);
  return (
    <div style={{ display: "grid", gridTemplateColumns: `120px repeat(${cols.length}, 1fr)`, gap: 2, fontSize: 10 }}>
      <div />
      {cols.map((c, i) => (
        <div key={i} style={{ textAlign: "center", color: "var(--text-tertiary, #9AAABB)", fontWeight: 600, fontSize: 9 }}>{c}</div>
      ))}
      {rows.map((r, ri) => (
        <>
          <div key={`r${ri}`} style={{ color: "var(--text-secondary, #6B7A8D)", fontSize: 11, padding: "4px 6px", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{r}</div>
          {cols.map((_, ci) => {
            const v = grid[ri]?.[ci] ?? 0;
            return (
              <div key={ci} style={{
                height: 18, borderRadius: 3,
                background: `rgba(15,76,129,${0.06 + (v / max) * 0.9})`,
                border: "1px solid rgba(15,76,129,0.05)",
              }} title={`${r} · ${cols[ci]}: ${v}`} />
            );
          })}
        </>
      ))}
    </div>
  );
}

// ─── KPI Card ─────────────────────────────────────────────────────────────────
import { TrendingUp, TrendingDown, LucideIcon } from "lucide-react";

export function KpiCard({
  label, value, delta, deltaLabel, icon: Icon, spark, color = "var(--brand, #0F4C81)",
}: {
  label: string; value: number | string; delta?: number; deltaLabel?: string;
  icon?: LucideIcon; spark?: number[]; color?: string;
}) {
  const positive = (delta ?? 0) > 0;
  const neutral  = delta === undefined || delta === 0;
  return (
    <div style={{
      background: "var(--surface, #fff)", border: "1px solid var(--border, #E8EDF3)",
      borderRadius: 12, padding: "14px 16px",
      boxShadow: "0 1px 3px rgba(13,27,42,0.07)", display: "flex", flexDirection: "column", gap: 10,
    }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: "1.5px", textTransform: "uppercase", color: "var(--text-tertiary, #9AAABB)" }}>{label}</span>
        {Icon && (
          <div style={{ width: 26, height: 26, borderRadius: 6, background: `${color}15`, display: "flex", alignItems: "center", justifyContent: "center" }}>
            <Icon size={14} color={color} />
          </div>
        )}
      </div>
      <div style={{ display: "flex", alignItems: "flex-end", gap: 8, lineHeight: 1 }}>
        <div style={{ fontSize: 28, fontWeight: 700, color: "var(--text-primary, #0D1B2A)", letterSpacing: "-0.5px" }}>{value}</div>
        {!neutral && (
          <div style={{ display: "inline-flex", alignItems: "center", gap: 2, fontSize: 11, fontWeight: 700, color: positive ? "#16A34A" : "#EF4444", marginBottom: 3 }}>
            {positive ? <TrendingUp size={11} /> : <TrendingDown size={11} />}
            {positive ? "+" : ""}{delta}
          </div>
        )}
      </div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        {deltaLabel && <span style={{ fontSize: 11, color: "var(--text-tertiary, #9AAABB)" }}>{deltaLabel}</span>}
        {spark && <Sparkline values={spark} color={color} />}
      </div>
    </div>
  );
}
