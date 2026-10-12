/**
 * Geometria de la graella virtualitzada: eixos de files/columnes amb mides
 * variables i elements amagats (posició ↔ índex en O(log n)), i càlcul de les
 * subfinestres (panells immobilitzats) i conversions pantalla ↔ full.
 */

import type { SheetData } from "@/lib/office/sheet/data";
import { DEFAULT_COL_WIDTH, DEFAULT_ROW_HEIGHT } from "@/lib/office/sheet/model";

export class Axis {
  /** Índexs amb mida diferent de la predeterminada (ordenats) */
  private keys: number[];
  /** Diferència acumulada (mida - predeterminada) fins a keys[i] inclòs */
  private prefix: number[];
  private sizes: Map<number, number>;

  constructor(public readonly count: number, public readonly def: number, custom: Record<number, number> | undefined, hidden: number[] | undefined, zoom: number) {
    this.sizes = new Map();
    if (custom) for (const [k, v] of Object.entries(custom)) { const i = Number(k); if (i < count) this.sizes.set(i, Math.round(v * zoom)); }
    if (hidden) for (const i of hidden) if (i < count) this.sizes.set(i, 0);
    this.def = Math.max(1, Math.round(def * zoom));
    this.keys = [...this.sizes.keys()].sort((a, b) => a - b);
    this.prefix = [];
    let acc = 0;
    for (const k of this.keys) { acc += this.sizes.get(k)! - this.def; this.prefix.push(acc); }
  }

  size(i: number): number {
    const s = this.sizes.get(i);
    return s === undefined ? this.def : s;
  }

  isHidden(i: number): boolean { return this.sizes.get(i) === 0; }

  /** Posició de l'inici de l'element i */
  offset(i: number): number {
    // nombre de claus < i
    let lo = 0, hi = this.keys.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (this.keys[m] < i) lo = m + 1; else hi = m; }
    return i * this.def + (lo > 0 ? this.prefix[lo - 1] : 0);
  }

  get total(): number { return this.offset(this.count); }

  /** Índex de l'element que conté la posició px (limitat a [0, count-1]) */
  indexAt(px: number): number {
    if (px <= 0) return 0;
    let lo = 0, hi = this.count - 1;
    while (lo < hi) {
      const m = (lo + hi + 1) >> 1;
      if (this.offset(m) <= px) lo = m; else hi = m - 1;
    }
    // Saltar elements amagats (mida 0)
    while (lo < this.count - 1 && this.size(lo) === 0) lo++;
    return lo;
  }

  /** Següent índex visible a partir d'i en la direcció indicada */
  nextVisible(i: number, dir: 1 | -1): number {
    let j = i;
    while (j >= 0 && j < this.count && this.size(j) === 0) j += dir;
    if (j < 0 || j >= this.count) {
      j = i;
      while (j >= 0 && j < this.count && this.size(j) === 0) j -= dir;
    }
    return Math.max(0, Math.min(this.count - 1, j));
  }
}

export interface Geometry {
  rows: Axis;
  cols: Axis;
  zoom: number;
  headerW: number;
  headerH: number;
  /** Files/columnes immobilitzades */
  fr: number;
  fc: number;
  frozenW: number;
  frozenH: number;
  viewW: number;
  viewH: number;
  scrollLeft: number;
  scrollTop: number;
}

export function buildAxes(sh: SheetData, zoom: number, rowCount: number, colCount: number): { rows: Axis; cols: Axis } {
  const m = sh.meta;
  return {
    rows: new Axis(rowCount, m.defaultRowHeight ?? DEFAULT_ROW_HEIGHT, m.rowHeights, m.hiddenRows, zoom),
    cols: new Axis(colCount, m.defaultColWidth ?? DEFAULT_COL_WIDTH, m.colWidths, m.hiddenCols, zoom),
  };
}

export function headerSizes(rowCount: number, zoom: number, show: boolean): { headerW: number; headerH: number } {
  if (!show) return { headerW: 0, headerH: 0 };
  const hz = Math.max(0.8, Math.min(1.6, zoom));
  const digits = String(rowCount).length;
  return { headerW: Math.round((14 + digits * 7.2) * hz), headerH: Math.round(22 * hz) };
}

/** Coordenada X de pantalla (dins el visor) de la coordenada X del full */
export function screenX(g: Geometry, sheetX: number, frozen: boolean): number {
  return frozen ? g.headerW + sheetX : g.headerW + sheetX - g.scrollLeft;
}

export function screenY(g: Geometry, sheetY: number, frozen: boolean): number {
  return frozen ? g.headerH + sheetY : g.headerH + sheetY - g.scrollTop;
}

/** Rectangle en pantalla d'un rang de cel·les (null si no és visible) */
export function rangeRect(g: Geometry, r1: number, c1: number, r2: number, c2: number): { x: number; y: number; w: number; h: number } {
  const x1s = g.cols.offset(c1), x2s = g.cols.offset(c2 + 1);
  const y1s = g.rows.offset(r1), y2s = g.rows.offset(r2 + 1);
  const fx = c1 < g.fc, fy = r1 < g.fr;
  const x = screenX(g, x1s, fx);
  const y = screenY(g, y1s, fy);
  // Si el rang travessa la línia d'immobilització, el final és a la zona mòbil
  const xe = c2 < g.fc ? screenX(g, x2s, true) : screenX(g, x2s, false);
  const ye = r2 < g.fr ? screenY(g, y2s, true) : screenY(g, y2s, false);
  return { x, y, w: Math.max(0, xe - x), h: Math.max(0, ye - y) };
}

/** Columna sota una X de pantalla (-1 a la capçalera de files) */
export function colAtScreen(g: Geometry, x: number): number {
  if (x < g.headerW) return -1;
  const sx = x < g.headerW + g.frozenW ? x - g.headerW : x - g.headerW + g.scrollLeft;
  return g.cols.indexAt(sx);
}

export function rowAtScreen(g: Geometry, y: number): number {
  if (y < g.headerH) return -1;
  const sy = y < g.headerH + g.frozenH ? y - g.headerH : y - g.headerH + g.scrollTop;
  return g.rows.indexAt(sy);
}
