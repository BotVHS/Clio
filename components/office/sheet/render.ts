/**
 * Dibuix de la graella al canvas: només les files i columnes visibles de cada
 * panell (immobilitzats + mòbil). Fons, quadrícula, combinacions, text amb
 * desbordament a cel·les buides, ajust de text, rotació, vores, format
 * condicional (escales i barres), indicadors de nota, capçaleres i selecció.
 */

import type { CfEvaluator, CfResult } from "@/lib/office/sheet/cf";
import type { SheetData } from "@/lib/office/sheet/data";
import { colName, DEFAULT_FONT, DEFAULT_FONT_SIZE, type BorderSide, type CellStyle, type MergeRange, type RangeAddr } from "@/lib/office/sheet/model";
import type { SheetStore } from "@/lib/office/sheet/store";
import { screenX, screenY, type Geometry } from "./layout";

export const ACCENT = "#217346";
const GRID = "#E2E3E3";
const HEADER_BG = "#F5F6F7";
const HEADER_BORDER = "#D5D8DC";
const HEADER_TEXT = "#5E6670";
const HEADER_SEL_BG = "#DDEDE3";
const HEADER_FULL_BG = "#2E7D4F";

export interface Selection {
  ranges: RangeAddr[];
  active: { r: number; c: number };
  anchor: { r: number; c: number };
}

export interface RefHighlight { range: RangeAddr; color: string }

export interface RenderOptions {
  store: SheetStore;
  s: number;
  g: Geometry;
  selection: Selection | null;
  editingCell: { r: number; c: number } | null;
  refHighlights: RefHighlight[];
  copyRange: RangeAddr | null;
  dashOffset: number;
  fillPreview: RangeAddr | null;
  showGridlines: boolean;
  showHeadings: boolean;
  showFillHandle: boolean;
  /** Fila de capçalera del filtre automàtic (per reservar espai als botons) */
  filterHeader: { r: number; c1: number; c2: number } | null;
  /** Columnes del filtre amb criteri actiu */
  activeFilters: Set<number>;
  pointRange?: RangeAddr | null;
}

const fontCache = new Map<string, string>();

export function cssFont(st: CellStyle, zoom: number): string {
  const size = st.size ?? DEFAULT_FONT_SIZE;
  const key = `${st.font ?? ""}|${size}|${st.bold ? 1 : 0}|${st.italic ? 1 : 0}|${zoom}`;
  let f = fontCache.get(key);
  if (!f) {
    const px = Math.max(1, (size * 4 / 3) * zoom);
    const fam = st.font && st.font !== DEFAULT_FONT ? `"${st.font}", ` : "";
    f = `${st.italic ? "italic " : ""}${st.bold ? "bold " : ""}${px.toFixed(2)}px ${fam}Calibri, Carlito, "Segoe UI", Arial, sans-serif`;
    if (fontCache.size > 500) fontCache.clear();
    fontCache.set(key, f);
  }
  return f;
}

/** Propietats CSS (sense la forma abreujada «font») per als editors */
export function fontCss(st: CellStyle, zoom: number): { fontFamily: string; fontSize: string; fontWeight: number; fontStyle: string } {
  const size = st.size ?? DEFAULT_FONT_SIZE;
  return {
    fontFamily: `${st.font && st.font !== DEFAULT_FONT ? `"${st.font}", ` : ""}Calibri, Carlito, "Segoe UI", Arial, sans-serif`,
    fontSize: `${((size * 4) / 3) * zoom}px`,
    fontWeight: st.bold ? 700 : 400,
    fontStyle: st.italic ? "italic" : "normal",
  };
}

const widthCache = new Map<string, number>();
export function measure(ctx: CanvasRenderingContext2D, font: string, text: string): number {
  const k = font + "\u0001" + text;
  let w = widthCache.get(k);
  if (w === undefined) {
    if (ctx.font !== font) ctx.font = font;
    w = ctx.measureText(text).width;
    if (widthCache.size > 20000) widthCache.clear();
    widthCache.set(k, w);
  }
  return w;
}

function wrapLines(ctx: CanvasRenderingContext2D, font: string, text: string, maxW: number): string[] {
  const out: string[] = [];
  for (const para of text.split(/\r?\n/)) {
    const words = para.split(/(\s+)/);
    let line = "";
    for (const w of words) {
      const test = line + w;
      if (line && measure(ctx, font, test.trimEnd()) > maxW) {
        out.push(line.trimEnd());
        line = w.trimStart();
        // Paraula més llarga que l'amplada: tallar per caràcters
        while (measure(ctx, font, line) > maxW && line.length > 1) {
          let k = line.length - 1;
          while (k > 1 && measure(ctx, font, line.slice(0, k)) > maxW) k--;
          out.push(line.slice(0, k));
          line = line.slice(k);
        }
      } else line = test;
    }
    out.push(line.trimEnd());
  }
  return out;
}

function lineWidthOf(b: BorderSide, zoom: number): number {
  const z = Math.max(1, zoom);
  switch (b.style) {
    case "medium": case "mediumDashed": case "mediumDashDot": case "mediumDashDotDot": case "slantDashDot": return 2 * z;
    case "thick": return 3 * z;
    default: return 1;
  }
}

function dashOf(b: BorderSide): number[] {
  switch (b.style) {
    case "dashed": case "mediumDashed": return [4, 2];
    case "dotted": return [1, 2];
    case "hair": return [1, 1];
    case "dashDot": case "mediumDashDot": case "slantDashDot": return [6, 2, 2, 2];
    case "dashDotDot": case "mediumDashDotDot": return [6, 2, 2, 2, 2, 2];
    default: return [];
  }
}

function drawLine(ctx: CanvasRenderingContext2D, b: BorderSide, x1: number, y1: number, x2: number, y2: number, zoom: number) {
  const lw = lineWidthOf(b, zoom);
  ctx.strokeStyle = b.color ?? "#000000";
  ctx.setLineDash(dashOf(b));
  if (b.style === "double") {
    ctx.lineWidth = 1;
    const horiz = y1 === y2;
    ctx.beginPath();
    if (horiz) { ctx.moveTo(x1, Math.round(y1) - 1 + 0.5); ctx.lineTo(x2, Math.round(y1) - 1 + 0.5); ctx.moveTo(x1, Math.round(y1) + 1 + 0.5); ctx.lineTo(x2, Math.round(y1) + 1 + 0.5); }
    else { ctx.moveTo(Math.round(x1) - 1 + 0.5, y1); ctx.lineTo(Math.round(x1) - 1 + 0.5, y2); ctx.moveTo(Math.round(x1) + 1 + 0.5, y1); ctx.lineTo(Math.round(x1) + 1 + 0.5, y2); }
    ctx.stroke();
    return;
  }
  ctx.lineWidth = lw;
  const off = lw % 2 === 1 ? 0.5 : 0;
  ctx.beginPath();
  if (y1 === y2) { const y = Math.round(y1) + off; ctx.moveTo(x1, y); ctx.lineTo(x2, y); }
  else { const x = Math.round(x1) + off; ctx.moveTo(x, y1); ctx.lineTo(x, y2); }
  ctx.stroke();
}

interface Pane {
  r0: number; r1: number; c0: number; c1: number;
  clipX: number; clipY: number; clipW: number; clipH: number;
  frozenX: boolean; frozenY: boolean;
}

function panes(g: Geometry): Pane[] {
  const out: Pane[] = [];
  const mainX0 = g.headerW + g.frozenW, mainY0 = g.headerH + g.frozenH;
  const visCols = (frozen: boolean) => {
    if (frozen) return [0, g.fc - 1] as const;
    const startX = g.frozenW + g.scrollLeft;
    const endX = g.scrollLeft + g.viewW - g.headerW;
    return [Math.max(g.fc, g.cols.indexAt(startX)), g.cols.indexAt(endX)] as const;
  };
  const visRows = (frozen: boolean) => {
    if (frozen) return [0, g.fr - 1] as const;
    const startY = g.frozenH + g.scrollTop;
    const endY = g.scrollTop + g.viewH - g.headerH;
    return [Math.max(g.fr, g.rows.indexAt(startY)), g.rows.indexAt(endY)] as const;
  };
  const add = (fy: boolean, fx: boolean) => {
    if (fy && g.fr === 0) return;
    if (fx && g.fc === 0) return;
    const [r0, r1] = visRows(fy), [c0, c1] = visCols(fx);
    if (r1 < r0 || c1 < c0) return;
    out.push({
      r0, r1, c0, c1, frozenX: fx, frozenY: fy,
      clipX: fx ? g.headerW : mainX0, clipY: fy ? g.headerH : mainY0,
      clipW: fx ? g.frozenW : g.viewW - mainX0, clipH: fy ? g.frozenH : g.viewH - mainY0,
    });
  };
  add(false, false); add(true, false); add(false, true); add(true, true);
  return out;
}

function isFilled(sh: SheetData, r: number, c: number): boolean {
  const cell = sh.get(r, c);
  return !!cell && ((cell.v !== null && cell.v !== undefined && cell.v !== "") || cell.f !== undefined);
}

function drawPane(ctx: CanvasRenderingContext2D, o: RenderOptions, p: Pane, merges: MergeRange[], cf: CfEvaluator | null) {
  const { store, s, g } = o;
  const sh = store.sheet(s);
  const z = g.zoom;
  const X = (c: number) => screenX(g, g.cols.offset(c), p.frozenX);
  const Y = (r: number) => screenY(g, g.rows.offset(r), p.frozenY);
  ctx.save();
  ctx.beginPath();
  ctx.rect(p.clipX, p.clipY, p.clipW, p.clipH);
  ctx.clip();
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(p.clipX, p.clipY, p.clipW, p.clipH);

  const xStart = X(p.c0), xEnd = X(p.c1 + 1), yStart = Y(p.r0), yEnd = Y(p.r1 + 1);

  // Quadrícula
  if (o.showGridlines) {
    ctx.strokeStyle = GRID;
    ctx.lineWidth = 1;
    ctx.setLineDash([]);
    ctx.beginPath();
    for (let c = p.c0; c <= p.c1 + 1; c++) {
      if (c <= p.c1 && g.cols.size(c) === 0) continue;
      const x = Math.round(X(c)) - 0.5;
      ctx.moveTo(x, yStart); ctx.lineTo(x, yEnd);
    }
    for (let r = p.r0; r <= p.r1 + 1; r++) {
      if (r <= p.r1 && g.rows.size(r) === 0) continue;
      const y = Math.round(Y(r)) - 0.5;
      ctx.moveTo(xStart, y); ctx.lineTo(xEnd, y);
    }
    ctx.stroke();
  }

  const visMerges = merges.filter((m) => m.r2 >= p.r0 && m.r1 <= p.r1 && m.c2 >= p.c0 && m.c1 <= p.c1);
  const inMerge = (r: number, c: number) => visMerges.find((m) => r >= m.r1 && r <= m.r2 && c >= m.c1 && c <= m.c2);
  const cfCache = new Map<number, CfResult | null>();
  const cfAt = (r: number, c: number) => {
    if (!cf) return null;
    const k = r * 20000 + c;
    if (cfCache.has(k)) return cfCache.get(k)!;
    const res = cf.at(r, c);
    cfCache.set(k, res);
    return res;
  };

  // Fons de cel·la (estil + format condicional)
  for (let r = p.r0; r <= p.r1; r++) {
    const h = g.rows.size(r);
    if (!h) continue;
    const row = sh.rows.get(r);
    for (let c = p.c0; c <= p.c1; c++) {
      const w = g.cols.size(c);
      if (!w) continue;
      const cell = row?.get(c);
      const st = cell ? store.data.styleOf(cell) : null;
      const cfr = cf ? cfAt(r, c) : null;
      const fill = cfr?.style?.fill ?? cfr?.scaleFill ?? st?.fill;
      if (!fill || inMerge(r, c)) continue;
      ctx.fillStyle = fill;
      ctx.fillRect(Math.round(X(c)) - 1, Math.round(Y(r)) - 1, Math.round(w) + 1, Math.round(h) + 1);
    }
  }

  // Combinacions: fons que tapa la quadrícula interior
  for (const m of visMerges) {
    const cell = sh.get(m.r1, m.c1);
    const st = cell ? store.data.styleOf(cell) : null;
    const cfr = cf ? cfAt(m.r1, m.c1) : null;
    ctx.fillStyle = cfr?.style?.fill ?? cfr?.scaleFill ?? st?.fill ?? "#FFFFFF";
    const x = screenX(g, g.cols.offset(m.c1), m.c1 < g.fc), y = screenY(g, g.rows.offset(m.r1), m.r1 < g.fr);
    const w = g.cols.offset(m.c2 + 1) - g.cols.offset(m.c1), h = g.rows.offset(m.r2 + 1) - g.rows.offset(m.r1);
    ctx.fillRect(Math.round(x), Math.round(y), Math.round(w) - 1, Math.round(h) - 1);
  }

  // Text
  const OVERSCAN = 30;
  ctx.textBaseline = "alphabetic";
  const drawText = (r: number, c: number, x: number, y: number, w: number, h: number, mergeRect: boolean) => {
    if (o.editingCell && o.editingCell.r === r && o.editingCell.c === c) return;
    const cell = sh.get(r, c);
    if (!cell) return;
    const d = store.display(s, r, c);
    const cfr = cf ? cfAt(r, c) : null;
    // Barra de dades
    if (cfr?.bar && typeof d?.value === "number") {
      const bw = Math.max(0, (w - 4) * cfr.bar.frac);
      const grad = ctx.createLinearGradient(x + 2, 0, x + 2 + Math.max(1, bw), 0);
      grad.addColorStop(0, cfr.bar.color);
      grad.addColorStop(1, cfr.bar.color + "33");
      ctx.fillStyle = grad;
      ctx.fillRect(x + 2, y + 2, bw, h - 5);
    }
    if (cell.note) {
      ctx.fillStyle = "#D13438";
      ctx.beginPath();
      const tx = x + w - 1, ty = y;
      ctx.moveTo(tx - 6 * Math.max(1, z), ty); ctx.lineTo(tx, ty); ctx.lineTo(tx, ty + 6 * Math.max(1, z)); ctx.closePath();
      ctx.fill();
    }
    if (!d || !d.text) return;
    const st = store.data.styleOf(cell);
    const cs = cfr?.style;
    const eff: CellStyle = cs ? { ...st, bold: cs.bold ?? st.bold, italic: cs.italic ?? st.italic } : st;
    const font = cssFont(eff, z);
    ctx.font = font;
    const color = cs?.color ?? d.color ?? st.color ?? "#000000";
    let align: "left" | "right" | "center" = st.h === "left" || st.h === "right" || st.h === "center" ? st.h : st.h === "centerContinuous" ? "center" : st.h === "justify" || st.h === "distributed" ? "left" : d.align;
    if (store.showFormulas && cell.f !== undefined) align = "left";
    const indent = (st.indent ?? 0) * 9 * z;
    const pad = 3 * z;
    const fontPx = (eff.size ?? DEFAULT_FONT_SIZE) * 4 / 3 * z;
    const rot = st.rotation ?? 0;
    let text = d.text;
    const wrap = st.wrap || st.h === "justify";
    ctx.fillStyle = color;
    if (rot && rot !== 0) {
      ctx.save();
      ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
      const angle = rot === 255 ? 90 : rot > 90 ? -(rot - 90) : rot;
      ctx.translate(x + w / 2, y + h / 2);
      ctx.rotate((-angle * Math.PI) / 180);
      ctx.textAlign = "center";
      ctx.fillText(text, 0, fontPx * 0.35);
      ctx.restore();
      return;
    }
    if (wrap) {
      const lines = wrapLines(ctx, font, text, Math.max(4, w - 2 * pad - indent));
      const lh = fontPx * 1.22;
      const total = lines.length * lh;
      const va = st.v ?? "bottom";
      let ty = va === "top" ? y + pad / 2 : va === "middle" || va === "justify" || va === "distributed" ? y + (h - total) / 2 : y + h - total - pad / 2;
      ctx.save();
      ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
      for (const line of lines) {
        ty += lh;
        const lw = measure(ctx, font, line);
        const tx = align === "left" ? x + pad + indent : align === "right" ? x + w - pad - lw - indent : x + (w - lw) / 2;
        ctx.fillText(line, tx, ty - lh * 0.22);
        decorate(ctx, eff, tx, ty - lh * 0.22, lw, fontPx, color);
      }
      ctx.restore();
      return;
    }
    let tw = measure(ctx, font, text);
    // Rang disponible (desbordament a cel·les buides adjacents)
    let left = x, right = x + w;
    if (!mergeRect && tw > w - 2 * pad && !d.isNumber && st.h !== "fill") {
      if (align === "left" || align === "center") {
        let cc = c + 1;
        let need = tw - (w - 2 * pad) - indent;
        if (align === "center") need /= 2;
        while (need > 0 && cc < g.cols.count && cc < c + 60 && !isFilled(sh, r, cc) && !inMerge(r, cc)) {
          const cw = g.cols.size(cc); right += cw; need -= cw; cc++;
        }
      }
      if (align === "right" || align === "center") {
        let cc = c - 1;
        let need = tw - (w - 2 * pad) - indent;
        if (align === "center") need /= 2;
        while (need > 0 && cc >= 0 && cc > c - 60 && !isFilled(sh, r, cc) && !inMerge(r, cc)) {
          const cw = g.cols.size(cc); left -= cw; need -= cw; cc--;
        }
      }
    }
    if (d.isNumber && tw > w - 2 * pad + 1 && !(store.showFormulas && cell.f !== undefined)) {
      const hw = measure(ctx, font, "#");
      text = "#".repeat(Math.max(1, Math.floor((w - 2 * pad) / Math.max(1, hw))));
      tw = measure(ctx, font, text);
    }
    if (st.h === "fill" && tw > 0) {
      text = text.repeat(Math.max(1, Math.floor((w - 2 * pad) / tw)));
      tw = measure(ctx, font, text);
      align = "left";
    }
    const va = st.v ?? "bottom";
    const ty = va === "top" ? y + pad / 2 + fontPx * 0.92 : va === "middle" || va === "justify" || va === "distributed" ? y + h / 2 + fontPx * 0.34 : y + h - Math.max(2, 3 * z) - fontPx * 0.06;
    const cx = align === "left" ? x + pad + indent : align === "right" ? x + w - pad - tw - indent : x + (w - tw) / 2;
    ctx.save();
    ctx.beginPath(); ctx.rect(left, y, right - left - 1, h); ctx.clip();
    ctx.fillText(text, cx, ty);
    decorate(ctx, eff, cx, ty, tw, fontPx, color, cs?.underline, cs?.strike);
    ctx.restore();
  };

  for (let r = p.r0; r <= p.r1; r++) {
    const h = g.rows.size(r);
    if (!h) continue;
    const row = sh.rows.get(r);
    if (!row) continue;
    const y = Y(r);
    const from = p.frozenX ? p.c0 : Math.max(p.frozenX ? 0 : g.fc, p.c0 - OVERSCAN);
    const to = Math.min(g.cols.count - 1, p.c1 + OVERSCAN);
    if (row.size < (to - from) / 2) {
      for (const [c, cell] of row) {
        if (c < from || c > to) continue;
        const w = g.cols.size(c);
        if (!w || inMerge(r, c)) continue;
        if (cell.v === null && cell.f === undefined && !cell.note) continue;
        drawText(r, c, X(c), y, w, h, false);
      }
    } else {
      for (let c = from; c <= to; c++) {
        const cell = row.get(c);
        if (!cell) continue;
        const w = g.cols.size(c);
        if (!w || inMerge(r, c)) continue;
        if (cell.v === null && cell.f === undefined && !cell.note) continue;
        drawText(r, c, X(c), y, w, h, false);
      }
    }
  }
  for (const m of visMerges) {
    const x = screenX(g, g.cols.offset(m.c1), m.c1 < g.fc), y = screenY(g, g.rows.offset(m.r1), m.r1 < g.fr);
    const w = g.cols.offset(m.c2 + 1) - g.cols.offset(m.c1), h = g.rows.offset(m.r2 + 1) - g.rows.offset(m.r1);
    drawText(m.r1, m.c1, x, y, w, h, true);
  }

  // Vores
  const drawBorders = (st: CellStyle, x: number, y: number, w: number, h: number) => {
    if (st.borderTop) drawLine(ctx, st.borderTop, x - 1, y - 1, x + w, y - 1, z);
    if (st.borderBottom) drawLine(ctx, st.borderBottom, x - 1, y + h - 1, x + w, y + h - 1, z);
    if (st.borderLeft) drawLine(ctx, st.borderLeft, x - 1, y - 1, x - 1, y + h, z);
    if (st.borderRight) drawLine(ctx, st.borderRight, x + w - 1, y - 1, x + w - 1, y + h, z);
  };
  for (let r = Math.max(0, p.r0 - 1); r <= p.r1 + 1; r++) {
    const row = sh.rows.get(r);
    if (!row) continue;
    const h = g.rows.size(r);
    if (!h) continue;
    for (const [c, cell] of row) {
      if (c < p.c0 - 1 || c > p.c1 + 1 || cell.s === undefined) continue;
      const st = store.data.styles[cell.s];
      if (!st || !(st.borderTop || st.borderBottom || st.borderLeft || st.borderRight)) continue;
      const w = g.cols.size(c);
      if (!w) continue;
      const m = inMerge(r, c);
      if (m) {
        // Vores exteriors de la combinació
        const mx = screenX(g, g.cols.offset(m.c1), m.c1 < g.fc), my = screenY(g, g.rows.offset(m.r1), m.r1 < g.fr);
        const mw = g.cols.offset(m.c2 + 1) - g.cols.offset(m.c1), mh = g.rows.offset(m.r2 + 1) - g.rows.offset(m.r1);
        const part: CellStyle = {};
        if (r === m.r1 && st.borderTop) part.borderTop = st.borderTop;
        if (r === m.r2 && st.borderBottom) part.borderBottom = st.borderBottom;
        if (c === m.c1 && st.borderLeft) part.borderLeft = st.borderLeft;
        if (c === m.c2 && st.borderRight) part.borderRight = st.borderRight;
        const x = X(c), y = Y(r);
        if (part.borderTop) drawLine(ctx, part.borderTop, x - 1, my - 1, x + w, my - 1, z);
        if (part.borderBottom) drawLine(ctx, part.borderBottom, x - 1, my + mh - 1, x + w, my + mh - 1, z);
        if (part.borderLeft) drawLine(ctx, part.borderLeft, mx - 1, y - 1, mx - 1, y + h, z);
        if (part.borderRight) drawLine(ctx, part.borderRight, mx + mw - 1, y - 1, mx + mw - 1, y + h, z);
        continue;
      }
      drawBorders(st, X(c), Y(r), w, h);
    }
  }
  ctx.setLineDash([]);

  // Selecció i ressaltats
  const rectOf = (rg: RangeAddr) => {
    const r1 = Math.max(rg.r1, p.r0 - 1), r2 = Math.min(rg.r2, p.r1 + 1);
    const c1 = Math.max(rg.c1, p.c0 - 1), c2 = Math.min(rg.c2, p.c1 + 1);
    if (r1 > r2 || c1 > c2) return null;
    // Coordenades a partir dels límits reals del rang
    const x1 = screenX(g, g.cols.offset(Math.max(rg.c1, p.frozenX ? 0 : g.fc)), p.frozenX);
    const y1 = screenY(g, g.rows.offset(Math.max(rg.r1, p.frozenY ? 0 : g.fr)), p.frozenY);
    const x2 = screenX(g, g.cols.offset(Math.min(rg.c2, p.frozenX ? g.fc - 1 : g.cols.count - 1) + 1), p.frozenX);
    const y2 = screenY(g, g.rows.offset(Math.min(rg.r2, p.frozenY ? g.fr - 1 : g.rows.count - 1) + 1), p.frozenY);
    if (x2 <= x1 || y2 <= y1) return null;
    // Vores reals (per no dibuixar la vora a la línia d'immobilització)
    const showLeft = p.frozenX ? true : rg.c1 >= g.fc;
    const showTop = p.frozenY ? true : rg.r1 >= g.fr;
    const showRight = p.frozenX ? rg.c2 < g.fc : true;
    const showBottom = p.frozenY ? rg.r2 < g.fr : true;
    return { x: x1, y: y1, w: x2 - x1, h: y2 - y1, showLeft, showTop, showRight, showBottom };
  };
  const strokeRect = (rc: NonNullable<ReturnType<typeof rectOf>>, color: string, lw: number, dash: number[] = [], dashOffset = 0) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = lw;
    ctx.setLineDash(dash);
    ctx.lineDashOffset = dashOffset;
    const x = Math.round(rc.x) - 1, y = Math.round(rc.y) - 1, w = Math.round(rc.w), h = Math.round(rc.h);
    ctx.beginPath();
    if (rc.showTop) { ctx.moveTo(x, y + 0.5 * (lw % 2)); ctx.lineTo(x + w, y + 0.5 * (lw % 2)); }
    if (rc.showBottom) { ctx.moveTo(x, y + h - 0.5 * (lw % 2)); ctx.lineTo(x + w, y + h - 0.5 * (lw % 2)); }
    if (rc.showLeft) { ctx.moveTo(x + 0.5 * (lw % 2), y); ctx.lineTo(x + 0.5 * (lw % 2), y + h); }
    if (rc.showRight) { ctx.moveTo(x + w - 0.5 * (lw % 2), y); ctx.lineTo(x + w - 0.5 * (lw % 2), y + h); }
    ctx.stroke();
    ctx.setLineDash([]);
  };

  for (const hl of o.refHighlights) {
    const rc = rectOf(hl.range);
    if (!rc) continue;
    ctx.fillStyle = hl.color + "1F";
    ctx.fillRect(rc.x, rc.y, rc.w, rc.h);
    strokeRect(rc, hl.color, 2);
  }

  const sel = o.selection;
  if (sel) {
    ctx.fillStyle = "rgba(33,115,70,0.11)";
    const act = store.mergeAt(s, sel.active.r, sel.active.c) ?? { r1: sel.active.r, c1: sel.active.c, r2: sel.active.r, c2: sel.active.c };
    const arc = rectOf(act);
    // Els rangs es pinten ampliats a les cel·les combinades que toquen (A1 dins A1:E1 → A1:E1)
    const ranges = sel.ranges.map((rg) => store.expandToMerges(s, rg));
    for (const rg of ranges) {
      const rc = rectOf(rg);
      if (!rc) continue;
      const containsActive = act.r1 >= rg.r1 && act.r2 <= rg.r2 && act.c1 >= rg.c1 && act.c2 <= rg.c2;
      if (!containsActive || !arc) { ctx.fillRect(rc.x, rc.y, rc.w, rc.h); continue; }
      // Ombrejat del rang excepte la cel·la activa
      const ax1 = Math.max(rc.x, arc.x), ay1 = Math.max(rc.y, arc.y);
      const ax2 = Math.min(rc.x + rc.w, arc.x + arc.w), ay2 = Math.min(rc.y + rc.h, arc.y + arc.h);
      if (ay1 > rc.y) ctx.fillRect(rc.x, rc.y, rc.w, ay1 - rc.y);
      if (rc.y + rc.h > ay2) ctx.fillRect(rc.x, ay2, rc.w, rc.y + rc.h - ay2);
      if (ax1 > rc.x) ctx.fillRect(rc.x, ay1, ax1 - rc.x, ay2 - ay1);
      if (rc.x + rc.w > ax2) ctx.fillRect(ax2, ay1, rc.x + rc.w - ax2, ay2 - ay1);
    }
    const last = ranges[ranges.length - 1];
    const lrc = rectOf(last);
    if (lrc) strokeRect(lrc, ACCENT, 2);
    if (ranges.length > 1 && arc) strokeRect(arc, ACCENT, 1);
    if (o.showFillHandle && lrc && lrc.showRight && lrc.showBottom && last.r2 <= p.r1 + 1 && last.c2 <= p.c1 + 1) {
      const hx = Math.round(lrc.x + lrc.w) - 1, hy = Math.round(lrc.y + lrc.h) - 1;
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(hx - 4, hy - 4, 8, 8);
      ctx.fillStyle = ACCENT;
      ctx.fillRect(hx - 3, hy - 3, 6, 6);
    }
  }
  if (o.pointRange) {
    const rc = rectOf(o.pointRange);
    if (rc) strokeRect(rc, "#2563EB", 2, [5, 3], -o.dashOffset);
  }
  if (o.fillPreview) {
    const rc = rectOf(o.fillPreview);
    if (rc) strokeRect(rc, "#5F6368", 1, [3, 2]);
  }
  if (o.copyRange) {
    const rc = rectOf(o.copyRange);
    if (rc) strokeRect(rc, ACCENT, 2, [5, 3], o.dashOffset);
  }

  // Botons del filtre automàtic: espai reservat (els botons són DOM)
  ctx.restore();
}

function decorate(ctx: CanvasRenderingContext2D, st: CellStyle, x: number, y: number, w: number, fontPx: number, color: string, ul?: boolean, strike?: boolean) {
  if (!(st.underline || st.strike || ul || strike)) return;
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1, fontPx / 14);
  ctx.setLineDash([]);
  ctx.beginPath();
  if (st.underline || ul) {
    const uy = Math.round(y + fontPx * 0.12) + 0.5;
    ctx.moveTo(x, uy); ctx.lineTo(x + w, uy);
    if (st.underline === "double") { ctx.moveTo(x, uy + 2); ctx.lineTo(x + w, uy + 2); }
  }
  if (st.strike || strike) {
    const sy = Math.round(y - fontPx * 0.3) + 0.5;
    ctx.moveTo(x, sy); ctx.lineTo(x + w, sy);
  }
  ctx.stroke();
}

function drawHeaders(ctx: CanvasRenderingContext2D, o: RenderOptions) {
  const { g } = o;
  if (!o.showHeadings) return;
  const hz = Math.max(0.8, Math.min(1.6, g.zoom));
  const font = `${(11.5 * hz).toFixed(1)}px "Segoe UI", Calibri, Arial, sans-serif`;
  const fontB = `600 ${(11.5 * hz).toFixed(1)}px "Segoe UI", Calibri, Arial, sans-serif`;
  const sel = o.selection;
  const colSelected = (c: number) => !!sel && sel.ranges.some((rg) => c >= rg.c1 && c <= rg.c2);
  const rowSelected = (r: number) => !!sel && sel.ranges.some((rg) => r >= rg.r1 && r <= rg.r2);
  const colFull = (c: number) => !!sel && sel.ranges.some((rg) => c >= rg.c1 && c <= rg.c2 && rg.r1 === 0 && rg.r2 >= g.rows.count - 1);
  const rowFull = (r: number) => !!sel && sel.ranges.some((rg) => r >= rg.r1 && r <= rg.r2 && rg.c1 === 0 && rg.c2 >= g.cols.count - 1);

  // Capçalera de columnes
  ctx.save();
  ctx.beginPath(); ctx.rect(g.headerW, 0, g.viewW - g.headerW, g.headerH); ctx.clip();
  ctx.fillStyle = HEADER_BG;
  ctx.fillRect(g.headerW, 0, g.viewW, g.headerH);
  const colRanges: [number, number, boolean][] = [];
  if (g.fc) colRanges.push([0, g.fc - 1, true]);
  colRanges.push([Math.max(g.fc, g.cols.indexAt(g.frozenW + g.scrollLeft)), g.cols.indexAt(g.scrollLeft + g.viewW - g.headerW), false]);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const [c0, c1, frozen] of colRanges) {
    ctx.save();
    ctx.beginPath();
    if (frozen) ctx.rect(g.headerW, 0, g.frozenW, g.headerH); else ctx.rect(g.headerW + g.frozenW, 0, g.viewW, g.headerH);
    ctx.clip();
    for (let c = c0; c <= c1; c++) {
      const w = g.cols.size(c);
      const x = screenX(g, g.cols.offset(c), frozen);
      if (w === 0) {
        // Columna amagada: marca doble
        ctx.fillStyle = HEADER_BORDER;
        ctx.fillRect(x - 2, 0, 3, g.headerH);
        continue;
      }
      const isSel = colSelected(c), full = colFull(c);
      if (isSel) {
        ctx.fillStyle = full ? HEADER_FULL_BG : HEADER_SEL_BG;
        ctx.fillRect(x, 0, w, g.headerH);
        if (!full) { ctx.fillStyle = ACCENT; ctx.fillRect(x, g.headerH - 2, w, 2); }
      }
      ctx.fillStyle = full ? "#FFFFFF" : isSel ? ACCENT : HEADER_TEXT;
      ctx.font = isSel ? fontB : font;
      if (w > 12) ctx.fillText(colName(c), x + w / 2, g.headerH / 2 + 0.5);
      ctx.fillStyle = HEADER_BORDER;
      ctx.fillRect(Math.round(x + w) - 1, 0, 1, g.headerH);
    }
    ctx.restore();
  }
  ctx.fillStyle = HEADER_BORDER;
  ctx.fillRect(g.headerW, g.headerH - 1, g.viewW, 1);
  ctx.restore();

  // Capçalera de files
  ctx.save();
  ctx.beginPath(); ctx.rect(0, g.headerH, g.headerW, g.viewH - g.headerH); ctx.clip();
  ctx.fillStyle = HEADER_BG;
  ctx.fillRect(0, g.headerH, g.headerW, g.viewH);
  const rowRanges: [number, number, boolean][] = [];
  if (g.fr) rowRanges.push([0, g.fr - 1, true]);
  rowRanges.push([Math.max(g.fr, g.rows.indexAt(g.frozenH + g.scrollTop)), g.rows.indexAt(g.scrollTop + g.viewH - g.headerH), false]);
  ctx.textAlign = "center";
  for (const [r0, r1, frozen] of rowRanges) {
    ctx.save();
    ctx.beginPath();
    if (frozen) ctx.rect(0, g.headerH, g.headerW, g.frozenH); else ctx.rect(0, g.headerH + g.frozenH, g.headerW, g.viewH);
    ctx.clip();
    for (let r = r0; r <= r1; r++) {
      const h = g.rows.size(r);
      const y = screenY(g, g.rows.offset(r), frozen);
      if (h === 0) { ctx.fillStyle = HEADER_BORDER; ctx.fillRect(0, y - 2, g.headerW, 3); continue; }
      const isSel = rowSelected(r), full = rowFull(r);
      if (isSel) {
        ctx.fillStyle = full ? HEADER_FULL_BG : HEADER_SEL_BG;
        ctx.fillRect(0, y, g.headerW, h);
        if (!full) { ctx.fillStyle = ACCENT; ctx.fillRect(g.headerW - 2, y, 2, h); }
      }
      ctx.fillStyle = full ? "#FFFFFF" : isSel ? ACCENT : HEADER_TEXT;
      ctx.font = isSel ? fontB : font;
      if (h > 9) ctx.fillText(String(r + 1), g.headerW / 2, y + h / 2 + 0.5);
      ctx.fillStyle = HEADER_BORDER;
      ctx.fillRect(0, Math.round(y + h) - 1, g.headerW, 1);
    }
    ctx.restore();
  }
  ctx.fillStyle = HEADER_BORDER;
  ctx.fillRect(g.headerW - 1, g.headerH, 1, g.viewH);
  ctx.restore();

  // Cantonada (seleccionar-ho tot)
  ctx.fillStyle = HEADER_BG;
  ctx.fillRect(0, 0, g.headerW, g.headerH);
  ctx.fillStyle = "#B8BDC3";
  ctx.beginPath();
  ctx.moveTo(g.headerW - 4, g.headerH - 4);
  ctx.lineTo(g.headerW - 4, g.headerH - 4 - 9 * hz);
  ctx.lineTo(g.headerW - 4 - 9 * hz, g.headerH - 4);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = HEADER_BORDER;
  ctx.fillRect(g.headerW - 1, 0, 1, g.headerH);
  ctx.fillRect(0, g.headerH - 1, g.headerW, 1);
}

export function renderGrid(ctx: CanvasRenderingContext2D, o: RenderOptions) {
  const { g } = o;
  ctx.clearRect(0, 0, g.viewW, g.viewH);
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, g.viewW, g.viewH);
  const merges = o.store.merges(o.s);
  const cf = o.store.cf(o.s);
  for (const p of panes(g)) drawPane(ctx, o, p, merges, cf);
  // Línies d'immobilització
  ctx.fillStyle = "#B8BDC3";
  if (g.fr) ctx.fillRect(g.headerW, Math.round(g.headerH + g.frozenH) - 1, g.viewW, 1);
  if (g.fc) ctx.fillRect(Math.round(g.headerW + g.frozenW) - 1, g.headerH, 1, g.viewH);
  drawHeaders(ctx, o);
}

/** Amplada necessària per al contingut d'una columna (ajustar automàticament) */
export function measureColumn(ctx: CanvasRenderingContext2D, store: SheetStore, s: number, c: number): number {
  const sh = store.sheet(s);
  let max = 0;
  let n = 0;
  for (const [r, row] of sh.rows) {
    const cell = row.get(c);
    if (!cell) continue;
    if (store.mergeAt(s, r, c)) continue;
    const d = store.display(s, r, c);
    if (!d?.text) continue;
    const st = store.data.styleOf(cell);
    if (st.wrap) continue;
    const font = cssFont(st, 1);
    const w = Math.max(...d.text.split("\n").map((t) => measure(ctx, font, t))) + 8 + (st.indent ?? 0) * 9;
    if (w > max) max = w;
    if (++n > 20000) break;
  }
  return Math.ceil(max);
}

/** Alçada necessària per a una fila (text ajustat i mides de lletra) */
export function measureRow(ctx: CanvasRenderingContext2D, store: SheetStore, s: number, r: number, colWidth: (c: number) => number): number {
  const sh = store.sheet(s);
  const row = sh.rows.get(r);
  let max = 0;
  if (!row) return 0;
  for (const [c, cell] of row) {
    const d = store.display(s, r, c);
    if (!d?.text) continue;
    const st = store.data.styleOf(cell);
    const fontPx = (st.size ?? DEFAULT_FONT_SIZE) * 4 / 3;
    let lines = d.text.split("\n").length;
    if (st.wrap) lines = wrapLines(ctx, cssFont(st, 1), d.text, Math.max(4, colWidth(c) - 6)).length;
    const h = lines * fontPx * 1.22 + 6;
    if (h > max) max = h;
  }
  return Math.ceil(max);
}
