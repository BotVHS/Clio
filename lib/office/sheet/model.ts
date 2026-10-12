/**
 * Model de dades dels fulls de càlcul (XLSX / XLS / ODS) de l'editor del Drive.
 *
 * És pur i isomòrfic (client i servidor) i pensat per transferir-se en JSON:
 * - les cel·les són un mapa espars indexat per adreça A1 ("B7");
 * - els estils viuen en una taula al nivell del llibre (`styles`) i les cel·les
 *   en guarden l'índex (`s`);
 * - totes les mides són en píxels (amplades de columna i alçades de fila).
 */

// ─── Tipus bàsics ────────────────────────────────────────────────────────────

export type CellPrimitive = string | number | boolean | null;

/** Codis d'error compatibles amb Excel (#CIRC! és propi: referència circular). */
export type ErrorCode = "#DIV/0!" | "#N/A" | "#NAME?" | "#NULL!" | "#NUM!" | "#REF!" | "#VALUE!" | "#CIRC!" | "#SPILL!" | "#CALC!";

export const ERROR_CODES: ErrorCode[] = ["#DIV/0!", "#N/A", "#NAME?", "#NULL!", "#NUM!", "#REF!", "#VALUE!", "#CIRC!", "#SPILL!", "#CALC!"];

export interface CellModel {
  /** Valor (o resultat en memòria cau si hi ha fórmula). Errors com a text "#DIV/0!" amb t:"e". */
  v: CellPrimitive;
  /** Fórmula sense el "=" inicial (noms de funció en anglès) */
  f?: string;
  /** Tipus: n nombre, s text, b booleà, e error, d data (nombre de sèrie amb format de data) */
  t?: "n" | "s" | "b" | "e" | "d";
  /** Índex a WorkbookModel.styles */
  s?: number;
  /** Nota / comentari */
  note?: string;
  /** Enllaç (URL o referència interna "#Full!A1") */
  link?: string;
}

export type BorderLineStyle =
  | "thin" | "medium" | "thick" | "dashed" | "dotted" | "double" | "hair"
  | "mediumDashed" | "dashDot" | "mediumDashDot" | "dashDotDot" | "mediumDashDotDot" | "slantDashDot";

export interface BorderSide {
  style: BorderLineStyle;
  color?: string;
}

export type HAlign = "general" | "left" | "center" | "right" | "fill" | "justify" | "centerContinuous" | "distributed";
export type VAlign = "top" | "middle" | "bottom" | "justify" | "distributed";

export interface CellStyle {
  font?: string;
  /** Mida en punts */
  size?: number;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean | "double";
  strike?: boolean;
  /** Color del text (#RRGGBB) */
  color?: string;
  /** Color de fons (#RRGGBB) */
  fill?: string;
  borderTop?: BorderSide;
  borderRight?: BorderSide;
  borderBottom?: BorderSide;
  borderLeft?: BorderSide;
  h?: HAlign;
  v?: VAlign;
  wrap?: boolean;
  indent?: number;
  /** Rotació del text en graus (-90..90) o 255 (vertical) */
  rotation?: number;
  shrink?: boolean;
  /** Codi de format numèric d'Excel ("#,##0.00", "dd/mm/yyyy"…). Absent = General */
  numFmt?: string;
  locked?: boolean;
  hidden?: boolean;
}

// ─── Format condicional ──────────────────────────────────────────────────────

/** Estil diferencial aplicat per una regla de format condicional */
export interface CfStyle {
  color?: string;
  fill?: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
}

export type CfOperator = "greaterThan" | "lessThan" | "between" | "notBetween" | "equal" | "notEqual" | "greaterThanOrEqual" | "lessThanOrEqual";

export type ConditionalRule =
  | { type: "cellIs"; operator: CfOperator; values: string[]; style: CfStyle }
  | { type: "containsText"; operator: "contains" | "notContains" | "beginsWith" | "endsWith"; text: string; style: CfStyle }
  | { type: "duplicates"; unique?: boolean; style: CfStyle }
  | { type: "top10"; rank: number; percent?: boolean; bottom?: boolean; style: CfStyle }
  | { type: "aboveAverage"; below?: boolean; style: CfStyle }
  | { type: "blanks"; not?: boolean; style: CfStyle }
  | { type: "expression"; formula: string; style: CfStyle }
  | { type: "colorScale"; colors: string[] /* 2 o 3: mínim, (mig), màxim */ }
  | { type: "dataBar"; color: string };

export interface ConditionalFormat {
  /** Rang(s) A1, separats per espais ("A1:A10 C1:C10") */
  ref: string;
  rules: ConditionalRule[];
}

// ─── Validació de dades ──────────────────────────────────────────────────────

export interface DataValidation {
  /** Rang A1 */
  ref: string;
  type: "list" | "whole" | "decimal" | "date" | "textLength" | "custom";
  operator?: CfOperator;
  /** Per a "list": valors separats per comes o una referència (=A1:A5). Altres: límits */
  formulae: string[];
  allowBlank?: boolean;
  showDropdown?: boolean;
  errorTitle?: string;
  error?: string;
  prompt?: string;
  promptTitle?: string;
}

// ─── Gràfics ─────────────────────────────────────────────────────────────────

export type ChartType = "column" | "bar" | "line" | "pie" | "area" | "scatter" | "doughnut";

export interface ChartModel {
  id: string;
  type: ChartType;
  /** Rang de dades A1 (pot incloure el nom del full) */
  range: string;
  title?: string;
  /** Primera fila/columna com a etiquetes */
  headers?: boolean;
  /** Sèries per files en lloc de per columnes */
  byRows?: boolean;
  legend?: boolean;
  stacked?: boolean;
  /** Posició i mida en píxels des de l'origen del full (zoom 100%) */
  x: number;
  y: number;
  w: number;
  h: number;
}

// ─── Full i llibre ───────────────────────────────────────────────────────────

export interface MergeRange {
  r1: number; c1: number; r2: number; c2: number;
}

export interface PageSetup {
  orientation?: "portrait" | "landscape";
  /** "A4" | "A3" | "Letter" | "Legal" | "A5" */
  paperSize?: string;
  /** Marges en polzades */
  margins?: { top: number; right: number; bottom: number; left: number; header?: number; footer?: number };
  printArea?: string;
  printGridlines?: boolean;
  printHeadings?: boolean;
  fitToWidth?: boolean;
  scale?: number;
  horizontalCentered?: boolean;
}

export interface SheetModel {
  /** Identificador estable (no visible) per relacionar el full amb l'original en desar */
  id?: string;
  name: string;
  cells: Record<string, CellModel>;
  /** Files i columnes que es mostren (≥ rang utilitzat) */
  rowCount: number;
  colCount: number;
  defaultColWidth?: number;
  defaultRowHeight?: number;
  /** Amplades de columna en px (índex 0 = A) */
  colWidths?: Record<number, number>;
  /** Alçades de fila en px (índex 0 = fila 1) */
  rowHeights?: Record<number, number>;
  hiddenRows?: number[];
  hiddenCols?: number[];
  merges?: string[];
  freeze?: { rows: number; cols: number };
  tabColor?: string;
  hidden?: boolean;
  showGridlines?: boolean;
  showHeadings?: boolean;
  autoFilter?: string;
  /** Criteris actius del filtre automàtic: columna absoluta → valors visibles o condició */
  filters?: Record<number, ColumnFilter>;
  conditionalFormats?: ConditionalFormat[];
  dataValidations?: DataValidation[];
  charts?: ChartModel[];
  pageSetup?: PageSetup;
  zoom?: number;
  /** Taules amb format (rang + estil de bandes) */
  tables?: TableModel[];
}

export type ColumnFilter =
  | { kind: "values"; values: string[]; blanks?: boolean }
  | { kind: "condition"; op: "gt" | "lt" | "gte" | "lte" | "eq" | "neq" | "contains" | "notContains" | "begins" | "ends"; value: string; op2?: "gt" | "lt" | "gte" | "lte" | "eq" | "neq" | "contains" | "notContains" | "begins" | "ends"; value2?: string; join?: "and" | "or" };

export interface TableModel {
  name: string;
  ref: string;
  /** Color principal de l'estil (#RRGGBB) */
  color: string;
  headerRow?: boolean;
  banded?: boolean;
  totalRow?: boolean;
}

export interface DefinedName {
  name: string;
  /** Referència o fórmula sense "=" ("'Full 1'!$A$1:$B$4") */
  ref: string;
  /** Àmbit local d'un full (nom del full) */
  sheet?: string;
  comment?: string;
}

export interface WorkbookProps {
  title?: string;
  subject?: string;
  creator?: string;
  lastModifiedBy?: string;
  company?: string;
  description?: string;
  keywords?: string;
  created?: string;
  modified?: string;
}

export interface WorkbookModel {
  sheets: SheetModel[];
  activeSheet: number;
  styles: CellStyle[];
  definedNames?: DefinedName[];
  props?: WorkbookProps;
}

// ─── Constants de presentació ────────────────────────────────────────────────

export const DEFAULT_COL_WIDTH = 64;
export const DEFAULT_ROW_HEIGHT = 20;
export const DEFAULT_FONT = "Calibri";
export const DEFAULT_FONT_SIZE = 11;
export const MAX_ROWS = 1_048_576;
export const MAX_COLS = 16_384;

// ─── Adreces A1 ──────────────────────────────────────────────────────────────

/** 0 → "A", 25 → "Z", 26 → "AA" */
export function colName(c: number): string {
  let s = "";
  let n = c + 1;
  while (n > 0) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

/** "A" → 0, "AA" → 26. Retorna -1 si no és vàlid. */
export function colIndex(name: string): number {
  let n = 0;
  for (let i = 0; i < name.length; i++) {
    const ch = name.charCodeAt(i) & ~32; // majúscula
    if (ch < 65 || ch > 90) return -1;
    n = n * 26 + (ch - 64);
  }
  return n - 1;
}

export function addr(r: number, c: number): string {
  return colName(c) + (r + 1);
}

const ADDR_RE = /^\$?([A-Za-z]{1,3})\$?(\d{1,7})$/;

/** "B7" → { r: 6, c: 1 } (accepta "$B$7"). null si no és vàlida. */
export function parseAddr(a: string): { r: number; c: number } | null {
  const m = ADDR_RE.exec(a.trim());
  if (!m) return null;
  const c = colIndex(m[1]);
  const r = parseInt(m[2], 10) - 1;
  if (c < 0 || c >= MAX_COLS || r < 0 || r >= MAX_ROWS) return null;
  return { r, c };
}

export interface RangeAddr {
  r1: number; c1: number; r2: number; c2: number;
}

/** "A1:C5", "B2", "A:A", "3:5" → rang normalitzat (sense nom de full). */
export function parseRange(ref: string): RangeAddr | null {
  const s = ref.trim().replace(/\$/g, "");
  const parts = s.split(":");
  if (parts.length === 1) {
    const a = parseAddr(parts[0]);
    return a ? { r1: a.r, c1: a.c, r2: a.r, c2: a.c } : null;
  }
  if (parts.length !== 2) return null;
  const [p, q] = parts;
  if (/^[A-Za-z]{1,3}$/.test(p) && /^[A-Za-z]{1,3}$/.test(q)) {
    const c1 = colIndex(p), c2 = colIndex(q);
    if (c1 < 0 || c2 < 0) return null;
    return { r1: 0, c1: Math.min(c1, c2), r2: MAX_ROWS - 1, c2: Math.max(c1, c2) };
  }
  if (/^\d+$/.test(p) && /^\d+$/.test(q)) {
    const r1 = parseInt(p, 10) - 1, r2 = parseInt(q, 10) - 1;
    if (r1 < 0 || r2 < 0) return null;
    return { r1: Math.min(r1, r2), c1: 0, r2: Math.max(r1, r2), c2: MAX_COLS - 1 };
  }
  const a = parseAddr(p), b = parseAddr(q);
  if (!a || !b) return null;
  return { r1: Math.min(a.r, b.r), c1: Math.min(a.c, b.c), r2: Math.max(a.r, b.r), c2: Math.max(a.c, b.c) };
}

export function rangeToA1(r: RangeAddr): string {
  if (r.r1 === r.r2 && r.c1 === r.c2) return addr(r.r1, r.c1);
  if (r.r1 === 0 && r.r2 >= MAX_ROWS - 1) return `${colName(r.c1)}:${colName(r.c2)}`;
  if (r.c1 === 0 && r.c2 >= MAX_COLS - 1) return `${r.r1 + 1}:${r.r2 + 1}`;
  return `${addr(r.r1, r.c1)}:${addr(r.r2, r.c2)}`;
}

/** Cita un nom de full si cal ('Full 1'!A1). */
export function quoteSheetName(name: string): string {
  if (/^[A-Za-z_À-ɏ][A-Za-z0-9_.À-ɏ]*$/.test(name) && !parseAddr(name) && !/^(TRUE|FALSE)$/i.test(name)) return name;
  return `'${name.replace(/'/g, "''")}'`;
}

/** Separa "Full 1!A1:B2" / "'Full 1'!A1" en nom de full i rang. */
export function splitSheetRef(ref: string): { sheet?: string; range: string } {
  const s = ref.trim().replace(/^=/, "");
  const i = s.lastIndexOf("!");
  if (i < 0) return { range: s };
  let sheet = s.slice(0, i);
  if (sheet.startsWith("'") && sheet.endsWith("'")) sheet = sheet.slice(1, -1).replace(/''/g, "'");
  return { sheet, range: s.slice(i + 1) };
}

/** Rangs separats per espais o comes ("A1:A5 C1:C5") */
export function parseMultiRange(ref: string): RangeAddr[] {
  return ref.split(/[\s,;]+/).filter(Boolean).map((p) => parseRange(splitSheetRef(p).range)).filter((r): r is RangeAddr => !!r);
}

export function inRange(r: number, c: number, rg: RangeAddr): boolean {
  return r >= rg.r1 && r <= rg.r2 && c >= rg.c1 && c <= rg.c2;
}

// ─── Utilitats del model ─────────────────────────────────────────────────────

/** Clau d'estil estable per deduplicar la taula d'estils. */
export function styleKey(s: CellStyle): string {
  const keys = Object.keys(s).sort() as (keyof CellStyle)[];
  const o: Record<string, unknown> = {};
  for (const k of keys) {
    const v = s[k];
    if (v === undefined || v === null || v === false || v === "") continue;
    o[k] = v;
  }
  return JSON.stringify(o);
}

export function isEmptyStyle(s: CellStyle | undefined): boolean {
  return !s || styleKey(s) === "{}";
}

/** Neteja un estil: treu claus buides (per comparar i desar). */
export function cleanStyle(s: CellStyle): CellStyle {
  return JSON.parse(styleKey(s)) as CellStyle;
}

export function newSheet(name: string, rows = 1000, cols = 26): SheetModel {
  return { name, cells: {}, rowCount: rows, colCount: cols, showGridlines: true };
}

export function newWorkbook(): WorkbookModel {
  return { sheets: [newSheet("Full 1")], activeSheet: 0, styles: [{}] };
}

/** Mida del rang utilitzat d'un full (files/columnes amb dades). */
export function usedBounds(sheet: SheetModel): { rows: number; cols: number } {
  let rows = 0, cols = 0;
  for (const k of Object.keys(sheet.cells)) {
    const a = parseAddr(k);
    if (!a) continue;
    if (a.r + 1 > rows) rows = a.r + 1;
    if (a.c + 1 > cols) cols = a.c + 1;
  }
  return { rows, cols };
}

export function isErrorValue(v: unknown): v is ErrorCode {
  return typeof v === "string" && (ERROR_CODES as string[]).includes(v);
}

/** Converteix "#RRGGBB" / "RRGGBB" / "FFRRGGBB" a "#RRGGBB" (o undefined). */
export function normColor(c: string | undefined | null): string | undefined {
  if (!c) return undefined;
  let h = c.trim().replace(/^#/, "");
  if (h.length === 8) h = h.slice(2);
  if (h.length === 3) h = h.split("").map((x) => x + x).join("");
  if (!/^[0-9a-fA-F]{6}$/.test(h)) return undefined;
  return "#" + h.toUpperCase();
}
