/**
 * Motor de càlcul: avalua fórmules amb memòria cau, graf de dependències
 * (directes i per rangs) i recàlcul incremental. Detecta referències circulars
 * (#CIRC!) i evita desbordar la pila en cadenes llargues (ajornament iteratiu).
 *
 * L'avaluació és mandrosa: només es calculen les cel·les que es consulten
 * (les visibles a la graella, la barra d'estat…) o totes amb `computeAll()`.
 */

import type { WorkbookData } from "../data";
import { isErrorValue, MAX_COLS, MAX_ROWS, parseRange, splitSheetRef, type CellModel } from "../model";
import { FUNCTIONS } from "./functions";
import { compare, toNum, toStr } from "./functions/helpers";
import type { FnCtx } from "./functions/spec";
import { parseFormula, walk } from "./parser";
import {
  ERR, errFromCode, FErr, isMatrix, isRef, matrix, FormulaSyntaxError,
  type EvalResult, type Matrix, type Node, type RangeRef, type Scalar,
} from "./types";

const ROW_MUL = MAX_COLS;
const SHEET_MUL = MAX_ROWS * MAX_COLS;

export function cellKey(s: number, r: number, c: number): number {
  return s * SHEET_MUL + r * ROW_MUL + c;
}

export function unKey(k: number): { s: number; r: number; c: number } {
  const s = Math.floor(k / SHEET_MUL);
  const rem = k - s * SHEET_MUL;
  const r = Math.floor(rem / ROW_MUL);
  return { s, r, c: rem - r * ROW_MUL };
}

interface Dep { s: number; r1: number; c1: number; r2: number; c2: number }

interface RangeEntry extends Dep { dep: number; dead: boolean }

interface Parsed {
  src: string;
  ast: Node | null;
  error?: FErr;
  deps: Dep[];
  volatile: boolean;
  /** Conté funcions que el motor no implementa: es mostra el resultat desat al fitxer */
  unsupported: boolean;
  entries: RangeEntry[];
  cells: number[];
}

class Defer {
  constructor(public key: number) {}
}

const MAX_DEPTH = 400;
/** Columnes per sota de les quals un rang s'indexa per columna */
const NARROW = 32;
const VOLATILE_FNS = new Set(["RAND", "RANDBETWEEN", "NOW", "TODAY", "OFFSET", "INDIRECT", "CELL", "SUBTOTAL", "AGGREGATE"]);

export function cellScalar(cell: CellModel | undefined): Scalar {
  if (!cell) return null;
  const v = cell.v;
  if (cell.t === "e" || (typeof v === "string" && isErrorValue(v) && cell.t !== "s")) return errFromCode(String(v));
  if (v === undefined) return null;
  return v;
}

/**
 * S'ha esgotat el pressupost de càlcul (setBudget). Hereta de RangeError perquè cap
 * funció no l'empassi com a #VALUE!: travessa fins a qui ha fixat el pressupost.
 */
export class BudgetExceeded extends RangeError {
  constructor() { super("Pressupost de càlcul esgotat"); }
}

/** Sense intersecció implícita */
const NONE: unique symbol = Symbol("none");

const hiddenCache = new WeakMap<number[], { set: Set<number>; afText: string | undefined; af: { r1: number; r2: number } | null }>();
function hiddenInfo(m: { hiddenRows?: number[]; autoFilter?: string; filters?: Record<number, unknown> }) {
  const rows = m.hiddenRows!;
  const active = m.autoFilter && m.filters && Object.keys(m.filters).length ? m.autoFilter : undefined;
  let e = hiddenCache.get(rows);
  if (!e || e.afText !== active) {
    let af: { r1: number; r2: number } | null = null;
    if (active) {
      const mm = /^\$?[A-Z]+\$?(\d+)(?::\$?[A-Z]+\$?(\d+))?$/i.exec(active.trim());
      if (mm) af = { r1: Number(mm[1]) - 1, r2: Number(mm[2] ?? mm[1]) - 1 };
    }
    e = { set: new Set(rows), afText: active, af };
    hiddenCache.set(rows, e);
  }
  return e;
}

export class FormulaEngine {
  /** Límit de cel·les visitades i temps (servidor: el model ve del client i no és de confiança) */
  private budget: { left: number; deadline: number } | null = null;
  private parsed = new Map<number, Parsed>();
  private values = new Map<number, Scalar>();
  private cellRev = new Map<number, Set<number>>();
  /** Per full: índex per columna i llista de rangs amples */
  private colRev: Map<number, RangeEntry[]>[] = [];
  private wideRev: RangeEntry[][] = [];
  private volatileCells = new Set<number>();
  private evaluating = new Set<number>();
  private depth = 0;
  private namesAst = new Map<string, Node | null>();
  /** Noms definits que s'estan avaluant (detecció de noms autoreferents) */
  private namesEvaluating = new Set<string>();
  /** Matrius de rangs ja materialitzats (vàlides fins al següent canvi de valors) */
  private matCache = new Map<string, Scalar[][]>();
  /** S'ha trobat una referència circular en construir una matriu (no es desa a la memòria cau) */
  private circHits = 0;
  private deadCount = 0;

  constructor(public book: WorkbookData) {
    this.rebuild();
  }

  // ─── Construcció de l'índex ───────────────────────────────────────────────

  /** Torna a analitzar totes les fórmules (canvis estructurals: fulls, noms…). */
  rebuild() {
    this.parsed.clear();
    this.values.clear();
    this.matCache.clear();
    this.cellRev.clear();
    this.colRev = this.book.sheets.map(() => new Map());
    this.wideRev = this.book.sheets.map(() => []);
    this.volatileCells.clear();
    this.namesAst.clear();
    this.deadCount = 0;
    this.book.sheets.forEach((sh, s) => {
      for (const [r, row] of sh.rows) for (const [c, cell] of row) if (cell.f !== undefined) this.register(s, r, c, cell.f);
    });
  }

  private nameAst(name: string, sheet: number): { ast: Node | null; scopeSheet: number } | null {
    const lower = name.toLowerCase();
    const sheetName = this.book.sheets[sheet]?.name.toLowerCase();
    const def = this.book.names.find((n) => n.name.toLowerCase() === lower && n.sheet?.toLowerCase() === sheetName)
      ?? this.book.names.find((n) => n.name.toLowerCase() === lower && !n.sheet);
    if (!def) return null;
    const key = `${def.sheet ?? ""}!${lower}`;
    let ast = this.namesAst.get(key);
    if (ast === undefined) {
      try { ast = parseFormula(def.ref.replace(/^=/, "")); } catch { ast = null; }
      this.namesAst.set(key, ast);
    }
    const scopeSheet = def.sheet ? this.book.sheetIndex(def.sheet) : sheet;
    return { ast, scopeSheet: scopeSheet < 0 ? sheet : scopeSheet };
  }

  private collectDeps(ast: Node, s: number, deps: Dep[], seenNames: Set<string>): boolean {
    let vol = false;
    walk(ast, (n) => {
      if (n.k === "ref") {
        const si = n.sheet !== undefined ? this.book.sheetIndex(n.sheet) : s;
        if (si < 0) return;
        deps.push({ s: si, r1: Math.min(n.r1, n.r2), c1: Math.min(n.c1, n.c2), r2: Math.max(n.r1, n.r2), c2: Math.max(n.c1, n.c2) });
      } else if (n.k === "name") {
        const key = n.name.toLowerCase();
        if (seenNames.has(key)) return;
        seenNames.add(key);
        const sheetIdx = n.sheet !== undefined ? this.book.sheetIndex(n.sheet) : s;
        const na = this.nameAst(n.name, sheetIdx < 0 ? s : sheetIdx);
        if (na?.ast) vol = this.collectDeps(na.ast, na.scopeSheet, deps, seenNames) || vol;
      } else if (n.k === "fn" && VOLATILE_FNS.has(n.name)) vol = true;
    });
    return vol;
  }

  private register(s: number, r: number, c: number, src: string) {
    const k = cellKey(s, r, c);
    let ast: Node | null = null;
    let error: FErr | undefined;
    try { ast = parseFormula(src); } catch (e) { error = e instanceof FormulaSyntaxError ? ERR.NAME : ERR.VALUE; }
    const deps: Dep[] = [];
    const volatile = ast ? this.collectDeps(ast, s, deps, new Set()) : false;
    let unsupported = false;
    if (ast) walk(ast, (n) => { if (n.k === "fn" && !FUNCTIONS.has(n.name)) unsupported = true; });
    const p: Parsed = { src, ast, error, deps, volatile, unsupported, entries: [], cells: [] };
    for (const d of deps) {
      if (d.r1 === d.r2 && d.c1 === d.c2) {
        const pk = cellKey(d.s, d.r1, d.c1);
        let set = this.cellRev.get(pk);
        if (!set) { set = new Set(); this.cellRev.set(pk, set); }
        set.add(k);
        p.cells.push(pk);
      } else {
        const e: RangeEntry = { ...d, dep: k, dead: false };
        p.entries.push(e);
        while (this.colRev.length <= d.s) { this.colRev.push(new Map()); this.wideRev.push([]); }
        if (d.c2 - d.c1 < NARROW) {
          const map = this.colRev[d.s];
          for (let cc = d.c1; cc <= d.c2; cc++) {
            let arr = map.get(cc);
            if (!arr) { arr = []; map.set(cc, arr); }
            arr.push(e);
          }
        } else this.wideRev[d.s].push(e);
      }
    }
    if (volatile) this.volatileCells.add(k);
    this.parsed.set(k, p);
  }

  private unregister(k: number) {
    const p = this.parsed.get(k);
    if (!p) return;
    for (const pk of p.cells) {
      const set = this.cellRev.get(pk);
      if (set) { set.delete(k); if (!set.size) this.cellRev.delete(pk); }
    }
    for (const e of p.entries) { e.dead = true; this.deadCount++; }
    this.volatileCells.delete(k);
    this.parsed.delete(k);
    if (this.deadCount > 50_000) this.compact();
  }

  private compact() {
    for (const map of this.colRev) for (const [c, arr] of map) {
      const live = arr.filter((e) => !e.dead);
      if (live.length) map.set(c, live); else map.delete(c);
    }
    this.wideRev = this.wideRev.map((arr) => arr.filter((e) => !e.dead));
    this.deadCount = 0;
  }

  private dependentsOf(k: number, out: (d: number) => void) {
    const set = this.cellRev.get(k);
    if (set) for (const d of set) out(d);
    const { s, r, c } = unKey(k);
    const arr = this.colRev[s]?.get(c);
    if (arr) for (const e of arr) if (!e.dead && r >= e.r1 && r <= e.r2) out(e.dep);
    const wide = this.wideRev[s];
    if (wide) for (const e of wide) if (!e.dead && r >= e.r1 && r <= e.r2 && c >= e.c1 && c <= e.c2) out(e.dep);
  }

  /**
   * Notifica que han canviat aquestes cel·les (valor o fórmula). Actualitza
   * l'índex i invalida tot el que en depèn (transitivament) i les volàtils.
   */
  invalidate(cells: { s: number; r: number; c: number }[]) {
    this.matCache.clear();
    const queue: number[] = [];
    for (const { s, r, c } of cells) {
      const k = cellKey(s, r, c);
      const cell = this.book.sheets[s]?.get(r, c);
      const p = this.parsed.get(k);
      if (p && p.src !== cell?.f) this.unregister(k);
      if (cell?.f !== undefined && (!p || p.src !== cell.f)) this.register(s, r, c, cell.f);
      this.values.delete(k);
      queue.push(k);
    }
    for (const v of this.volatileCells) { this.values.delete(v); queue.push(v); }
    const seen = new Set<number>(queue);
    let budget = 200_000;
    while (queue.length) {
      const k = queue.pop()!;
      this.dependentsOf(k, (d) => {
        if (seen.has(d)) return;
        seen.add(d);
        this.values.delete(d);
        queue.push(d);
      });
      if (--budget <= 0) { this.values.clear(); return; }
    }
  }

  /** Esborra tots els resultats (recalcular tot, p. ex. F9 o canvi de noms). */
  recalcAll() {
    this.matCache.clear();
    this.namesAst.clear();
    this.values.clear();
  }

  /** Calcula totes les fórmules del llibre (abans de desar). */
  computeAll() {
    for (const k of this.parsed.keys()) {
      if (this.values.has(k)) continue;
      const { s, r, c } = unKey(k);
      this.getValue(s, r, c);
    }
  }

  /** Cel·les amb fórmula (claus) que depenen directament de la cel·la (per rastrejar dependents). */
  directDependents(s: number, r: number, c: number): { s: number; r: number; c: number }[] {
    const out: number[] = [];
    this.dependentsOf(cellKey(s, r, c), (d) => out.push(d));
    return [...new Set(out)].map(unKey);
  }

  /** Rangs dels quals depèn una fórmula (rastrejar precedents). */
  precedents(s: number, r: number, c: number): Dep[] {
    return this.parsed.get(cellKey(s, r, c))?.deps ?? [];
  }

  // ─── Avaluació ────────────────────────────────────────────────────────────

  /** Limita el treball de càlcul (cel·les visitades i mil·lisegons). null = sense límit. */
  setBudget(cells: number | null, ms?: number) {
    this.budget = cells === null ? null : { left: cells, deadline: Date.now() + (ms ?? 10_000) };
  }

  private charge(n: number) {
    const b = this.budget;
    if (!b) return;
    b.left -= n;
    if (b.left < 0 || Date.now() > b.deadline) throw new BudgetExceeded();
  }

  /** Valor calculat d'una cel·la. */
  getValue(s: number, r: number, c: number): Scalar {
    const sheet = this.book.sheets[s];
    if (!sheet) return ERR.REF;
    const cell = sheet.get(r, c);
    if (!cell) return null;
    if (cell.f === undefined) return cellScalar(cell);
    const k = cellKey(s, r, c);
    const cached = this.values.get(k);
    if (cached !== undefined) return cached;
    if (this.depth > 0) return this.compute(k, s, r, c, cell);
    // Nivell superior: gestionar ajornaments (cadenes molt llargues)
    const stack: number[] = [k];
    const onStack = new Set<number>([k]);
    let guard = 0;
    while (stack.length) {
      const top = stack[stack.length - 1];
      if (this.values.has(top)) { stack.pop(); onStack.delete(top); continue; }
      const t = unKey(top);
      const tc = this.book.sheets[t.s]?.get(t.r, t.c);
      if (!tc || tc.f === undefined) { stack.pop(); onStack.delete(top); continue; }
      try {
        this.compute(top, t.s, t.r, t.c, tc);
        stack.pop();
        onStack.delete(top);
      } catch (e) {
        if (!(e instanceof Defer)) throw e;
        this.depth = 0;
        this.evaluating.clear();
        if (onStack.has(e.key)) { this.values.set(e.key, ERR.CIRC); continue; }
        stack.push(e.key);
        onStack.add(e.key);
      }
      if (++guard > 5_000_000) break;
    }
    return this.values.get(k) ?? ERR.CIRC;
  }

  private compute(k: number, s: number, r: number, c: number, cell: CellModel): Scalar {
    if (this.evaluating.has(k)) { this.circHits++; return ERR.CIRC; }
    this.charge(1);
    if (this.depth >= MAX_DEPTH) throw new Defer(k);
    let p = this.parsed.get(k);
    if (!p || p.src !== cell.f) { if (p) this.unregister(k); this.register(s, r, c, cell.f!); p = this.parsed.get(k)!; }
    this.evaluating.add(k);
    this.depth++;
    let val: Scalar;
    try {
      // Funcions no implementades o sintaxi no admesa (refs estructurades Taula1[X]…):
      // es manté el resultat desat al fitxer
      if ((p.unsupported || p.error || !p.ast) && cell.v !== null && cell.v !== undefined) val = cellScalar(cell);
      else if (p.error || !p.ast) val = p.error ?? ERR.NAME;
      else {
        const ctx = this.makeCtx(s, r, c);
        val = this.topScalar(this.evalNode(p.ast, ctx), ctx);
      }
    } catch (e) {
      // Desbordament de pila (recursió patològica): error de cel·la en lloc d'excepció
      if (e instanceof Defer || e instanceof BudgetExceeded || !(e instanceof RangeError)) throw e;
      val = ERR.CIRC;
    } finally {
      this.evaluating.delete(k);
      this.depth--;
    }
    this.values.set(k, val);
    return val;
  }

  /** Avalua una fórmula ad hoc en el context d'una cel·la (format condicional, validació…). */
  evaluate(formula: string, s: number, r: number, c: number): Scalar {
    let ast: Node;
    try { ast = parseFormula(formula.replace(/^=/, "")); } catch { return ERR.NAME; }
    const ctx = this.makeCtx(s, r, c);
    try {
      return this.topScalar(this.evalNode(ast, ctx), ctx);
    } catch (e) {
      if (e instanceof FErr) return e;
      return ERR.VALUE;
    }
  }

  /** Avalua un rang de text ("Full1!A1:B3") i en retorna la matriu de valors. */
  evaluateRange(text: string, s: number): Scalar[][] | null {
    const ctx = this.makeCtx(s, 0, 0);
    const ref = ctx.parseRef(text);
    if (!ref) return null;
    return this.toMatrix(ref);
  }

  private topScalar(res: EvalResult, ctx: Ctx): Scalar {
    let v: Scalar;
    if (isRef(res)) {
      // Intersecció implícita; si no n'hi ha, el primer valor (com el desbordament d'Excel 365)
      const x = this.intersectOrNone(res, ctx);
      v = x === NONE ? this.getValue(res.sheet, res.r1, res.c1) : x;
    }
    else if (isMatrix(res)) v = res.data[0]?.[0] ?? ERR.CALC;
    else v = res;
    return v === null ? 0 : v;
  }

  /** Intersecció implícita d'un rang amb la fila/columna de la cel·la */
  private intersect(ref: RangeRef, ctx: Ctx): Scalar {
    const x = this.intersectOrNone(ref, ctx);
    return x === NONE ? ERR.VALUE : x;
  }

  private intersectOrNone(ref: RangeRef, ctx: Ctx): Scalar | typeof NONE {
    if (ref.r1 === ref.r2 && ref.c1 === ref.c2) return this.getValue(ref.sheet, ref.r1, ref.c1);
    if (ref.c1 === ref.c2 && ctx.r >= ref.r1 && ctx.r <= ref.r2 && ctx.s === ref.sheet) return this.getValue(ref.sheet, ctx.r, ref.c1);
    if (ref.r1 === ref.r2 && ctx.c >= ref.c1 && ctx.c <= ref.c2 && ctx.s === ref.sheet) return this.getValue(ref.sheet, ref.r1, ctx.c);
    return NONE;
  }

  /**
   * Limita rangs de columnes/files senceres a la part utilitzada. El límit és el mateix
   * per a tots els fulls (el màxim utilitzat del llibre) perquè rangs aparellats de fulls
   * diferents (SUMIFS(B:B;'Full 2'!A:A;…)) tinguin la mateixa mida.
   */
  clampRef(ref: RangeRef): RangeRef {
    const sh = this.book.sheets[ref.sheet];
    if (!sh) return ref;
    let { r2, c2 } = ref;
    if (r2 - ref.r1 + 1 > 4096) {
      const used = this.maxUsed("rows");
      if (r2 >= used) r2 = Math.max(ref.r1, used - 1);
    }
    if (c2 - ref.c1 + 1 > 256) {
      const used = this.maxUsed("cols");
      if (c2 >= used) c2 = Math.max(ref.c1, used - 1);
    }
    return r2 === ref.r2 && c2 === ref.c2 ? ref : { ...ref, r2, c2 };
  }

  private maxUsed(axis: "rows" | "cols"): number {
    let m = 0;
    for (const sh of this.book.sheets) { const u = axis === "rows" ? sh.usedRows : sh.usedCols; if (u > m) m = u; }
    return m;
  }

  toMatrix(x: EvalResult): Scalar[][] {
    if (isMatrix(x)) return x.data;
    if (!isRef(x)) return [[x]];
    const ref = this.clampRef(x);
    const sh = this.book.sheets[ref.sheet];
    if (!sh) throw ERR.REF;
    const rows = ref.r2 - ref.r1 + 1, cols = ref.c2 - ref.c1 + 1;
    if (rows * cols > 5_000_000) throw ERR.NUM;
    this.charge(rows * cols);
    const key = `${ref.sheet}:${ref.r1}:${ref.c1}:${ref.r2}:${ref.c2}`;
    const hit = this.matCache.get(key);
    if (hit) return hit;
    const circBefore = this.circHits;
    const out: Scalar[][] = new Array(rows);
    for (let i = 0; i < rows; i++) out[i] = new Array(cols).fill(null);
    sh.each(ref.r1, ref.c1, ref.r2, ref.c2, (r, c, cell) => {
      out[r - ref.r1][c - ref.c1] = cell.f !== undefined ? this.getValue(ref.sheet, r, c) : cellScalar(cell);
    });
    // Memòria cau per a la resta de fórmules (VLOOKUP/SUMIF repetits sobre el mateix rang)
    if (this.circHits === circBefore && rows * cols >= 16) {
      if (this.matCache.size > 2000) this.matCache.clear();
      this.matCache.set(key, out);
    }
    return out;
  }

  private eachValue(x: EvalResult, cb: (v: Scalar, fromRef: boolean) => void) {
    if (isMatrix(x)) { for (const row of x.data) for (const v of row) cb(v, false); return; }
    if (!isRef(x)) { cb(x, false); return; }
    const sh = this.book.sheets[x.sheet];
    if (!sh) throw ERR.REF;
    this.charge(1);
    let visited = 0;
    sh.each(x.r1, x.c1, x.r2, x.c2, (r, c, cell) => {
      if (++visited >= 1024) { this.charge(visited); visited = 0; }
      const v = cell.f !== undefined ? this.getValue(x.sheet, r, c) : cellScalar(cell);
      if (v !== null) cb(v, true);
    });
    this.charge(visited);
  }

  private makeCtx(s: number, r: number, c: number): Ctx {
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    const self = this;
    const ctx: Ctx = {
      s, r, c,
      scalar(x) {
        if (isRef(x)) return self.intersect(x, ctx);
        if (isMatrix(x)) return x.data[0]?.[0] ?? null;
        return x;
      },
      matrix: (x) => self.toMatrix(x),
      each: (x, cb) => self.eachValue(x, cb),
      cell: (si, ri, ci) => self.getValue(si, ri, ci),
      formula: (si, ri, ci) => self.book.sheets[si]?.get(ri, ci)?.f,
      evalNode: (n) => self.evalNode(n, ctx),
      sheetIndex: (name) => self.book.sheetIndex(name),
      sheetName: (i) => self.book.sheets[i]?.name ?? "",
      parseRef(text) {
        const { sheet, range } = splitSheetRef(text);
        const si = sheet !== undefined ? self.book.sheetIndex(sheet) : s;
        if (si < 0) return null;
        const rg = parseRange(range);
        if (rg) return { kind: "ref", sheet: si, ...rg };
        // Nom definit
        const na = self.nameAst(range, si);
        if (na?.ast) {
          const res = self.evalNode(na.ast, self.makeCtx(na.scopeSheet, r, c));
          return isRef(res) ? res : null;
        }
        return null;
      },
      rowHidden(si, ri, includeManual) {
        const m = self.book.sheets[si]?.meta;
        if (!m?.hiddenRows?.length) return false;
        const info = hiddenInfo(m);
        if (!info.set.has(ri)) return false;
        // Les files amagades dins el rang del filtre automàtic (amb criteris actius) són del filtre
        if (includeManual) return true;
        return !!info.af && ri > info.af.r1 && ri <= info.af.r2;
      },
      usedRows: (si) => self.book.sheets[si]?.usedRows ?? 0,
      usedCols: (si) => self.book.sheets[si]?.usedCols ?? 0,
    };
    return ctx;
  }

  evalNode(n: Node, ctx: Ctx): EvalResult {
    switch (n.k) {
      case "num": return n.v;
      case "str": return n.v;
      case "bool": return n.v;
      case "err": return errFromCode(n.v);
      case "missing": return null;
      case "ref": {
        const si = n.sheet !== undefined ? this.book.sheetIndex(n.sheet) : ctx.s;
        if (si < 0) return ERR.REF;
        return { kind: "ref", sheet: si, r1: Math.min(n.r1, n.r2), c1: Math.min(n.c1, n.c2), r2: Math.max(n.r1, n.r2), c2: Math.max(n.c1, n.c2) };
      }
      case "name": {
        const si = n.sheet !== undefined ? this.book.sheetIndex(n.sheet) : ctx.s;
        const na = this.nameAst(n.name, si < 0 ? ctx.s : si);
        if (!na) return ERR.NAME;
        if (!na.ast) return ERR.REF;
        // Nom que es refereix a si mateix (X = X+1): circular
        const key = `${na.scopeSheet}!${n.name.toLowerCase()}`;
        if (this.namesEvaluating.has(key)) return ERR.CIRC;
        this.namesEvaluating.add(key);
        try {
          return this.evalNode(na.ast, na.scopeSheet === ctx.s ? ctx : this.makeCtx(na.scopeSheet, ctx.r, ctx.c));
        } finally {
          this.namesEvaluating.delete(key);
        }
      }
      case "arr": return matrix(n.rows.map((row) => row.map((x) => this.evalNode(x, ctx) as Scalar)));
      case "un": {
        const a = this.evalNode(n.a, ctx);
        return this.unary(a, ctx, (v) => (n.op === "-" ? -toNum(v) : toNum(v)));
      }
      case "pct": {
        const a = this.evalNode(n.a, ctx);
        return this.unary(a, ctx, (v) => toNum(v) / 100);
      }
      case "bin": {
        if (n.op === ":") {
          const a = this.evalNode(n.a, ctx), b = this.evalNode(n.b, ctx);
          if (a instanceof FErr) return a;
          if (b instanceof FErr) return b;
          if (!isRef(a) || !isRef(b) || a.sheet !== b.sheet) return ERR.VALUE;
          return { kind: "ref", sheet: a.sheet, r1: Math.min(a.r1, b.r1), c1: Math.min(a.c1, b.c1), r2: Math.max(a.r2, b.r2), c2: Math.max(a.c2, b.c2) };
        }
        return this.binary(n.op, this.evalNode(n.a, ctx), this.evalNode(n.b, ctx), ctx);
      }
      case "fn": {
        const spec = FUNCTIONS.get(n.name);
        if (!spec) return ERR.NAME;
        if (n.args.length < spec.min || n.args.length > spec.max) return ERR.VALUE;
        try {
          if (spec.lazy) return spec.lazy(n.args, ctx);
          const args = n.args.map((a) => this.evalNode(a, ctx));
          // Arguments omesos al final («SUM(A1,)») compten com a buits; els absents com undefined
          return spec.fn!(args, ctx);
        } catch (e) {
          if (e instanceof Defer) throw e;
          if (e instanceof FErr) return e;
          if (e instanceof RangeError) throw e;
          return ERR.VALUE;
        }
      }
    }
  }

  private unary(a: EvalResult, ctx: Ctx, f: (v: Scalar) => number): EvalResult {
    if (isRef(a) && (a.r1 !== a.r2 || a.c1 !== a.c2)) a = matrix(this.toMatrix(a));
    if (isMatrix(a)) return matrix(a.data.map((row) => row.map((v) => safe(() => f(v)))));
    const v = isRef(a) ? this.getValue(a.sheet, a.r1, a.c1) : a;
    return safe(() => f(v));
  }

  private binary(op: string, a: EvalResult, b: EvalResult, ctx: Ctx): EvalResult {
    const asArr = (x: EvalResult): Matrix | Scalar => {
      if (isRef(x)) {
        if (x.r1 === x.r2 && x.c1 === x.c2) return this.getValue(x.sheet, x.r1, x.c1);
        return matrix(this.toMatrix(x));
      }
      return x;
    };
    const A = asArr(a), B = asArr(b);
    if (isMatrix(A) || isMatrix(B)) {
      const ma = isMatrix(A) ? A.data : [[A as Scalar]];
      const mb = isMatrix(B) ? B.data : [[B as Scalar]];
      const rows = Math.max(ma.length, mb.length);
      const cols = Math.max(ma[0]?.length ?? 0, mb[0]?.length ?? 0);
      const pick = (m: Scalar[][], r: number, c: number): Scalar => {
        const row = m.length === 1 ? m[0] : m[r];
        if (!row) return ERR.NA;
        const v = row.length === 1 ? row[0] : row[c];
        return v === undefined ? ERR.NA : v;
      };
      const out: Scalar[][] = [];
      for (let r = 0; r < rows; r++) {
        const row: Scalar[] = [];
        for (let c = 0; c < cols; c++) row.push(scalarOp(op, pick(ma, r, c), pick(mb, r, c)));
        out.push(row);
      }
      void ctx;
      return matrix(out);
    }
    return scalarOp(op, A as Scalar, B as Scalar);
  }
}

type Ctx = FnCtx;

function safe(f: () => number): Scalar {
  try {
    const n = f();
    return isFinite(n) ? n : ERR.NUM;
  } catch (e) {
    if (e instanceof FErr) return e;
    throw e;
  }
}

export function scalarOp(op: string, a: Scalar, b: Scalar): Scalar {
  if (a instanceof FErr) return a;
  if (b instanceof FErr) return b;
  try {
    switch (op) {
      case "+": case "-": {
        const x = toNum(a), y = toNum(b);
        const r = op === "+" ? x + y : x - y;
        // Com Excel: una resta que s'anul·la (0,3-0,2-0,1) dona exactament 0
        if (r !== 0 && Math.abs(r) < 1e-15 * Math.max(Math.abs(x), Math.abs(y))) return 0;
        return num(r);
      }
      case "*": return num(toNum(a) * toNum(b));
      case "/": { const d = toNum(b); const n = toNum(a); if (d === 0) return ERR.DIV0; return num(n / d); }
      case "^": {
        const x = toNum(a), y = toNum(b);
        if (x === 0 && y === 0) return ERR.NUM;
        if (x === 0 && y < 0) return ERR.DIV0;
        return num(Math.pow(x, y));
      }
      case "&": return toStr(a) + toStr(b);
      case "=": return eqCompare(a, b) === 0;
      case "<>": return eqCompare(a, b) !== 0;
      case "<": return compare(a, b) < 0;
      case ">": return compare(a, b) > 0;
      case "<=": return compare(a, b) <= 0;
      case ">=": return compare(a, b) >= 0;
      default: return ERR.VALUE;
    }
  } catch (e) {
    if (e instanceof FErr) return e;
    throw e;
  }
}

function eqCompare(a: Scalar, b: Scalar): number {
  // Igualtat amb tolerància de coma flotant (0,1+0,2 = 0,3)
  if (typeof a === "number" && typeof b === "number") {
    if (a === b) return 0;
    const diff = Math.abs(a - b);
    if (diff <= 1e-15 * Math.max(Math.abs(a), Math.abs(b))) return 0;
    return a < b ? -1 : 1;
  }
  return compare(a, b);
}

function num(n: number): Scalar {
  if (!isFinite(n)) return ERR.NUM;
  return n;
}

/** Converteix el resultat d'una fórmula en el valor que es desa a la cel·la. */
export function scalarToCell(v: Scalar): { v: string | number | boolean | null; t?: "n" | "s" | "b" | "e" } {
  if (v instanceof FErr) return { v: v.code, t: "e" };
  if (typeof v === "number") return { v, t: "n" };
  if (typeof v === "boolean") return { v, t: "b" };
  if (typeof v === "string") return { v, t: "s" };
  return { v: null };
}

