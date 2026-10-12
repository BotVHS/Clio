"use client";

/**
 * Gràfics del full de càlcul en SVG (columnes, barres, línies, àrea, pastís,
 * anell i dispersió) a partir d'un rang de dades del llibre.
 */

import { memo } from "react";
import type { ChartModel } from "@/lib/office/sheet/model";
import { parseRange, splitSheetRef } from "@/lib/office/sheet/model";
import { formatValue } from "@/lib/office/sheet/numfmt";
import type { SheetStore } from "@/lib/office/sheet/store";

export const CHART_COLORS = ["#4472C4", "#ED7D31", "#A5A5A5", "#FFC000", "#5B9BD5", "#70AD47", "#264478", "#9E480E", "#636363", "#997300", "#43682B", "#7CAFDD"];

export const CHART_TYPES: { id: ChartModel["type"]; label: string }[] = [
  { id: "column", label: "Columnes" },
  { id: "bar", label: "Barres" },
  { id: "line", label: "Línies" },
  { id: "area", label: "Àrea" },
  { id: "pie", label: "Pastís" },
  { id: "doughnut", label: "Anell" },
  { id: "scatter", label: "Dispersió" },
];

export interface ChartData {
  categories: string[];
  /** Valors numèrics de la categoria (dispersió) */
  xs: (number | null)[];
  series: { name: string; values: (number | null)[] }[];
}

export function chartData(store: SheetStore, sheet: number, chart: ChartModel): ChartData {
  const { sheet: shName, range } = splitSheetRef(chart.range);
  const s = shName ? store.data.sheetIndex(shName) : sheet;
  const rg = parseRange(range);
  const empty: ChartData = { categories: [], xs: [], series: [] };
  if (s < 0 || !rg) return empty;
  const r2 = Math.min(rg.r2, rg.r1 + 2000), c2 = Math.min(rg.c2, rg.c1 + 60);
  const rows = r2 - rg.r1 + 1, cols = c2 - rg.c1 + 1;
  const val = (i: number, j: number) => store.value(s, rg.r1 + i, rg.c1 + j);
  const txt = (i: number, j: number) => store.display(s, rg.r1 + i, rg.c1 + j)?.text ?? "";
  // Matriu orientada: sèries en columnes (o files si byRows)
  const byRows = !!chart.byRows;
  const R = byRows ? cols : rows, C = byRows ? rows : cols;
  const at = (i: number, j: number) => (byRows ? val(j, i) : val(i, j));
  const atT = (i: number, j: number) => (byRows ? txt(j, i) : txt(i, j));
  // Columna d'etiquetes: text a les files de dades (a partir de la segona)
  let labelCol = false;
  if (C > 1) {
    labelCol = Array.from({ length: Math.max(0, R - 1) }, (_, i) => at(i + 1, 0)).some((v) => typeof v === "string") || !atT(0, 0);
    if (chart.type === "scatter") labelCol = true;
  }
  // Fila de noms de sèrie: text a les columnes de dades de la primera fila
  let headerRow = chart.headers ?? false;
  if (chart.headers === undefined) {
    headerRow = R > 1 && Array.from({ length: C }, (_, j) => j).filter((j) => !labelCol || j > 0).some((j) => typeof at(0, j) === "string");
  }
  const start = headerRow ? 1 : 0;
  const categories: string[] = [];
  const xs: (number | null)[] = [];
  for (let i = start; i < R; i++) {
    categories.push(labelCol ? atT(i, 0) : String(i - start + 1));
    const xv = labelCol ? at(i, 0) : i - start + 1;
    xs.push(typeof xv === "number" ? xv : null);
  }
  const series: ChartData["series"] = [];
  for (let j = labelCol ? 1 : 0; j < C; j++) {
    const name = headerRow ? atT(0, j) : `Sèrie ${series.length + 1}`;
    const values: (number | null)[] = [];
    for (let i = start; i < R; i++) { const v = at(i, j); values.push(typeof v === "number" ? v : null); }
    series.push({ name: name || `Sèrie ${series.length + 1}`, values });
  }
  return { categories, xs, series };
}

function niceTicks(min: number, max: number, count = 5): number[] {
  if (min === max) { if (min === 0) { max = 1; } else { const d = Math.abs(min) * 0.1; min -= d; max += d; } }
  const span = max - min;
  const step0 = span / count;
  const mag = Math.pow(10, Math.floor(Math.log10(step0)));
  const norm = step0 / mag;
  const step = (norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10) * mag;
  const lo = Math.floor(min / step) * step, hi = Math.ceil(max / step) * step;
  const out: number[] = [];
  for (let v = lo; v <= hi + step / 2; v += step) out.push(Number(v.toPrecision(12)));
  return out;
}

function fmtTick(v: number, step: number): string {
  const dec = step >= 1 ? 0 : Math.min(6, Math.ceil(-Math.log10(step)));
  if (Math.abs(v) >= 1e6 && step >= 1e5) return formatValue(v / 1e6, "#,##0.#").text + " M";
  return formatValue(v, dec ? "#,##0." + "0".repeat(dec) : "#,##0").text;
}

function truncate(s: string, n: number) { return s.length > n ? s.slice(0, n - 1) + "…" : s; }

export const ChartSvg = memo(function ChartSvg({ chart, data, width, height }: { chart: ChartModel; data: ChartData; width: number; height: number }) {
  const W = Math.max(120, width), H = Math.max(90, height);
  const title = chart.title;
  const legend = chart.legend !== false && (data.series.length > 1 || chart.type === "pie" || chart.type === "doughnut");
  const top = title ? 34 : 14;
  const legendW = legend ? Math.min(150, Math.max(70, W * 0.24)) : 0;
  const font = "Calibri, Carlito, 'Segoe UI', Arial, sans-serif";

  const titleEl = title ? (
    <text x={(W - legendW) / 2 + (legend ? 0 : 0)} y={22} textAnchor="middle" fontSize={15} fontWeight={600} fill="#404040" fontFamily={font}>{truncate(title, 60)}</text>
  ) : null;

  if (!data.series.length || !data.categories.length) {
    return (
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={title ?? "Gràfic"}>
        <rect width={W} height={H} fill="#FFFFFF" />
        {titleEl}
        <text x={W / 2} y={H / 2} textAnchor="middle" fontSize={12} fill="#888" fontFamily={font}>Sense dades numèriques al rang</text>
      </svg>
    );
  }

  const legendItems = chart.type === "pie" || chart.type === "doughnut"
    ? data.categories.map((c, i) => ({ name: c, color: CHART_COLORS[i % CHART_COLORS.length] }))
    : data.series.map((s, i) => ({ name: s.name, color: CHART_COLORS[i % CHART_COLORS.length] }));
  const legendEl = legend ? (
    <g fontFamily={font} fontSize={11} fill="#404040">
      {legendItems.slice(0, Math.floor((H - top - 10) / 18)).map((it, i) => (
        <g key={i} transform={`translate(${W - legendW + 8}, ${top + 8 + i * 18})`}>
          <rect width={10} height={10} y={-1} rx={2} fill={it.color} />
          <text x={16} y={8}>{truncate(it.name, Math.floor((legendW - 24) / 6))}</text>
        </g>
      ))}
    </g>
  ) : null;

  if (chart.type === "pie" || chart.type === "doughnut") {
    const vals = data.series[0].values.map((v) => Math.max(0, v ?? 0));
    const total = vals.reduce((a, b) => a + b, 0) || 1;
    const cx = (W - legendW) / 2, cy = top + (H - top - 10) / 2;
    const rad = Math.max(10, Math.min((W - legendW) / 2 - 16, (H - top - 16) / 2));
    const inner = chart.type === "doughnut" ? rad * 0.55 : 0;
    let a0 = -Math.PI / 2;
    const slices = vals.map((v, i) => {
      const a1 = a0 + (v / total) * Math.PI * 2;
      const large = a1 - a0 > Math.PI ? 1 : 0;
      const p = (a: number, r: number) => `${cx + r * Math.cos(a)},${cy + r * Math.sin(a)}`;
      let d: string;
      if (v / total >= 0.9999) d = inner ? `M${p(0, rad)}A${rad},${rad} 0 1 1 ${p(Math.PI, rad)}A${rad},${rad} 0 1 1 ${p(0, rad)}M${p(0, inner)}A${inner},${inner} 0 1 0 ${p(Math.PI, inner)}A${inner},${inner} 0 1 0 ${p(0, inner)}Z` : `M${p(0, rad)}A${rad},${rad} 0 1 1 ${p(Math.PI, rad)}A${rad},${rad} 0 1 1 ${p(0, rad)}Z`;
      else if (inner) d = `M${p(a0, rad)}A${rad},${rad} 0 ${large} 1 ${p(a1, rad)}L${p(a1, inner)}A${inner},${inner} 0 ${large} 0 ${p(a0, inner)}Z`;
      else d = `M${cx},${cy}L${p(a0, rad)}A${rad},${rad} 0 ${large} 1 ${p(a1, rad)}Z`;
      const mid = (a0 + a1) / 2;
      const label = v / total >= 0.05 ? { x: cx + (inner ? (rad + inner) / 2 : rad * 0.62) * Math.cos(mid), y: cy + (inner ? (rad + inner) / 2 : rad * 0.62) * Math.sin(mid), t: `${Math.round((v / total) * 100)}%` } : null;
      a0 = a1;
      return { d, color: CHART_COLORS[i % CHART_COLORS.length], label };
    });
    return (
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={title ?? "Gràfic"}>
        <rect width={W} height={H} fill="#FFFFFF" />
        {titleEl}
        {slices.map((s, i) => <path key={i} d={s.d} fill={s.color} stroke="#FFFFFF" strokeWidth={1.5} fillRule="evenodd" />)}
        {slices.map((s, i) => s.label && <text key={`l${i}`} x={s.label.x} y={s.label.y + 4} textAnchor="middle" fontSize={11} fill="#FFFFFF" fontWeight={600} fontFamily={font}>{s.label.t}</text>)}
        {legendEl}
      </svg>
    );
  }

  const horizontal = chart.type === "bar";
  const stacked = !!chart.stacked && chart.type !== "scatter" && chart.type !== "line";
  const n = data.categories.length;
  let min = 0, max = 0;
  if (stacked) {
    for (let i = 0; i < n; i++) {
      let pos = 0, neg = 0;
      for (const s of data.series) { const v = s.values[i] ?? 0; if (v >= 0) pos += v; else neg += v; }
      max = Math.max(max, pos); min = Math.min(min, neg);
    }
  } else {
    const all = data.series.flatMap((s) => s.values.filter((v): v is number => v !== null));
    max = Math.max(0, ...all); min = Math.min(0, ...all);
    if (chart.type === "line" || chart.type === "scatter") { const mn = Math.min(...all), mx = Math.max(...all); if (mn > 0 && mn > mx * 0.5) min = mn; else min = Math.min(0, mn); max = mx; }
  }
  const ticks = niceTicks(min, max);
  const step = ticks.length > 1 ? ticks[1] - ticks[0] : 1;
  const vmin = ticks[0], vmax = ticks[ticks.length - 1];
  const labelW = Math.min(90, Math.max(...ticks.map((t) => fmtTick(t, step).length)) * 6.5 + 10);
  const catLabelW = horizontal ? Math.min(110, Math.max(...data.categories.map((c) => c.length)) * 6 + 10) : 0;
  const left = (horizontal ? catLabelW : labelW) + 6;
  const bottom = horizontal ? 22 : 26;
  const plotW = Math.max(20, W - legendW - left - 14), plotH = Math.max(20, H - top - bottom - 6);
  const px0 = left, py0 = top;

  // Escala de valors
  const valPos = (v: number) => horizontal ? px0 + ((v - vmin) / (vmax - vmin)) * plotW : py0 + plotH - ((v - vmin) / (vmax - vmin)) * plotH;
  // Escala de categories / x
  let xmin = 0, xmax = 1;
  if (chart.type === "scatter") {
    const xv = data.xs.filter((x): x is number => x !== null);
    xmin = Math.min(...xv); xmax = Math.max(...xv);
    if (xmin === xmax) { xmin -= 1; xmax += 1; }
  }
  const xticks = chart.type === "scatter" ? niceTicks(xmin, xmax) : [];
  const xs0 = xticks.length ? xticks[0] : xmin, xs1 = xticks.length ? xticks[xticks.length - 1] : xmax;
  const band = (horizontal ? plotH : plotW) / n;
  const catCenter = (i: number) => (horizontal ? py0 + band * (i + 0.5) : px0 + band * (i + 0.5));
  const scatterX = (x: number) => px0 + ((x - xs0) / (xs1 - xs0)) * plotW;

  const grid = ticks.map((t) => {
    const p = valPos(t);
    return horizontal
      ? <g key={t}><line x1={p} x2={p} y1={py0} y2={py0 + plotH} stroke="#E5E5E5" /><text x={p} y={py0 + plotH + 15} textAnchor="middle" fontSize={10.5} fill="#595959" fontFamily={font}>{fmtTick(t, step)}</text></g>
      : <g key={t}><line x1={px0} x2={px0 + plotW} y1={p} y2={p} stroke="#E5E5E5" /><text x={px0 - 6} y={p + 3.5} textAnchor="end" fontSize={10.5} fill="#595959" fontFamily={font}>{fmtTick(t, step)}</text></g>;
  });
  const maxLabels = Math.max(1, Math.floor((horizontal ? plotH : plotW) / (horizontal ? 14 : 46)));
  const every = Math.ceil(n / maxLabels);
  const catLabels = chart.type === "scatter"
    ? xticks.map((t) => <text key={t} x={scatterX(t)} y={py0 + plotH + 16} textAnchor="middle" fontSize={10.5} fill="#595959" fontFamily={font}>{fmtTick(t, xticks.length > 1 ? xticks[1] - xticks[0] : 1)}</text>)
    : data.categories.map((c, i) => (i % every !== 0 ? null : horizontal
      ? <text key={i} x={px0 - 6} y={catCenter(i) + 3.5} textAnchor="end" fontSize={10.5} fill="#595959" fontFamily={font}>{truncate(c, 18)}</text>
      : <text key={i} x={catCenter(i)} y={py0 + plotH + 16} textAnchor="middle" fontSize={10.5} fill="#595959" fontFamily={font}>{truncate(c, Math.max(4, Math.floor((band * every) / 6)))}</text>));
  const zero = valPos(Math.max(vmin, Math.min(vmax, 0)));
  const marks: JSX.Element[] = [];
  const ns = data.series.length;
  if (chart.type === "column" || chart.type === "bar") {
    const groupW = band * 0.72;
    const barW = stacked ? groupW : groupW / ns;
    const posAcc = new Array(n).fill(0), negAcc = new Array(n).fill(0);
    data.series.forEach((s, si) => {
      s.values.forEach((v, i) => {
        if (v === null) return;
        let a: number, b: number;
        if (stacked) {
          const base = v >= 0 ? posAcc[i] : negAcc[i];
          a = valPos(base); b = valPos(base + v);
          if (v >= 0) posAcc[i] += v; else negAcc[i] += v;
        } else { a = zero; b = valPos(v); }
        const off = catCenter(i) - groupW / 2 + (stacked ? 0 : barW * si);
        const color = CHART_COLORS[si % CHART_COLORS.length];
        marks.push(horizontal
          ? <rect key={`${si}-${i}`} x={Math.min(a, b)} y={off} width={Math.abs(b - a)} height={Math.max(1, barW - 1)} fill={color}><title>{`${s.name} · ${data.categories[i]}: ${formatValue(v, "General").text}`}</title></rect>
          : <rect key={`${si}-${i}`} x={off} y={Math.min(a, b)} width={Math.max(1, barW - 1)} height={Math.abs(b - a)} fill={color}><title>{`${s.name} · ${data.categories[i]}: ${formatValue(v, "General").text}`}</title></rect>);
      });
    });
  } else if (chart.type === "line" || chart.type === "area") {
    const acc = new Array(n).fill(0);
    const layers = data.series.map((s, si) => {
      const pts = s.values.map((v, i) => {
        if (v === null) return null;
        const base = stacked ? acc[i] : 0;
        const y = valPos(base + v);
        if (stacked) acc[i] += v;
        return { x: catCenter(i), y, y0: valPos(base), v };
      });
      return { s, si, pts };
    });
    (chart.type === "area" ? [...layers].reverse() : layers).forEach(({ s, si, pts }) => {
      const color = CHART_COLORS[si % CHART_COLORS.length];
      const valid = pts.filter((p): p is NonNullable<typeof p> => !!p);
      if (!valid.length) return;
      const line = valid.map((p, k) => `${k ? "L" : "M"}${p.x},${p.y}`).join("");
      if (chart.type === "area") {
        const base = [...valid].reverse().map((p) => `L${p.x},${stacked ? p.y0 : zero}`).join("");
        marks.push(<path key={`a${si}`} d={line + base + "Z"} fill={color} fillOpacity={0.55} stroke={color} strokeWidth={1.5} />);
      } else {
        marks.push(<path key={`l${si}`} d={line} fill="none" stroke={color} strokeWidth={2.25} strokeLinejoin="round" />);
        valid.forEach((p, k) => marks.push(<circle key={`p${si}-${k}`} cx={p.x} cy={p.y} r={valid.length > 40 ? 0 : 3} fill={color}><title>{`${s.name}: ${formatValue(p.v, "General").text}`}</title></circle>));
      }
    });
  } else if (chart.type === "scatter") {
    data.series.forEach((s, si) => {
      const color = CHART_COLORS[si % CHART_COLORS.length];
      s.values.forEach((v, i) => {
        const x = data.xs[i];
        if (v === null || x === null) return;
        marks.push(<circle key={`${si}-${i}`} cx={scatterX(x)} cy={valPos(v)} r={3.5} fill={color} fillOpacity={0.85}><title>{`(${formatValue(x, "General").text}; ${formatValue(v, "General").text})`}</title></circle>);
      });
    });
  }

  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={title ?? "Gràfic"}>
      <rect width={W} height={H} fill="#FFFFFF" />
      {titleEl}
      {grid}
      {marks}
      {horizontal
        ? <line x1={zero} x2={zero} y1={py0} y2={py0 + plotH} stroke="#BFBFBF" />
        : <line x1={px0} x2={px0 + plotW} y1={zero} y2={zero} stroke="#BFBFBF" />}
      {catLabels}
      {legendEl}
    </svg>
  );
});
