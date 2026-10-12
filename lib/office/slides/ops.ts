/**
 * Operacions pures de l'editor sobre el model: crear elements, alinear, distribuir,
 * ordre Z, agrupar, duplicar, taules… Isomòrfic.
 */

import {
  DEFAULT_THEME, newId, round2, textBody,
  type DeckModel, type ImageElement, type Paragraph, type RunStyle, type ShapeElement, type SlideElement, type SlideModel,
  type TableCell, type TableElement, type TextElement, type CellBorder, type Fill,
} from "./model";
import { isLineGeometry } from "./geometry";

export function themeColors(deck: DeckModel) {
  return (deck.theme ?? DEFAULT_THEME).colors;
}

export function bodyFont(deck: DeckModel) {
  return (deck.theme ?? DEFAULT_THEME).fonts.body;
}

export function createTextBox(deck: DeckModel, x: number, y: number, text = "", style: RunStyle = {}): TextElement {
  const st: RunStyle = { font: bodyFont(deck), size: 18, color: themeColors(deck).dk1, ...style };
  return {
    type: "text", id: newId(), name: "Quadre de text",
    x: round2(x), y: round2(y), w: 240, h: 40,
    geometry: "rect", fill: { type: "none" },
    text: textBody([{ runs: text ? [{ text, ...st }] : [], defaults: st, bullet: "none" }], { autofit: "resize", wrap: true }),
  };
}

export function createShape(deck: DeckModel, geometry: string, x: number, y: number, w = 160, h = 100): ShapeElement {
  const c = themeColors(deck);
  const line = isLineGeometry(geometry);
  const accent = c.accent1;
  return {
    type: "shape", id: newId(), name: "Forma",
    x: round2(x), y: round2(y), w: round2(w), h: round2(line ? Math.max(0, h) : h),
    geometry,
    fill: line ? { type: "none" } : { type: "solid", color: accent },
    line: line ? { color: accent, width: 2, ...(geometry === "straightConnector1" ? { tail: "triangle" as const } : {}) } : { color: darken(accent, 0.25), width: 1 },
    ...(line ? {} : {
      text: textBody([{ runs: [], align: "center", bullet: "none", defaults: { font: bodyFont(deck), size: 18, color: "#FFFFFF" } }], { vAlign: "middle" }),
    }),
  };
}

export function darken(hex: string, k: number): string {
  const n = parseInt(hex.replace("#", ""), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(v * (1 - k)));
  return "#" + ch.map((v) => v.toString(16).padStart(2, "0")).join("").toUpperCase();
}

export function lighten(hex: string, k: number): string {
  const n = parseInt(hex.replace("#", ""), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(v + (255 - v) * k));
  return "#" + ch.map((v) => v.toString(16).padStart(2, "0")).join("").toUpperCase();
}

/** Imatge centrada i ajustada a la diapositiva */
export function createImage(deck: DeckModel, src: string, natW: number, natH: number, opts: { svg?: boolean; name?: string } = {}): ImageElement {
  const maxW = deck.widthPt * 0.6, maxH = deck.heightPt * 0.6;
  const k = Math.min(1, maxW / Math.max(1, natW * 0.75), maxH / Math.max(1, natH * 0.75));
  const w = round2(Math.max(16, natW * 0.75 * k)), h = round2(Math.max(16, natH * 0.75 * k));
  return {
    type: "image", id: newId(), name: opts.name ?? "Imatge",
    x: round2((deck.widthPt - w) / 2), y: round2((deck.heightPt - h) / 2), w, h,
    src, naturalW: natW, naturalH: natH, ...(opts.svg ? { svg: true } : {}),
  };
}

export function emptyCell(style: RunStyle, fill?: Fill, border?: CellBorder): TableCell {
  return {
    text: { paragraphs: [{ runs: [], defaults: { ...style }, bullet: "none" }], vAlign: "top", insets: { l: 7.2, t: 3.6, r: 7.2, b: 3.6 } },
    ...(fill ? { fill } : {}),
    ...(border ? { borders: { l: border, r: border, t: border, b: border } } : {}),
  };
}

export interface TableStylePreset {
  id: string;
  label: string;
  header: Fill | undefined;
  headerText: string;
  band1: Fill | undefined;
  band2: Fill | undefined;
  text: string;
  border?: CellBorder;
}

export function tableStylePresets(deck: DeckModel): TableStylePreset[] {
  const c = themeColors(deck);
  const accents = [c.accent1, c.accent2, c.accent3, c.accent4, c.accent5, c.accent6];
  const out: TableStylePreset[] = [];
  accents.forEach((a, i) => {
    out.push({ id: `medium${i + 1}`, label: `Estil mitjà ${i + 1}`, header: { type: "solid", color: a }, headerText: "#FFFFFF", band1: { type: "solid", color: lighten(a, 0.6) }, band2: { type: "solid", color: lighten(a, 0.8) }, text: "#000000", border: { color: "#FFFFFF", width: 1 } });
  });
  accents.forEach((a, i) => {
    out.push({ id: `light${i + 1}`, label: `Estil clar ${i + 1}`, header: undefined, headerText: a, band1: { type: "solid", color: lighten(a, 0.85) }, band2: undefined, text: "#000000", border: { color: a, width: 1 } });
  });
  out.push({ id: "plain", label: "Sense estil (quadrícula)", header: undefined, headerText: "#000000", band1: undefined, band2: undefined, text: "#000000", border: { color: "#000000", width: 1 } });
  out.push({ id: "dark", label: "Estil fosc", header: { type: "solid", color: "#000000" }, headerText: "#FFFFFF", band1: { type: "solid", color: "#404040" }, band2: { type: "solid", color: "#595959" }, text: "#FFFFFF", border: { color: "#000000", width: 1 } });
  return out;
}

export function applyTableStyle(t: TableElement, preset: TableStylePreset, opts: { firstRow?: boolean; bandRow?: boolean } = {}): TableElement {
  const firstRow = opts.firstRow ?? t.firstRow ?? true;
  const bandRow = opts.bandRow ?? t.bandRow ?? true;
  return {
    ...t,
    firstRow, bandRow, styleId: preset.id,
    rows: t.rows.map((r, ri) => ({
      ...r,
      cells: r.cells.map((c) => {
        const head = firstRow && ri === 0;
        const bi = firstRow ? ri - 1 : ri;
        const fill = head ? preset.header ?? (preset.band1 && !bandRow ? preset.band1 : undefined) : bandRow ? (bi % 2 === 0 ? preset.band1 : preset.band2) : preset.band2 ?? preset.band1;
        const color = head ? preset.headerText : preset.text;
        const recolor = (p: Paragraph): Paragraph => ({
          ...p,
          runs: p.runs.map((x) => ({ ...x, color, ...(head ? { bold: true } : { bold: undefined }) })),
          defaults: { ...(p.defaults ?? {}), color, ...(head ? { bold: true } : { bold: undefined }) },
        });
        const b = preset.border;
        return {
          ...c,
          fill,
          ...(b ? { borders: { l: b, r: b, t: b, b: head && !preset.header ? { color: preset.headerText, width: 2 } : b } } : { borders: undefined }),
          text: { ...c.text, paragraphs: c.text.paragraphs.map(recolor) },
        };
      }),
    })),
  };
}

export function createTable(deck: DeckModel, rows: number, cols: number): TableElement {
  const w = Math.min(deck.widthPt * 0.85, cols * 120);
  const rowH = 28;
  const colW = round2(w / cols);
  const style: RunStyle = { font: bodyFont(deck), size: 14, color: "#000000" };
  const t: TableElement = {
    type: "table", id: newId(), name: "Taula",
    x: round2((deck.widthPt - colW * cols) / 2), y: round2(Math.max(20, (deck.heightPt - rowH * rows) / 2)), w: round2(colW * cols), h: rowH * rows,
    cols: Array.from({ length: cols }, () => colW),
    rows: Array.from({ length: rows }, () => ({ h: rowH, cells: Array.from({ length: cols }, () => emptyCell(style)) })),
  };
  return applyTableStyle(t, tableStylePresets(deck)[0]);
}

// ─── Taules: files i columnes ────────────────────────────────────────────────

/** Propietari (cel·la mestra) de cada posició de la graella, segons les combinacions */
function cellOwners(t: TableElement): string[][] {
  const o = t.rows.map((r) => t.cols.map((_, c) => (r.cells[c] ? "" : "")));
  t.rows.forEach((r, ri) => t.cols.forEach((_, ci) => {
    const cell = r.cells[ci];
    if (!cell || o[ri][ci] || cell.merged) return;
    const key = `${ri},${ci}`;
    for (let y = 0; y < Math.max(1, cell.rowSpan ?? 1); y++) for (let x = 0; x < Math.max(1, cell.gridSpan ?? 1); x++) {
      if (ri + y < o.length && ci + x < t.cols.length && !o[ri + y][ci + x]) o[ri + y][ci + x] = key;
    }
  }));
  // Cel·les cobertes òrfenes: passen a ser independents
  o.forEach((row, ri) => row.forEach((k, ci) => { if (!k) row[ci] = `${ri},${ci}`; }));
  return o;
}

/**
 * Reconstrueix una taula a partir d'una selecció/inserció de files i columnes, recalculant
 * les combinacions (gridSpan/rowSpan/merged). `rowSrc`/`colSrc`: índex antic o null (nova).
 */
function rebuildTable(t: TableElement, rowSrc: (number | null)[], colSrc: (number | null)[], heights: number[], widths: number[]): TableElement {
  const O = cellOwners(t);
  const near = (src: (number | null)[], i: number, dir: 1 | -1) => { for (let k = i + dir; k >= 0 && k < src.length; k += dir) if (src[k] !== null) return src[k]; return null; };
  const owner: string[][] = rowSrc.map((rs, i) => colSrc.map((cs, j) => {
    if (rs !== null && cs !== null) return O[rs][cs];
    if (rs === null && cs !== null) {
      const a = near(rowSrc, i, -1), b = near(rowSrc, i, 1);
      if (a !== null && b !== null && O[a][cs] === O[b][cs]) return O[a][cs];
    }
    if (cs === null && rs !== null) {
      const a = near(colSrc, j, -1), b = near(colSrc, j, 1);
      if (a !== null && b !== null && O[rs][a] === O[rs][b]) return O[rs][a];
    }
    return `n${i},${j}`;
  }));
  const groups = new Map<string, { r: number[]; c: number[] }>();
  owner.forEach((row, i) => row.forEach((k, j) => {
    const g = groups.get(k) ?? { r: [], c: [] };
    if (!g.r.includes(i)) g.r.push(i);
    if (!g.c.includes(j)) g.c.push(j);
    groups.set(k, g);
  }));
  const template = (i: number, j: number): TableCell => {
    const rs = rowSrc[i] ?? near(rowSrc, i, -1) ?? near(rowSrc, i, 1) ?? 0;
    const cs = colSrc[j] ?? near(colSrc, j, -1) ?? near(colSrc, j, 1) ?? 0;
    const ref = t.rows[rs]?.cells[cs];
    return { ...emptyCell(ref ? styleOfCell(ref) : {}, ref?.fill), ...(ref?.borders ? { borders: ref.borders } : {}) };
  };
  const rows = rowSrc.map((rs, i) => ({
    h: heights[i],
    cells: colSrc.map((cs, j) => {
      const k = owner[i][j];
      const g = groups.get(k)!;
      const isMaster = i === Math.min(...g.r) && j === Math.min(...g.c);
      const base: TableCell = rs !== null && cs !== null ? t.rows[rs].cells[cs] : template(i, j);
      if (isMaster) {
        const old = /^\d+,\d+$/.test(k) ? (() => { const [a, b] = k.split(",").map(Number); return t.rows[a]?.cells[b]; })() : undefined;
        const src = old ?? base;
        const gs = g.c.length, rsn = g.r.length;
        return { ...src, merged: undefined, gridSpan: gs > 1 ? gs : undefined, rowSpan: rsn > 1 ? rsn : undefined };
      }
      return { ...base, merged: true, gridSpan: undefined, rowSpan: undefined, text: { ...base.text, paragraphs: [{ runs: [], defaults: base.text.paragraphs[0]?.defaults }] } };
    }),
  }));
  const out: TableElement = { ...t, rows, cols: widths };
  return { ...out, w: round2(widths.reduce((a, b) => a + b, 0)), h: round2(heights.reduce((a, b) => a + b, 0)) };
}

const idx = (n: number) => Array.from({ length: n }, (_, i) => i);

export function tableInsertRow(t: TableElement, at: number): TableElement {
  const ref = t.rows[Math.max(0, Math.min(t.rows.length - 1, at === 0 ? 0 : at - 1))];
  const rowSrc: (number | null)[] = [...idx(t.rows.length).slice(0, at), null, ...idx(t.rows.length).slice(at)];
  const heights = rowSrc.map((r) => (r === null ? ref?.h ?? 28 : t.rows[r].h));
  return rebuildTable(t, rowSrc, idx(t.cols.length), heights, t.cols);
}

export function tableDeleteRows(t: TableElement, from: number, to: number): TableElement | null {
  const rowSrc = idx(t.rows.length).filter((i) => i < from || i > to);
  if (!rowSrc.length) return null;
  return rebuildTable(t, rowSrc, idx(t.cols.length), rowSrc.map((r) => t.rows[r].h), t.cols);
}

export function tableInsertCol(t: TableElement, at: number): TableElement {
  const refIdx = Math.max(0, Math.min(t.cols.length - 1, at === 0 ? 0 : at - 1));
  const w = t.cols[refIdx] ?? 100;
  const colSrc: (number | null)[] = [...idx(t.cols.length).slice(0, at), null, ...idx(t.cols.length).slice(at)];
  return rebuildTable(t, idx(t.rows.length), colSrc, t.rows.map((r) => r.h), colSrc.map((c) => (c === null ? w : t.cols[c])));
}

export function tableDeleteCols(t: TableElement, from: number, to: number): TableElement | null {
  const colSrc = idx(t.cols.length).filter((i) => i < from || i > to);
  if (!colSrc.length) return null;
  return rebuildTable(t, idx(t.rows.length), colSrc, t.rows.map((r) => r.h), colSrc.map((c) => t.cols[c]));
}

export function tableMerge(t: TableElement, r0: number, c0: number, r1: number, c1: number): TableElement {
  const [ra, rb] = [Math.min(r0, r1), Math.max(r0, r1)], [ca, cb] = [Math.min(c0, c1), Math.max(c0, c1)];
  if (ra === rb && ca === cb) return t;
  const rows = t.rows.map((r) => ({ ...r, cells: r.cells.map((c) => ({ ...c })) }));
  const master = rows[ra].cells[ca];
  const extra: Paragraph[] = [];
  for (let r = ra; r <= rb; r++) for (let c = ca; c <= cb; c++) {
    if (r === ra && c === ca) continue;
    const cell = rows[r].cells[c];
    if (cell.text.paragraphs.some((p) => p.runs.some((x) => x.text))) extra.push(...cell.text.paragraphs);
    rows[r].cells[c] = { ...cell, merged: true, gridSpan: undefined, rowSpan: undefined, text: { ...cell.text, paragraphs: [{ runs: [] }] } };
  }
  rows[ra].cells[ca] = {
    ...master,
    gridSpan: cb - ca + 1 > 1 ? cb - ca + 1 : undefined,
    rowSpan: rb - ra + 1 > 1 ? rb - ra + 1 : undefined,
    merged: undefined,
    text: { ...master.text, paragraphs: [...master.text.paragraphs.filter((p) => p.runs.length || !extra.length), ...extra] },
  };
  return { ...t, rows };
}

export function tableSplit(t: TableElement, r: number, c: number): TableElement {
  const cell = t.rows[r]?.cells[c];
  if (!cell || (!cell.gridSpan && !cell.rowSpan)) return t;
  const gs = cell.gridSpan ?? 1, rs = cell.rowSpan ?? 1;
  const rows = t.rows.map((row, ri) => ({
    ...row,
    cells: row.cells.map((x, ci) => {
      if (ri === r && ci === c) return { ...x, gridSpan: undefined, rowSpan: undefined };
      if (ri >= r && ri < r + rs && ci >= c && ci < c + gs) return { ...x, merged: undefined };
      return x;
    }),
  }));
  return { ...t, rows };
}

function styleOfCell(c: TableCell): RunStyle {
  const p = c.text.paragraphs[0];
  const r = p?.runs[0] ?? p?.defaults ?? {};
  const { text: _t, field: _f, ...st } = r as RunStyle & { text?: string; field?: string };
  void _t; void _f;
  return { ...st, bold: undefined };
}

export function tableHeight(t: TableElement): number {
  return t.rows.reduce((a, r) => a + r.h, 0);
}

// ─── Disposició ──────────────────────────────────────────────────────────────

export interface Box { x: number; y: number; w: number; h: number }

export function bbox(els: Box[]): Box {
  if (!els.length) return { x: 0, y: 0, w: 0, h: 0 };
  const x0 = Math.min(...els.map((e) => e.x)), y0 = Math.min(...els.map((e) => e.y));
  const x1 = Math.max(...els.map((e) => e.x + e.w)), y1 = Math.max(...els.map((e) => e.y + e.h));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

export type AlignMode = "left" | "center" | "right" | "top" | "middle" | "bottom";

/** Alinea elements entre ells (o respecte a la diapositiva si només n'hi ha un o `toSlide`) */
export function alignElements(els: SlideElement[], mode: AlignMode, slide: { w: number; h: number }, toSlide = false): SlideElement[] {
  const ref = toSlide || els.length < 2 ? { x: 0, y: 0, w: slide.w, h: slide.h } : bbox(els);
  return els.map((e) => {
    switch (mode) {
      case "left": return { ...e, x: round2(ref.x) };
      case "center": return { ...e, x: round2(ref.x + (ref.w - e.w) / 2) };
      case "right": return { ...e, x: round2(ref.x + ref.w - e.w) };
      case "top": return { ...e, y: round2(ref.y) };
      case "middle": return { ...e, y: round2(ref.y + (ref.h - e.h) / 2) };
      case "bottom": return { ...e, y: round2(ref.y + ref.h - e.h) };
    }
  });
}

export function distributeElements(els: SlideElement[], axis: "h" | "v", slide: { w: number; h: number }): SlideElement[] {
  if (els.length < 2) return els;
  const toSlide = els.length === 2;
  const sorted = [...els].sort((a, b) => (axis === "h" ? a.x - b.x : a.y - b.y));
  const box = toSlide ? { x: 0, y: 0, w: slide.w, h: slide.h } : bbox(els);
  const total = sorted.reduce((s, e) => s + (axis === "h" ? e.w : e.h), 0);
  const gap = ((axis === "h" ? box.w : box.h) - total) / (sorted.length - 1);
  let pos = axis === "h" ? box.x : box.y;
  const map = new Map<string, SlideElement>();
  for (const e of sorted) {
    map.set(e.id, axis === "h" ? { ...e, x: round2(pos) } : { ...e, y: round2(pos) });
    pos += (axis === "h" ? e.w : e.h) + gap;
  }
  return els.map((e) => map.get(e.id) ?? e);
}

export type ZOrder = "front" | "forward" | "backward" | "back";

export function reorder(slide: SlideModel, ids: Set<string>, mode: ZOrder): SlideModel {
  const els = [...slide.elements];
  const sel = els.filter((e) => ids.has(e.id));
  const rest = els.filter((e) => !ids.has(e.id));
  if (!sel.length) return slide;
  if (mode === "front") return { ...slide, elements: [...rest, ...sel] };
  if (mode === "back") {
    // Per sota del contingut, però per sobre de les formes heretades/decoratives bloquejades
    const base = rest.filter((e) => e.inherited);
    const other = rest.filter((e) => !e.inherited);
    return { ...slide, elements: [...base, ...sel, ...other] };
  }
  if (mode === "forward") {
    for (let i = els.length - 2; i >= 0; i--) {
      if (ids.has(els[i].id) && !ids.has(els[i + 1].id)) [els[i], els[i + 1]] = [els[i + 1], els[i]];
    }
  } else {
    for (let i = 1; i < els.length; i++) {
      if (ids.has(els[i].id) && !ids.has(els[i - 1].id)) [els[i], els[i - 1]] = [els[i - 1], els[i]];
    }
  }
  return { ...slide, elements: els };
}

/** Agrupa: assigna un groupId i fa els elements consecutius (a la posició del més alt) */
export function groupElements(slide: SlideModel, ids: Set<string>): { slide: SlideModel; groupId: string } {
  const gid = newId("g");
  const sel = slide.elements.filter((e) => ids.has(e.id)).map((e) => ({ ...e, groupId: gid }));
  const lastIdx = Math.max(...slide.elements.map((e, i) => (ids.has(e.id) ? i : -1)));
  const out: SlideElement[] = [];
  slide.elements.forEach((e, i) => {
    if (!ids.has(e.id)) out.push(e);
    if (i === lastIdx) out.push(...sel);
  });
  return { slide: { ...slide, elements: out }, groupId: gid };
}

export function ungroupElements(slide: SlideModel, ids: Set<string>): SlideModel {
  const gids = new Set(slide.elements.filter((e) => ids.has(e.id) && e.groupId).map((e) => e.groupId!));
  return { ...slide, elements: slide.elements.map((e) => (e.groupId && gids.has(e.groupId) ? { ...e, groupId: undefined } : e)) };
}

/** Còpia d'elements amb ids nous (i grups nous) */
export function cloneElements(els: SlideElement[], offset = 0): SlideElement[] {
  const gmap = new Map<string, string>();
  return (JSON.parse(JSON.stringify(els)) as SlideElement[]).map((e) => {
    const out = { ...e, id: newId(), x: round2(e.x + offset), y: round2(e.y + offset), inherited: undefined, locked: e.inherited ? undefined : e.locked } as SlideElement;
    if (e.groupId) {
      if (!gmap.has(e.groupId)) gmap.set(e.groupId, newId("g"));
      out.groupId = gmap.get(e.groupId);
    }
    if (out.animation) out.animation = { ...out.animation };
    return out;
  });
}

export function cloneSlide(s: SlideModel): SlideModel {
  return { ...(JSON.parse(JSON.stringify(s)) as SlideModel), id: newId("s"), elements: cloneElements(s.elements) , section: undefined };
}

/** Expandeix una selecció als membres dels grups */
export function expandGroups(slide: SlideModel, ids: Iterable<string>): Set<string> {
  const set = new Set(ids);
  const gids = new Set(slide.elements.filter((e) => set.has(e.id) && e.groupId).map((e) => e.groupId!));
  for (const e of slide.elements) if (e.groupId && gids.has(e.groupId)) set.add(e.id);
  return set;
}

/** Text del número de diapositiva / data / peu: crea o actualitza els elements corresponents */
export function applyHeaderFooter(deck: DeckModel, slideIds: Set<string>, opts: { date: boolean; dateText?: string; fixedDate?: boolean; number: boolean; footer: boolean; footerText: string; skipTitle: boolean }): DeckModel {
  const W = deck.widthPt, H = deck.heightPt;
  const color = "#7F7F7F";
  const font = bodyFont(deck);
  const size = Math.max(9, Math.round(H / 34));
  const mk = (ph: "dt" | "ftr" | "sldNum", x: number, w: number, align: "left" | "center" | "right", runs: TextElement["text"]): TextElement => ({
    type: "text", id: newId(), name: ph === "dt" ? "Data" : ph === "ftr" ? "Peu de pàgina" : "Número de diapositiva",
    x: round2(x), y: round2(H - H * 0.1), w: round2(w), h: round2(H * 0.066), geometry: "rect", fill: { type: "none" }, placeholder: ph,
    text: runs ? { ...runs, paragraphs: runs.paragraphs.map((p) => ({ ...p, align })) } : undefined,
  });
  const st: RunStyle = { font, size, color };
  return {
    ...deck,
    slides: deck.slides.map((s, i) => {
      if (!slideIds.has(s.id)) return s;
      const isTitle = s.layout === "title" || s.elements.some((e) => e.placeholder === "ctrTitle");
      let els = s.elements.filter((e) => e.placeholder !== "dt" && e.placeholder !== "ftr" && e.placeholder !== "sldNum");
      if (!(opts.skipTitle && isTitle)) {
        if (opts.date) els = [...els, mk("dt", W * 0.0667, W * 0.22, "left", textBody([{ runs: [opts.fixedDate ? { text: opts.dateText ?? "", ...st } : { text: new Date().toLocaleDateString("ca-ES"), field: "datetime", ...st }], defaults: st }], { vAlign: "middle" }))];
        if (opts.footer && opts.footerText) els = [...els, mk("ftr", W * 0.33, W * 0.34, "center", textBody([{ runs: [{ text: opts.footerText, ...st }], defaults: st }], { vAlign: "middle" }))];
        if (opts.number) els = [...els, mk("sldNum", W * 0.7133, W * 0.22, "right", textBody([{ runs: [{ text: String(i + 1), field: "slidenum", ...st }], defaults: st }], { vAlign: "middle" }))];
      }
      return { ...s, elements: els };
    }),
  };
}

// ─── Enganxar d'una altra presentació ────────────────────────────────────────

function foreignFill<F extends Fill | undefined>(f: F): F | Fill | undefined {
  if (!f || f.type !== "image") return f;
  if (!f.mediaRef) return f;
  // Sense dades pròpies, la referència al fitxer original de l'altra presentació no serveix
  return f.src ? { ...f, mediaRef: undefined } : { type: "solid", color: "#E7E6E6" };
}

/**
 * Elements copiats d'una altra presentació: les referències al fitxer original
 * (mediaRef, XML de gràfics amb r:id…) no són vàlides aquí → s'usen les dades pròpies.
 */
export function foreignSafeElements(els: SlideElement[]): SlideElement[] {
  return els.map((e): SlideElement => {
    if (e.type === "image") {
      const { mediaRef: _m, svgRef: _s, ...rest } = e;
      void _m; void _s;
      return rest;
    }
    if (e.type === "shape" || e.type === "text") return { ...e, fill: foreignFill(e.fill) as Fill | undefined };
    if (e.type === "table") return { ...e, rows: e.rows.map((r) => ({ ...r, cells: r.cells.map((c) => ({ ...c, fill: foreignFill(c.fill) as Fill | undefined })) })) };
    if (e.type === "unsupported") {
      if (e.previewSrc) {
        return { type: "image", id: e.id, name: e.name ?? e.label, alt: e.label, x: e.x, y: e.y, w: e.w, h: e.h, rotation: e.rotation, src: e.previewSrc, ...(e.groupId ? { groupId: e.groupId } : {}) };
      }
      const { raw: _r, rawRels: _rr, ...rest } = e;
      void _r; void _rr;
      return { ...rest, ...(rest.preview ? { preview: foreignSafeElements(rest.preview) } : {}) };
    }
    return e;
  });
}

export function foreignSafeSlide(s: SlideModel): SlideModel {
  return { ...s, background: foreignFill(s.background) as Fill | undefined, elements: foreignSafeElements(s.elements) };
}
