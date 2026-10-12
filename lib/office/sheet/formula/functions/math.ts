import { ERR, FErr, isRef, matrix, type EvalResult, type Scalar } from "../types";
import { criteria, ensureFinite, num, numbers, sameShape } from "./helpers";
import { def, type FnCtx, type FnSpec } from "./spec";

const M = "math" as const;

function round(n: number, d: number, mode: "round" | "up" | "down"): number {
  const f = Math.pow(10, d);
  // Correcció d'errors de coma flotant a 15 xifres significatives (2,675 → 2,68)
  const x = Number((Math.abs(n) * f).toPrecision(15));
  const r = mode === "round" ? Math.round(x) : mode === "up" ? Math.ceil(x) : Math.floor(x);
  return Math.sign(n) * r / f;
}

function gcd2(a: number, b: number): number { a = Math.abs(a); b = Math.abs(b); while (b) { [a, b] = [b, a % b]; } return a; }

function fact(n: number): number {
  if (n < 0) throw ERR.NUM;
  n = Math.floor(n);
  if (n > 170) throw ERR.NUM;
  let r = 1;
  for (let i = 2; i <= n; i++) r *= i;
  return r;
}

function combin(n: number, k: number): number {
  n = Math.floor(n); k = Math.floor(k);
  if (n < 0 || k < 0 || k > n) throw ERR.NUM;
  let r = 1;
  for (let i = 1; i <= k; i++) r = r * (n - k + i) / i;
  return Math.round(r);
}

/** Recull parells (rang de criteri, matcher) per a les funcions *IFS */
export function ifsMask(ctx: FnCtx, pairs: EvalResult[], shape?: Scalar[][]): { mask: boolean[][]; rows: number; cols: number } {
  if (pairs.length % 2 !== 0 || !pairs.length) throw ERR.VALUE;
  let rows = shape?.length ?? -1, cols = shape?.[0]?.length ?? -1;
  let mask: boolean[][] | null = null;
  for (let i = 0; i < pairs.length; i += 2) {
    const rg = ctx.matrix(pairs[i]);
    const m = criteria(ctx.scalar(pairs[i + 1]));
    if (rows < 0) { rows = rg.length; cols = rg[0]?.length ?? 0; }
    if (rg.length !== rows || (rg[0]?.length ?? 0) !== cols) throw ERR.VALUE;
    if (!mask) mask = rg.map((row) => row.map((v) => m(v)));
    else for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) if (mask[r][c] && !m(rg[r][c])) mask[r][c] = false;
  }
  return { mask: mask!, rows, cols };
}

/** SUMIF/AVERAGEIF: rang de suma de la mateixa mida que el de criteri, començant a la seva cantonada */
export function resizedRange(ctx: FnCtx, base: EvalResult, like: Scalar[][]): Scalar[][] {
  if (isRef(base)) {
    const ref = { ...base, r2: base.r1 + like.length - 1, c2: base.c1 + (like[0]?.length ?? 1) - 1 };
    return ctx.matrix(ref);
  }
  return ctx.matrix(base);
}

function subtotal(fnNum: number, ctx: FnCtx, refs: EvalResult[]): EvalResult {
  // Ignora les cel·les que ja contenen SUBTOTAL (per no comptar dues vegades)
  const vals: EvalResult[] = refs.map((rf) => {
    if (!isRef(rf)) return rf;
    const manual = fnNum > 100;
    const m = ctx.matrix(rf).map((row, i) => ctx.rowHidden(rf.sheet, rf.r1 + i, manual) ? row.map(() => null) : row.map((v, j) => {
      const f = ctx.formula(rf.sheet, rf.r1 + i, rf.c1 + j);
      return f && /^\s*SUBTOTAL\s*\(/i.test(f) ? null : v;
    }));
    return matrix(m);
  });
  const f = fnNum > 100 ? fnNum - 100 : fnNum;
  const name = ["", "AVERAGE", "COUNT", "COUNTA", "MAX", "MIN", "PRODUCT", "STDEV", "STDEVP", "SUM", "VAR", "VARP"][f];
  if (!name) throw ERR.VALUE;
  const spec = SUBTOTAL_TARGETS.get(name);
  if (!spec?.fn) throw ERR.VALUE;
  return spec.fn(vals, ctx);
}

export const SUBTOTAL_TARGETS = new Map<string, FnSpec>();

const trig = (name: string, desc: string, f: (x: number) => number): FnSpec =>
  def(name, M, desc, ["nombre"], (a, ctx) => ensureFinite(f(num(ctx, a[0]))));

export const MATH_FUNCTIONS: FnSpec[] = [
  def("SUM", M, "Suma tots els nombres d'un rang o d'una llista de valors.", ["nombre1", "[nombre2]", "…"], (a, ctx) => {
    let s = 0;
    for (const n of numbers(ctx, a)) s += n;
    return s;
  }),
  def("SUMIF", M, "Suma les cel·les que compleixen un criteri.", ["rang", "criteri", "[rang_suma]"], (a, ctx) => {
    const rg = ctx.matrix(a[0]);
    const m = criteria(ctx.scalar(a[1]));
    const sumR = a[2] !== undefined && a[2] !== null ? resizedRange(ctx, a[2], rg) : rg;
    let s = 0;
    for (let r = 0; r < rg.length; r++) for (let c = 0; c < rg[r].length; c++) {
      if (!m(rg[r][c])) continue;
      const v = sumR[r]?.[c];
      if (v instanceof FErr) throw v;
      if (typeof v === "number") s += v;
    }
    return s;
  }),
  def("SUMIFS", M, "Suma les cel·les que compleixen diversos criteris.", ["rang_suma", "rang_criteri1", "criteri1", "[rang_criteri2]", "[criteri2]", "…"], (a, ctx) => {
    const sumR = ctx.matrix(a[0]);
    const { mask } = ifsMask(ctx, a.slice(1), sumR);
    let s = 0;
    for (let r = 0; r < sumR.length; r++) for (let c = 0; c < sumR[r].length; c++) {
      if (!mask[r][c]) continue;
      const v = sumR[r][c];
      if (v instanceof FErr) throw v;
      if (typeof v === "number") s += v;
    }
    return s;
  }, { min: 3 }),
  def("SUMPRODUCT", M, "Multiplica els elements corresponents de les matrius i en retorna la suma.", ["matriu1", "[matriu2]", "…"], (a, ctx) => {
    const ms = a.map((x) => ctx.matrix(x));
    const first = ms[0];
    for (const m of ms) if (!sameShape(m, first)) throw ERR.VALUE;
    let s = 0;
    for (let r = 0; r < first.length; r++) for (let c = 0; c < first[r].length; c++) {
      let p = 1;
      for (const m of ms) {
        const v = m[r][c];
        if (v instanceof FErr) throw v;
        p *= typeof v === "number" ? v : 0;
      }
      s += p;
    }
    return s;
  }),
  def("SUMSQ", M, "Suma dels quadrats dels arguments.", ["nombre1", "[nombre2]", "…"], (a, ctx) => numbers(ctx, a).reduce((s, n) => s + n * n, 0)),
  def("SUMX2MY2", M, "Suma de la diferència dels quadrats dels valors corresponents de dues matrius.", ["matriu_x", "matriu_y"], (a, ctx) => pairSum(ctx, a, (x, y) => x * x - y * y)),
  def("SUMX2PY2", M, "Suma de la suma dels quadrats dels valors corresponents de dues matrius.", ["matriu_x", "matriu_y"], (a, ctx) => pairSum(ctx, a, (x, y) => x * x + y * y)),
  def("SUMXMY2", M, "Suma dels quadrats de les diferències dels valors corresponents de dues matrius.", ["matriu_x", "matriu_y"], (a, ctx) => pairSum(ctx, a, (x, y) => (x - y) * (x - y))),
  def("PRODUCT", M, "Multiplica tots els nombres.", ["nombre1", "[nombre2]", "…"], (a, ctx) => {
    const ns = numbers(ctx, a);
    return ns.length ? ns.reduce((p, n) => p * n, 1) : 0;
  }),
  def("ROUND", M, "Arrodoneix un nombre al nombre de decimals indicat.", ["nombre", "decimals"], (a, ctx) => round(num(ctx, a[0]), Math.trunc(num(ctx, a[1])), "round")),
  def("ROUNDUP", M, "Arrodoneix un nombre cap amunt (allunyant-se de zero).", ["nombre", "decimals"], (a, ctx) => round(num(ctx, a[0]), Math.trunc(num(ctx, a[1])), "up")),
  def("ROUNDDOWN", M, "Arrodoneix un nombre cap avall (cap a zero).", ["nombre", "decimals"], (a, ctx) => round(num(ctx, a[0]), Math.trunc(num(ctx, a[1])), "down")),
  def("MROUND", M, "Arrodoneix un nombre al múltiple desitjat.", ["nombre", "múltiple"], (a, ctx) => {
    const n = num(ctx, a[0]), m = num(ctx, a[1]);
    if (m === 0) return 0;
    if (n * m < 0) throw ERR.NUM;
    return round(n / m, 0, "round") * m;
  }),
  def("INT", M, "Arrodoneix un nombre a l'enter inferior més proper.", ["nombre"], (a, ctx) => Math.floor(num(ctx, a[0]))),
  def("TRUNC", M, "Trunca un nombre a un enter o a un nombre de decimals.", ["nombre", "[decimals]"], (a, ctx) => round(num(ctx, a[0]), Math.trunc(num(ctx, a[1], 0)), "down")),
  def("MOD", M, "Residu de la divisió (amb el signe del divisor).", ["nombre", "divisor"], (a, ctx) => {
    const n = num(ctx, a[0]), d = num(ctx, a[1]);
    if (d === 0) throw ERR.DIV0;
    const r = n - d * Math.floor(n / d);
    return Math.abs(r) < 1e-12 ? 0 : r;
  }),
  def("QUOTIENT", M, "Part entera d'una divisió.", ["numerador", "denominador"], (a, ctx) => {
    const d = num(ctx, a[1]);
    if (d === 0) throw ERR.DIV0;
    return Math.trunc(num(ctx, a[0]) / d);
  }),
  def("ABS", M, "Valor absolut d'un nombre.", ["nombre"], (a, ctx) => Math.abs(num(ctx, a[0]))),
  def("SIGN", M, "Signe d'un nombre: 1, 0 o -1.", ["nombre"], (a, ctx) => Math.sign(num(ctx, a[0]))),
  def("POWER", M, "Eleva un nombre a una potència.", ["nombre", "potència"], (a, ctx) => {
    const b = num(ctx, a[0]), e = num(ctx, a[1]);
    if (b === 0 && e === 0) throw ERR.NUM;
    if (b === 0 && e < 0) throw ERR.DIV0;
    return ensureFinite(Math.pow(b, e));
  }),
  def("SQRT", M, "Arrel quadrada.", ["nombre"], (a, ctx) => { const n = num(ctx, a[0]); if (n < 0) throw ERR.NUM; return Math.sqrt(n); }),
  def("SQRTPI", M, "Arrel quadrada de (nombre × π).", ["nombre"], (a, ctx) => { const n = num(ctx, a[0]); if (n < 0) throw ERR.NUM; return Math.sqrt(n * Math.PI); }),
  def("EXP", M, "e elevat a la potència indicada.", ["nombre"], (a, ctx) => ensureFinite(Math.exp(num(ctx, a[0])))),
  def("LN", M, "Logaritme natural.", ["nombre"], (a, ctx) => { const n = num(ctx, a[0]); if (n <= 0) throw ERR.NUM; return Math.log(n); }),
  def("LOG", M, "Logaritme en la base indicada (10 per defecte).", ["nombre", "[base]"], (a, ctx) => {
    const n = num(ctx, a[0]), b = num(ctx, a[1], 10);
    if (n <= 0 || b <= 0) throw ERR.NUM;
    if (b === 1) throw ERR.DIV0;
    return Math.log(n) / Math.log(b);
  }),
  def("LOG10", M, "Logaritme en base 10.", ["nombre"], (a, ctx) => { const n = num(ctx, a[0]); if (n <= 0) throw ERR.NUM; return Math.log10(n); }),
  def("PI", M, "El valor de π (3,14159265358979).", [], () => Math.PI),
  def("RAND", M, "Nombre aleatori entre 0 i 1.", [], () => Math.random(), { volatile: true }),
  def("RANDBETWEEN", M, "Enter aleatori entre dos valors.", ["inferior", "superior"], (a, ctx) => {
    const lo = Math.ceil(num(ctx, a[0])), hi = Math.floor(num(ctx, a[1]));
    if (lo > hi) throw ERR.NUM;
    return lo + Math.floor(Math.random() * (hi - lo + 1));
  }, { volatile: true }),
  def("CEILING", M, "Arrodoneix cap amunt al múltiple de la xifra significativa.", ["nombre", "[xifra_significativa]"], (a, ctx) => {
    const n = num(ctx, a[0]), s = num(ctx, a[1], 1);
    if (s === 0) return 0;
    if (n > 0 && s < 0) throw ERR.NUM;
    return Math.ceil(n / s - 1e-12) * s;
  }),
  def("CEILING.MATH", M, "Arrodoneix cap amunt a l'enter o múltiple més proper.", ["nombre", "[xifra_significativa]", "[mode]"], (a, ctx) => {
    const n = num(ctx, a[0]), s = Math.abs(num(ctx, a[1], 1)) || 1, mode = num(ctx, a[2], 0);
    if (n < 0 && mode) return -Math.ceil(-n / s - 1e-12) * s;
    return Math.ceil(n / s - 1e-12) * s;
  }),
  def("FLOOR", M, "Arrodoneix cap avall al múltiple de la xifra significativa.", ["nombre", "[xifra_significativa]"], (a, ctx) => {
    const n = num(ctx, a[0]), s = num(ctx, a[1], 1);
    if (s === 0) throw ERR.DIV0;
    if (n > 0 && s < 0) throw ERR.NUM;
    return Math.floor(n / s + 1e-12) * s;
  }),
  def("FLOOR.MATH", M, "Arrodoneix cap avall a l'enter o múltiple més proper.", ["nombre", "[xifra_significativa]", "[mode]"], (a, ctx) => {
    const n = num(ctx, a[0]), s = Math.abs(num(ctx, a[1], 1)) || 1, mode = num(ctx, a[2], 0);
    if (n < 0 && mode) return -Math.floor(-n / s + 1e-12) * s;
    return Math.floor(n / s + 1e-12) * s;
  }),
  def("EVEN", M, "Arrodoneix cap amunt al parell més proper.", ["nombre"], (a, ctx) => {
    const n = num(ctx, a[0]);
    const r = Math.ceil(Math.abs(n) / 2) * 2;
    return n < 0 ? -r : r;
  }),
  def("ODD", M, "Arrodoneix cap amunt al senar més proper.", ["nombre"], (a, ctx) => {
    const n = num(ctx, a[0]);
    let r = Math.ceil(Math.abs(n));
    if (r % 2 === 0) r += 1;
    return n < 0 ? -r : r;
  }),
  def("FACT", M, "Factorial d'un nombre.", ["nombre"], (a, ctx) => fact(num(ctx, a[0]))),
  def("FACTDOUBLE", M, "Doble factorial d'un nombre.", ["nombre"], (a, ctx) => {
    let n = Math.floor(num(ctx, a[0]));
    if (n < -1) throw ERR.NUM;
    let r = 1;
    while (n > 1) { r *= n; n -= 2; }
    return r;
  }),
  def("COMBIN", M, "Nombre de combinacions d'elements.", ["nombre", "nombre_triat"], (a, ctx) => combin(num(ctx, a[0]), num(ctx, a[1]))),
  def("PERMUT", M, "Nombre de permutacions d'elements.", ["nombre", "nombre_triat"], (a, ctx) => {
    const n = Math.floor(num(ctx, a[0])), k = Math.floor(num(ctx, a[1]));
    if (n < 0 || k < 0 || k > n) throw ERR.NUM;
    let r = 1;
    for (let i = n - k + 1; i <= n; i++) r *= i;
    return r;
  }),
  def("GCD", M, "Màxim comú divisor.", ["nombre1", "[nombre2]", "…"], (a, ctx) => {
    const ns = numbers(ctx, a).map(Math.floor);
    if (ns.some((n) => n < 0)) throw ERR.NUM;
    return ns.reduce((g, n) => gcd2(g, n), 0);
  }),
  def("LCM", M, "Mínim comú múltiple.", ["nombre1", "[nombre2]", "…"], (a, ctx) => {
    const ns = numbers(ctx, a).map(Math.floor);
    if (ns.some((n) => n < 0)) throw ERR.NUM;
    if (ns.some((n) => n === 0)) return 0;
    return ns.reduce((l, n) => (l * n) / gcd2(l, n), 1);
  }),
  def("DEGREES", M, "Converteix radiants a graus.", ["angle"], (a, ctx) => num(ctx, a[0]) * 180 / Math.PI),
  def("RADIANS", M, "Converteix graus a radiants.", ["angle"], (a, ctx) => num(ctx, a[0]) * Math.PI / 180),
  trig("SIN", "Sinus d'un angle (en radiants).", Math.sin),
  trig("COS", "Cosinus d'un angle (en radiants).", Math.cos),
  trig("TAN", "Tangent d'un angle (en radiants).", Math.tan),
  trig("ASIN", "Arcsinus d'un nombre.", (x) => { if (x < -1 || x > 1) throw ERR.NUM; return Math.asin(x); }),
  trig("ACOS", "Arccosinus d'un nombre.", (x) => { if (x < -1 || x > 1) throw ERR.NUM; return Math.acos(x); }),
  trig("ATAN", "Arctangent d'un nombre.", Math.atan),
  trig("SINH", "Sinus hiperbòlic.", Math.sinh),
  trig("COSH", "Cosinus hiperbòlic.", Math.cosh),
  trig("TANH", "Tangent hiperbòlica.", Math.tanh),
  def("ATAN2", M, "Arctangent a partir de les coordenades x i y.", ["x", "y"], (a, ctx) => {
    const x = num(ctx, a[0]), y = num(ctx, a[1]);
    if (x === 0 && y === 0) throw ERR.DIV0;
    return Math.atan2(y, x);
  }),
  def("SUBTOTAL", M, "Subtotal d'una llista (1 mitjana, 2 recompte, 3 recompte no buits, 4 màx, 5 mín, 6 producte, 7 desv., 9 suma…).", ["núm_funció", "ref1", "[ref2]", "…"], (a, ctx) => subtotal(Math.trunc(num(ctx, a[0])), ctx, a.slice(1)), { min: 2 }),
  def("ROMAN", M, "Converteix un nombre aràbic en romà.", ["nombre"], (a, ctx) => {
    let n = Math.trunc(num(ctx, a[0]));
    if (n < 0 || n > 3999) throw ERR.VALUE;
    const map: [number, string][] = [[1000, "M"], [900, "CM"], [500, "D"], [400, "CD"], [100, "C"], [90, "XC"], [50, "L"], [40, "XL"], [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]];
    let s = "";
    for (const [v, r] of map) while (n >= v) { s += r; n -= v; }
    return s;
  }),
  def("ARABIC", M, "Converteix un nombre romà en aràbic.", ["text"], (a, ctx) => {
    const s = String(ctx.scalar(a[0]) ?? "").toUpperCase().trim();
    const val: Record<string, number> = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 };
    let total = 0;
    for (let i = 0; i < s.length; i++) {
      const v = val[s[i]], nx = val[s[i + 1]] ?? 0;
      if (!v) throw ERR.VALUE;
      total += v < nx ? -v : v;
    }
    return total;
  }),
];

function pairSum(ctx: FnCtx, a: EvalResult[], f: (x: number, y: number) => number): number {
  const x = ctx.matrix(a[0]), y = ctx.matrix(a[1]);
  if (!sameShape(x, y)) throw ERR.NA;
  let s = 0;
  for (let r = 0; r < x.length; r++) for (let c = 0; c < x[r].length; c++) {
    const p = x[r][c], q = y[r][c];
    if (typeof p === "number" && typeof q === "number") s += f(p, q);
  }
  return s;
}
