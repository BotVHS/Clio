import { colName, MAX_COLS, MAX_ROWS, quoteSheetName } from "../../model";
import { ERR, FErr, isMatrix, isRef, matrix, type EvalResult, type RangeRef, type Scalar } from "../types";
import { approxIndex, compare, lookupEquals, num, str, toNum, wildcardRegex } from "./helpers";
import { def, type FnCtx, type FnSpec } from "./spec";

const K = "lookup" as const;

function dims(ctx: FnCtx, x: EvalResult): { rows: number; cols: number } {
  if (isRef(x)) return { rows: x.r2 - x.r1 + 1, cols: x.c2 - x.c1 + 1 };
  if (isMatrix(x)) return { rows: x.data.length, cols: x.data[0]?.length ?? 0 };
  return { rows: 1, cols: 1 };
}

// ─── Memòria cau de vectors i índexs (els rangs materialitzats es reutilitzen dins d'un càlcul) ──

const columnCache = new WeakMap<Scalar[][], Map<number, Scalar[]>>();
/** Columna j d'una matriu (memoritzada mentre la matriu és la mateixa) */
function column(m: Scalar[][], j: number): Scalar[] {
  let byCol = columnCache.get(m);
  if (!byCol) { byCol = new Map(); columnCache.set(m, byCol); }
  let v = byCol.get(j);
  if (!v) { v = m.map((r) => r[j] ?? null); byCol.set(j, v); }
  return v;
}

const exactIndexCache = new WeakMap<Scalar[], Map<string, number>>();
function exactKey(v: Scalar): string | null {
  if (typeof v === "number") return "n" + Number(v.toPrecision(12));
  if (typeof v === "string") return "s" + v.toLowerCase();
  if (typeof v === "boolean") return v ? "bT" : "bF";
  return null;
}
/** Índex de la primera aparició de cada valor (cerca exacta sense comodins) */
function exactIndex(vec: Scalar[]): Map<string, number> {
  let idx = exactIndexCache.get(vec);
  if (!idx) {
    idx = new Map();
    for (let i = 0; i < vec.length; i++) {
      const k = exactKey(vec[i]);
      if (k !== null && !idx.has(k)) idx.set(k, i);
    }
    exactIndexCache.set(vec, idx);
  }
  return idx;
}

/** Posició (0-based) a un vector segons el tipus de coincidència de MATCH (1, 0, -1) */
function matchIndex(vec: Scalar[], needle: Scalar, type: number): number {
  if (needle instanceof FErr) throw needle;
  // Valor cercat buit: #N/A (com Excel)
  if (needle === null) return -1;
  if (type === 0) {
    if (vec.length > 32 && !(typeof needle === "string" && /[*?~]/.test(needle))) {
      const k = exactKey(needle);
      return k === null ? -1 : exactIndex(vec).get(k) ?? -1;
    }
    for (let i = 0; i < vec.length; i++) if (lookupEquals(needle, vec[i])) return i;
    return -1;
  }
  return approxIndex(vec, needle, type < 0);
}

/** XMATCH/XLOOKUP: modes de coincidència 0 exacta, -1 exacta o anterior, 1 exacta o següent, 2 comodins */
function xIndex(vec: Scalar[], needle: Scalar, mode: number, search: number): number {
  if (needle instanceof FErr) throw needle;
  if (needle === null) return -1;
  if (mode === 0 && search === 1 && vec.length > 32) {
    const k = exactKey(needle);
    return k === null ? -1 : exactIndex(vec).get(k) ?? -1;
  }
  const order: number[] = [];
  if (search === -1 || search === -2) for (let i = vec.length - 1; i >= 0; i--) order.push(i);
  else for (let i = 0; i < vec.length; i++) order.push(i);
  if (search === 2 || search === -2) {
    // Cerca binària (vector ordenat)
    const idx = approxIndex(search === 2 ? vec : [...vec].reverse(), needle, false);
    const real = search === 2 ? idx : idx < 0 ? -1 : vec.length - 1 - idx;
    if (real >= 0 && compare(vec[real], needle) === 0) return real;
    if (mode === 0) return -1;
  }
  let best = -1;
  for (const i of order) {
    const v = vec[i];
    const hit = mode === 2
      ? (typeof needle === "string" && typeof v === "string" ? wildcardRegex(needle).test(v) : lookupEquals(needle, v))
      : typeof needle === "string" && typeof v === "string" ? needle.toLowerCase() === v.toLowerCase() : lookupEquals(needle, v);
    if (hit) return i;
    if ((mode === -1 || mode === 1) && v !== null && typeof v === typeof needle) {
      const c = compare(v, needle);
      if (mode === -1 && c < 0 && (best < 0 || compare(v, vec[best]) > 0)) best = i;
      if (mode === 1 && c > 0 && (best < 0 || compare(v, vec[best]) < 0)) best = i;
    }
  }
  return best;
}

function vectorOf(m: Scalar[][]): Scalar[] {
  if (m.length === 1) return m[0];
  if (m.every((r) => r.length === 1)) return column(m, 0);
  throw ERR.NA;
}

function subRef(ref: RangeRef, r: number, c: number, h = 1, w = 1): RangeRef {
  return { kind: "ref", sheet: ref.sheet, r1: ref.r1 + r, c1: ref.c1 + c, r2: ref.r1 + r + h - 1, c2: ref.c1 + c + w - 1 };
}

export const LOOKUP_FUNCTIONS: FnSpec[] = [
  def("VLOOKUP", K, "Cerca un valor a la primera columna d'una taula i retorna el valor d'una altra columna de la mateixa fila.", ["valor_cercat", "matriu_taula", "indicador_columnes", "[cerca_aproximada]"], (a, ctx) => {
    const needle = ctx.scalar(a[0]);
    const t = ctx.matrix(a[1]);
    const col = Math.trunc(num(ctx, a[2]));
    const approx = a[3] === undefined ? true : !!toNum(ctx.scalar(a[3]) ?? false);
    if (col < 1) throw ERR.VALUE;
    if (col > (t[0]?.length ?? 0)) throw ERR.REF;
    const idx = matchIndex(column(t, 0), needle, approx ? 1 : 0);
    if (idx < 0) throw ERR.NA;
    return t[idx][col - 1];
  }),
  def("HLOOKUP", K, "Cerca un valor a la primera fila d'una taula i retorna el valor d'una altra fila de la mateixa columna.", ["valor_cercat", "matriu_taula", "indicador_files", "[cerca_aproximada]"], (a, ctx) => {
    const needle = ctx.scalar(a[0]);
    const t = ctx.matrix(a[1]);
    const row = Math.trunc(num(ctx, a[2]));
    const approx = a[3] === undefined ? true : !!toNum(ctx.scalar(a[3]) ?? false);
    if (row < 1) throw ERR.VALUE;
    if (row > t.length) throw ERR.REF;
    const idx = matchIndex(t[0] ?? [], needle, approx ? 1 : 0);
    if (idx < 0) throw ERR.NA;
    return t[row - 1][idx];
  }),
  def("XLOOKUP", K, "Cerca un valor en un rang i retorna l'element corresponent d'un altre rang.", ["valor_cercat", "matriu_cerca", "matriu_retorn", "[si_no_es_troba]", "[mode_coincidència]", "[mode_cerca]"], (a, ctx) => {
    const needle = ctx.scalar(a[0]);
    const look = ctx.matrix(a[1]);
    const vec = vectorOf(look);
    const horizontal = look.length === 1 && vec.length > 1;
    const mode = a[4] === undefined || a[4] === null ? 0 : Math.trunc(num(ctx, a[4]));
    const search = a[5] === undefined || a[5] === null ? 1 : Math.trunc(num(ctx, a[5]));
    const idx = xIndex(vec, needle, mode, search);
    if (idx < 0) {
      if (a[3] !== undefined && a[3] !== null) return a[3];
      throw ERR.NA;
    }
    const ret = a[2];
    if (isRef(ret)) {
      const d = dims(ctx, ret);
      if (horizontal) { if (idx >= d.cols) throw ERR.VALUE; return d.rows === 1 ? ctx.scalar(subRef(ret, 0, idx)) : subRef(ret, 0, idx, d.rows, 1); }
      if (idx >= d.rows) throw ERR.VALUE;
      return d.cols === 1 ? ctx.scalar(subRef(ret, idx, 0)) : subRef(ret, idx, 0, 1, d.cols);
    }
    const rm = ctx.matrix(ret);
    if (horizontal) return rm.length === 1 ? rm[0][idx] ?? ERR.VALUE : matrix(rm.map((r) => [r[idx] ?? null]));
    return (rm[idx]?.length ?? 0) === 1 ? rm[idx][0] : rm[idx] ? matrix([rm[idx]]) : ERR.VALUE;
  }, { min: 3 }),
  def("LOOKUP", K, "Cerca un valor en un vector i retorna el valor de la mateixa posició d'un altre vector.", ["valor_cercat", "vector_cerca", "[vector_resultat]"], (a, ctx) => {
    const needle = ctx.scalar(a[0]);
    const m = ctx.matrix(a[1]);
    let vec: Scalar[], res: Scalar[];
    if (a[2] !== undefined) {
      vec = vectorOf(m);
      res = vectorOf(ctx.matrix(a[2]));
    } else if (m.length >= (m[0]?.length ?? 0)) {
      vec = m.map((r) => r[0]); res = m.map((r) => r[r.length - 1]);
    } else {
      vec = m[0]; res = m[m.length - 1];
    }
    const idx = approxIndex(vec, needle);
    if (idx < 0 || idx >= res.length) throw ERR.NA;
    return res[idx];
  }),
  def("INDEX", K, "Retorna el valor (o la referència) de la cel·la a la intersecció d'una fila i una columna.", ["matriu", "núm_fila", "[núm_columna]"], (a, ctx) => {
    const d = dims(ctx, a[0]);
    let r = Math.trunc(num(ctx, a[1], 0));
    let c = Math.trunc(num(ctx, a[2], 0));
    if (r < 0 || c < 0) throw ERR.VALUE;
    if (d.rows === 1 && a[2] === undefined) { c = r; r = 1; }
    if (r > d.rows || c > d.cols) throw ERR.REF;
    if (isRef(a[0])) {
      if (r === 0 && c === 0) return a[0];
      if (r === 0) return subRef(a[0], 0, c - 1, d.rows, 1);
      if (c === 0) return d.cols === 1 ? subRef(a[0], r - 1, 0) : subRef(a[0], r - 1, 0, 1, d.cols);
      return subRef(a[0], r - 1, c - 1);
    }
    const m = ctx.matrix(a[0]);
    if (r === 0) return matrix(m.map((row) => [row[(c || 1) - 1]]));
    if (c === 0) return d.cols === 1 ? m[r - 1][0] : matrix([m[r - 1]]);
    return m[r - 1][c - 1];
  }),
  def("MATCH", K, "Posició relativa d'un element dins un rang (1 menor o igual, 0 exacta, -1 major o igual).", ["valor_cercat", "matriu_cerca", "[tipus_coincidència]"], (a, ctx) => {
    const needle = ctx.scalar(a[0]);
    const vec = vectorOf(ctx.matrix(a[1]));
    const type = a[2] === undefined ? 1 : Math.sign(Math.trunc(num(ctx, a[2])));
    const idx = matchIndex(vec, needle, type);
    if (idx < 0) throw ERR.NA;
    return idx + 1;
  }),
  def("XMATCH", K, "Posició relativa d'un element en una matriu (modes de coincidència i de cerca).", ["valor_cercat", "matriu_cerca", "[mode_coincidència]", "[mode_cerca]"], (a, ctx) => {
    const needle = ctx.scalar(a[0]);
    const vec = vectorOf(ctx.matrix(a[1]));
    const mode = a[2] === undefined || a[2] === null ? 0 : Math.trunc(num(ctx, a[2]));
    const search = a[3] === undefined || a[3] === null ? 1 : Math.trunc(num(ctx, a[3]));
    const idx = xIndex(vec, needle, mode, search);
    if (idx < 0) throw ERR.NA;
    return idx + 1;
  }),
  def("CHOOSE", K, "Tria un valor d'una llista segons un índex.", ["núm_índex", "valor1", "[valor2]", "…"], (a, ctx) => {
    const i = Math.trunc(num(ctx, a[0]));
    if (i < 1 || i >= a.length) throw ERR.VALUE;
    return a[i];
  }, { min: 2 }),
  def("ROW", K, "Número de fila d'una referència (o de la cel·la actual).", ["[referència]"], (a, ctx) => {
    if (a[0] === undefined) return ctx.r + 1;
    if (!isRef(a[0])) throw ERR.VALUE;
    return a[0].r1 + 1;
  }),
  def("ROWS", K, "Nombre de files d'una referència o matriu.", ["matriu"], (a, ctx) => dims(ctx, a[0]).rows),
  def("COLUMN", K, "Número de columna d'una referència (o de la cel·la actual).", ["[referència]"], (a, ctx) => {
    if (a[0] === undefined) return ctx.c + 1;
    if (!isRef(a[0])) throw ERR.VALUE;
    return a[0].c1 + 1;
  }),
  def("COLUMNS", K, "Nombre de columnes d'una referència o matriu.", ["matriu"], (a, ctx) => dims(ctx, a[0]).cols),
  def("OFFSET", K, "Referència desplaçada un nombre de files i columnes des d'una referència.", ["ref", "files", "columnes", "[alçada]", "[amplada]"], (a, ctx) => {
    const ref = a[0];
    if (!isRef(ref)) throw ERR.VALUE;
    const dr = Math.trunc(num(ctx, a[1])), dc = Math.trunc(num(ctx, a[2]));
    const h = a[3] === undefined || a[3] === null ? ref.r2 - ref.r1 + 1 : Math.trunc(num(ctx, a[3]));
    const w = a[4] === undefined || a[4] === null ? ref.c2 - ref.c1 + 1 : Math.trunc(num(ctx, a[4]));
    if (h < 1 || w < 1) throw ERR.REF;
    const r1 = ref.r1 + dr, c1 = ref.c1 + dc;
    if (r1 < 0 || c1 < 0 || r1 + h > MAX_ROWS || c1 + w > MAX_COLS) throw ERR.REF;
    return { kind: "ref", sheet: ref.sheet, r1, c1, r2: r1 + h - 1, c2: c1 + w - 1 };
  }, { volatile: true }),
  def("INDIRECT", K, "Referència indicada per un text.", ["text_ref", "[a1]"], (a, ctx) => {
    const t = str(ctx, a[0]);
    const ref = ctx.parseRef(t);
    if (!ref) throw ERR.REF;
    return ref;
  }, { volatile: true }),
  def("TRANSPOSE", K, "Transposa una matriu (files ↔ columnes).", ["matriu"], (a, ctx) => {
    const m = ctx.matrix(a[0]);
    const rows = m[0]?.length ?? 0;
    return matrix(Array.from({ length: rows }, (_, r) => m.map((row) => row[r])));
  }),
  def("ADDRESS", K, "Crea una adreça de cel·la com a text.", ["fila", "columna", "[tipus_abs]", "[a1]", "[full]"], (a, ctx) => {
    const r = Math.trunc(num(ctx, a[0])), c = Math.trunc(num(ctx, a[1]));
    const abs = Math.trunc(num(ctx, a[2], 1));
    if (r < 1 || c < 1 || r > MAX_ROWS || c > MAX_COLS) throw ERR.VALUE;
    const a1 = a[3] === undefined || a[3] === null ? true : !!toNum(ctx.scalar(a[3]));
    let s: string;
    if (a1) {
      const ca = abs === 1 || abs === 3 ? "$" : "", ra = abs === 1 || abs === 2 ? "$" : "";
      s = `${ca}${colName(c - 1)}${ra}${r}`;
    } else {
      s = `R${abs === 1 || abs === 2 ? r : `[${r}]`}C${abs === 1 || abs === 3 ? c : `[${c}]`}`;
    }
    if (a[4] !== undefined && a[4] !== null) s = `${quoteSheetName(str(ctx, a[4]))}!${s}`;
    return s;
  }),
  def("HYPERLINK", K, "Crea un enllaç. Mostra el text indicat (o l'adreça).", ["ubicació", "[nom_descriptiu]"], (a, ctx) => {
    const loc = str(ctx, a[0]);
    return a[1] !== undefined && a[1] !== null ? ctx.scalar(a[1]) : loc;
  }),
  def("AREAS", K, "Nombre d'àrees d'una referència.", ["ref"], (a) => { if (!isRef(a[0])) throw ERR.VALUE; return 1; }),
  def("UNIQUE", K, "Valors únics d'un rang (es mostra el primer).", ["matriu"], (a, ctx) => {
    const m = ctx.matrix(a[0]);
    const seen = new Set<string>();
    const out: Scalar[][] = [];
    for (const row of m) {
      const k = JSON.stringify(row.map((v) => (v instanceof FErr ? v.code : typeof v === "string" ? v.toLowerCase() : v)));
      if (!seen.has(k)) { seen.add(k); out.push(row); }
    }
    return matrix(out);
  }),
];
