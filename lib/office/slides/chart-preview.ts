/**
 * Previsualització SVG senzilla d'un gràfic (DrawingML c:chartSpace o dades pròpies):
 * barres/columnes, línies, àrees, pastís i anell. Isomòrfic.
 */

import { child, children, find, findAll, textContent, type XNode } from "./xml";

export interface ChartSeries { name: string; values: number[]; color?: string }
export interface ChartData {
  kind: "bar" | "column" | "line" | "area" | "pie" | "doughnut" | "scatter";
  title?: string;
  categories: string[];
  series: ChartSeries[];
}

/** Límits (el fitxer és de l'usuari: índexs i recomptes no són de fiar) */
const MAX_POINTS = 2000;
const MAX_SERIES = 40;

const PALETTE = ["#4472C4", "#ED7D31", "#A5A5A5", "#FFC000", "#5B9BD5", "#70AD47", "#264478", "#9E480E"];

function esc(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Extreu les dades d'un c:chartSpace (amb els valors en memòria cau) */
export function parseChartXml(root: XNode, accent: string[] = PALETTE, resolveColor?: (n: XNode) => string | undefined): ChartData | null {
  const plot = find(root, "c:plotArea");
  if (!plot) return null;
  const types: [string, ChartData["kind"]][] = [
    ["c:barChart", "column"], ["c:bar3DChart", "column"], ["c:lineChart", "line"], ["c:line3DChart", "line"],
    ["c:areaChart", "area"], ["c:area3DChart", "area"], ["c:pieChart", "pie"], ["c:pie3DChart", "pie"], ["c:ofPieChart", "pie"],
    ["c:doughnutChart", "doughnut"], ["c:scatterChart", "scatter"], ["c:radarChart", "line"], ["c:bubbleChart", "scatter"],
  ];
  let chartNode: XNode | undefined;
  let kind: ChartData["kind"] = "column";
  for (const [name, k] of types) {
    chartNode = child(plot, name);
    if (chartNode) { kind = k; break; }
  }
  if (!chartNode) return null;
  if (kind === "column" && child(chartNode, "c:barDir")?.attrs.val === "bar") kind = "bar";
  const titleNode = find(root, "c:title");
  const title = titleNode ? findAll(titleNode, "a:t").map(textContent).join("").trim() : undefined;
  const series: ChartSeries[] = [];
  let categories: string[] = [];
  children(chartNode, "c:ser").slice(0, MAX_SERIES).forEach((ser, i) => {
    const name = textContent(find(child(ser, "c:tx") ?? undefined, "c:v")).trim() || `Sèrie ${i + 1}`;
    const valNode = child(ser, "c:val") ?? child(ser, "c:yVal");
    const pts = findAll(valNode, "c:pt");
    const declared = Number(child(find(valNode, "c:numCache") ?? find(valNode, "c:numLit"), "c:ptCount")?.attrs.val);
    const cap = Math.min(MAX_POINTS, Number.isFinite(declared) && declared > 0 ? declared : MAX_POINTS);
    const vmap = new Map<number, number>();
    let maxIdx = -1;
    for (const p of pts) {
      const idx = Number(p.attrs.idx ?? vmap.size);
      if (!Number.isInteger(idx) || idx < 0 || idx >= cap) continue;
      const v = Number(textContent(child(p, "c:v")));
      vmap.set(idx, Number.isFinite(v) ? v : 0);
      if (idx > maxIdx) maxIdx = idx;
    }
    const values: number[] = Array.from({ length: maxIdx + 1 }, (_, k) => vmap.get(k) ?? 0);
    if (!categories.length) {
      const catNode = child(ser, "c:cat") ?? child(ser, "c:xVal");
      const cpts = findAll(catNode, "c:pt");
      const cmap = new Map<number, string>();
      let cmax = -1;
      for (const p of cpts) {
        const idx = Number(p.attrs.idx ?? cmap.size);
        if (!Number.isInteger(idx) || idx < 0 || idx >= MAX_POINTS) continue;
        cmap.set(idx, textContent(child(p, "c:v")).slice(0, 200));
        if (idx > cmax) cmax = idx;
      }
      categories = Array.from({ length: Math.min(cmax + 1, Math.max(values.length, cmax + 1)) }, (_, k) => cmap.get(k) ?? "");
    }
    let color: string | undefined;
    const spPr = child(ser, "c:spPr");
    const solid = spPr ? child(spPr, "a:solidFill") : undefined;
    if (solid && resolveColor) color = resolveColor(solid);
    series.push({ name, values, color: color ?? accent[i % accent.length] });
  });
  if (!series.length) return null;
  if (!categories.length) categories = series[0].values.map((_, i) => String(i + 1));
  return { kind, title: title || undefined, categories, series };
}

/** Dibuixa un gràfic com a SVG (w×h en px) */
export function chartToSvg(data: ChartData, w0 = 480, h0 = 300, opts: { font?: string; textColor?: string; gridColor?: string } = {}): string {
  const w = Math.max(50, Math.min(4000, Number.isFinite(w0) ? w0 : 480)), h = Math.max(40, Math.min(4000, Number.isFinite(h0) ? h0 : 300));
  data = {
    ...data,
    categories: data.categories.slice(0, MAX_POINTS),
    series: data.series.slice(0, MAX_SERIES).map((s) => ({ ...s, values: s.values.slice(0, MAX_POINTS).map((v) => (Number.isFinite(v) ? v : 0)) })),
  };
  const font = opts.font ?? "Calibri, Arial, sans-serif";
  const tc = opts.textColor ?? "#595959";
  const gc = opts.gridColor ?? "#D9D9D9";
  const out: string[] = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" font-family="${esc(font)}">`);
  out.push(`<rect width="${w}" height="${h}" fill="none"/>`);
  let top = 12;
  if (data.title) {
    out.push(`<text x="${w / 2}" y="${top + 14}" text-anchor="middle" font-size="16" fill="${tc}">${esc(data.title)}</text>`);
    top += 26;
  }
  const legendH = data.series.length > 1 || data.kind === "pie" || data.kind === "doughnut" ? 22 : 0;
  const bottom = h - legendH - 6;
  const colors = data.series.map((s, i) => s.color ?? PALETTE[i % PALETTE.length]);

  if (data.kind === "pie" || data.kind === "doughnut") {
    const vals = data.series[0].values;
    const total = vals.reduce((a, b) => a + Math.max(0, b), 0) || 1;
    const cx = w / 2, cy = (top + bottom) / 2, r = Math.max(10, Math.min(w / 2 - 20, (bottom - top) / 2 - 4));
    let ang = -Math.PI / 2;
    vals.forEach((v, i) => {
      const sweep = (Math.max(0, v) / total) * Math.PI * 2;
      const x1 = cx + r * Math.cos(ang), y1 = cy + r * Math.sin(ang);
      const x2 = cx + r * Math.cos(ang + sweep), y2 = cy + r * Math.sin(ang + sweep);
      const large = sweep > Math.PI ? 1 : 0;
      const col = PALETTE[i % PALETTE.length];
      if (sweep >= Math.PI * 2 - 1e-6) out.push(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="${col}"/>`);
      else out.push(`<path d="M${cx} ${cy} L${x1.toFixed(2)} ${y1.toFixed(2)} A${r} ${r} 0 ${large} 1 ${x2.toFixed(2)} ${y2.toFixed(2)} Z" fill="${col}" stroke="#fff" stroke-width="1.5"/>`);
      ang += sweep;
    });
    if (data.kind === "doughnut") out.push(`<circle cx="${cx}" cy="${cy}" r="${(r * 0.5).toFixed(2)}" fill="#fff"/>`);
    legend(out, data.categories.map((c, i) => ({ label: c, color: PALETTE[i % PALETTE.length] })), w, h - 8, tc);
    out.push("</svg>");
    return out.join("");
  }

  const all = data.series.flatMap((s) => s.values);
  const max = Math.max(0, ...all), min = Math.min(0, ...all);
  const span = max - min || 1;
  const step = niceStep(span / 5);
  const vmax = Math.ceil(max / step) * step, vmin = Math.floor(min / step) * step;
  const vspan = vmax - vmin || 1;
  const left = 44, right = w - 12;
  const horiz = data.kind === "bar";
  const plotW = right - left, plotH = bottom - top - 18;
  const pTop = top, pBottom = top + plotH;
  // Quadrícula i eixos
  // Nombre de línies fitat (amb valors enormes, v += step podria no avançar)
  const nTicks = Math.max(1, Math.min(20, Math.round(vspan / step)));
  for (let ti = 0; ti <= nTicks; ti++) {
    const v = vmin + (vspan * ti) / nTicks;
    if (horiz) {
      const x = left + ((v - vmin) / vspan) * plotW;
      out.push(`<line x1="${x.toFixed(1)}" y1="${pTop}" x2="${x.toFixed(1)}" y2="${pBottom}" stroke="${gc}" stroke-width="0.8"/>`);
      out.push(`<text x="${x.toFixed(1)}" y="${pBottom + 13}" text-anchor="middle" font-size="10" fill="${tc}">${fmt(v)}</text>`);
    } else {
      const y = pBottom - ((v - vmin) / vspan) * plotH;
      out.push(`<line x1="${left}" y1="${y.toFixed(1)}" x2="${right}" y2="${y.toFixed(1)}" stroke="${gc}" stroke-width="0.8"/>`);
      out.push(`<text x="${left - 6}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" font-size="10" fill="${tc}">${fmt(v)}</text>`);
    }
  }
  const n = data.categories.length || 1;
  const band = (horiz ? plotH : plotW) / n;
  data.categories.forEach((c, i) => {
    const label = c.length > 14 ? c.slice(0, 13) + "…" : c;
    if (horiz) out.push(`<text x="${left - 6}" y="${(pTop + band * (i + 0.5) + 3.5).toFixed(1)}" text-anchor="end" font-size="10" fill="${tc}">${esc(label)}</text>`);
    else out.push(`<text x="${(left + band * (i + 0.5)).toFixed(1)}" y="${pBottom + 13}" text-anchor="middle" font-size="10" fill="${tc}">${esc(label)}</text>`);
  });
  const zero = (v: number) => (horiz ? left + ((v - vmin) / vspan) * plotW : pBottom - ((v - vmin) / vspan) * plotH);
  if (data.kind === "column" || data.kind === "bar") {
    const ns = data.series.length;
    const gap = band * 0.2, bw = (band - gap * 2) / ns;
    data.series.forEach((s, si) => {
      s.values.forEach((v, i) => {
        const a0 = zero(0), a1 = zero(v);
        const pos = (horiz ? pTop : left) + band * i + gap + bw * si;
        if (horiz) out.push(`<rect x="${Math.min(a0, a1).toFixed(1)}" y="${pos.toFixed(1)}" width="${Math.abs(a1 - a0).toFixed(1)}" height="${bw.toFixed(1)}" fill="${colors[si]}"/>`);
        else out.push(`<rect x="${pos.toFixed(1)}" y="${Math.min(a0, a1).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.abs(a1 - a0).toFixed(1)}" fill="${colors[si]}"/>`);
      });
    });
  } else {
    data.series.forEach((s, si) => {
      const pts = s.values.map((v, i) => `${(left + band * (i + 0.5)).toFixed(1)},${zero(v).toFixed(1)}`);
      if (data.kind === "area" && pts.length) {
        out.push(`<polygon points="${(left + band * 0.5).toFixed(1)},${zero(0).toFixed(1)} ${pts.join(" ")} ${(left + band * (s.values.length - 0.5)).toFixed(1)},${zero(0).toFixed(1)}" fill="${colors[si]}" fill-opacity="0.75"/>`);
      } else {
        out.push(`<polyline points="${pts.join(" ")}" fill="none" stroke="${colors[si]}" stroke-width="2.25" stroke-linejoin="round"/>`);
        if (data.kind === "scatter" || s.values.length < 20) pts.forEach((p) => { const [x, y] = p.split(","); out.push(`<circle cx="${x}" cy="${y}" r="3" fill="${colors[si]}"/>`); });
      }
    });
  }
  if (legendH) legend(out, data.series.map((s, i) => ({ label: s.name, color: colors[i] })), w, h - 8, tc);
  out.push("</svg>");
  return out.join("");
}

function legend(out: string[], items: { label: string; color: string }[], w: number, y: number, tc: string) {
  const widths = items.map((it) => Math.min(120, it.label.length * 6 + 22));
  const total = widths.reduce((a, b) => a + b, 0);
  let x = Math.max(4, (w - total) / 2);
  items.forEach((it, i) => {
    out.push(`<rect x="${x.toFixed(1)}" y="${y - 8}" width="9" height="9" fill="${it.color}"/>`);
    out.push(`<text x="${(x + 13).toFixed(1)}" y="${y}" font-size="10" fill="${tc}">${esc(it.label.slice(0, 18))}</text>`);
    x += widths[i];
  });
}

function niceStep(raw: number): number {
  if (raw <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const m = raw / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p;
}

function fmt(v: number): string {
  if (Math.abs(v) >= 1e6) return (v / 1e6).toLocaleString("ca-ES", { maximumFractionDigits: 1 }) + " M";
  if (Math.abs(v) >= 1e4) return (v / 1e3).toLocaleString("ca-ES", { maximumFractionDigits: 1 }) + " k";
  return v.toLocaleString("ca-ES", { maximumFractionDigits: 2 });
}

/** SVG → data URI (isomòrfic) */
export function svgDataUri(svg: string): string {
  return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
}
