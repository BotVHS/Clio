/**
 * Estat mutable del llibre a l'editor amb desfer/refer de totes les operacions.
 *
 * Les operacions s'executen dins `transact()`: cada canvi (cel·la, propietats del
 * full, llista de fulls, noms) es registra com un pas reversible. Desfer aplica
 * els passos inversos en ordre invers. Després de cada canvi s'actualitza el
 * motor de fórmules (incremental o reconstrucció si l'estructura canvia).
 */

import { CfEvaluator } from "./cf";
import { SheetData, WorkbookData, type SheetMeta } from "./data";
import { fillSeries } from "./fill";
import { FormulaEngine, scalarToCell } from "./formula/engine";
import {
  adjustFormulaForBandShift, adjustFormulaForStructure, adjustRangeForBandShift, adjustRangeForStructure, type BandShift, invalidateSheetInFormula, relocateMovedFormula, relocateRefsInFormula, renameSheetInFormula, shiftFormula,
} from "./formula/refs";
import { tokenize } from "./formula/tokenizer";
import { FErr, type Scalar } from "./formula/types";
import { compare } from "./formula/functions/helpers";
import { editText, formatValue, isDateFormat, parseInput } from "./numfmt";
import {
  addr, MAX_COLS, MAX_ROWS, newSheet, parseAddr, parseMultiRange, parseRange, rangeToA1,
  type BorderLineStyle, type CellModel, type CellStyle, type ChartModel, type ColumnFilter, type ConditionalFormat, type DataValidation,
  type DefinedName, type MergeRange, type RangeAddr, type WorkbookModel, type WorkbookProps,
} from "./model";

type Step =
  | { k: "cell"; sh: SheetData; r: number; c: number; before: CellModel | undefined; after: CellModel | undefined }
  | { k: "meta"; sh: SheetData; before: SheetMeta; after: SheetMeta }
  | { k: "sheets"; before: SheetData[]; after: SheetData[]; activeBefore: number; activeAfter: number }
  | { k: "names"; before: DefinedName[]; after: DefinedName[] }
  | { k: "props"; before: WorkbookProps; after: WorkbookProps }
  | { k: "custom"; undo: () => void; redo: () => void };

interface Cmd { label: string; steps: Step[]; structural: boolean }

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

export class Tx {
  steps: Step[] = [];
  structural = false;
  constructor(private store: SheetStore) {}

  get data() { return this.store.data; }

  setCell(sh: SheetData, r: number, c: number, cell: CellModel | undefined) {
    const before = sh.get(r, c);
    if (before === cell) return;
    if (!before && !cell) return;
    sh.set(r, c, cell);
    this.steps.push({ k: "cell", sh, r, c, before, after: cell });
  }

  /** Modifica les propietats del full (clona abans i després) */
  meta(sh: SheetData, mutate: (m: SheetMeta) => void) {
    const before = clone(sh.meta);
    const next = clone(sh.meta);
    mutate(next);
    sh.meta = next;
    this.steps.push({ k: "meta", sh, before, after: clone(next) });
  }

  sheets(next: SheetData[], active?: number) {
    const before = [...this.data.sheets];
    const activeBefore = this.data.activeSheet;
    this.data.sheets = next;
    this.data.activeSheet = Math.max(0, Math.min(active ?? this.data.activeSheet, next.length - 1));
    this.steps.push({ k: "sheets", before, after: [...next], activeBefore, activeAfter: this.data.activeSheet });
    this.structural = true;
  }

  names(next: DefinedName[]) {
    const before = this.data.names.map((n) => ({ ...n }));
    this.data.names = next.map((n) => ({ ...n }));
    this.steps.push({ k: "names", before, after: next.map((n) => ({ ...n })) });
    this.structural = true;
  }

  props(next: WorkbookProps) {
    const before = { ...this.data.props };
    this.data.props = { ...next };
    this.steps.push({ k: "props", before, after: { ...next } });
  }

  custom(redo: () => void, undo: () => void) {
    redo();
    this.steps.push({ k: "custom", redo, undo });
    this.structural = true;
  }
}

export interface DisplayInfo {
  text: string;
  value: Scalar;
  color?: string;
  /** Alineació efectiva per defecte (nombres a la dreta, text a l'esquerra, booleans/errors al centre) */
  align: "left" | "right" | "center";
  isNumber: boolean;
}

export interface SortKey { col: number; asc: boolean }

export interface ClipboardData {
  sheet: SheetData;
  range: RangeAddr;
  cells: (CellModel | undefined)[][];
  styles: (CellStyle | undefined)[][];
  merges: MergeRange[];
  cut: boolean;
  text: string;
}

export type PasteMode = "all" | "values" | "formats" | "formulas" | "transpose" | "valuesFormats" | "noBorders" | "columnWidths";

export class SheetStore {
  data: WorkbookData;
  engine: FormulaEngine;
  version = 0;
  /** Comptador de canvis desfeibles (per saber si hi ha canvis sense desar) */
  revision = 0;
  showFormulas = false;
  private listeners = new Set<() => void>();
  private undoStack: Cmd[] = [];
  private redoStack: Cmd[] = [];
  private cfCache = new Map<SheetData, { v: number; ev: CfEvaluator }>();
  private mergeCache = new Map<SheetData, { v: number; list: MergeRange[] }>();

  constructor(model: WorkbookModel) {
    this.data = new WorkbookData(model);
    this.engine = new FormulaEngine(this.data);
  }

  // ─── Subscripció ──────────────────────────────────────────────────────────

  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };
  getVersion = () => this.version;
  private emit() { this.version++; this.listeners.forEach((f) => f()); }
  /** Força repintar (canvis no desfeibles com el full actiu) */
  touch() { this.emit(); }

  get canUndo() { return this.undoStack.length > 0; }
  get canRedo() { return this.redoStack.length > 0; }
  get undoLabel() { return this.undoStack[this.undoStack.length - 1]?.label; }
  get redoLabel() { return this.redoStack[this.redoStack.length - 1]?.label; }

  sheet(i: number): SheetData { return this.data.sheets[i]; }
  sheetIndexOf(sh: SheetData): number { return this.data.sheets.indexOf(sh); }

  // ─── Transaccions ─────────────────────────────────────────────────────────

  transact(label: string, fn: (tx: Tx) => void): boolean {
    const tx = new Tx(this);
    try {
      fn(tx);
    } catch (e) {
      // Desfer el que s'hagi aplicat abans de l'error
      this.applySteps(tx.steps, true);
      this.afterChange(tx.steps, true);
      throw e;
    }
    if (!tx.steps.length) return false;
    this.undoStack.push({ label, steps: tx.steps, structural: tx.structural });
    if (this.undoStack.length > 300) this.undoStack.shift();
    this.redoStack = [];
    this.afterChange(tx.steps, tx.structural);
    this.revision++;
    this.emit();
    return true;
  }

  private applySteps(steps: Step[], undo: boolean) {
    const list = undo ? [...steps].reverse() : steps;
    for (const s of list) {
      switch (s.k) {
        case "cell": s.sh.set(s.r, s.c, undo ? s.before : s.after); break;
        case "meta": s.sh.meta = clone(undo ? s.before : s.after); break;
        case "sheets":
          this.data.sheets = [...(undo ? s.before : s.after)];
          this.data.activeSheet = undo ? s.activeBefore : s.activeAfter;
          break;
        case "names": this.data.names = (undo ? s.before : s.after).map((n) => ({ ...n })); break;
        case "props": this.data.props = { ...(undo ? s.before : s.after) }; break;
        case "custom": (undo ? s.undo : s.redo)(); break;
      }
    }
  }

  private afterChange(steps: Step[], structural: boolean) {
    if (structural || steps.some((s) => s.k === "names" || s.k === "sheets")) {
      this.engine.rebuild();
      return;
    }
    const cells: { s: number; r: number; c: number }[] = [];
    for (const st of steps) {
      if (st.k !== "cell") continue;
      const s = this.data.sheets.indexOf(st.sh);
      if (s >= 0) cells.push({ s, r: st.r, c: st.c });
    }
    if (cells.length > 50_000) this.engine.rebuild();
    // Canvis de propietats (files amagades pel filtre…): es refresquen les volàtils (SUBTOTAL)
    else if (cells.length || steps.some((st) => st.k === "meta")) this.engine.invalidate(cells);
  }

  undo(): string | undefined {
    const cmd = this.undoStack.pop();
    if (!cmd) return undefined;
    this.applySteps(cmd.steps, true);
    this.afterChange(cmd.steps, cmd.structural);
    this.redoStack.push(cmd);
    this.revision++;
    this.emit();
    return cmd.label;
  }

  redo(): string | undefined {
    const cmd = this.redoStack.pop();
    if (!cmd) return undefined;
    this.applySteps(cmd.steps, false);
    this.afterChange(cmd.steps, cmd.structural);
    this.undoStack.push(cmd);
    this.revision++;
    this.emit();
    return cmd.label;
  }

  // ─── Lectura per a la visualització ───────────────────────────────────────

  value(s: number, r: number, c: number): Scalar { return this.engine.getValue(s, r, c); }

  styleAt(s: number, r: number, c: number): CellStyle { return this.data.styleOf(this.data.sheets[s]?.get(r, c)); }

  display(s: number, r: number, c: number): DisplayInfo | null {
    const sh = this.data.sheets[s];
    const cell = sh?.get(r, c);
    if (!cell) return null;
    const st = this.data.styleOf(cell);
    if (this.showFormulas && cell.f !== undefined) return { text: "=" + cell.f, value: null, align: "left", isNumber: false };
    if (cell.f === undefined && (cell.v === null || cell.v === undefined)) return null;
    const v = this.engine.getValue(s, r, c);
    if (v === null) return null;
    if (v instanceof FErr) return { text: v.code, value: v, align: "center", isNumber: false };
    const fr = formatValue(v, st.numFmt);
    return {
      text: fr.text, value: v, color: fr.color,
      align: typeof v === "number" ? "right" : typeof v === "boolean" ? "center" : "left",
      isNumber: typeof v === "number",
    };
  }

  /** Text que es mostra a la barra de fórmules */
  inputText(s: number, r: number, c: number): string {
    const cell = this.data.sheets[s]?.get(r, c);
    if (!cell) return "";
    if (cell.f !== undefined) return "=" + cell.f;
    const st = this.data.styleOf(cell);
    if (typeof cell.v === "string" && cell.v !== "" && (st.numFmt === "@" ? false : parseInput(cell.v).t !== "s")) return "'" + cell.v;
    return editText(cell.t === "e" ? cell.v : cell.v, st.numFmt);
  }

  cf(s: number): CfEvaluator | null {
    const sh = this.data.sheets[s];
    if (!sh?.meta.conditionalFormats?.length) return null;
    const c = this.cfCache.get(sh);
    if (c && c.v === this.version) return c.ev;
    const ev = new CfEvaluator(sh, s, this.engine);
    this.cfCache.set(sh, { v: this.version, ev });
    return ev;
  }

  merges(s: number): MergeRange[] {
    const sh = this.data.sheets[s];
    if (!sh) return [];
    const c = this.mergeCache.get(sh);
    if (c && c.v === this.version) return c.list;
    const list = (sh.meta.merges ?? []).map((m) => parseRange(m)).filter((x): x is RangeAddr => !!x && (x.r1 !== x.r2 || x.c1 !== x.c2));
    this.mergeCache.set(sh, { v: this.version, list });
    return list;
  }

  /** Cel·les cobertes per combinacions (no superiors esquerres) dins `rg`, com "r:c" */
  mergeCovered(s: number, rg: RangeAddr): Set<string> {
    const covered = new Set<string>();
    for (const m of this.merges(s)) {
      const r1 = Math.max(m.r1, rg.r1), r2 = Math.min(m.r2, rg.r2), c1 = Math.max(m.c1, rg.c1), c2 = Math.min(m.c2, rg.c2);
      for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) if (r !== m.r1 || c !== m.c1) covered.add(r + ":" + c);
    }
    return covered;
  }

  mergeAt(s: number, r: number, c: number): MergeRange | undefined {
    return this.merges(s).find((m) => r >= m.r1 && r <= m.r2 && c >= m.c1 && c <= m.c2);
  }

  /** Amplia un rang perquè inclogui completament les combinacions que toca */
  expandToMerges(s: number, rg: RangeAddr): RangeAddr {
    const ms = this.merges(s);
    if (!ms.length) return rg;
    const out = { ...rg };
    let changed = true;
    while (changed) {
      changed = false;
      for (const m of ms) {
        if (m.r2 < out.r1 || m.r1 > out.r2 || m.c2 < out.c1 || m.c1 > out.c2) continue;
        if (m.r1 < out.r1) { out.r1 = m.r1; changed = true; }
        if (m.c1 < out.c1) { out.c1 = m.c1; changed = true; }
        if (m.r2 > out.r2) { out.r2 = m.r2; changed = true; }
        if (m.c2 > out.c2) { out.c2 = m.c2; changed = true; }
      }
    }
    return out;
  }

  /** Limita un rang (p. ex. columna sencera) a la mida del full */
  clampRange(s: number, rg: RangeAddr): RangeAddr {
    const sh = this.data.sheets[s];
    const maxR = Math.max(sh.meta.rowCount, sh.usedRows) - 1;
    const maxC = Math.max(sh.meta.colCount, sh.usedCols) - 1;
    return { r1: rg.r1, c1: rg.c1, r2: Math.min(rg.r2, maxR), c2: Math.min(rg.c2, maxC) };
  }

  /** Model per desar (amb els resultats de les fórmules actualitzats) */
  toModel(): WorkbookModel {
    this.engine.computeAll();
    const m = this.data.toModel();
    this.data.sheets.forEach((sd, si) => {
      const cells = m.sheets[si].cells;
      for (const [r, row] of sd.rows) for (const [c, cell] of row) {
        if (cell.f === undefined) continue;
        const a = addr(r, c);
        const res = scalarToCell(this.engine.getValue(si, r, c));
        const next: CellModel = { ...cells[a], v: res.v };
        if (res.t) next.t = res.t; else delete next.t;
        cells[a] = next;
      }
    });
    return m;
  }

  // ─── Edició de cel·les ────────────────────────────────────────────────────

  /** Normalitza una fórmula escrita: majúscules a funcions i refs, parèntesis que falten */
  static normalizeFormula(f: string): string {
    const toks = tokenize(f);
    let out = "";
    let depth = 0;
    let inStr = false;
    for (const t of toks) {
      if (t.type === "func" || (t.type === "ref" && !t.ref?.sheet)) out += t.text.toUpperCase();
      else if (t.type === "bool") out += t.text.toUpperCase();
      else out += t.text;
      if (t.type === "lparen") depth++;
      if (t.type === "rparen") depth--;
      if (t.type === "str" && !t.text.endsWith('"')) inStr = true;
      if (t.type === "str" && t.text.length === 1) inStr = true;
    }
    if (inStr) out += '"';
    while (depth-- > 0) out += ")";
    return out;
  }

  private cellFromInput(s: number, r: number, c: number, text: string): { cell: CellModel | undefined; numFmt?: string } {
    const sh = this.data.sheets[s];
    const existing = sh.get(r, c);
    const st = this.data.styleOf(existing);
    const keep: Partial<CellModel> = {};
    if (existing?.s !== undefined) keep.s = existing.s;
    if (existing?.note) keep.note = existing.note;
    if (existing?.link) keep.link = existing.link;
    if (text.startsWith("=") && text.length > 1 && st.numFmt !== "@") {
      const f = SheetStore.normalizeFormula(text.slice(1));
      let numFmt: string | undefined;
      if (!st.numFmt || st.numFmt === "General") {
        const top = /^\s*([A-Z.]+)\s*\(/.exec(f)?.[1];
        if (top && ["TODAY", "DATE", "EDATE", "EOMONTH", "WORKDAY", "DATEVALUE", "WORKDAY.INTL"].includes(top)) numFmt = "dd/mm/yyyy";
        else if (top === "NOW") numFmt = "dd/mm/yyyy hh:mm";
        else if (top === "TIME" || top === "TIMEVALUE") numFmt = "hh:mm";
        else {
          // =H2+1, =H2-7: hereta el format de data de la cel·la referenciada (com Excel)
          const m = /^\s*\$?([A-Z]{1,3})\$?(\d{1,7})\s*[+-]\s*[\d.,]+\s*$/i.exec(f) ?? /^\s*[\d.,]+\s*\+\s*\$?([A-Z]{1,3})\$?(\d{1,7})\s*$/i.exec(f);
          const p = m ? parseAddr(m[1] + m[2]) : null;
          const refFmt = p ? this.data.styleOf(sh.get(p.r, p.c)).numFmt : undefined;
          if (refFmt && isDateFormat(refFmt)) numFmt = refFmt;
        }
      }
      return { cell: { ...keep, v: null, f }, numFmt };
    }
    const p = parseInput(text, st.numFmt);
    if (p.v === null && !keep.s && !keep.note && !keep.link) return { cell: undefined };
    const cell: CellModel = { ...keep, v: p.v };
    if (p.t === "s" && typeof p.v === "string" && /^#/.test(p.v)) cell.t = "s";
    return { cell, numFmt: p.numFmt };
  }

  /** Escriu el text d'entrada de l'usuari en una cel·la (o en tot un rang, Ctrl+Intro). */
  setInput(s: number, ranges: RangeAddr[], text: string, label = "Escriure") {
    const sh = this.data.sheets[s];
    return this.transact(label, (tx) => {
      for (const rg0 of ranges) {
        const rg = this.clampRange(s, rg0);
        const base = { r: rg.r1, c: rg.c1 };
        for (let r = rg.r1; r <= rg.r2; r++) for (let c = rg.c1; c <= rg.c2; c++) {
          let t = text;
          if (t.startsWith("=") && (r !== base.r || c !== base.c)) t = "=" + shiftFormula(SheetStore.normalizeFormula(t.slice(1)), r - base.r, c - base.c);
          const { cell, numFmt } = this.cellFromInput(s, r, c, t);
          let out = cell;
          if (out && numFmt) {
            const st = this.data.styleOf(out);
            out = { ...out, s: this.data.styleId({ ...st, numFmt }) };
          }
          tx.setCell(sh, r, c, out);
        }
      }
    });
  }

  setCellRaw(s: number, r: number, c: number, cell: CellModel | undefined, label = "Editar") {
    const sh = this.data.sheets[s];
    return this.transact(label, (tx) => tx.setCell(sh, r, c, cell));
  }

  /** Valida l'entrada contra la validació de dades (null si és vàlida, missatge si no) */
  validate(s: number, r: number, c: number, text: string): { message: string; title?: string } | null {
    const sh = this.data.sheets[s];
    const dv = (sh.meta.dataValidations ?? []).find((d) => parseMultiRange(d.ref).some((rg) => r >= rg.r1 && r <= rg.r2 && c >= rg.c1 && c <= rg.c2));
    if (!dv || text === "" && dv.allowBlank !== false) return null;
    const fail = () => ({ message: dv.error || "El valor no coincideix amb les restriccions de validació de dades definides per a aquesta cel·la.", title: dv.errorTitle });
    if (dv.type === "list") {
      const opts = this.listOptions(s, dv, r, c);
      return opts.some((o) => o.toLowerCase() === text.trim().toLowerCase()) ? null : fail();
    }
    if (dv.type === "custom") {
      const res = this.engine.evaluate(this.dvFormulaAt(dv, dv.formulae[0] ?? "TRUE", r, c), s, r, c);
      return res === true ? null : fail();
    }
    const p = parseInput(text);
    let v: number;
    if (dv.type === "textLength") v = text.length;
    else if (typeof p.v === "number") v = p.v;
    else return fail();
    if (dv.type === "whole" && !Number.isInteger(v)) return fail();
    const lim = dv.formulae.map((f) => {
      const n = parseInput(f.replace(/^=/, "")).v;
      if (typeof n === "number") return n;
      const e = this.engine.evaluate(this.dvFormulaAt(dv, f, r, c), s, r, c);
      return typeof e === "number" ? e : NaN;
    });
    const [a, b] = lim;
    let ok = true;
    switch (dv.operator ?? "between") {
      case "between": ok = v >= Math.min(a, b) && v <= Math.max(a, b); break;
      case "notBetween": ok = !(v >= Math.min(a, b) && v <= Math.max(a, b)); break;
      case "equal": ok = v === a; break;
      case "notEqual": ok = v !== a; break;
      case "greaterThan": ok = v > a; break;
      case "lessThan": ok = v < a; break;
      case "greaterThanOrEqual": ok = v >= a; break;
      case "lessThanOrEqual": ok = v <= a; break;
    }
    return ok ? null : fail();
  }

  validationAt(s: number, r: number, c: number): DataValidation | undefined {
    const sh = this.data.sheets[s];
    return (sh.meta.dataValidations ?? []).find((d) => parseMultiRange(d.ref).some((rg) => r >= rg.r1 && r <= rg.r2 && c >= rg.c1 && c <= rg.c2));
  }

  /**
   * Les fórmules de validació són relatives a la cel·la superior esquerra del primer
   * interval (com a Excel): per a la cel·la (r, c) es desplacen les referències relatives.
   */
  private dvFormulaAt(dv: DataValidation, f: string, r?: number, c?: number): string {
    if (r === undefined || c === undefined) return f;
    const a = parseMultiRange(dv.ref)[0];
    if (!a || (a.r1 === r && a.c1 === c)) return f;
    const eq = f.startsWith("=");
    const out = shiftFormula(eq ? f.slice(1) : f, r - a.r1, c - a.c1);
    return eq ? "=" + out : out;
  }

  /** Text de la llista que és una fórmula (=A1:A3, $A$2:$A$3, Full2!A:A, un nom definit) */
  private isListFormula(f: string): boolean {
    if (f.startsWith("=")) return true;
    if (f.startsWith('"')) return false;
    if (/^('[^']+'|[^\s,;!'"]+)!\S+$/.test(f)) return true;
    if (/^\$?[A-Z]{1,3}\$?\d+(:\$?[A-Z]{1,3}\$?\d+)?$/i.test(f) || /^\$?[A-Z]{1,3}:\$?[A-Z]{1,3}$/i.test(f)) return true;
    if (/^[A-Za-z_\\][\w.]*$/.test(f) && this.data.names.some((n) => n.name.toLowerCase() === f.toLowerCase())) return true;
    return /^[A-Z][A-Z0-9.]*\(/i.test(f);
  }

  listOptions(s: number, dv: DataValidation, r?: number, c?: number): string[] {
    const f0 = (dv.formulae[0] ?? "").trim();
    if (this.isListFormula(f0)) {
      const f = this.dvFormulaAt(dv, f0.startsWith("=") ? f0 : "=" + f0, r, c);
      const m = this.engine.evaluateRange(f.slice(1), s);
      if (!m) return [];
      return m.flat().filter((v) => v !== null && v !== "").map((v) => (v instanceof FErr ? v.code : String(v)));
    }
    return f0.replace(/^"|"$/g, "").split(/[,;]/).map((x) => x.trim()).filter(Boolean);
  }

  // ─── Estils ───────────────────────────────────────────────────────────────

  /** Aplica un canvi d'estil a tots els rangs (també cel·les buides dins la mida del full). */
  applyStyle(s: number, ranges: RangeAddr[], change: Partial<CellStyle> | ((st: CellStyle, r: number, c: number) => CellStyle), label = "Format") {
    const sh = this.data.sheets[s];
    return this.transact(label, (tx) => {
      const seen = new Set<string>();
      for (const rg0 of ranges) {
        const rg = this.clampRange(s, rg0);
        for (let r = rg.r1; r <= rg.r2; r++) for (let c = rg.c1; c <= rg.c2; c++) {
          const k = r + ":" + c;
          if (seen.has(k)) continue;
          seen.add(k);
          const cell = sh.get(r, c);
          const st = this.data.styleOf(cell);
          const next = typeof change === "function" ? change(st, r, c) : { ...st, ...change };
          for (const key of Object.keys(next) as (keyof CellStyle)[]) if (next[key] === undefined) delete next[key];
          const id = this.data.styleId(next);
          if (id === cell?.s) continue;
          if (!cell) { if (id !== undefined) tx.setCell(sh, r, c, { v: null, s: id }); continue; }
          const out: CellModel = { ...cell };
          if (id === undefined) delete out.s; else out.s = id;
          tx.setCell(sh, r, c, out.v === null && out.f === undefined && out.s === undefined && !out.note && !out.link ? undefined : out);
        }
      }
    });
  }

  /** Vores d'un rang: totes, exteriors, interiors, una banda, cap */
  applyBorders(s: number, ranges: RangeAddr[], kind: "all" | "outer" | "inner" | "thickOuter" | "top" | "bottom" | "left" | "right" | "none" | "doubleBottom" | "thickBottom" | "topBottom", line: { style: BorderLineStyle; color?: string }) {
    return this.applyStyle(s, ranges, (st, r, c) => {
      const rg = ranges.find((x) => r >= x.r1 && r <= x.r2 && c >= x.c1 && c <= x.c2)!;
      const b = { style: line.style, color: line.color };
      const next = { ...st };
      const top = r === rg.r1, bottom = r === rg.r2, left = c === rg.c1, right = c === rg.c2;
      switch (kind) {
        case "none": delete next.borderTop; delete next.borderBottom; delete next.borderLeft; delete next.borderRight; break;
        case "all": next.borderTop = next.borderBottom = next.borderLeft = next.borderRight = b; break;
        case "outer": case "thickOuter": {
          const bb = kind === "thickOuter" ? { ...b, style: "thick" as const } : b;
          if (top) next.borderTop = bb;
          if (bottom) next.borderBottom = bb;
          if (left) next.borderLeft = bb;
          if (right) next.borderRight = bb;
          break;
        }
        case "inner":
          if (!top) next.borderTop = b;
          if (!bottom) next.borderBottom = b;
          if (!left) next.borderLeft = b;
          if (!right) next.borderRight = b;
          break;
        case "top": if (top) next.borderTop = b; break;
        case "bottom": if (bottom) next.borderBottom = b; break;
        case "left": if (left) next.borderLeft = b; break;
        case "right": if (right) next.borderRight = b; break;
        case "doubleBottom": if (bottom) next.borderBottom = { ...b, style: "double" }; break;
        case "thickBottom": if (bottom) next.borderBottom = { ...b, style: "thick" }; break;
        case "topBottom": if (top) next.borderTop = b; if (bottom) next.borderBottom = b; break;
      }
      return next;
    }, "Vores");
  }

  /** Copiar format (pinzell): aplica els estils del rang font repetint el patró */
  pasteFormat(s: number, src: { sheet: number; range: RangeAddr }, target: RangeAddr) {
    const srcSh = this.data.sheets[src.sheet];
    const h = src.range.r2 - src.range.r1 + 1, w = src.range.c2 - src.range.c1 + 1;
    const styles: (number | undefined)[][] = [];
    for (let i = 0; i < h; i++) { styles.push([]); for (let j = 0; j < w; j++) styles[i].push(srcSh.get(src.range.r1 + i, src.range.c1 + j)?.s); }
    const tg = { ...target };
    if (tg.r1 === tg.r2 && tg.c1 === tg.c2) { tg.r2 = tg.r1 + h - 1; tg.c2 = tg.c1 + w - 1; }
    return this.applyStyle(s, [tg], (_st, r, c) => {
      const id = styles[(r - tg.r1) % h][(c - tg.c1) % w];
      return id !== undefined ? { ...this.data.styles[id] } : {};
    }, "Copiar format");
  }

  // ─── Esborrar ─────────────────────────────────────────────────────────────

  clear(s: number, ranges: RangeAddr[], what: "all" | "contents" | "formats" | "notes" | "links") {
    const sh = this.data.sheets[s];
    const label = what === "contents" ? "Esborrar contingut" : what === "formats" ? "Esborrar formats" : what === "notes" ? "Esborrar notes" : what === "links" ? "Esborrar enllaços" : "Esborrar-ho tot";
    return this.transact(label, (tx) => {
      for (const rg0 of ranges) {
        const rg = { ...rg0, r2: Math.min(rg0.r2, Math.max(sh.usedRows - 1, rg0.r1)), c2: Math.min(rg0.c2, Math.max(sh.usedCols - 1, rg0.c1)) };
        const list: [number, number, CellModel][] = [];
        sh.each(rg.r1, rg.c1, rg.r2, rg.c2, (r, c, cell) => list.push([r, c, cell]));
        for (const [r, c, cell] of list) {
          let next: CellModel | undefined;
          if (what === "all") next = undefined;
          else if (what === "contents") { next = { ...cell, v: null }; delete next.f; delete next.link; }
          else if (what === "formats") { next = { ...cell }; delete next.s; }
          else if (what === "notes") { next = { ...cell }; delete next.note; }
          else { next = { ...cell }; delete next.link; }
          if (next && next.v === null && next.f === undefined && next.s === undefined && !next.note && !next.link) next = undefined;
          tx.setCell(sh, r, c, next);
        }
        if (what === "all" || what === "formats") {
          // Treure combinacions dins el rang
          tx.meta(sh, (m) => {
            m.merges = (m.merges ?? []).filter((x) => {
              const mr = parseRange(x);
              return !mr || !(mr.r1 >= rg.r1 && mr.r2 <= rg.r2 && mr.c1 >= rg.c1 && mr.c2 <= rg.c2);
            });
          });
        }
      }
    });
  }

  setNote(s: number, r: number, c: number, note: string | undefined) {
    const sh = this.data.sheets[s];
    const cell = sh.get(r, c);
    const next: CellModel | undefined = cell ? { ...cell } : { v: null };
    if (note) next.note = note; else delete next.note;
    return this.transact(note ? "Nota" : "Eliminar nota", (tx) => tx.setCell(sh, r, c, next.v === null && next.f === undefined && next.s === undefined && !next.note && !next.link ? undefined : next));
  }

  setLink(s: number, r: number, c: number, link: string | undefined, text?: string) {
    const sh = this.data.sheets[s];
    const cell = sh.get(r, c);
    const next: CellModel = cell ? { ...cell } : { v: null };
    if (link) next.link = link; else delete next.link;
    if (text !== undefined && next.f === undefined) next.v = text || link || null;
    const st = this.data.styleOf(next);
    if (link && !st.color && !st.underline) next.s = this.data.styleId({ ...st, color: "#0563C1", underline: true });
    return this.transact(link ? "Enllaç" : "Treure enllaç", (tx) => tx.setCell(sh, r, c, next));
  }

  // ─── Combinar ─────────────────────────────────────────────────────────────

  merge(s: number, ranges: RangeAddr[], mode: "center" | "merge" | "across" | "unmerge") {
    const sh = this.data.sheets[s];
    return this.transact(mode === "unmerge" ? "Separar cel·les" : "Combinar cel·les", (tx) => {
      const targets: RangeAddr[] = [];
      for (const rg0 of ranges) {
        const rg = this.clampRange(s, rg0);
        if (mode === "across") for (let r = rg.r1; r <= rg.r2; r++) targets.push({ r1: r, c1: rg.c1, r2: r, c2: rg.c2 });
        else targets.push(rg);
      }
      const overlaps = (m: RangeAddr, t: RangeAddr) => !(m.r2 < t.r1 || m.r1 > t.r2 || m.c2 < t.c1 || m.c1 > t.c2);
      const existing = (sh.meta.merges ?? []).map((x) => parseRange(x)).filter((x): x is RangeAddr => !!x);
      const kept = existing.filter((m) => !targets.some((t) => overlaps(m, t)));
      if (mode !== "unmerge") {
        for (const t of targets) {
          if (t.r1 === t.r2 && t.c1 === t.c2) continue;
          // Es conserva només el valor de la cel·la superior esquerra (o el primer no buit)
          let first: [number, number] | null = null;
          sh.eachSorted(t.r1, t.c1, t.r2, t.c2, (r, c, cell) => {
            if (!first && (cell.v !== null || cell.f !== undefined)) first = [r, c];
          });
          const f = first as [number, number] | null;
          if (f && (f[0] !== t.r1 || f[1] !== t.c1)) {
            const src = sh.get(f[0], f[1])!;
            const master = sh.get(t.r1, t.c1);
            tx.setCell(sh, t.r1, t.c1, { ...src, s: master?.s ?? src.s });
          }
          const toClear: [number, number, CellModel][] = [];
          sh.each(t.r1, t.c1, t.r2, t.c2, (r, c, cell) => { if (r !== t.r1 || c !== t.c1) toClear.push([r, c, cell]); });
          for (const [r, c, cell] of toClear) {
            if (cell.v === null && cell.f === undefined) continue;
            const next: CellModel = { ...cell, v: null };
            delete next.f;
            tx.setCell(sh, r, c, next.s === undefined && !next.note ? undefined : next);
          }
          kept.push(t);
          if (mode === "center") {
            const st = this.data.styleOf(sh.get(t.r1, t.c1));
            const id = this.data.styleId({ ...st, h: "center" });
            const cell = sh.get(t.r1, t.c1);
            tx.setCell(sh, t.r1, t.c1, { ...(cell ?? { v: null }), s: id });
          }
        }
      }
      tx.meta(sh, (m) => { m.merges = kept.map(rangeToA1); });
    });
  }

  // ─── Reescriptura global de fórmules ──────────────────────────────────────

  /**
   * Aplica `fn` a totes les fórmules del llibre: cel·les, noms definits, validacions
   * de dades i formats condicionals (sheetName = full on viu la fórmula).
   */
  private rewriteFormulas(tx: Tx, fn: (f: string, sheetName: string) => string, sheets: SheetData[] = this.data.sheets, names = true) {
    const eqMap = (f: string, sheetName: string) => {
      const eq = f.startsWith("=");
      const out = fn(eq ? f.slice(1) : f, sheetName);
      return eq ? "=" + out : out;
    };
    for (const other of sheets) {
      const changes: [number, number, CellModel][] = [];
      for (const [r, row] of other.rows) for (const [c, cell] of row) {
        if (cell.f === undefined) continue;
        const f = fn(cell.f, other.name);
        if (f !== cell.f) changes.push([r, c, { ...cell, f }]);
      }
      for (const [r, c, cell] of changes) tx.setCell(other, r, c, cell);
      // Validacions i formats condicionals
      const dvs = other.meta.dataValidations, cfs = other.meta.conditionalFormats;
      let dvNext: DataValidation[] | undefined, cfNext: ConditionalFormat[] | undefined;
      if (dvs?.length) {
        let ch = false;
        const list = dvs.map((d) => {
          if (d.type === "list" && !this.isListFormula((d.formulae[0] ?? "").trim())) return d;
          const formulae = d.formulae.map((x) => eqMap(x, other.name));
          if (formulae.some((x, i) => x !== d.formulae[i])) { ch = true; return { ...d, formulae }; }
          return d;
        });
        if (ch) dvNext = list;
      }
      if (cfs?.length) {
        let ch = false;
        const list = cfs.map((cf) => {
          let rch = false;
          const rules = cf.rules.map((rule) => {
            if (rule.type === "cellIs") {
              const values = rule.values.map((x) => eqMap(x, other.name));
              if (values.some((x, i) => x !== rule.values[i])) { rch = true; return { ...rule, values }; }
            } else if (rule.type === "expression") {
              const formula = eqMap(rule.formula, other.name);
              if (formula !== rule.formula) { rch = true; return { ...rule, formula }; }
            }
            return rule;
          });
          if (!rch) return cf;
          ch = true;
          return { ...cf, rules };
        });
        if (ch) cfNext = list;
      }
      if (dvNext || cfNext) tx.meta(other, (m) => { if (dvNext) m.dataValidations = dvNext; if (cfNext) m.conditionalFormats = cfNext; });
    }
    if (names && this.data.names.length) {
      const first = this.data.sheets[0]?.name ?? "";
      const next = this.data.names.map((n) => ({ ...n, ref: fn(n.ref, n.sheet ?? first) }));
      if (next.some((n, i) => n.ref !== this.data.names[i].ref)) tx.names(next);
    }
  }

  // ─── Files i columnes ─────────────────────────────────────────────────────

  private shiftKeys(sh: SheetData, axis: "row" | "col", index: number, count: number): Map<number, Map<number, CellModel>> {
    // Retorna les cel·les eliminades (si count < 0)
    const removed = new Map<number, Map<number, CellModel>>();
    if (axis === "row") {
      const entries = [...sh.rows.entries()];
      const next = new Map<number, Map<number, CellModel>>();
      for (const [r, row] of entries) {
        if (count > 0) next.set(r >= index ? r + count : r, row);
        else {
          const k = -count;
          if (r < index) next.set(r, row);
          else if (r >= index + k) next.set(r - k, row);
          else removed.set(r, row);
        }
      }
      sh.rows.clear();
      for (const [r, row] of next) for (const [c, cell] of row) sh.set(r, c, cell);
    } else {
      const entries = [...sh.rows.entries()];
      sh.rows.clear();
      for (const [r, row] of entries) {
        for (const [c, cell] of row) {
          if (count > 0) sh.set(r, c >= index ? c + count : c, cell);
          else {
            const k = -count;
            if (c < index) sh.set(r, c, cell);
            else if (c >= index + k) sh.set(r, c - k, cell);
            else { let m = removed.get(r); if (!m) { m = new Map(); removed.set(r, m); } m.set(c, cell); }
          }
        }
      }
    }
    sh.invalidateBounds();
    return removed;
  }

  /** Insereix (count > 0) o elimina (count < 0) files o columnes. */
  insertDelete(s: number, axis: "row" | "col", index: number, count: number) {
    const sh = this.data.sheets[s];
    const label = count > 0 ? (axis === "row" ? "Inserir files" : "Inserir columnes") : (axis === "row" ? "Eliminar files" : "Eliminar columnes");
    return this.transact(label, (tx) => {
      // 1. Desplaçar cel·les (pas personalitzat reversible)
      let removed: Map<number, Map<number, CellModel>> | null = null;
      tx.custom(() => { removed = this.shiftKeys(sh, axis, index, count); }, () => {
        this.shiftKeys(sh, axis, index, -count);
        if (removed) for (const [r, row] of removed) for (const [c, cell] of row) sh.set(r, c, cell);
      });
      // 2-3. Ajustar fórmules de tot el llibre (cel·les, noms, validacions, formats condicionals)
      const ch = { sheet: sh.name, axis, index, count };
      this.rewriteFormulas(tx, (f, sheetName) => adjustFormulaForStructure(f, sheetName, ch));
      // 4. Propietats del full
      tx.meta(sh, (m) => {
        const adjRange = (ref: string) => {
          const parts = ref.split(/\s+/).map((p) => parseRange(p)).filter((x): x is RangeAddr => !!x)
            .map((rg) => adjustRangeForStructure(rg, axis, index, count)).filter((x): x is RangeAddr => !!x);
          return parts.map(rangeToA1).join(" ");
        };
        m.merges = (m.merges ?? []).map((x) => adjRange(x)).filter((x) => x && x.includes(":"));
        const shiftMap = (mp: Record<number, number> | undefined) => {
          if (!mp) return mp;
          const out: Record<number, number> = {};
          for (const [k, v] of Object.entries(mp)) {
            const i = Number(k);
            if (count > 0) out[i >= index ? i + count : i] = v;
            else if (i < index) out[i] = v;
            else if (i >= index - count) out[i + count] = v;
          }
          return out;
        };
        const shiftList = (l: number[] | undefined) => l?.map((i) => (count > 0 ? (i >= index ? i + count : i) : i < index ? i : i >= index - count ? i + count : -1)).filter((i) => i >= 0);
        if (axis === "row") {
          m.rowHeights = shiftMap(m.rowHeights);
          m.hiddenRows = shiftList(m.hiddenRows);
          m.rowCount = Math.min(MAX_ROWS, Math.max(1, m.rowCount + count));
        } else {
          m.colWidths = shiftMap(m.colWidths);
          m.hiddenCols = shiftList(m.hiddenCols);
          m.colCount = Math.min(MAX_COLS, Math.max(1, m.colCount + count));
          if (m.filters) {
            const f: Record<number, ColumnFilter> = {};
            for (const [k, v] of Object.entries(m.filters)) {
              const i = Number(k);
              const ni = count > 0 ? (i >= index ? i + count : i) : i < index ? i : i >= index - count ? i + count : -1;
              if (ni >= 0) f[ni] = v;
            }
            m.filters = f;
          }
        }
        if (m.conditionalFormats) m.conditionalFormats = m.conditionalFormats.map((cf) => ({ ...cf, ref: adjRange(cf.ref) })).filter((cf) => cf.ref);
        if (m.dataValidations) m.dataValidations = m.dataValidations.map((d) => ({ ...d, ref: adjRange(d.ref) })).filter((d) => d.ref);
        if (m.autoFilter) m.autoFilter = adjRange(m.autoFilter) || undefined;
        if (m.pageSetup?.printArea) m.pageSetup.printArea = adjRange(m.pageSetup.printArea) || undefined;
        if (m.charts) m.charts = m.charts.map((ch2) => {
          const { sheet: shn, range } = splitRef(ch2.range);
          if (shn && shn.toLowerCase() !== sh.name.toLowerCase()) return ch2;
          const adj = adjRange(range);
          return adj ? { ...ch2, range: shn ? `${quote(shn)}!${adj}` : adj } : ch2;
        });
      });
    });
  }

  /** Insereix cel·les desplaçant cap avall o cap a la dreta (i l'invers per eliminar) */
  shiftCells(s: number, rg: RangeAddr, dir: "down" | "right" | "up" | "left") {
    const sh = this.data.sheets[s];
    const label = dir === "down" || dir === "right" ? "Inserir cel·les" : "Eliminar cel·les";
    return this.transact(label, (tx) => {
      const h = rg.r2 - rg.r1 + 1, w = rg.c2 - rg.c1 + 1;
      const moves: { from: [number, number]; to: [number, number] }[] = [];
      const cleared: [number, number][] = [];
      if (dir === "down") {
        const maxR = sh.usedRows;
        for (let r = maxR - 1; r >= rg.r1; r--) for (let c = rg.c1; c <= rg.c2; c++) moves.push({ from: [r, c], to: [r + h, c] });
        for (let r = rg.r1; r < rg.r1 + h; r++) for (let c = rg.c1; c <= rg.c2; c++) cleared.push([r, c]);
      } else if (dir === "up") {
        const maxR = sh.usedRows;
        for (let r = rg.r1; r <= rg.r2; r++) for (let c = rg.c1; c <= rg.c2; c++) cleared.push([r, c]);
        for (let r = rg.r2 + 1; r < maxR; r++) for (let c = rg.c1; c <= rg.c2; c++) moves.push({ from: [r, c], to: [r - h, c] });
      } else if (dir === "right") {
        const maxC = sh.usedCols;
        for (let r = rg.r1; r <= rg.r2; r++) for (let c = maxC - 1; c >= rg.c1; c--) moves.push({ from: [r, c], to: [r, c + w] });
        for (let r = rg.r1; r <= rg.r2; r++) for (let c = rg.c1; c < rg.c1 + w; c++) cleared.push([r, c]);
      } else {
        const maxC = sh.usedCols;
        for (let r = rg.r1; r <= rg.r2; r++) for (let c = rg.c1; c <= rg.c2; c++) cleared.push([r, c]);
        for (let r = rg.r1; r <= rg.r2; r++) for (let c = rg.c2 + 1; c < maxC; c++) moves.push({ from: [r, c], to: [r, c - w] });
      }
      // 1. Moure les cel·les tal qual (les fórmules mogudes no es «copien»: es reajusten al pas 2)
      const snapshot = new Map<string, CellModel | undefined>();
      for (const m of moves) snapshot.set(m.from.join(","), sh.get(m.from[0], m.from[1]));
      if (dir === "up" || dir === "left") for (const [r, c] of cleared) tx.setCell(sh, r, c, undefined);
      for (const m of moves) {
        const cell = snapshot.get(m.from.join(","));
        tx.setCell(sh, m.from[0], m.from[1], undefined);
        if (cell) tx.setCell(sh, m.to[0], m.to[1], cell);
      }
      if (dir === "down" || dir === "right") for (const [r, c] of cleared) tx.setCell(sh, r, c, undefined);
      // 2. Referències de tot el llibre que apunten a la franja desplaçada (eliminades → #REF!)
      const vertical = dir === "down" || dir === "up";
      const band: BandShift = vertical
        ? { sheet: sh.name, axis: "row", index: rg.r1, count: dir === "down" ? h : -h, lo: rg.c1, hi: rg.c2 }
        : { sheet: sh.name, axis: "col", index: rg.c1, count: dir === "right" ? w : -w, lo: rg.r1, hi: rg.r2 };
      this.rewriteFormulas(tx, (f, sheetName) => adjustFormulaForBandShift(f, sheetName, band));
      // 3. Combinacions, formats condicionals i validacions dins la franja
      tx.meta(sh, (m) => {
        const adj = (ref: string): string => ref.split(/\s+/).map((p) => {
          const r0 = parseRange(p);
          if (!r0) return p;
          const r1 = adjustRangeForBandShift(r0, band);
          return r1 === undefined ? p : r1 ? rangeToA1(r1) : "";
        }).filter(Boolean).join(" ");
        if (m.merges) m.merges = m.merges.map(adj).filter((x) => x && x.includes(":"));
        if (m.conditionalFormats) m.conditionalFormats = m.conditionalFormats.map((cf) => ({ ...cf, ref: adj(cf.ref) })).filter((cf) => cf.ref);
        if (m.dataValidations) m.dataValidations = m.dataValidations.map((d) => ({ ...d, ref: adj(d.ref) })).filter((d) => d.ref);
      });
    });
  }

  setSizes(s: number, axis: "row" | "col", indices: number[], px: number | undefined) {
    const sh = this.data.sheets[s];
    return this.transact(axis === "row" ? "Alçada de fila" : "Amplada de columna", (tx) => tx.meta(sh, (m) => {
      const key = axis === "row" ? "rowHeights" : "colWidths";
      const mp = { ...(m[key] ?? {}) };
      for (const i of indices) { if (px === undefined) delete mp[i]; else mp[i] = Math.max(0, Math.round(px)); }
      m[key] = mp;
    }));
  }

  setSizeMap(s: number, axis: "row" | "col", sizes: Record<number, number>) {
    const sh = this.data.sheets[s];
    return this.transact("Ajustar automàticament", (tx) => tx.meta(sh, (m) => {
      const key = axis === "row" ? "rowHeights" : "colWidths";
      m[key] = { ...(m[key] ?? {}), ...sizes };
    }));
  }

  setHidden(s: number, axis: "row" | "col", indices: number[], hidden: boolean) {
    const sh = this.data.sheets[s];
    return this.transact(hidden ? "Amagar" : "Mostrar", (tx) => tx.meta(sh, (m) => {
      const key = axis === "row" ? "hiddenRows" : "hiddenCols";
      const set = new Set(m[key] ?? []);
      for (const i of indices) { if (hidden) set.add(i); else set.delete(i); }
      m[key] = [...set].sort((a, b) => a - b);
    }));
  }

  setFreeze(s: number, rows: number, cols: number) {
    const sh = this.data.sheets[s];
    return this.transact(rows || cols ? "Immobilitzar panells" : "Alliberar panells", (tx) => tx.meta(sh, (m) => {
      if (rows || cols) m.freeze = { rows, cols }; else delete m.freeze;
    }));
  }

  setMeta(s: number, label: string, mutate: (m: SheetMeta) => void) {
    const sh = this.data.sheets[s];
    return this.transact(label, (tx) => tx.meta(sh, mutate));
  }

  setConditionalFormats(s: number, list: ConditionalFormat[]) {
    return this.setMeta(s, "Format condicional", (m) => { m.conditionalFormats = list.length ? list : undefined; });
  }

  setValidations(s: number, list: DataValidation[]) {
    return this.setMeta(s, "Validació de dades", (m) => { m.dataValidations = list.length ? list : undefined; });
  }

  setCharts(s: number, list: ChartModel[], label = "Gràfic") {
    return this.setMeta(s, label, (m) => { m.charts = list.length ? list : undefined; });
  }

  setNames(names: DefinedName[]) {
    return this.transact("Noms definits", (tx) => tx.names(names));
  }

  setProps(p: WorkbookProps) {
    return this.transact("Propietats", (tx) => tx.props(p));
  }

  // ─── Fulls ────────────────────────────────────────────────────────────────

  uniqueSheetName(base: string): string {
    const used = new Set(this.data.sheets.map((s) => s.name.toLowerCase()));
    if (!used.has(base.toLowerCase())) return base;
    let i = 2;
    const stem = base.replace(/\s*\(\d+\)$/, "");
    while (used.has(`${stem} (${i})`.toLowerCase())) i++;
    return `${stem} (${i})`;
  }

  addSheet(at?: number): number {
    let n = this.data.sheets.length + 1;
    while (this.data.sheets.some((s) => s.name.toLowerCase() === `full ${n}`)) n++;
    const sd = SheetData.fromModel(newSheet(`Full ${n}`));
    const idx = at ?? this.data.sheets.length;
    this.transact("Inserir full", (tx) => {
      const next = [...this.data.sheets];
      next.splice(idx, 0, sd);
      tx.sheets(next, idx);
    });
    return idx;
  }

  duplicateSheet(i: number): number {
    const src = this.data.sheets[i];
    const copy = src.clone();
    copy.meta.name = this.uniqueSheetName(`${src.name} (2)`);
    delete copy.meta.id;
    if (copy.meta.charts) copy.meta.charts = copy.meta.charts.map((c) => ({ ...c, id: `${c.id}-${Math.random().toString(36).slice(2, 7)}` }));
    this.transact("Duplicar full", (tx) => {
      const next = [...this.data.sheets];
      next.splice(i + 1, 0, copy);
      tx.sheets(next, i + 1);
    });
    return i + 1;
  }

  deleteSheet(i: number) {
    if (this.data.sheets.filter((s) => !s.meta.hidden).length <= 1 && !this.data.sheets[i].meta.hidden) return false;
    const sh = this.data.sheets[i];
    return this.transact("Eliminar full", (tx) => {
      const next = this.data.sheets.filter((_, k) => k !== i);
      tx.sheets(next, Math.min(i, next.length - 1));
      const names = this.data.names.filter((n) => n.sheet?.toLowerCase() !== sh.name.toLowerCase());
      if (names.length !== this.data.names.length) tx.names(names);
      this.rewriteFormulas(tx, (f) => invalidateSheetInFormula(f, sh.name), next);
    });
  }

  renameSheet(i: number, name: string): string | null {
    const clean = name.replace(/[\\/?*[\]:]/g, "").trim().slice(0, 31);
    if (!clean) return "El nom no pot ser buit.";
    if (clean.startsWith("'") || clean.endsWith("'")) return "El nom no pot començar ni acabar amb un apòstrof.";
    const sh = this.data.sheets[i];
    if (this.data.sheets.some((s, k) => k !== i && s.name.toLowerCase() === clean.toLowerCase())) return "Ja hi ha un full amb aquest nom.";
    if (clean === sh.name) return null;
    const old = sh.name;
    this.transact("Canviar el nom del full", (tx) => {
      tx.meta(sh, (m) => { m.name = clean; });
      this.rewriteFormulas(tx, (f) => renameSheetInFormula(f, old, clean), this.data.sheets, false);
      for (const other of this.data.sheets) {
        if (other.meta.charts?.some((ch) => /!/.test(ch.range))) {
          tx.meta(other, (m) => { m.charts = m.charts?.map((ch) => ({ ...ch, range: renameSheetInFormula(ch.range, old, clean) })); });
        }
      }
      tx.names(this.data.names.map((n) => ({ ...n, ref: renameSheetInFormula(n.ref, old, clean), sheet: n.sheet?.toLowerCase() === old.toLowerCase() ? clean : n.sheet })));
      tx.structural = true;
    });
    return null;
  }

  moveSheet(from: number, to: number) {
    if (from === to || to < 0 || to >= this.data.sheets.length) return false;
    return this.transact("Moure full", (tx) => {
      const next = [...this.data.sheets];
      const [sh] = next.splice(from, 1);
      next.splice(to, 0, sh);
      tx.sheets(next, to);
    });
  }

  setActiveSheet(i: number) {
    if (i < 0 || i >= this.data.sheets.length) return;
    this.data.activeSheet = i;
    this.touch();
  }

  // ─── Emplenar ─────────────────────────────────────────────────────────────

  /** Emplena `target` (que conté `src`) a partir del contingut de `src` (ansa d'emplenar) */
  fill(s: number, src: RangeAddr, target: RangeAddr, copy = false) {
    const sh = this.data.sheets[s];
    return this.transact("Emplenar", (tx) => {
      const isDate = (cell: CellModel | undefined) => !!cell && isDateFormat(this.data.styleOf(cell).numFmt);
      const write = (r: number, c: number, cell: CellModel | undefined) => tx.setCell(sh, r, c, cell);
      if (target.r2 > src.r2 || target.r1 < src.r1) {
        const down = target.r2 > src.r2;
        const count = down ? target.r2 - src.r2 : src.r1 - target.r1;
        for (let c = src.c1; c <= src.c2; c++) {
          const lane: { cell: CellModel | undefined; isDate: boolean }[] = [];
          for (let r = src.r1; r <= src.r2; r++) { const cell = sh.get(r, c); lane.push({ cell, isDate: isDate(cell) }); }
          if (!down) lane.reverse();
          const gen = fillSeries(lane, count, { dr: down ? 1 : -1, dc: 0 }, copy);
          gen.forEach((cell, k) => write(down ? src.r2 + 1 + k : src.r1 - 1 - k, c, cell));
        }
      } else if (target.c2 > src.c2 || target.c1 < src.c1) {
        const right = target.c2 > src.c2;
        const count = right ? target.c2 - src.c2 : src.c1 - target.c1;
        for (let r = src.r1; r <= src.r2; r++) {
          const lane: { cell: CellModel | undefined; isDate: boolean }[] = [];
          for (let c = src.c1; c <= src.c2; c++) { const cell = sh.get(r, c); lane.push({ cell, isDate: isDate(cell) }); }
          if (!right) lane.reverse();
          const gen = fillSeries(lane, count, { dr: 0, dc: right ? 1 : -1 }, copy);
          gen.forEach((cell, k) => write(r, right ? src.c2 + 1 + k : src.c1 - 1 - k, cell));
        }
      } else if (target.r2 < src.r2 || target.c2 < src.c2) {
        // Arrossegar cap a dins: esborrar
        const list: [number, number][] = [];
        sh.each(target.r2 < src.r2 ? target.r2 + 1 : src.r1, target.c2 < src.c2 ? target.c2 + 1 : src.c1, src.r2, src.c2, (r, c) => list.push([r, c]));
        for (const [r, c] of list) {
          const cell = sh.get(r, c)!;
          tx.setCell(sh, r, c, cell.s !== undefined ? { v: null, s: cell.s } : undefined);
        }
      }
    });
  }

  /** Emplena una sèrie explícita de valors al llarg d'un rang (diàleg Sèrie) */
  writeSeries(s: number, cells: { r: number; c: number; v: number }[]) {
    const sh = this.data.sheets[s];
    return this.transact("Sèrie", (tx) => {
      for (const { r, c, v } of cells) { const cur = sh.get(r, c); tx.setCell(sh, r, c, { ...(cur ?? {}), v, f: undefined } as CellModel); }
    });
  }

  // ─── Porta-retalls ────────────────────────────────────────────────────────

  copyData(s: number, range: RangeAddr, cut: boolean, text: string): ClipboardData {
    const sh = this.data.sheets[s];
    const cells: (CellModel | undefined)[][] = [];
    const styles: (CellStyle | undefined)[][] = [];
    for (let r = range.r1; r <= range.r2; r++) {
      const row: (CellModel | undefined)[] = [], srow: (CellStyle | undefined)[] = [];
      for (let c = range.c1; c <= range.c2; c++) {
        const cell = sh.get(r, c);
        row.push(cell ? { ...cell } : undefined);
        srow.push(cell?.s !== undefined ? { ...this.data.styles[cell.s] } : undefined);
      }
      cells.push(row); styles.push(srow);
    }
    const merges = this.merges(s).filter((m) => m.r1 >= range.r1 && m.r2 <= range.r2 && m.c1 >= range.c1 && m.c2 <= range.c2);
    return { sheet: sh, range, cells, styles, merges, cut, text };
  }

  /** Enganxa dades del porta-retalls intern a partir de `at` (repetint si el destí és múltiple). */
  pasteInternal(s: number, clip: ClipboardData, target: RangeAddr, mode: PasteMode = "all"): RangeAddr {
    const sh = this.data.sheets[s];
    const transpose = mode === "transpose";
    let h = clip.cells.length, w = clip.cells[0]?.length ?? 0;
    if (transpose) [h, w] = [w, h];
    const tw = target.c2 - target.c1 + 1, th = target.r2 - target.r1 + 1;
    const repR = th % h === 0 && th > h ? th / h : 1;
    const repC = tw % w === 0 && tw > w ? tw / w : 1;
    const out: RangeAddr = { r1: target.r1, c1: target.c1, r2: target.r1 + h * repR - 1, c2: target.c1 + w * repC - 1 };
    if (mode === "columnWidths") {
      this.transact("Enganxar amplades", (tx) => tx.meta(sh, (m) => {
        const cw = { ...(m.colWidths ?? {}) };
        const srcW = clip.sheet.meta.colWidths ?? {};
        for (let j = 0; j < w * repC; j++) { const v = srcW[clip.range.c1 + (j % w)]; if (v !== undefined) cw[target.c1 + j] = v; else delete cw[target.c1 + j]; }
        m.colWidths = cw;
      }));
      return out;
    }
    const srcSheetIdx = this.data.sheets.indexOf(clip.sheet);
    this.transact(clip.cut ? "Retallar i enganxar" : "Enganxar", (tx) => {
      const snapshot = clip.cells;
      if (clip.cut && srcSheetIdx >= 0) {
        // Retallar: esborrar l'origen i reubicar les referències que hi apuntaven
        for (let i = 0; i < clip.cells.length; i++) for (let j = 0; j < (clip.cells[0]?.length ?? 0); j++) {
          tx.setCell(clip.sheet, clip.range.r1 + i, clip.range.c1 + j, undefined);
        }
        const dr = target.r1 - clip.range.r1, dc = target.c1 - clip.range.c1;
        for (const other of this.data.sheets) {
          const changes: [number, number, CellModel][] = [];
          for (const [r, row] of other.rows) for (const [c, cell] of row) {
            if (cell.f === undefined) continue;
            const f = relocateRefsInFormula(cell.f, other.name, clip.sheet.name, clip.range, dr, dc, sh.name);
            if (f !== cell.f) changes.push([r, c, { ...cell, f }]);
          }
          for (const [r, c, cell] of changes) tx.setCell(other, r, c, cell);
        }
        tx.meta(clip.sheet, (m) => {
          m.merges = (m.merges ?? []).filter((x) => { const mr = parseRange(x); return !mr || !clip.merges.some((cm) => cm.r1 === mr.r1 && cm.c1 === mr.c1 && cm.r2 === mr.r2 && cm.c2 === mr.c2); });
        });
      }
      for (let rr = 0; rr < repR; rr++) for (let cc = 0; cc < repC; cc++) {
        for (let i = 0; i < h; i++) for (let j = 0; j < w; j++) {
          const si = transpose ? j : i, sj = transpose ? i : j;
          const src = snapshot[si][sj];
          const srcStyle = clip.styles[si][sj];
          const r = target.r1 + rr * h + i, c = target.c1 + cc * w + j;
          if (r >= MAX_ROWS || c >= MAX_COLS) continue;
          const dest = sh.get(r, c);
          const dr = r - (clip.range.r1 + si), dc = c - (clip.range.c1 + sj);
          const styleId = srcStyle ? this.data.styleId(srcStyle) : undefined;
          let next: CellModel | undefined;
          const shifted = (cell: CellModel): CellModel => {
            if (cell.f === undefined) return { ...cell };
            if (!clip.cut) return { ...cell, f: shiftFormula(cell.f, dr, dc) };
            // Moure: les referències internes al bloc el segueixen
            return { ...cell, f: relocateMovedFormula(cell.f, clip.sheet.name, clip.range, target.r1 - clip.range.r1, target.c1 - clip.range.c1, sh.name) };
          };
          switch (mode) {
            case "values": case "valuesFormats": {
              const v = src ? (src.f !== undefined ? scalarToCell(this.engine.getValue(srcSheetIdx >= 0 ? srcSheetIdx : s, clip.range.r1 + si, clip.range.c1 + sj)) : { v: src.v, t: src.t }) : { v: null };
              next = { ...(dest ?? {}), v: v.v } as CellModel;
              delete next.f;
              if (v.t === "e") next.t = "e"; else delete next.t;
              if (mode === "valuesFormats") { if (styleId === undefined) delete next.s; else next.s = styleId; }
              break;
            }
            case "formats":
              next = dest ? { ...dest } : { v: null };
              if (styleId === undefined) delete next.s; else next.s = styleId;
              break;
            case "formulas":
              next = src ? { ...shifted(src), s: dest?.s } : (dest?.s !== undefined ? { v: null, s: dest.s } : undefined);
              if (next && next.s === undefined) delete next.s;
              break;
            case "noBorders": {
              next = src ? shifted(src) : undefined;
              if (next && srcStyle) {
                const st = { ...srcStyle };
                delete st.borderTop; delete st.borderBottom; delete st.borderLeft; delete st.borderRight;
                const id = this.data.styleId(st);
                if (id === undefined) delete next.s; else next.s = id;
              }
              break;
            }
            default:
              next = src ? shifted(src) : undefined;
              if (next) { if (styleId === undefined) delete next.s; else next.s = styleId; }
          }
          if (next && next.v === null && next.f === undefined && next.s === undefined && !next.note && !next.link) next = undefined;
          tx.setCell(sh, r, c, next);
        }
      }
      if (mode === "all" || mode === "transpose" || mode === "formats") {
        if (clip.merges.length && !transpose) {
          tx.meta(sh, (m) => {
            const list = (m.merges ?? []).filter((x) => { const mr = parseRange(x); return !mr || mr.r2 < out.r1 || mr.r1 > out.r2 || mr.c2 < out.c1 || mr.c1 > out.c2; });
            for (let rr = 0; rr < repR; rr++) for (let cc = 0; cc < repC; cc++) for (const mg of clip.merges) {
              const dr = target.r1 + rr * h - clip.range.r1, dc = target.c1 + cc * w - clip.range.c1;
              list.push(rangeToA1({ r1: mg.r1 + dr, c1: mg.c1 + dc, r2: mg.r2 + dr, c2: mg.c2 + dc }));
            }
            m.merges = list;
          });
        }
      }
    });
    return out;
  }

  /** Enganxa una matriu de textos (TSV del sistema) amb estils opcionals (HTML). */
  pasteText(s: number, at: { r: number; c: number }, rows: string[][], styles?: (CellStyle | undefined)[][], merges?: MergeRange[], mode: "all" | "values" = "all"): RangeAddr {
    const sh = this.data.sheets[s];
    const h = rows.length, w = Math.max(0, ...rows.map((r) => r.length));
    this.transact("Enganxar", (tx) => {
      for (let i = 0; i < h; i++) for (let j = 0; j < w; j++) {
        const r = at.r + i, c = at.c + j;
        if (r >= MAX_ROWS || c >= MAX_COLS) continue;
        const text = rows[i][j] ?? "";
        const dest = sh.get(r, c);
        const st = mode === "all" && styles?.[i]?.[j] ? styles[i][j]! : this.data.styleOf(dest);
        let cell: CellModel | undefined;
        if (text.startsWith("=") && text.length > 1) cell = { v: null, f: SheetStore.normalizeFormula(text.slice(1)) };
        else {
          const p = parseInput(text, st.numFmt);
          cell = p.v === null ? undefined : { v: p.v };
          if (cell && p.numFmt && (!st.numFmt || st.numFmt === "General")) {
            const id = this.data.styleId({ ...st, numFmt: p.numFmt });
            if (id !== undefined) cell.s = id;
          }
        }
        const id = this.data.styleId(st);
        if (cell && cell.s === undefined && id !== undefined) cell.s = id;
        if (!cell && id !== undefined && mode === "all" && styles) cell = { v: null, s: id };
        if (!cell && dest?.s !== undefined && !(mode === "all" && styles)) cell = { v: null, s: dest.s };
        tx.setCell(sh, r, c, cell);
      }
      if (merges?.length && mode === "all") {
        tx.meta(sh, (m) => {
          const list = [...(m.merges ?? [])];
          for (const mg of merges) list.push(rangeToA1({ r1: mg.r1 + at.r, c1: mg.c1 + at.c, r2: mg.r2 + at.r, c2: mg.c2 + at.c }));
          m.merges = list;
        });
      }
    });
    return { r1: at.r, c1: at.c, r2: at.r + Math.max(1, h) - 1, c2: at.c + Math.max(1, w) - 1 };
  }

  // ─── Dades ────────────────────────────────────────────────────────────────

  /** Ordena les files d'un rang segons les claus (columnes absolutes). */
  sort(s: number, range: RangeAddr, keys: SortKey[], hasHeader: boolean, opts: { caseSensitive?: boolean; byColumns?: boolean } = {}) {
    const sh = this.data.sheets[s];
    const rg = this.clampRange(s, range);
    const r1 = hasHeader ? rg.r1 + 1 : rg.r1;
    if (r1 > rg.r2 || !keys.length) return false;
    const rows: { r: number; cells: (CellModel | undefined)[] }[] = [];
    // Amb files amagades (filtre), només s'ordenen les visibles, com Excel
    const hidden = new Set(sh.meta.hiddenRows ?? []);
    for (let r = r1; r <= rg.r2; r++) {
      if (hidden.has(r)) continue;
      const cells: (CellModel | undefined)[] = [];
      for (let c = rg.c1; c <= rg.c2; c++) cells.push(sh.get(r, c));
      rows.push({ r, cells });
    }
    const valueOf = (row: { r: number }, col: number): Scalar => this.engine.getValue(s, row.r, col);
    const rank = (v: Scalar) => (v === null || v === "" ? 4 : v instanceof FErr ? 3 : typeof v === "boolean" ? 2 : typeof v === "string" ? 1 : 0);
    const sorted = [...rows].sort((a, b) => {
      for (const k of keys) {
        const va = valueOf(a, k.col), vb = valueOf(b, k.col);
        const ra = rank(va), rb = rank(vb);
        if (ra === 4 || rb === 4) { if (ra !== rb) return ra === 4 ? 1 : -1; continue; }
        let d: number;
        if (ra !== rb) d = ra - rb;
        else if (va instanceof FErr || vb instanceof FErr) d = 0;
        else if (opts.caseSensitive && typeof va === "string" && typeof vb === "string") d = va < vb ? -1 : va > vb ? 1 : 0;
        else d = compare(va, vb);
        if (d !== 0) return k.asc ? d : -d;
      }
      return a.r - b.r;
    });
    if (sorted.every((x, i) => x.r === rows[i].r)) return false;
    return this.transact("Ordenar", (tx) => {
      sorted.forEach((src, i) => {
        const r = rows[i].r;
        src.cells.forEach((cell, j) => {
          const c = rg.c1 + j;
          const next = cell && cell.f !== undefined && src.r !== r ? { ...cell, f: shiftFormula(cell.f, r - src.r, 0) } : cell;
          tx.setCell(sh, r, c, next);
        });
      });
      // Les alçades de fila es mouen amb les files
      if (sh.meta.rowHeights && Object.keys(sh.meta.rowHeights).length) {
        tx.meta(sh, (m) => {
          const old = { ...(m.rowHeights ?? {}) };
          const next = { ...old };
          sorted.forEach((src, i) => { const r = rows[i].r; if (old[src.r] !== undefined) next[r] = old[src.r]; else delete next[r]; });
          m.rowHeights = next;
        });
      }
    });
  }

  /** Detecta la regió de dades contigua al voltant d'una cel·la (Ctrl+A, ordenar, filtre) */
  currentRegion(s: number, r: number, c: number): RangeAddr {
    const sh = this.data.sheets[s];
    const filled = (rr: number, cc: number) => { const x = sh.get(rr, cc); return !!x && (x.v !== null || x.f !== undefined); };
    let rg: RangeAddr = { r1: r, c1: c, r2: r, c2: c };
    if (!filled(r, c)) {
      // Buscar un veí ple
      const near = [[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]].find(([a, b]) => a >= 0 && b >= 0 && filled(a, b));
      if (!near) return rg;
      rg = { r1: near[0], c1: near[1], r2: near[0], c2: near[1] };
    }
    let grew = true;
    while (grew) {
      grew = false;
      const rowHas = (rr: number, c1: number, c2: number) => { if (rr < 0) return false; for (let cc = Math.max(0, c1); cc <= c2; cc++) if (filled(rr, cc)) return true; return false; };
      const colHas = (cc: number, r1: number, r2: number) => { if (cc < 0) return false; for (let rr = Math.max(0, r1); rr <= r2; rr++) if (filled(rr, cc)) return true; return false; };
      if (rowHas(rg.r1 - 1, rg.c1 - 1, rg.c2 + 1)) { rg.r1--; grew = true; }
      if (rowHas(rg.r2 + 1, rg.c1 - 1, rg.c2 + 1)) { rg.r2++; grew = true; }
      if (colHas(rg.c1 - 1, rg.r1 - 1, rg.r2 + 1)) { rg.c1--; grew = true; }
      if (colHas(rg.c2 + 1, rg.r1 - 1, rg.r2 + 1)) { rg.c2++; grew = true; }
      if (rg.r2 - rg.r1 > 2_000_000) break;
    }
    return rg;
  }

  /** Treu files duplicades (segons les columnes indicades). Retorna quantes s'han eliminat. */
  removeDuplicates(s: number, range: RangeAddr, cols: number[], hasHeader: boolean): { removed: number; kept: number } {
    const sh = this.data.sheets[s];
    const rg = this.clampRange(s, range);
    const r1 = hasHeader ? rg.r1 + 1 : rg.r1;
    const seen = new Set<string>();
    const keep: number[] = [];
    for (let r = r1; r <= Math.min(rg.r2, sh.usedRows - 1); r++) {
      const key = JSON.stringify(cols.map((c) => { const v = this.engine.getValue(s, r, c); return v instanceof FErr ? v.code : typeof v === "string" ? v.toLowerCase() : v; }));
      if (seen.has(key)) continue;
      seen.add(key);
      keep.push(r);
    }
    const total = Math.min(rg.r2, sh.usedRows - 1) - r1 + 1;
    const removed = total - keep.length;
    if (!removed) return { removed: 0, kept: keep.length };
    this.transact("Treure duplicats", (tx) => {
      const rowsData = keep.map((r) => { const out: (CellModel | undefined)[] = []; for (let c = rg.c1; c <= rg.c2; c++) out.push(sh.get(r, c)); return { r, out }; });
      for (let r = r1; r < r1 + total; r++) for (let c = rg.c1; c <= rg.c2; c++) tx.setCell(sh, r, c, undefined);
      rowsData.forEach(({ r: srcR, out }, i) => out.forEach((cell, j) => {
        const r = r1 + i;
        tx.setCell(sh, r, rg.c1 + j, cell && cell.f !== undefined ? { ...cell, f: shiftFormula(cell.f, r - srcR, 0) } : cell);
      }));
    });
    return { removed, kept: keep.length };
  }

  /** Text en columnes: divideix el text de la primera columna del rang */
  textToColumns(s: number, range: RangeAddr, delimiters: string[], opts: { consecutive?: boolean; quote?: string } = {}) {
    const sh = this.data.sheets[s];
    const rg = this.clampRange(s, range);
    const esc = delimiters.map((d) => d.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
    if (!esc) return false;
    const re = new RegExp(opts.consecutive ? `(?:${esc})+` : esc);
    return this.transact("Text en columnes", (tx) => {
      for (let r = rg.r1; r <= Math.min(rg.r2, sh.usedRows - 1); r++) {
        const cell = sh.get(r, rg.c1);
        if (!cell || typeof cell.v !== "string" || cell.f !== undefined) continue;
        const parts = splitQuoted(cell.v, re, opts.quote ?? '"');
        parts.forEach((p, j) => {
          const c = rg.c1 + j;
          if (c >= MAX_COLS) return;
          const { cell: next, numFmt } = this.cellFromInput(s, r, c, p);
          let out = next;
          if (out && numFmt) out = { ...out, s: this.data.styleId({ ...this.data.styleOf(out), numFmt }) };
          tx.setCell(sh, r, c, out);
        });
      }
    });
  }

  // ─── Filtre automàtic ─────────────────────────────────────────────────────

  setAutoFilter(s: number, range: RangeAddr | null) {
    const sh = this.data.sheets[s];
    return this.transact(range ? "Filtre" : "Treure filtre", (tx) => tx.meta(sh, (m) => {
      if (range) { m.autoFilter = rangeToA1(range); m.filters = {}; }
      else {
        const af = m.autoFilter ? parseRange(m.autoFilter) : null;
        if (af) m.hiddenRows = (m.hiddenRows ?? []).filter((r) => r <= af.r1 || r > af.r2);
        delete m.autoFilter; delete m.filters;
      }
    }));
  }

  /** Valors (text) d'una columna del filtre, amb recompte */
  filterValues(s: number, col: number): { text: string; count: number; blank: boolean }[] {
    const sh = this.data.sheets[s];
    const af = sh.meta.autoFilter ? parseRange(sh.meta.autoFilter) : null;
    if (!af) return [];
    const map = new Map<string, { text: string; count: number; blank: boolean; sortKey: Scalar }>();
    for (let r = af.r1 + 1; r <= Math.min(af.r2, sh.usedRows - 1); r++) {
      const d = this.display(s, r, col);
      const text = d?.text ?? "";
      const e = map.get(text);
      if (e) e.count++;
      else map.set(text, { text, count: 1, blank: !text, sortKey: d?.value ?? null });
    }
    return [...map.values()].sort((a, b) => (a.blank ? 1 : b.blank ? -1 : compare(a.sortKey instanceof FErr ? a.text : a.sortKey, b.sortKey instanceof FErr ? b.text : b.sortKey))).map(({ text, count, blank }) => ({ text, count, blank }));
  }

  private passesFilter(s: number, r: number, filters: Record<number, ColumnFilter>): boolean {
    for (const [k, f] of Object.entries(filters)) {
      const col = Number(k);
      const d = this.display(s, r, col);
      const text = d?.text ?? "";
      if (f.kind === "values") {
        if (!text) { if (!f.blanks) return false; continue; }
        if (!f.values.includes(text)) return false;
        continue;
      }
      const test = (op: string, val: string) => {
        const v = d?.value ?? null;
        const n = parseInput(val).v;
        const low = text.toLowerCase(), q = val.toLowerCase();
        switch (op) {
          case "contains": return low.includes(q);
          case "notContains": return !low.includes(q);
          case "begins": return low.startsWith(q);
          case "ends": return low.endsWith(q);
          case "eq": return typeof n === "number" && typeof v === "number" ? v === n : low === q;
          case "neq": return typeof n === "number" && typeof v === "number" ? v !== n : low !== q;
        }
        if (typeof v !== "number" || typeof n !== "number") return false;
        return op === "gt" ? v > n : op === "lt" ? v < n : op === "gte" ? v >= n : v <= n;
      };
      const a = test(f.op, f.value);
      const ok = f.op2 && f.value2 !== undefined && f.value2 !== "" ? (f.join === "or" ? a || test(f.op2, f.value2) : a && test(f.op2, f.value2)) : a;
      if (!ok) return false;
    }
    return true;
  }

  /** Aplica (o treu, amb null) el criteri d'una columna i recalcula les files amagades */
  setColumnFilter(s: number, col: number, filter: ColumnFilter | null) {
    const sh = this.data.sheets[s];
    const af = sh.meta.autoFilter ? parseRange(sh.meta.autoFilter) : null;
    if (!af) return false;
    return this.transact("Filtrar", (tx) => tx.meta(sh, (m) => {
      const filters = { ...(m.filters ?? {}) };
      if (filter) filters[col] = filter; else delete filters[col];
      m.filters = filters;
      const hidden = new Set((m.hiddenRows ?? []).filter((r) => r <= af.r1 || r > af.r2));
      const last = Math.min(af.r2, sh.usedRows - 1);
      for (let r = af.r1 + 1; r <= last; r++) if (!this.passesFilter(s, r, filters)) hidden.add(r);
      m.hiddenRows = [...hidden].sort((a, b) => a - b);
    }));
  }

  clearAllFilters(s: number) {
    const sh = this.data.sheets[s];
    const af = sh.meta.autoFilter ? parseRange(sh.meta.autoFilter) : null;
    if (!af) return false;
    return this.transact("Esborrar filtres", (tx) => tx.meta(sh, (m) => {
      m.filters = {};
      m.hiddenRows = (m.hiddenRows ?? []).filter((r) => r <= af.r1 || r > af.r2);
    }));
  }

  // ─── Cercar ───────────────────────────────────────────────────────────────

  find(query: string, opts: { sheets: number[]; matchCase?: boolean; wholeCell?: boolean; inFormulas?: boolean; inNotes?: boolean }): { s: number; r: number; c: number }[] {
    const out: { s: number; r: number; c: number }[] = [];
    if (!query) return out;
    const q = opts.matchCase ? query : query.toLowerCase();
    const re = /[*?]/.test(query) ? new RegExp("^" + query.split("").map((ch) => (ch === "*" ? "[\\s\\S]*" : ch === "?" ? "[\\s\\S]" : ch.replace(/[.+^${}()|[\]\\]/g, "\\$&"))).join("") + "$", opts.matchCase ? "" : "i") : null;
    for (const s of opts.sheets) {
      const sh = this.data.sheets[s];
      if (!sh) continue;
      const hits: { s: number; r: number; c: number }[] = [];
      for (const [r, row] of sh.rows) for (const [c, cell] of row) {
        let text: string;
        if (opts.inNotes) text = cell.note ?? "";
        else if (opts.inFormulas && cell.f !== undefined) text = "=" + cell.f;
        else text = this.display(s, r, c)?.text ?? "";
        if (!text) continue;
        const t = opts.matchCase ? text : text.toLowerCase();
        const ok = re ? (opts.wholeCell ? re.test(text) : re.test(text) || new RegExp(re.source.slice(1, -1), re.flags).test(text)) : opts.wholeCell ? t === q : t.includes(q);
        if (ok) hits.push({ s, r, c });
      }
      hits.sort((a, b) => a.r - b.r || a.c - b.c);
      out.push(...hits);
    }
    return out;
  }

  /** Reemplaça a les cel·les indicades. Retorna el nombre de reemplaçaments. */
  replace(cells: { s: number; r: number; c: number }[], query: string, replacement: string, opts: { matchCase?: boolean; wholeCell?: boolean; inFormulas?: boolean }): number {
    let n = 0;
    const re = new RegExp(query.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, "[\\s\\S]*").replace(/\?/g, "[\\s\\S]"), opts.matchCase ? "g" : "gi");
    this.transact("Reemplaçar", (tx) => {
      for (const { s, r, c } of cells) {
        const sh = this.data.sheets[s];
        const cell = sh.get(r, c);
        if (!cell) continue;
        if (cell.f !== undefined) {
          if (!opts.inFormulas) continue;
          const f = opts.wholeCell ? (re.test("=" + cell.f) ? replacement.replace(/^=/, "") : cell.f) : cell.f.replace(re, replacement);
          re.lastIndex = 0;
          if (f !== cell.f) { tx.setCell(sh, r, c, { ...cell, f: SheetStore.normalizeFormula(f) }); n++; }
          continue;
        }
        const text = this.inputText(s, r, c).replace(/^'/, "");
        const next = opts.wholeCell ? replacement : text.replace(re, replacement);
        re.lastIndex = 0;
        if (next === text) continue;
        const { cell: nc } = this.cellFromInput(s, r, c, next);
        tx.setCell(sh, r, c, nc);
        n++;
      }
    });
    return n;
  }

  /** Estadístiques de la selecció per a la barra d'estat */
  stats(s: number, ranges: RangeAddr[]): { count: number; numCount: number; sum: number; min: number; max: number } {
    const sh = this.data.sheets[s];
    let count = 0, numCount = 0, sum = 0, min = Infinity, max = -Infinity;
    const seen = ranges.length > 1 ? new Set<string>() : null;
    let budget = 2_000_000;
    for (const rg of ranges) {
      sh.each(rg.r1, rg.c1, Math.min(rg.r2, sh.usedRows - 1), Math.min(rg.c2, sh.usedCols - 1), (r, c, cell) => {
        if (--budget < 0) return;
        if (seen) { const k = r + ":" + c; if (seen.has(k)) return; seen.add(k); }
        if (cell.v === null && cell.f === undefined) return;
        const v = cell.f !== undefined ? this.engine.getValue(s, r, c) : cell.v;
        if (v === null || v === "") return;
        count++;
        if (typeof v === "number") { numCount++; sum += v; if (v < min) min = v; if (v > max) max = v; }
      });
    }
    return { count, numCount, sum, min, max };
  }
}

function splitQuoted(s: string, re: RegExp, quote: string): string[] {
  if (!quote || !s.includes(quote)) return s.split(re);
  const out: string[] = [];
  let cur = "", inQ = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === quote) { if (inQ && s[i + 1] === quote) { cur += quote; i++; } else inQ = !inQ; continue; }
    if (!inQ) {
      const m = re.exec(s.slice(i));
      if (m && m.index === 0) { out.push(cur); cur = ""; i += m[0].length - 1; continue; }
    }
    cur += ch;
  }
  out.push(cur);
  return out;
}

function splitRef(ref: string): { sheet?: string; range: string } {
  const i = ref.lastIndexOf("!");
  if (i < 0) return { range: ref };
  let sheet = ref.slice(0, i);
  if (sheet.startsWith("'")) sheet = sheet.slice(1, -1).replace(/''/g, "'");
  return { sheet, range: ref.slice(i + 1) };
}

function quote(name: string) { return /^[A-Za-z_][A-Za-z0-9_.]*$/.test(name) ? name : `'${name.replace(/'/g, "''")}'`; }

