/**
 * Representació mutable i eficient d'un llibre per a l'editor i el motor de
 * fórmules: cel·les en mapes per fila (Map<fila, Map<col, cel·la>>), taula
 * d'estils deduplicada i conversió a/des del WorkbookModel transferible.
 */

import {
  addr, cleanStyle, parseAddr, styleKey,
  type CellModel, type CellStyle, type DefinedName, type SheetModel, type WorkbookModel, type WorkbookProps,
} from "./model";

export type SheetMeta = Omit<SheetModel, "cells">;

export class SheetData {
  rows = new Map<number, Map<number, CellModel>>();
  meta: SheetMeta;
  private _maxRow = 0;
  private _maxCol = 0;
  private _boundsDirty = false;

  constructor(meta: SheetMeta) {
    this.meta = meta;
  }

  get name(): string { return this.meta.name; }

  static fromModel(m: SheetModel): SheetData {
    const { cells, ...meta } = m;
    const sd = new SheetData({ ...meta });
    for (const k of Object.keys(cells ?? {})) {
      const a = parseAddr(k);
      if (!a) continue;
      sd.set(a.r, a.c, cells[k]);
    }
    return sd;
  }

  toModel(): SheetModel {
    const cells: Record<string, CellModel> = {};
    for (const [r, row] of this.rows) for (const [c, cell] of row) cells[addr(r, c)] = cell;
    return { ...this.meta, cells };
  }

  get(r: number, c: number): CellModel | undefined {
    return this.rows.get(r)?.get(c);
  }

  set(r: number, c: number, cell: CellModel | undefined) {
    if (!cell) { this.delete(r, c); return; }
    let row = this.rows.get(r);
    if (!row) { row = new Map(); this.rows.set(r, row); }
    row.set(c, cell);
    if (r + 1 > this._maxRow) this._maxRow = r + 1;
    if (c + 1 > this._maxCol) this._maxCol = c + 1;
  }

  delete(r: number, c: number) {
    const row = this.rows.get(r);
    if (!row) return;
    row.delete(c);
    if (!row.size) this.rows.delete(r);
    if (r + 1 >= this._maxRow || c + 1 >= this._maxCol) this._boundsDirty = true;
  }

  /** Marca que cal recalcular el rang utilitzat (després de reindexar files/columnes) */
  invalidateBounds() { this._boundsDirty = true; }

  private recomputeBounds() {
    let mr = 0, mc = 0;
    for (const [r, row] of this.rows) {
      if (r + 1 > mr) mr = r + 1;
      for (const c of row.keys()) if (c + 1 > mc) mc = c + 1;
    }
    this._maxRow = mr; this._maxCol = mc; this._boundsDirty = false;
  }

  /** Nombre de files utilitzades (índex màxim + 1) */
  get usedRows(): number { if (this._boundsDirty) this.recomputeBounds(); return this._maxRow; }
  get usedCols(): number { if (this._boundsDirty) this.recomputeBounds(); return this._maxCol; }

  /** Itera les cel·les existents dins el rang (ordre de files no garantit). */
  each(r1: number, c1: number, r2: number, c2: number, cb: (r: number, c: number, cell: CellModel) => void) {
    const span = r2 - r1 + 1;
    const visitRow = (r: number, row: Map<number, CellModel>) => {
      const cspan = c2 - c1 + 1;
      if (cspan <= row.size) {
        for (let c = c1; c <= c2; c++) { const cell = row.get(c); if (cell) cb(r, c, cell); }
      } else {
        for (const [c, cell] of row) if (c >= c1 && c <= c2) cb(r, c, cell);
      }
    };
    if (span <= this.rows.size) {
      for (let r = r1; r <= r2; r++) { const row = this.rows.get(r); if (row) visitRow(r, row); }
    } else {
      for (const [r, row] of this.rows) if (r >= r1 && r <= r2) visitRow(r, row);
    }
  }

  /** Igual que each però en ordre de files i columnes. */
  eachSorted(r1: number, c1: number, r2: number, c2: number, cb: (r: number, c: number, cell: CellModel) => void) {
    const rowsIdx: number[] = [];
    if (r2 - r1 + 1 <= this.rows.size) { for (let r = r1; r <= r2; r++) if (this.rows.has(r)) rowsIdx.push(r); }
    else { for (const r of this.rows.keys()) if (r >= r1 && r <= r2) rowsIdx.push(r); rowsIdx.sort((a, b) => a - b); }
    for (const r of rowsIdx) {
      const row = this.rows.get(r)!;
      const cols = [...row.keys()].filter((c) => c >= c1 && c <= c2).sort((a, b) => a - b);
      for (const c of cols) cb(r, c, row.get(c)!);
    }
  }

  cellCount(): number {
    let n = 0;
    for (const row of this.rows.values()) n += row.size;
    return n;
  }

  clone(): SheetData {
    const sd = new SheetData(JSON.parse(JSON.stringify(this.meta)) as SheetMeta);
    for (const [r, row] of this.rows) sd.rows.set(r, new Map([...row].map(([c, cell]) => [c, { ...cell }])));
    sd._maxRow = this._maxRow; sd._maxCol = this._maxCol; sd._boundsDirty = this._boundsDirty;
    return sd;
  }
}

export class WorkbookData {
  sheets: SheetData[];
  styles: CellStyle[];
  private styleIdx = new Map<string, number>();
  names: DefinedName[];
  props: WorkbookProps;
  activeSheet: number;

  constructor(m: WorkbookModel) {
    this.sheets = m.sheets.map((s) => SheetData.fromModel(s));
    this.styles = m.styles?.length ? m.styles.map((s) => ({ ...s })) : [{}];
    this.styles.forEach((s, i) => { const k = styleKey(s); if (!this.styleIdx.has(k)) this.styleIdx.set(k, i); });
    if (!this.styleIdx.has("{}")) { this.styles.push({}); this.styleIdx.set("{}", this.styles.length - 1); }
    this.names = (m.definedNames ?? []).map((n) => ({ ...n }));
    this.props = { ...(m.props ?? {}) };
    this.activeSheet = Math.min(Math.max(0, m.activeSheet ?? 0), Math.max(0, this.sheets.length - 1));
  }

  /** Estil d'una cel·la (objecte de la taula; no s'ha de mutar) */
  styleOf(cell: CellModel | undefined): CellStyle {
    if (!cell || cell.s === undefined) return EMPTY_STYLE;
    return this.styles[cell.s] ?? EMPTY_STYLE;
  }

  /** Índex d'un estil a la taula (l'afegeix si no hi és). undefined si és buit. */
  styleId(s: CellStyle): number | undefined {
    const clean = cleanStyle(s);
    const k = styleKey(clean);
    if (k === "{}") return undefined;
    let i = this.styleIdx.get(k);
    if (i === undefined) { i = this.styles.length; this.styles.push(clean); this.styleIdx.set(k, i); }
    return i;
  }

  sheetIndex(name: string): number {
    const n = name.toLowerCase();
    return this.sheets.findIndex((s) => s.name.toLowerCase() === n);
  }

  /** Model transferible (compacta la taula d'estils: només els utilitzats). */
  toModel(): WorkbookModel {
    const used = new Map<number, number>();
    const styles: CellStyle[] = [{}];
    const remap = (s: number | undefined): number | undefined => {
      if (s === undefined) return undefined;
      const st = this.styles[s];
      if (!st || styleKey(st) === "{}") return undefined;
      let n = used.get(s);
      if (n === undefined) { n = styles.length; styles.push(st); used.set(s, n); }
      return n;
    };
    const sheets = this.sheets.map((sd) => {
      const m = sd.toModel();
      const cells = m.cells;
      for (const k in cells) {
        const cell = cells[k];
        if (cell.s === undefined) continue;
        const s = remap(cell.s);
        if (s === cell.s) continue;
        const out: CellModel = { ...cell };
        if (s === undefined) delete out.s; else out.s = s;
        cells[k] = out;
      }
      return m;
    });
    return {
      sheets, activeSheet: this.activeSheet, styles,
      definedNames: this.names.length ? this.names.map((n) => ({ ...n })) : undefined,
      props: Object.keys(this.props).length ? { ...this.props } : undefined,
    };
  }
}

export const EMPTY_STYLE: CellStyle = Object.freeze({}) as CellStyle;
