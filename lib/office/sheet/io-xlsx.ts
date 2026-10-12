/**
 * Lectura i escriptura de XLSX amb ExcelJS (isomòrfic: el mòdul ExcelJS s'injecta,
 * perquè el servidor l'importi normalment i el client el carregui sota demanda).
 *
 * Conserva valors, fórmules (+ resultats en memòria cau), estils, formats
 * numèrics, combinacions, amplades/alçades, panells immobilitzats, files i
 * columnes amagades, colors de pestanya, filtre automàtic, format condicional,
 * validació de dades, notes, enllaços, noms definits i configuració de pàgina.
 * Els gràfics de l'editor es desen en un full ocult («__clio__») perquè no es
 * perdin entre sessions (Excel/Calc no els mostren).
 */

import type * as ExcelJSNS from "exceljs";
import { jsDateToSerial, serialToJsDate } from "./dates";
import { isDateFormat } from "./numfmt";
import { patchDefinedNames, prepareXlsx } from "./xlsx-guard";
import { fromFileFormula, toFileFormula } from "./formula/refs";
import {
  addr, colName, DEFAULT_COL_WIDTH, DEFAULT_FONT, DEFAULT_FONT_SIZE, DEFAULT_ROW_HEIGHT, isErrorValue, normColor,
  parseAddr, parseRange, rangeToA1, styleKey,
  type BorderLineStyle, type BorderSide, type CellModel, type CellStyle, type CfOperator, type CfStyle, type ChartModel,
  type ColumnFilter, type ConditionalFormat, type ConditionalRule, type DataValidation, type HAlign, type PageSetup,
  type DefinedName, type SheetModel, type VAlign, type WorkbookModel,
} from "./model";

type ExcelJSModule = typeof ExcelJSNS;
type Worksheet = ExcelJSNS.Worksheet;
type Workbook = ExcelJSNS.Workbook;

export const META_SHEET = "__clio__";

export interface ReadOptions {
  mode: "edit" | "preview";
  maxRows?: number;
  maxCols?: number;
  /** Noms definits llegits de workbook.xml (xlsx-guard); si no es donen, els d'ExcelJS */
  definedNames?: DefinedName[];
  /** El fitxer usa el sistema de dates 1904 */
  date1904?: boolean;
  /** ODS: fórmules ja convertides (prepareOds), indexades pels marcadors de content.xml */
  odsFormulas?: string[];
}

export interface ReadResult {
  workbook: WorkbookModel;
  truncated: boolean;
  warnings: string[];
}

// ─── Colors ──────────────────────────────────────────────────────────────────

const DEFAULT_THEME = ["FFFFFF", "000000", "E7E6E6", "44546A", "4472C4", "ED7D31", "A5A5A5", "FFC000", "5B9BD5", "70AD47", "0563C1", "954F72"];

const INDEXED = [
  "000000", "FFFFFF", "FF0000", "00FF00", "0000FF", "FFFF00", "FF00FF", "00FFFF",
  "000000", "FFFFFF", "FF0000", "00FF00", "0000FF", "FFFF00", "FF00FF", "00FFFF",
  "800000", "008000", "000080", "808000", "800080", "008080", "C0C0C0", "808080",
  "9999FF", "993366", "FFFFCC", "CCFFFF", "660066", "FF8080", "0066CC", "CCCCFF",
  "000080", "FF00FF", "FFFF00", "00FFFF", "800080", "800000", "008080", "0000FF",
  "00CCFF", "CCFFFF", "CCFFCC", "FFFF99", "99CCFF", "FF99CC", "CC99FF", "FFCC99",
  "3366FF", "33CCCC", "99CC00", "FFCC00", "FF9900", "FF6600", "666699", "969696",
  "003366", "339966", "003300", "333300", "993300", "993366", "333399", "333333",
];

/** Colors del tema del fitxer (ordre dels índexs d'Excel: lt1, dk1, lt2, dk2, accent1…) */
function readTheme(wb: Workbook): string[] {
  const themes = (wb as unknown as { _themes?: Record<string, string> })._themes;
  const xml = themes?.theme1;
  if (!xml || typeof xml !== "string") return DEFAULT_THEME;
  const get = (tag: string): string | undefined => {
    const m = new RegExp(`<a:${tag}>([\\s\\S]*?)</a:${tag}>`).exec(xml);
    if (!m) return undefined;
    const c = /lastClr="([0-9A-Fa-f]{6})"/.exec(m[1]) ?? /srgbClr val="([0-9A-Fa-f]{6})"/.exec(m[1]);
    return c?.[1]?.toUpperCase();
  };
  const order = ["lt1", "dk1", "lt2", "dk2", "accent1", "accent2", "accent3", "accent4", "accent5", "accent6", "hlink", "folHlink"];
  return order.map((t, i) => get(t) ?? DEFAULT_THEME[i]);
}

function applyTint(hex: string, tint: number): string {
  if (!tint) return hex;
  const n = parseInt(hex, 16);
  let r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0;
  let l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h /= 6;
  }
  l = tint < 0 ? l * (1 + tint) : l * (1 - tint) + tint;
  const hue = (p: number, q: number, t: number) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  if (s === 0) { r = g = b = l; } else {
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    r = hue(p, q, h + 1 / 3); g = hue(p, q, h); b = hue(p, q, h - 1 / 3);
  }
  return [r, g, b].map((x) => Math.round(Math.max(0, Math.min(1, x)) * 255).toString(16).padStart(2, "0")).join("").toUpperCase();
}

type ExColor = Partial<{ argb: string; theme: number; tint: number; indexed: number }> | undefined;

function colorOf(c: ExColor, theme: string[]): string | undefined {
  if (!c) return undefined;
  if (c.argb) {
    const a = c.argb.length === 8 ? c.argb.slice(0, 2) : "FF";
    if (a === "00" && c.argb.length === 8 && c.argb.slice(2) === "000000") return undefined;
    return normColor(c.argb);
  }
  if (typeof c.theme === "number") {
    const base = theme[c.theme] ?? DEFAULT_THEME[c.theme] ?? "000000";
    return "#" + applyTint(base, c.tint ?? 0);
  }
  if (typeof c.indexed === "number") {
    if (c.indexed === 64 || c.indexed === 65) return undefined; // color del sistema
    const h = INDEXED[c.indexed];
    return h ? "#" + h : undefined;
  }
  return undefined;
}

function argb(hex: string | undefined): { argb: string } | undefined {
  const h = normColor(hex);
  return h ? { argb: "FF" + h.slice(1) } : undefined;
}

// ─── Unitats ─────────────────────────────────────────────────────────────────

export const charsToPx = (w: number) => Math.max(0, Math.round(w * 7 + 5));
export const pxToChars = (px: number) => Math.max(0, Math.round(((px - 5) / 7) * 100) / 100);
export const ptToPx = (pt: number) => Math.max(0, Math.round((pt * 4) / 3));
export const pxToPt = (px: number) => Math.round(px * 0.75 * 100) / 100;

const PAPER: Record<number, string> = { 1: "Letter", 5: "Legal", 8: "A3", 9: "A4", 11: "A5" };
const PAPER_ID: Record<string, number> = { Letter: 1, Legal: 5, A3: 8, A4: 9, A5: 11 };

/** Formats integrats amb configuració regional dels EUA → equivalents catalans */
const BUILTIN_LOCALE: Record<string, string> = {
  "mm-dd-yy": "dd/mm/yyyy",
  "m/d/yy": "dd/mm/yyyy",
  "m/d/yy h:mm": "dd/mm/yyyy hh:mm",
  "d-mmm-yy": "d-mmm-yy",
};

// ─── Estils ──────────────────────────────────────────────────────────────────

function readBorder(b: Partial<ExcelJSNS.Border> | undefined, theme: string[]): BorderSide | undefined {
  if (!b || !b.style) return undefined;
  return { style: b.style as BorderLineStyle, color: colorOf(b.color as ExColor, theme) };
}

function readStyle(st: Partial<ExcelJSNS.Style>, theme: string[]): CellStyle {
  const s: CellStyle = {};
  const f = st.font;
  if (f) {
    if (f.name && f.name !== DEFAULT_FONT) s.font = f.name;
    if (f.size && f.size !== DEFAULT_FONT_SIZE) s.size = f.size;
    if (f.bold) s.bold = true;
    if (f.italic) s.italic = true;
    if (f.underline) s.underline = f.underline === "double" || f.underline === "doubleAccounting" ? "double" : true;
    if (f.strike) s.strike = true;
    const col = colorOf(f.color as ExColor, theme);
    if (col && col !== "#000000") s.color = col;
  }
  const fill = st.fill as ExcelJSNS.Fill | undefined;
  if (fill) {
    if (fill.type === "pattern" && fill.pattern && fill.pattern !== "none") {
      const c = colorOf((fill.fgColor ?? fill.bgColor) as ExColor, theme);
      if (c) s.fill = c;
    } else if (fill.type === "gradient" && fill.stops?.length) {
      const c = colorOf(fill.stops[0].color as ExColor, theme);
      if (c) s.fill = c;
    }
  }
  const b = st.border;
  if (b) {
    const t = readBorder(b.top, theme), r = readBorder(b.right, theme), bo = readBorder(b.bottom, theme), l = readBorder(b.left, theme);
    if (t) s.borderTop = t;
    if (r) s.borderRight = r;
    if (bo) s.borderBottom = bo;
    if (l) s.borderLeft = l;
  }
  const a = st.alignment;
  if (a) {
    if (a.horizontal && a.horizontal !== "general" as string) s.h = a.horizontal as HAlign;
    if (a.vertical) s.v = a.vertical as VAlign;
    if (a.wrapText) s.wrap = true;
    if (a.indent) s.indent = a.indent;
    if (a.textRotation !== undefined && a.textRotation !== 0) s.rotation = a.textRotation === "vertical" ? 255 : Number(a.textRotation);
    if (a.shrinkToFit) s.shrink = true;
  }
  if (st.numFmt && st.numFmt !== "General") s.numFmt = BUILTIN_LOCALE[st.numFmt] ?? st.numFmt;
  if (st.protection) {
    if (st.protection.locked === false) s.locked = false;
    if (st.protection.hidden) s.hidden = true;
  }
  return s;
}

function writeBorder(b: BorderSide | undefined): Partial<ExcelJSNS.Border> | undefined {
  if (!b) return undefined;
  return { style: b.style as ExcelJSNS.BorderStyle, color: argb(b.color ?? "#000000") };
}

export function toExcelStyle(s: CellStyle | undefined): Partial<ExcelJSNS.Style> {
  const out: Partial<ExcelJSNS.Style> = {};
  s = s ?? {};
  const font: Partial<ExcelJSNS.Font> = { name: s.font ?? DEFAULT_FONT, size: s.size ?? DEFAULT_FONT_SIZE };
  if (s.bold) font.bold = true;
  if (s.italic) font.italic = true;
  if (s.underline) font.underline = s.underline === "double" ? "double" : true;
  if (s.strike) font.strike = true;
  if (s.color) font.color = argb(s.color);
  out.font = font;
  if (s.fill) out.fill = { type: "pattern", pattern: "solid", fgColor: argb(s.fill), bgColor: { indexed: 64 } as never };
  const border: Partial<ExcelJSNS.Borders> = {};
  if (s.borderTop) border.top = writeBorder(s.borderTop);
  if (s.borderRight) border.right = writeBorder(s.borderRight);
  if (s.borderBottom) border.bottom = writeBorder(s.borderBottom);
  if (s.borderLeft) border.left = writeBorder(s.borderLeft);
  if (Object.keys(border).length) out.border = border;
  const al: Partial<ExcelJSNS.Alignment> = {};
  if (s.h && s.h !== "general") al.horizontal = s.h as ExcelJSNS.Alignment["horizontal"];
  if (s.v) al.vertical = s.v as ExcelJSNS.Alignment["vertical"];
  if (s.wrap) al.wrapText = true;
  if (s.indent) al.indent = s.indent;
  if (s.rotation) al.textRotation = s.rotation === 255 ? "vertical" : s.rotation;
  if (s.shrink) al.shrinkToFit = true;
  if (Object.keys(al).length) out.alignment = al;
  if (s.numFmt && s.numFmt !== "General") out.numFmt = s.numFmt;
  if (s.locked === false || s.hidden) out.protection = { locked: s.locked !== false, hidden: !!s.hidden };
  return out;
}

// ─── Format condicional ──────────────────────────────────────────────────────

function readDxf(st: Partial<ExcelJSNS.Style> | undefined, theme: string[]): CfStyle {
  const out: CfStyle = {};
  if (!st) return out;
  const f = st.font;
  if (f) {
    const c = colorOf(f.color as ExColor, theme);
    if (c) out.color = c;
    if (f.bold) out.bold = true;
    if (f.italic) out.italic = true;
    if (f.underline) out.underline = true;
    if (f.strike) out.strike = true;
  }
  const fill = st.fill as ExcelJSNS.FillPattern | undefined;
  if (fill && fill.type === "pattern") {
    const c = colorOf((fill.bgColor ?? fill.fgColor) as ExColor, theme);
    if (c) out.fill = c;
  }
  return out;
}

function writeDxf(st: CfStyle): Partial<ExcelJSNS.Style> {
  const out: Partial<ExcelJSNS.Style> = {};
  const font: Partial<ExcelJSNS.Font> = {};
  if (st.color) font.color = argb(st.color);
  if (st.bold) font.bold = true;
  if (st.italic) font.italic = true;
  if (st.underline) font.underline = true;
  if (st.strike) font.strike = true;
  if (Object.keys(font).length) out.font = font;
  if (st.fill) out.fill = { type: "pattern", pattern: "solid", bgColor: argb(st.fill), fgColor: argb(st.fill) };
  return out;
}

function topLeftOf(ref: string): string {
  const first = ref.split(/\s+/)[0];
  const rg = parseRange(first);
  return rg ? addr(rg.r1, rg.c1) : "A1";
}

function absRange(ref: string): string {
  const first = ref.split(/\s+/)[0];
  const rg = parseRange(first);
  if (!rg) return first;
  return `$${colName(rg.c1)}$${rg.r1 + 1}:$${colName(rg.c2)}$${rg.r2 + 1}`;
}

function esc(s: string) { return s.replace(/"/g, '""'); }

interface ExRule {
  type: string; operator?: string; formulae?: (string | number)[]; style?: Partial<ExcelJSNS.Style>;
  text?: string; rank?: number; percent?: boolean; bottom?: boolean; aboveAverage?: boolean;
  cfvo?: { type: string; value?: number }[]; color?: ExColor | ExColor[]; priority?: number;
}

function readCfRule(r: ExRule, ref: string, theme: string[]): ConditionalRule | null {
  const style = readDxf(r.style, theme);
  const fs = (r.formulae ?? []).map((x) => fromFileFormula(String(x)));
  switch (r.type) {
    case "cellIs":
      return { type: "cellIs", operator: (r.operator ?? "equal") as CfOperator, values: fs, style };
    case "containsText": {
      const op = r.operator === "notContains" || r.operator === "notContainsText" ? "notContains"
        : r.operator === "beginsWith" ? "beginsWith" : r.operator === "endsWith" ? "endsWith"
        : r.operator === "containsBlanks" ? null : r.operator === "notContainsBlanks" ? null : "contains";
      if (r.operator === "containsBlanks") return { type: "blanks", style };
      if (r.operator === "notContainsBlanks") return { type: "blanks", not: true, style };
      return { type: "containsText", operator: op ?? "contains", text: r.text ?? "", style };
    }
    case "expression": {
      const f = fs[0] ?? "";
      const tl = topLeftOf(ref).replace(/\$/g, "");
      let m: RegExpExecArray | null;
      if ((m = /^COUNTIF\(\$?[A-Z]+\$?\d+:\$?[A-Z]+\$?\d+,\s*\$?([A-Z]+)\$?(\d+)\)\s*(>1|=1)$/i.exec(f)) && `${m[1]}${m[2]}`.toUpperCase() === tl) {
        return { type: "duplicates", unique: m[3] === "=1", style };
      }
      if ((m = /^NOT\(ISERROR\(SEARCH\("((?:[^"]|"")*)",\s*[A-Z]+\d+\)\)\)$/i.exec(f))) return { type: "containsText", operator: "contains", text: m[1].replace(/""/g, '"'), style };
      if ((m = /^ISERROR\(SEARCH\("((?:[^"]|"")*)",\s*[A-Z]+\d+\)\)$/i.exec(f))) return { type: "containsText", operator: "notContains", text: m[1].replace(/""/g, '"'), style };
      if ((m = /^LEFT\([A-Z]+\d+,\s*LEN\("((?:[^"]|"")*)"\)\)="(?:[^"]|"")*"$/i.exec(f))) return { type: "containsText", operator: "beginsWith", text: m[1].replace(/""/g, '"'), style };
      if ((m = /^RIGHT\([A-Z]+\d+,\s*LEN\("((?:[^"]|"")*)"\)\)="(?:[^"]|"")*"$/i.exec(f))) return { type: "containsText", operator: "endsWith", text: m[1].replace(/""/g, '"'), style };
      if (/^LEN\(TRIM\([A-Z]+\d+\)\)=0$/i.test(f)) return { type: "blanks", style };
      if (/^LEN\(TRIM\([A-Z]+\d+\)\)>0$/i.test(f)) return { type: "blanks", not: true, style };
      return { type: "expression", formula: f, style };
    }
    case "duplicateValues": return { type: "duplicates", style };
    case "uniqueValues": return { type: "duplicates", unique: true, style };
    case "top10": return { type: "top10", rank: r.rank ?? 10, percent: !!r.percent, bottom: !!r.bottom, style };
    case "aboveAverage": return { type: "aboveAverage", below: r.aboveAverage === false, style };
    case "colorScale": {
      const cols = (Array.isArray(r.color) ? r.color : []).map((c) => colorOf(c, theme) ?? "#FFFFFF");
      return cols.length >= 2 ? { type: "colorScale", colors: cols.slice(0, 3) } : null;
    }
    case "dataBar": {
      const c = Array.isArray(r.color) ? r.color[0] : r.color;
      return { type: "dataBar", color: colorOf(c, theme) ?? "#638EC6" };
    }
    default: return null;
  }
}

function writeCfRule(rule: ConditionalRule, ref: string, priority: number): ExRule {
  const tl = topLeftOf(ref);
  switch (rule.type) {
    case "cellIs":
      return { type: "cellIs", operator: rule.operator, formulae: rule.values.map((v) => toFileFormula(v)), style: writeDxf(rule.style), priority };
    case "containsText": {
      const t = esc(rule.text);
      const f = rule.operator === "contains" ? `NOT(ISERROR(SEARCH("${t}",${tl})))`
        : rule.operator === "notContains" ? `ISERROR(SEARCH("${t}",${tl}))`
        : rule.operator === "beginsWith" ? `LEFT(${tl},LEN("${t}"))="${t}"`
        : `RIGHT(${tl},LEN("${t}"))="${t}"`;
      return { type: "expression", formulae: [f], style: writeDxf(rule.style), priority };
    }
    case "duplicates":
      return { type: "expression", formulae: [`COUNTIF(${absRange(ref)},${tl})${rule.unique ? "=1" : ">1"}`], style: writeDxf(rule.style), priority };
    case "blanks":
      return { type: "expression", formulae: [`LEN(TRIM(${tl}))${rule.not ? ">0" : "=0"}`], style: writeDxf(rule.style), priority };
    case "expression":
      return { type: "expression", formulae: [toFileFormula(rule.formula)], style: writeDxf(rule.style), priority };
    case "top10":
      return { type: "top10", rank: rule.rank, percent: !!rule.percent, bottom: !!rule.bottom, style: writeDxf(rule.style), priority };
    case "aboveAverage":
      return { type: "aboveAverage", aboveAverage: !rule.below, style: writeDxf(rule.style), priority };
    case "colorScale": {
      const cfvo = rule.colors.length >= 3 ? [{ type: "min" }, { type: "percentile", value: 50 }, { type: "max" }] : [{ type: "min" }, { type: "max" }];
      return { type: "colorScale", cfvo, color: rule.colors.slice(0, cfvo.length).map((c) => argb(c)!), priority };
    }
    case "dataBar":
      return { type: "dataBar", cfvo: [{ type: "min" }, { type: "max" }], color: argb(rule.color), priority };
  }
}

// ─── Validació de dades ──────────────────────────────────────────────────────

type ExValidation = {
  type: string; operator?: string; formulae?: (string | number | Date)[]; allowBlank?: boolean; showErrorMessage?: boolean;
  showInputMessage?: boolean; errorTitle?: string; error?: string; promptTitle?: string; prompt?: string;
};

function compressAddresses(addrs: string[]): string[] {
  // Agrupa adreces per columnes contigües (A1 A2 A3 → A1:A3)
  const byCol = new Map<number, number[]>();
  for (const a of addrs) {
    if (a.includes(":")) { const rg = parseRange(a); if (rg) for (let c = rg.c1; c <= Math.min(rg.c2, rg.c1 + 255); c++) for (let r = rg.r1; r <= Math.min(rg.r2, rg.r1 + 100000); r++) { const l = byCol.get(c) ?? []; l.push(r); byCol.set(c, l); } continue; }
    const p = parseAddr(a);
    if (!p) continue;
    const l = byCol.get(p.c) ?? [];
    l.push(p.r);
    byCol.set(p.c, l);
  }
  const runs: { c1: number; c2: number; r1: number; r2: number }[] = [];
  for (const [c, rows] of [...byCol].sort((a, b) => a[0] - b[0])) {
    rows.sort((a, b) => a - b);
    let start = rows[0], prev = rows[0];
    const push = (s: number, e: number) => {
      const last = runs.find((x) => x.c2 === c - 1 && x.r1 === s && x.r2 === e);
      if (last) last.c2 = c; else runs.push({ c1: c, c2: c, r1: s, r2: e });
    };
    for (let i = 1; i <= rows.length; i++) {
      if (i < rows.length && rows[i] === prev + 1) { prev = rows[i]; continue; }
      if (i < rows.length && rows[i] === prev) continue;
      push(start, prev);
      if (i < rows.length) { start = rows[i]; prev = rows[i]; }
    }
  }
  return runs.map((r) => rangeToA1(r));
}

// ─── Lectura ─────────────────────────────────────────────────────────────────

function cellValue(cell: ExcelJSNS.Cell): { v: CellModel["v"]; f?: string; t?: CellModel["t"]; link?: string } {
  const val = cell.value as unknown;
  const conv = (x: unknown): { v: CellModel["v"]; t?: CellModel["t"] } => {
    if (x === null || x === undefined) return { v: null };
    if (typeof x === "number") return { v: x, t: "n" };
    if (typeof x === "string") return { v: x, t: "s" };
    if (typeof x === "boolean") return { v: x, t: "b" };
    if (x instanceof Date) return { v: jsDateToSerial(x), t: "n" };
    if (typeof x === "object") {
      const o = x as { error?: string; richText?: { text: string }[]; text?: unknown };
      if (o.error) return { v: o.error, t: "e" };
      if (o.richText) return { v: o.richText.map((r) => r.text).join(""), t: "s" };
      if (o.text !== undefined) return conv(o.text);
    }
    return { v: String(x), t: "s" };
  };
  if (val && typeof val === "object" && !(val instanceof Date)) {
    const o = val as { formula?: string; sharedFormula?: string; result?: unknown; hyperlink?: string; text?: unknown };
    if (o.formula !== undefined || o.sharedFormula !== undefined) {
      const f = cell.formula;
      const r = conv(o.result);
      return { ...r, f: f ? fromFileFormula(f) : undefined };
    }
    if (o.hyperlink !== undefined) return { ...conv(o.text ?? o.hyperlink), link: o.hyperlink };
  }
  return conv(val);
}

/** formula1 d'una validació de llista: fórmula ($A$2:$A$3) o literal entre cometes ("a,b") */
function listFormula1(f: string): string {
  const t = f.trim();
  if (t.startsWith("=")) return toFileFormula(t.slice(1));
  if (/^('[^']+'|[^\s,;!'"]+)!\S+$/.test(t) || /^\$?[A-Z]{1,3}\$?\d+(:\$?[A-Z]{1,3}\$?\d+)?$/i.test(t)) return toFileFormula(t);
  return `"${t.replace(/^"|"$/g, "").replace(/"/g, "")}"`;
}

function isDateValue(val: unknown): boolean {
  if (val instanceof Date) return true;
  return !!val && typeof val === "object" && (val as { result?: unknown }).result instanceof Date;
}

interface MetaJson { v: 1; sheets: { name: string; charts?: ChartModel[]; filters?: Record<number, ColumnFilter> }[] }

function readMeta(ws: Worksheet | undefined): MetaJson | null {
  if (!ws) return null;
  let s = "";
  for (let r = 1; r <= ws.rowCount; r++) {
    const v = ws.getCell(r, 1).value;
    if (typeof v === "string") s += v;
  }
  try {
    const j = JSON.parse(s) as MetaJson;
    return j && j.v === 1 && Array.isArray(j.sheets) ? j : null;
  } catch { return null; }
}

/** Llegeix un XLSX amb ExcelJS. `zipEntries`: noms d'entrades del ZIP (per detectar el que no es conservarà). */
export async function readXlsx(ExcelJS: ExcelJSModule, data: ArrayBuffer | Uint8Array, opts: ReadOptions, zipEntries?: string[]): Promise<ReadResult> {
  const preWarnings: string[] = [];
  if (!opts.definedNames) {
    // Crida directa (sense server.ts): es prepara aquí (intervals desmesurats, noms, date1904)
    const JSZip = (await import("jszip")).default;
    const prep = await prepareXlsx(await JSZip.loadAsync(data));
    if (prep.buffer) data = prep.buffer;
    opts = { ...opts, definedNames: prep.definedNames, date1904: prep.date1904 };
    preWarnings.push(...prep.warnings);
  }
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(data as ArrayBuffer);
  const theme = readTheme(wb);
  const preview = opts.mode === "preview";
  const maxRows = opts.maxRows ?? (preview ? 2000 : Infinity);
  const maxCols = opts.maxCols ?? (preview ? 100 : Infinity);
  let truncated = false;
  let richLost = false;
  const warnings: string[] = [...preWarnings];
  const styles: CellStyle[] = [{}];
  const styleIdx = new Map<string, number>([["{}", 0]]);
  const styleCache = new Map<string, number | undefined>();
  const internStyle = (st: Partial<ExcelJSNS.Style>): number | undefined => {
    const raw = JSON.stringify(st);
    if (styleCache.has(raw)) return styleCache.get(raw);
    const s = readStyle(st, theme);
    const k = styleKey(s);
    let id: number | undefined;
    if (k !== "{}") {
      id = styleIdx.get(k);
      if (id === undefined) { id = styles.length; styles.push(JSON.parse(k)); styleIdx.set(k, id); }
    }
    styleCache.set(raw, id);
    return id;
  };

  const meta = readMeta(wb.worksheets.find((w) => w.name === META_SHEET));
  const sheets: SheetModel[] = [];
  let activeSheet = 0;
  const views = (wb as unknown as { views?: { activeTab?: number }[] }).views;
  const activeTab = views?.[0]?.activeTab ?? 0;

  for (const ws of wb.worksheets) {
    if (ws.name === META_SHEET) continue;
    const cells: Record<string, CellModel> = {};
    let usedR = 0, usedC = 0;
    const merges: string[] = [];
    const mergeSlaves = new Set<string>();
    const mergesModel = (ws as unknown as { model: { merges?: string[] } }).model.merges ?? [];
    for (const m of mergesModel) {
      const rg = parseRange(m);
      if (!rg) continue;
      if (rg.r1 >= maxRows || rg.c1 >= maxCols) { truncated = true; continue; }
      merges.push(rangeToA1(rg));
      // Només calen les cel·les esclaves que existeixen (les altres no es llegeixen)
      const r2 = Math.min(rg.r2, maxRows - 1, Math.max(rg.r1, ws.rowCount - 1));
      const c2 = Math.min(rg.c2, maxCols - 1, Math.max(rg.c1, ws.columnCount - 1));
      if ((r2 - rg.r1 + 1) * (c2 - rg.c1 + 1) > 2_000_000) continue;
      for (let r = rg.r1; r <= r2; r++) for (let c = rg.c1; c <= c2; c++) if (r !== rg.r1 || c !== rg.c1) mergeSlaves.add(addr(r, c));
    }
    const rowHeights: Record<number, number> = {};
    const hiddenRows: number[] = [];
    const defaultRowPt = ws.properties.defaultRowHeight ?? 15;
    ws.eachRow({ includeEmpty: true }, (row, rn) => {
      const r = rn - 1;
      if (r >= maxRows) { truncated = true; return; }
      if (row.height && Math.abs(row.height - defaultRowPt) > 0.01) rowHeights[r] = ptToPx(row.height);
      if (row.hidden) hiddenRows.push(r);
      row.eachCell({ includeEmpty: true }, (cell, cn) => {
        const c = cn - 1;
        if (c >= maxCols) { truncated = true; return; }
        const a = addr(r, c);
        const isSlave = mergeSlaves.has(a);
        const cv = isSlave ? { v: null, f: undefined, t: undefined, link: undefined } : cellValue(cell);
        const { f, t, link } = cv;
        let { v } = cv;
        // Sistema 1904: ExcelJS ja converteix les dates que reconeix; la resta de valors
        // amb format de data (resultats de fórmula, formats propis) es passen al sistema 1900
        if (opts.date1904 && typeof v === "number" && !isDateValue(cell.value) && isDateFormat(cell.numFmt)) v += 1462;
        const s = cell.style && Object.keys(cell.style).length ? internStyle(cell.style) : undefined;
        let note: string | undefined;
        const n = cell.note as unknown;
        if (typeof n === "string") note = n;
        else if (n && typeof n === "object" && Array.isArray((n as { texts?: { text: string }[] }).texts)) note = (n as { texts: { text: string }[] }).texts.map((x) => x.text).join("");
        if (v === null && f === undefined && s === undefined && !note) return;
        const cm: CellModel = { v };
        if (f !== undefined) cm.f = f;
        if (t && (f !== undefined || t === "e" || (t === "s" && isErrorValue(v)))) cm.t = t;
        if (s !== undefined) cm.s = s;
        if (note) cm.note = note;
        if (link) cm.link = link;
        const fv = cell.value as { shareType?: string; ref?: string; richText?: { font?: unknown }[] } | null;
        if (f !== undefined && fv && typeof fv === "object" && fv.shareType === "array" && fv.ref) cm.a = fv.ref;
        if (fv && typeof fv === "object" && Array.isArray(fv.richText) && fv.richText.length > 1 && fv.richText.some((x) => x.font)) richLost = true;
        cells[a] = cm;
        if (r + 1 > usedR) usedR = r + 1;
        if (c + 1 > usedC) usedC = c + 1;
      });
    });
    const colWidths: Record<number, number> = {};
    const hiddenCols: number[] = [];
    const defaultColChars = ws.properties.defaultColWidth;
    const defaultColWidth = defaultColChars ? charsToPx(defaultColChars) : DEFAULT_COL_WIDTH;
    const cols = (ws as unknown as { _columns?: ExcelJSNS.Column[] })._columns ?? [];
    cols.forEach((col, i) => {
      if (!col || i >= maxCols) return;
      if (col.width !== undefined && col.width !== null) {
        const px = charsToPx(col.width);
        if (px !== defaultColWidth) colWidths[i] = px;
      }
      if (col.hidden) hiddenCols.push(i);
    });
    const view = ws.views?.[0] as Partial<ExcelJSNS.WorksheetViewFrozen & ExcelJSNS.WorksheetViewCommon> | undefined;
    const freeze = view && view.state === "frozen" ? { rows: Number(view.ySplit ?? 0), cols: Number(view.xSplit ?? 0) } : undefined;
    const tab = colorOf(ws.properties.tabColor as ExColor, theme);
    const af = ws.autoFilter as unknown;
    let autoFilter: string | undefined;
    if (typeof af === "string") autoFilter = af;
    else if (af && typeof af === "object") {
      const o = af as { from: string | { row: number; column: number }; to: string | { row: number; column: number } };
      const p = (x: string | { row: number; column: number }) => (typeof x === "string" ? x : addr(x.row - 1, x.column - 1));
      autoFilter = `${p(o.from)}:${p(o.to)}`;
    }
    const conditionalFormats: ConditionalFormat[] = [];
    const cfs = (ws as unknown as { conditionalFormattings?: { ref: string; rules: ExRule[] }[] }).conditionalFormattings ?? [];
    let cfLost = false;
    for (const cf of cfs) {
      const rules = cf.rules.map((r) => readCfRule(r, cf.ref, theme)).filter((r): r is ConditionalRule => !!r);
      if (rules.length < cf.rules.length) cfLost = true;
      if (rules.length) conditionalFormats.push({ ref: cf.ref, rules });
    }
    if (cfLost) warnings.push(`Algunes regles de format condicional del full «${ws.name}» (conjunts d'icones, períodes de temps…) no s'admeten i no es conservaran.`);
    const dataValidations: DataValidation[] = [];
    const dvModel = (ws as unknown as { dataValidations?: { model?: Record<string, ExValidation> } }).dataValidations?.model ?? {};
    const groups = new Map<string, { dv: ExValidation; addrs: string[] }>();
    for (const [a, dv] of Object.entries(dvModel)) {
      if (!dv || !dv.type || dv.type === "any") continue;
      const k = JSON.stringify(dv);
      const g = groups.get(k) ?? { dv, addrs: [] };
      g.addrs.push(...a.split(/\s+/));
      groups.set(k, g);
    }
    for (const { dv, addrs } of groups.values()) {
      for (const ref of compressAddresses(addrs)) {
        dataValidations.push({
          ref,
          type: dv.type as DataValidation["type"],
          operator: dv.operator as CfOperator | undefined,
          formulae: (dv.formulae ?? []).map((x) => {
            if (x instanceof Date) return String(jsDateToSerial(x));
            const t = String(x);
            // Llista: entre cometes és literal; qualsevol altra cosa és una fórmula ($A$2:$A$3, un nom…)
            if (dv.type === "list") return t.startsWith('"') ? t : "=" + fromFileFormula(t);
            return fromFileFormula(t);
          }),
          allowBlank: dv.allowBlank,
          showDropdown: dv.type === "list",
          errorTitle: dv.errorTitle, error: dv.error, prompt: dv.prompt, promptTitle: dv.promptTitle,
        });
      }
    }
    const ps = ws.pageSetup as Partial<ExcelJSNS.PageSetup> | undefined;
    const pageSetup: PageSetup | undefined = ps ? {
      orientation: ps.orientation === "landscape" ? "landscape" : "portrait",
      paperSize: PAPER[Number(ps.paperSize)] ?? (ps.paperSize ? undefined : undefined),
      margins: ps.margins ? { top: ps.margins.top, right: ps.margins.right, bottom: ps.margins.bottom, left: ps.margins.left, header: ps.margins.header, footer: ps.margins.footer } : undefined,
      printArea: ps.printArea || undefined,
      printGridlines: !!ps.showGridLines,
      fitToWidth: !!ps.fitToPage,
      scale: ps.scale && ps.scale !== 100 ? ps.scale : undefined,
      horizontalCentered: !!ps.horizontalCentered,
    } : undefined;
    const m = meta?.sheets.find((x) => x.name === ws.name);
    const sheet: SheetModel = {
      id: String(ws.id),
      name: ws.name,
      cells,
      rowCount: Math.max(preview ? usedR : 1000, usedR + (preview ? 0 : 100), freeze?.rows ?? 0),
      colCount: Math.max(preview ? usedC : 26, usedC + (preview ? 0 : 5), freeze?.cols ?? 0),
      showGridlines: view?.showGridLines !== false,
    };
    if (preview) { sheet.rowCount = Math.max(sheet.rowCount, Math.min(maxRows, 30)); sheet.colCount = Math.max(sheet.colCount, Math.min(maxCols, 8)); }
    if (defaultColWidth !== DEFAULT_COL_WIDTH) sheet.defaultColWidth = defaultColWidth;
    if (Math.abs(defaultRowPt - 15) > 0.01) sheet.defaultRowHeight = ptToPx(defaultRowPt);
    if (Object.keys(colWidths).length) sheet.colWidths = colWidths;
    if (Object.keys(rowHeights).length) sheet.rowHeights = rowHeights;
    if (hiddenRows.length) sheet.hiddenRows = hiddenRows;
    if (hiddenCols.length) sheet.hiddenCols = hiddenCols;
    if (merges.length) sheet.merges = merges;
    if (freeze && (freeze.rows || freeze.cols)) sheet.freeze = freeze;
    if (tab) sheet.tabColor = tab;
    if (ws.state && ws.state !== "visible") sheet.hidden = true;
    if (ws.state === "veryHidden") sheet.veryHidden = true;
    if (autoFilter) sheet.autoFilter = autoFilter;
    if (conditionalFormats.length) sheet.conditionalFormats = conditionalFormats;
    if (dataValidations.length) sheet.dataValidations = dataValidations;
    if (pageSetup) sheet.pageSetup = pageSetup;
    if (view?.zoomScale && view.zoomScale !== 100) sheet.zoom = view.zoomScale;
    if (m?.charts?.length) sheet.charts = m.charts;
    if (m?.filters && Object.keys(m.filters).length) sheet.filters = m.filters;
    if (sheets.length === activeTab) activeSheet = sheets.length;
    sheets.push(sheet);
  }
  if (!sheets.length) sheets.push({ name: "Full 1", cells: {}, rowCount: 1000, colCount: 26, showGridlines: true });

  const definedNames: DefinedName[] = opts.definedNames
    ? opts.definedNames.map((n) => ({ ...n, ref: fromFileFormula(n.ref) }))
    : ((wb.definedNames as unknown as { model: { name: string; ranges: string[] }[] }).model ?? [])
      .filter((n) => !n.name.startsWith("_xlnm") && n.ranges.length)
      .map((n) => ({ name: n.name, ref: n.ranges.join(",") }));

  if (richLost) warnings.push("Algunes cel·les tenen text amb formats mixtos (negreta o colors en una part del text): es mostra el text amb un únic format.");

  // Elements que no es conservaran
  const names = zipEntries ?? [];
  const has = (re: RegExp) => names.some((n) => re.test(n));
  if (has(/^xl\/charts\//)) warnings.push("El fitxer conté gràfics d'Excel: es poden veure a Excel, però es perdran si deses des d'aquí.");
  if (has(/^xl\/pivotTables\//)) warnings.push("El fitxer conté taules dinàmiques: es perdran en desar (es mantenen els valors).");
  if (has(/vbaProject\.bin$/)) warnings.push("El fitxer conté macros, que no es conservaran en desar.");
  if (has(/^xl\/slicers\//) || has(/^xl\/slicerCaches\//)) warnings.push("Les segmentacions de dades es perdran en desar.");
  if (has(/^xl\/threadedComments\//)) warnings.push("Els comentaris en fil es convertiran en notes simples.");
  if (has(/^xl\/externalLinks\//)) warnings.push("El fitxer té vincles a altres llibres: les fórmules es conserven, però els valors externs no s'actualitzaran.");
  if (has(/^xl\/tables\//)) warnings.push("Les taules d'Excel es conservaran com a rangs amb format.");
  if (has(/^xl\/drawings\/drawing\d+\.xml$/) && !has(/^xl\/media\//) && !has(/^xl\/charts\//)) warnings.push("Les formes i quadres de text dibuixats es perdran en desar.");

  const props = {
    title: wb.title || undefined, subject: wb.subject || undefined, creator: wb.creator || undefined,
    lastModifiedBy: wb.lastModifiedBy || undefined, company: wb.company || undefined, description: wb.description || undefined,
    keywords: wb.keywords || undefined,
    created: wb.created instanceof Date && !isNaN(wb.created.getTime()) ? wb.created.toISOString() : undefined,
    modified: wb.modified instanceof Date && !isNaN(wb.modified.getTime()) ? wb.modified.toISOString() : undefined,
  };
  const cleanProps = Object.fromEntries(Object.entries(props).filter(([, v]) => v !== undefined));

  return {
    workbook: {
      sheets, activeSheet, styles,
      definedNames: definedNames.length ? definedNames : undefined,
      props: Object.keys(cleanProps).length ? cleanProps : undefined,
    },
    truncated,
    warnings,
  };
}

// ─── Escriptura ──────────────────────────────────────────────────────────────

function resultValue(cell: CellModel): ExcelJSNS.CellFormulaValue["result"] | undefined {
  if (cell.v === null || cell.v === undefined) return undefined;
  if (cell.t === "e" || (typeof cell.v === "string" && isErrorValue(cell.v) && cell.t !== "s")) {
    const code = cell.v === "#CIRC!" ? "#REF!" : String(cell.v);
    return { error: code } as ExcelJSNS.CellErrorValue;
  }
  return cell.v as number | string | boolean;
}

function clearWorksheet(ws: Worksheet) {
  const merges = [...((ws as unknown as { model: { merges?: string[] } }).model.merges ?? [])];
  for (const m of merges) { try { ws.unMergeCells(m); } catch { /* ignorar */ } }
  ws.eachRow({ includeEmpty: true }, (row) => {
    row.eachCell({ includeEmpty: true }, (cell) => {
      cell.value = null;
      cell.style = {};
      if (cell.note) cell.note = undefined as unknown as string;
    });
    row.height = undefined as unknown as number;
    row.hidden = false;
  });
  const cols = (ws as unknown as { _columns?: ExcelJSNS.Column[] })._columns ?? [];
  cols.forEach((c) => { if (c) { c.width = undefined as unknown as number; c.hidden = false; } });
  (ws as unknown as { conditionalFormattings: unknown[] }).conditionalFormattings = [];
  const dv = (ws as unknown as { dataValidations?: { model: Record<string, unknown> } }).dataValidations;
  if (dv) dv.model = {};
  ws.autoFilter = undefined as unknown as string;
}

function fillSheet(ws: Worksheet, sheet: SheetModel, styles: CellStyle[]) {
  const defaultW = sheet.defaultColWidth ?? DEFAULT_COL_WIDTH;
  if (sheet.defaultColWidth && sheet.defaultColWidth !== DEFAULT_COL_WIDTH) ws.properties.defaultColWidth = pxToChars(sheet.defaultColWidth);
  if (sheet.defaultRowHeight && sheet.defaultRowHeight !== DEFAULT_ROW_HEIGHT) ws.properties.defaultRowHeight = pxToPt(sheet.defaultRowHeight);
  // Columnes
  const colIdx = new Set<number>([...Object.keys(sheet.colWidths ?? {}).map(Number), ...(sheet.hiddenCols ?? [])]);
  for (const i of colIdx) {
    const col = ws.getColumn(i + 1);
    const w = sheet.colWidths?.[i];
    if (w !== undefined && w !== defaultW) col.width = pxToChars(w);
    if (sheet.hiddenCols?.includes(i)) col.hidden = true;
  }
  // Files
  for (const [k, h] of Object.entries(sheet.rowHeights ?? {})) ws.getRow(Number(k) + 1).height = pxToPt(h);
  for (const r of sheet.hiddenRows ?? []) {
    const row = ws.getRow(r + 1);
    row.hidden = true;
    // ExcelJS no escriu les files sense cel·les: una cel·la buida amb estil la conserva
    if (!Object.keys(sheet.cells).some((a) => parseAddr(a)?.r === r)) row.getCell(1).style = toExcelStyle(undefined);
  }
  // Cel·les
  const styleObjs = new Map<number, Partial<ExcelJSNS.Style>>();
  const styleFor = (s: number | undefined) => {
    const id = s ?? -1;
    let o = styleObjs.get(id);
    if (!o) { o = toExcelStyle(s !== undefined ? styles[s] : undefined); styleObjs.set(id, o); }
    return JSON.parse(JSON.stringify(o)) as Partial<ExcelJSNS.Style>;
  };
  const entries = Object.entries(sheet.cells);
  for (const [a, cell] of entries) {
    const p = parseAddr(a);
    if (!p) continue;
    const c = ws.getCell(p.r + 1, p.c + 1);
    if (cell.f !== undefined && cell.f !== "") {
      const result = resultValue(cell);
      const arr = cell.a ? { shareType: "array", ref: cell.a } : {};
      c.value = (result === undefined ? { formula: toFileFormula(cell.f), ...arr } : { formula: toFileFormula(cell.f), result, ...arr }) as ExcelJSNS.CellFormulaValue;
    } else if (cell.link) {
      c.value = { text: cell.v === null ? cell.link : String(cell.v), hyperlink: cell.link } as ExcelJSNS.CellHyperlinkValue;
    } else if (cell.t === "e" && typeof cell.v === "string") {
      c.value = { error: cell.v === "#CIRC!" ? "#REF!" : cell.v } as ExcelJSNS.CellErrorValue;
    } else {
      c.value = cell.v;
    }
    if (cell.s !== undefined || c.style) c.style = styleFor(cell.s);
    if (cell.note) c.note = cell.note;
  }
  // Combinacions (i tornar a aplicar l'estil de les cel·les esclaves: vores)
  for (const m of sheet.merges ?? []) {
    const rg = parseRange(m);
    if (!rg || (rg.r1 === rg.r2 && rg.c1 === rg.c2)) continue;
    try {
      ws.mergeCells(rg.r1 + 1, rg.c1 + 1, rg.r2 + 1, rg.c2 + 1);
    } catch { continue; }
    for (let r = rg.r1; r <= rg.r2; r++) for (let c = rg.c1; c <= rg.c2; c++) {
      if (r === rg.r1 && c === rg.c1) continue;
      const sc = sheet.cells[addr(r, c)];
      if (sc?.s !== undefined) ws.getCell(r + 1, c + 1).style = styleFor(sc.s);
    }
  }
  // Vistes
  const f = sheet.freeze;
  const common = { showGridLines: sheet.showGridlines !== false, zoomScale: sheet.zoom ?? 100 };
  ws.views = f && (f.rows || f.cols)
    ? [{ state: "frozen", xSplit: f.cols, ySplit: f.rows, topLeftCell: addr(f.rows, f.cols), activeCell: "A1", ...common } as ExcelJSNS.WorksheetView]
    : [{ state: "normal", ...common } as ExcelJSNS.WorksheetView];
  ws.properties.tabColor = sheet.tabColor ? argb(sheet.tabColor) as ExcelJSNS.Color : undefined as unknown as ExcelJSNS.Color;
  ws.state = sheet.hidden ? (sheet.veryHidden ? "veryHidden" : "hidden") : "visible";
  if (sheet.autoFilter) ws.autoFilter = sheet.autoFilter;
  let priority = 1;
  for (const cf of sheet.conditionalFormats ?? []) {
    const rules = cf.rules.map((r) => writeCfRule(r, cf.ref, priority++));
    if (rules.length) ws.addConditionalFormatting({ ref: cf.ref, rules: rules as unknown as ExcelJSNS.ConditionalFormattingRule[] });
  }
  for (const dv of sheet.dataValidations ?? []) {
    const formulae = dv.type === "list"
      ? [listFormula1(dv.formulae[0] ?? "")]
      : dv.formulae.map((x) => {
        if (!/^-?\d+(\.\d+)?$/.test(x)) return toFileFormula(x.replace(/^=/, ""));
        // ExcelJS escriu les dates com a data només si rep un Date (un nombre es corromp)
        return dv.type === "date" ? serialToJsDate(Number(x)) : Number(x);
      });
    (ws as unknown as { dataValidations: { add: (a: string, v: unknown) => void } }).dataValidations.add(dv.ref, {
      type: dv.type, operator: dv.type === "list" || dv.type === "custom" ? undefined : (dv.operator ?? "between"),
      allowBlank: dv.allowBlank !== false, formulae,
      showErrorMessage: true, errorTitle: dv.errorTitle, error: dv.error,
      showInputMessage: !!dv.prompt, prompt: dv.prompt, promptTitle: dv.promptTitle,
    });
  }
  const ps = sheet.pageSetup;
  if (ps) {
    const cur = ws.pageSetup ?? {};
    ws.pageSetup = {
      ...cur,
      orientation: ps.orientation ?? "portrait",
      paperSize: ps.paperSize ? PAPER_ID[ps.paperSize] ?? 9 : (cur as ExcelJSNS.PageSetup).paperSize,
      margins: ps.margins ? { header: 0.3, footer: 0.3, ...ps.margins } : (cur as ExcelJSNS.PageSetup).margins,
      printArea: ps.printArea || undefined,
      showGridLines: !!ps.printGridlines,
      fitToPage: !!ps.fitToWidth,
      fitToWidth: ps.fitToWidth ? 1 : (cur as ExcelJSNS.PageSetup).fitToWidth,
      fitToHeight: ps.fitToWidth ? 0 : (cur as ExcelJSNS.PageSetup).fitToHeight,
      scale: ps.scale ?? 100,
      horizontalCentered: !!ps.horizontalCentered,
    } as ExcelJSNS.PageSetup;
  }
}

/** Nom temporal únic per evitar col·lisions quan es reanomenen fulls entre ells */
function tmpName(i: number) { return `__tmp_${i}_${Math.random().toString(36).slice(2, 8)}`.slice(0, 31); }

function sanitizeSheetName(name: string, used: Set<string>): string {
  let n = name.replace(/[\\/?*[\]:]/g, "_").slice(0, 31).replace(/^'+|'+$/g, "") || "Full";
  let i = 2;
  const base = n;
  while (used.has(n.toLowerCase())) { n = `${base.slice(0, 28)} (${i++})`; }
  used.add(n.toLowerCase());
  return n;
}

/**
 * Escriu el model a XLSX. Si es dona `original`, es parteix d'aquest fitxer (així
 * es conserven imatges, noms definits i altres parts que ExcelJS entén).
 */
export async function writeXlsx(ExcelJS: ExcelJSModule, model: WorkbookModel, original?: ArrayBuffer | Uint8Array, originalPrepared = false): Promise<Uint8Array> {
  let wb: Workbook | null = null;
  if (original) {
    try {
      if (!originalPrepared) {
        const JSZip = (await import("jszip")).default;
        const prep = await prepareXlsx(await JSZip.loadAsync(original));
        if (prep.buffer) original = prep.buffer;
      }
      wb = new ExcelJS.Workbook();
      await wb.xlsx.load(original as ArrayBuffer);
    } catch { wb = null; }
  }
  try {
    if (wb) return await applyModel(wb, model, true);
  } catch { /* si falla, s'escriu de nou */ }
  return applyModel(new ExcelJS.Workbook(), model, false);
}

async function applyModel(wb: Workbook, model: WorkbookModel, fromOriginal: boolean): Promise<Uint8Array> {
  const existing = new Map<string, Worksheet>();
  if (fromOriginal) for (const ws of wb.worksheets) existing.set(String(ws.id), ws);
  const metaWs = wb.worksheets.find((w) => w.name === META_SHEET);
  if (metaWs) { wb.removeWorksheet(metaWs.id); existing.delete(String(metaWs.id)); }
  const keep = new Set(model.sheets.map((s) => s.id).filter((x): x is string => !!x && existing.has(x)));
  for (const [id, ws] of existing) if (!keep.has(id)) { wb.removeWorksheet(ws.id); existing.delete(id); }
  // Noms temporals per evitar col·lisions
  let ti = 0;
  for (const ws of existing.values()) ws.name = tmpName(ti++);
  const used = new Set<string>();
  const targets: Worksheet[] = [];
  model.sheets.forEach((sheet, i) => {
    const name = sanitizeSheetName(sheet.name, used);
    let ws = sheet.id ? existing.get(sheet.id) : undefined;
    if (ws) { clearWorksheet(ws); ws.name = name; existing.delete(sheet.id!); }
    else ws = wb.addWorksheet(name);
    (ws as unknown as { orderNo: number }).orderNo = i;
    targets.push(ws);
  });
  model.sheets.forEach((sheet, i) => fillSheet(targets[i], sheet, model.styles ?? [{}]));

  // Noms definits: s'afegeixen directament a workbook.xml en acabar (patchDefinedNames),
  // perquè ExcelJS només admet rangs i els expandeix cel·la a cel·la
  (wb.definedNames as unknown as { model: { name: string; ranges: string[] }[] }).model = [];

  // Metadades pròpies (gràfics, criteris de filtre)
  const metaSheets = model.sheets
    .map((s) => ({ name: sanitizeSheetName(s.name, new Set()), charts: s.charts, filters: s.filters }))
    .filter((s) => (s.charts && s.charts.length) || (s.filters && Object.keys(s.filters).length));
  if (metaSheets.length) {
    const json = JSON.stringify({ v: 1, sheets: metaSheets } satisfies MetaJson);
    const ws = wb.addWorksheet(META_SHEET, { state: "veryHidden" });
    for (let i = 0, r = 1; i < json.length; i += 30000, r++) ws.getCell(r, 1).value = json.slice(i, i + 30000);
    (ws as unknown as { orderNo: number }).orderNo = model.sheets.length;
  }

  // Full actiu
  const active = Math.min(Math.max(0, model.activeSheet ?? 0), model.sheets.length - 1);
  (wb as unknown as { views: unknown[] }).views = [{ x: 0, y: 0, width: 28800, height: 17000, firstSheet: 0, activeTab: active, visibility: "visible" }];

  const p = model.props ?? {};
  if (p.title !== undefined) wb.title = p.title;
  if (p.subject !== undefined) wb.subject = p.subject;
  if (p.creator !== undefined) wb.creator = p.creator;
  if (p.company !== undefined) wb.company = p.company;
  if (p.description !== undefined) wb.description = p.description;
  if (p.keywords !== undefined) wb.keywords = p.keywords;
  if (p.lastModifiedBy !== undefined) wb.lastModifiedBy = p.lastModifiedBy;
  if (!fromOriginal) wb.created = p.created ? new Date(p.created) : new Date();
  wb.modified = new Date();
  // El model sempre és en el sistema de dates 1900
  const wbProps = (wb as unknown as { properties?: { date1904?: boolean } }).properties;
  if (wbProps) wbProps.date1904 = false;
  const buf = await wb.xlsx.writeBuffer();
  const out = new Uint8Array(buf as ArrayBuffer);
  const names = (model.definedNames ?? []).map((n) => ({ ...n, sheet: n.sheet !== undefined ? sanitizeSheetName(n.sheet, new Set()) : undefined }));
  return patchDefinedNames(out, names, toFileFormula);
}
