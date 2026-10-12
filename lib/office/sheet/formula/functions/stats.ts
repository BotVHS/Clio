import { ERR, FErr, isMatrix, isRef, type EvalResult, type Scalar } from "../types";
import { criteria, num, numbers, toNum } from "./helpers";
import { ifsMask, resizedRange } from "./math";
import { def, type FnCtx, type FnSpec } from "./spec";

const S = "stats" as const;

function mean(ns: number[]): number {
  if (!ns.length) throw ERR.DIV0;
  let s = 0;
  for (const n of ns) s += n;
  return s / ns.length;
}

function variance(ns: number[], sample: boolean): number {
  const n = ns.length;
  if (n < (sample ? 2 : 1)) throw ERR.DIV0;
  const m = mean(ns);
  let s = 0;
  for (const x of ns) s += (x - m) * (x - m);
  return s / (sample ? n - 1 : n);
}

/** Valors per a les variants «A» (AVERAGEA, MAXA…): text = 0, booleans = 1/0 */
function valuesA(ctx: FnCtx, args: EvalResult[]): number[] {
  return numbers(ctx, args, { textAsZero: true });
}

function sorted(ns: number[]): number[] { return [...ns].sort((a, b) => a - b); }

function percentileInc(ns: number[], p: number): number {
  if (!ns.length || p < 0 || p > 1) throw ERR.NUM;
  const s = sorted(ns);
  const rank = p * (s.length - 1);
  const lo = Math.floor(rank), hi = Math.ceil(rank);
  return s[lo] + (s[hi] - s[lo]) * (rank - lo);
}

function percentileExc(ns: number[], p: number): number {
  const n = ns.length;
  if (!n || p <= 0 || p >= 1) throw ERR.NUM;
  const rank = p * (n + 1) - 1;
  if (rank < 0 || rank > n - 1) throw ERR.NUM;
  const s = sorted(ns);
  const lo = Math.floor(rank), hi = Math.ceil(rank);
  return s[lo] + (s[hi] - s[lo]) * (rank - lo);
}

/**
 * Cel·les d'un rang de columnes/files senceres que queden fora de la part utilitzada
 * (el motor les retalla): són buides i s'han de comptar si el criteri accepta buides.
 */
function implicitBlanks(x: EvalResult, m: Scalar[][]): number {
  if (!isRef(x)) return 0;
  const full = (x.r2 - x.r1 + 1) * (x.c2 - x.c1 + 1);
  return Math.max(0, full - m.length * (m[0]?.length ?? 0));
}

function countIfsCore(ctx: FnCtx, a: EvalResult[]): number {
  const { mask } = ifsMask(ctx, a);
  let n = 0;
  for (const row of mask) for (const b of row) if (b) n++;
  let blanksMatch = true;
  for (let i = 1; i < a.length; i += 2) if (!criteria(ctx.scalar(a[i]))(null)) { blanksMatch = false; break; }
  if (blanksMatch) n += implicitBlanks(a[0], mask);
  return n;
}

function xyPairs(ctx: FnCtx, ya: EvalResult, xa: EvalResult): [number[], number[]] {
  const y = ctx.matrix(ya).flat(), x = ctx.matrix(xa).flat();
  if (y.length !== x.length) throw ERR.NA;
  const xs: number[] = [], ys: number[] = [];
  for (let i = 0; i < x.length; i++) {
    const p = x[i], q = y[i];
    if (p instanceof FErr) throw p;
    if (q instanceof FErr) throw q;
    if (typeof p === "number" && typeof q === "number") { xs.push(p); ys.push(q); }
  }
  return [xs, ys];
}

function linReg(xs: number[], ys: number[]): { slope: number; intercept: number } {
  if (xs.length < 2) throw ERR.DIV0;
  const mx = mean(xs), my = mean(ys);
  let sxy = 0, sxx = 0;
  for (let i = 0; i < xs.length; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; }
  if (sxx === 0) throw ERR.DIV0;
  const slope = sxy / sxx;
  return { slope, intercept: my - slope * mx };
}

function rankOf(ctx: FnCtx, a: EvalResult[], avg: boolean): number {
  const n = num(ctx, a[0]);
  const ns = numbers(ctx, [a[1]]);
  const desc = !num(ctx, a[2], 0);
  let better = 0, equal = 0;
  for (const x of ns) {
    if (x === n) equal++;
    else if (desc ? x > n : x < n) better++;
  }
  if (!equal) throw ERR.NA;
  return avg ? better + (equal + 1) / 2 : better + 1;
}

function mode(ns: number[]): number {
  const counts = new Map<number, number>();
  let best = NaN, bestN = 1;
  for (const n of ns) {
    const c = (counts.get(n) ?? 0) + 1;
    counts.set(n, c);
    if (c > bestN) { bestN = c; best = n; }
  }
  if (isNaN(best)) throw ERR.NA;
  // En cas d'empat, el primer que apareix
  for (const n of ns) if (counts.get(n) === bestN) return n;
  return best;
}

export const STATS_FUNCTIONS: FnSpec[] = [
  def("AVERAGE", S, "Mitjana aritmètica dels arguments.", ["nombre1", "[nombre2]", "…"], (a, ctx) => mean(numbers(ctx, a))),
  def("AVERAGEA", S, "Mitjana incloent-hi text (0) i valors lògics.", ["valor1", "[valor2]", "…"], (a, ctx) => mean(valuesA(ctx, a))),
  def("AVERAGEIF", S, "Mitjana de les cel·les que compleixen un criteri.", ["rang", "criteri", "[rang_mitjana]"], (a, ctx) => {
    const rg = ctx.matrix(a[0]);
    const m = criteria(ctx.scalar(a[1]));
    const avg = a[2] !== undefined && a[2] !== null ? resizedRange(ctx, a[2], rg) : rg;
    const ns: number[] = [];
    for (let r = 0; r < rg.length; r++) for (let c = 0; c < rg[r].length; c++) {
      if (!m(rg[r][c])) continue;
      const v = avg[r]?.[c];
      if (v instanceof FErr) throw v;
      if (typeof v === "number") ns.push(v);
    }
    return mean(ns);
  }),
  def("AVERAGEIFS", S, "Mitjana de les cel·les que compleixen diversos criteris.", ["rang_mitjana", "rang_criteri1", "criteri1", "[rang_criteri2]", "[criteri2]", "…"], (a, ctx) => {
    const vals = ctx.matrix(a[0]);
    const { mask } = ifsMask(ctx, a.slice(1), vals);
    const ns: number[] = [];
    for (let r = 0; r < vals.length; r++) for (let c = 0; c < vals[r].length; c++) {
      if (!mask[r][c]) continue;
      const v = vals[r][c];
      if (v instanceof FErr) throw v;
      if (typeof v === "number") ns.push(v);
    }
    return mean(ns);
  }, { min: 3 }),
  def("MIN", S, "Valor mínim d'una llista de valors.", ["nombre1", "[nombre2]", "…"], (a, ctx) => { const ns = numbers(ctx, a); return ns.length ? ns.reduce((m, n) => (n < m ? n : m), Infinity) : 0; }),
  def("MAX", S, "Valor màxim d'una llista de valors.", ["nombre1", "[nombre2]", "…"], (a, ctx) => { const ns = numbers(ctx, a); return ns.length ? ns.reduce((m, n) => (n > m ? n : m), -Infinity) : 0; }),
  def("MINA", S, "Mínim incloent-hi text i valors lògics.", ["valor1", "[valor2]", "…"], (a, ctx) => { const ns = valuesA(ctx, a); return ns.length ? Math.min(...ns) : 0; }),
  def("MAXA", S, "Màxim incloent-hi text i valors lògics.", ["valor1", "[valor2]", "…"], (a, ctx) => { const ns = valuesA(ctx, a); return ns.length ? Math.max(...ns) : 0; }),
  def("MINIFS", S, "Mínim de les cel·les que compleixen diversos criteris.", ["rang_mín", "rang_criteri1", "criteri1", "[rang_criteri2]", "[criteri2]", "…"], (a, ctx) => {
    const vals = ctx.matrix(a[0]);
    const { mask } = ifsMask(ctx, a.slice(1), vals);
    let m = Infinity;
    vals.forEach((row, r) => row.forEach((v, c) => { if (mask[r][c] && typeof v === "number" && v < m) m = v; }));
    return m === Infinity ? 0 : m;
  }, { min: 3 }),
  def("MAXIFS", S, "Màxim de les cel·les que compleixen diversos criteris.", ["rang_màx", "rang_criteri1", "criteri1", "[rang_criteri2]", "[criteri2]", "…"], (a, ctx) => {
    const vals = ctx.matrix(a[0]);
    const { mask } = ifsMask(ctx, a.slice(1), vals);
    let m = -Infinity;
    vals.forEach((row, r) => row.forEach((v, c) => { if (mask[r][c] && typeof v === "number" && v > m) m = v; }));
    return m === -Infinity ? 0 : m;
  }, { min: 3 }),
  def("COUNT", S, "Compta les cel·les que contenen nombres.", ["valor1", "[valor2]", "…"], (a, ctx) => {
    let n = 0;
    for (const x of a) {
      if (isRef(x) || isMatrix(x)) ctx.each(x, (v) => { if (typeof v === "number") n++; });
      else if (typeof x === "number" || typeof x === "boolean") n++;
      else if (typeof x === "string") { try { toNum(x); n++; } catch { /* no compta */ } }
    }
    return n;
  }),
  def("COUNTA", S, "Compta les cel·les que no són buides.", ["valor1", "[valor2]", "…"], undefined, {
    // Mandrosa per distingir els arguments omesos (COUNTA(1;;) = 3, com Excel)
    lazy: (nodes, ctx) => {
      let n = 0;
      for (const node of nodes) {
        if (node.k === "missing") { n++; continue; }
        const x = ctx.evalNode(node);
        if (isRef(x) || isMatrix(x)) ctx.each(x, (v) => { if (v !== null) n++; });
        else if (x !== null) n++;
      }
      return n;
    },
  }),
  def("COUNTBLANK", S, "Compta les cel·les buides d'un rang.", ["rang"], (a, ctx) => {
    const m = ctx.matrix(a[0]);
    let n = 0;
    for (const row of m) for (const v of row) if (v === null || v === "") n++;
    return n + implicitBlanks(a[0], m);
  }),
  def("COUNTIF", S, "Compta les cel·les que compleixen un criteri.", ["rang", "criteri"], (a, ctx) => countIfsCore(ctx, a)),
  def("COUNTIFS", S, "Compta les cel·les que compleixen diversos criteris.", ["rang_criteri1", "criteri1", "[rang_criteri2]", "[criteri2]", "…"], (a, ctx) => countIfsCore(ctx, a), { min: 2 }),
  def("MEDIAN", S, "Mediana dels nombres.", ["nombre1", "[nombre2]", "…"], (a, ctx) => {
    const s = sorted(numbers(ctx, a));
    if (!s.length) throw ERR.NUM;
    const m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }),
  def("MODE", S, "Valor que es repeteix més sovint.", ["nombre1", "[nombre2]", "…"], (a, ctx) => mode(numbers(ctx, a))),
  def("MODE.SNGL", S, "Valor que es repeteix més sovint.", ["nombre1", "[nombre2]", "…"], (a, ctx) => mode(numbers(ctx, a))),
  def("STDEV", S, "Desviació estàndard d'una mostra.", ["nombre1", "[nombre2]", "…"], (a, ctx) => Math.sqrt(variance(numbers(ctx, a), true))),
  def("STDEV.S", S, "Desviació estàndard d'una mostra.", ["nombre1", "[nombre2]", "…"], (a, ctx) => Math.sqrt(variance(numbers(ctx, a), true))),
  def("STDEV.P", S, "Desviació estàndard de tota la població.", ["nombre1", "[nombre2]", "…"], (a, ctx) => Math.sqrt(variance(numbers(ctx, a), false))),
  def("STDEVP", S, "Desviació estàndard de tota la població.", ["nombre1", "[nombre2]", "…"], (a, ctx) => Math.sqrt(variance(numbers(ctx, a), false))),
  def("STDEVA", S, "Desviació estàndard d'una mostra incloent-hi text i valors lògics.", ["valor1", "[valor2]", "…"], (a, ctx) => Math.sqrt(variance(valuesA(ctx, a), true))),
  def("VAR", S, "Variància d'una mostra.", ["nombre1", "[nombre2]", "…"], (a, ctx) => variance(numbers(ctx, a), true)),
  def("VAR.S", S, "Variància d'una mostra.", ["nombre1", "[nombre2]", "…"], (a, ctx) => variance(numbers(ctx, a), true)),
  def("VAR.P", S, "Variància de tota la població.", ["nombre1", "[nombre2]", "…"], (a, ctx) => variance(numbers(ctx, a), false)),
  def("VARP", S, "Variància de tota la població.", ["nombre1", "[nombre2]", "…"], (a, ctx) => variance(numbers(ctx, a), false)),
  def("LARGE", S, "K-èsim valor més gran d'un conjunt.", ["matriu", "k"], (a, ctx) => {
    const s = sorted(numbers(ctx, [a[0]]));
    const k = Math.ceil(num(ctx, a[1]));
    if (k < 1 || k > s.length) throw ERR.NUM;
    return s[s.length - k];
  }),
  def("SMALL", S, "K-èsim valor més petit d'un conjunt.", ["matriu", "k"], (a, ctx) => {
    const s = sorted(numbers(ctx, [a[0]]));
    const k = Math.ceil(num(ctx, a[1]));
    if (k < 1 || k > s.length) throw ERR.NUM;
    return s[k - 1];
  }),
  def("RANK", S, "Posició d'un nombre dins una llista (0 descendent, 1 ascendent).", ["nombre", "ref", "[ordre]"], (a, ctx) => rankOf(ctx, a, false)),
  def("RANK.EQ", S, "Posició d'un nombre dins una llista.", ["nombre", "ref", "[ordre]"], (a, ctx) => rankOf(ctx, a, false)),
  def("RANK.AVG", S, "Posició d'un nombre (mitjana si hi ha empats).", ["nombre", "ref", "[ordre]"], (a, ctx) => rankOf(ctx, a, true)),
  def("PERCENTILE", S, "K-èsim percentil (k entre 0 i 1).", ["matriu", "k"], (a, ctx) => percentileInc(numbers(ctx, [a[0]]), num(ctx, a[1]))),
  def("PERCENTILE.INC", S, "K-èsim percentil, k entre 0 i 1 inclosos.", ["matriu", "k"], (a, ctx) => percentileInc(numbers(ctx, [a[0]]), num(ctx, a[1]))),
  def("PERCENTILE.EXC", S, "K-èsim percentil, k entre 0 i 1 exclosos.", ["matriu", "k"], (a, ctx) => percentileExc(numbers(ctx, [a[0]]), num(ctx, a[1]))),
  def("QUARTILE", S, "Quartil d'un conjunt de dades (0 a 4).", ["matriu", "quartil"], (a, ctx) => {
    const q = Math.trunc(num(ctx, a[1]));
    if (q < 0 || q > 4) throw ERR.NUM;
    return percentileInc(numbers(ctx, [a[0]]), q / 4);
  }),
  def("QUARTILE.INC", S, "Quartil d'un conjunt de dades (0 a 4).", ["matriu", "quartil"], (a, ctx) => {
    const q = Math.trunc(num(ctx, a[1]));
    if (q < 0 || q > 4) throw ERR.NUM;
    return percentileInc(numbers(ctx, [a[0]]), q / 4);
  }),
  def("QUARTILE.EXC", S, "Quartil exclusiu (1 a 3).", ["matriu", "quartil"], (a, ctx) => {
    const q = Math.trunc(num(ctx, a[1]));
    if (q < 1 || q > 3) throw ERR.NUM;
    return percentileExc(numbers(ctx, [a[0]]), q / 4);
  }),
  def("PERCENTRANK", S, "Rang percentual d'un valor dins un conjunt.", ["matriu", "x", "[xifres]"], (a, ctx) => {
    const s = sorted(numbers(ctx, [a[0]]));
    const x = num(ctx, a[1]);
    const dig = Math.trunc(num(ctx, a[2], 3));
    if (!s.length || x < s[0] || x > s[s.length - 1]) throw ERR.NA;
    let i = 0;
    while (i < s.length - 1 && s[i + 1] <= x) i++;
    let rank = i / (s.length - 1);
    if (s[i] !== x && i < s.length - 1) rank += ((x - s[i]) / (s[i + 1] - s[i])) / (s.length - 1);
    const f = Math.pow(10, dig);
    return Math.floor(rank * f + 1e-9) / f;
  }),
  def("GEOMEAN", S, "Mitjana geomètrica.", ["nombre1", "[nombre2]", "…"], (a, ctx) => {
    const ns = numbers(ctx, a);
    if (!ns.length || ns.some((n) => n <= 0)) throw ERR.NUM;
    return Math.exp(ns.reduce((s, n) => s + Math.log(n), 0) / ns.length);
  }),
  def("HARMEAN", S, "Mitjana harmònica.", ["nombre1", "[nombre2]", "…"], (a, ctx) => {
    const ns = numbers(ctx, a);
    if (!ns.length || ns.some((n) => n <= 0)) throw ERR.NUM;
    return ns.length / ns.reduce((s, n) => s + 1 / n, 0);
  }),
  def("AVEDEV", S, "Mitjana de les desviacions absolutes respecte de la mitjana.", ["nombre1", "[nombre2]", "…"], (a, ctx) => {
    const ns = numbers(ctx, a);
    const m = mean(ns);
    return ns.reduce((s, n) => s + Math.abs(n - m), 0) / ns.length;
  }),
  def("DEVSQ", S, "Suma dels quadrats de les desviacions.", ["nombre1", "[nombre2]", "…"], (a, ctx) => {
    const ns = numbers(ctx, a);
    if (!ns.length) throw ERR.NUM;
    const m = mean(ns);
    return ns.reduce((s, n) => s + (n - m) ** 2, 0);
  }),
  def("CORREL", S, "Coeficient de correlació entre dos conjunts.", ["matriu1", "matriu2"], (a, ctx) => {
    const [xs, ys] = xyPairs(ctx, a[0], a[1]);
    if (xs.length < 2) throw ERR.DIV0;
    const mx = mean(xs), my = mean(ys);
    let sxy = 0, sxx = 0, syy = 0;
    for (let i = 0; i < xs.length; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; syy += (ys[i] - my) ** 2; }
    if (!sxx || !syy) throw ERR.DIV0;
    return sxy / Math.sqrt(sxx * syy);
  }),
  def("COVARIANCE.P", S, "Covariància de la població.", ["matriu1", "matriu2"], (a, ctx) => {
    const [xs, ys] = xyPairs(ctx, a[0], a[1]);
    const mx = mean(xs), my = mean(ys);
    return xs.reduce((s, x, i) => s + (x - mx) * (ys[i] - my), 0) / xs.length;
  }),
  def("COVARIANCE.S", S, "Covariància d'una mostra.", ["matriu1", "matriu2"], (a, ctx) => {
    const [xs, ys] = xyPairs(ctx, a[0], a[1]);
    if (xs.length < 2) throw ERR.DIV0;
    const mx = mean(xs), my = mean(ys);
    return xs.reduce((s, x, i) => s + (x - mx) * (ys[i] - my), 0) / (xs.length - 1);
  }),
  def("SLOPE", S, "Pendent de la recta de regressió lineal.", ["y_coneguts", "x_coneguts"], (a, ctx) => { const [xs, ys] = xyPairs(ctx, a[0], a[1]); return linReg(xs, ys).slope; }),
  def("INTERCEPT", S, "Punt d'intersecció de la recta de regressió amb l'eix Y.", ["y_coneguts", "x_coneguts"], (a, ctx) => { const [xs, ys] = xyPairs(ctx, a[0], a[1]); return linReg(xs, ys).intercept; }),
  def("FORECAST", S, "Pronostica un valor amb una tendència lineal.", ["x", "y_coneguts", "x_coneguts"], (a, ctx) => {
    const x = num(ctx, a[0]);
    const [xs, ys] = xyPairs(ctx, a[1], a[2]);
    const { slope, intercept } = linReg(xs, ys);
    return intercept + slope * x;
  }),
  def("FORECAST.LINEAR", S, "Pronostica un valor amb una tendència lineal.", ["x", "y_coneguts", "x_coneguts"], (a, ctx) => {
    const x = num(ctx, a[0]);
    const [xs, ys] = xyPairs(ctx, a[1], a[2]);
    const { slope, intercept } = linReg(xs, ys);
    return intercept + slope * x;
  }),
  def("RSQ", S, "Quadrat del coeficient de correlació de Pearson.", ["y_coneguts", "x_coneguts"], (a, ctx) => {
    const [xs, ys] = xyPairs(ctx, a[0], a[1]);
    const mx = mean(xs), my = mean(ys);
    let sxy = 0, sxx = 0, syy = 0;
    for (let i = 0; i < xs.length; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; syy += (ys[i] - my) ** 2; }
    if (!sxx || !syy) throw ERR.DIV0;
    return (sxy * sxy) / (sxx * syy);
  }),
  def("STANDARDIZE", S, "Valor normalitzat d'una distribució.", ["x", "mitjana", "desv_est"], (a, ctx) => {
    const sd = num(ctx, a[2]);
    if (sd <= 0) throw ERR.NUM;
    return (num(ctx, a[0]) - num(ctx, a[1])) / sd;
  }),
  def("NORM.S.DIST", S, "Distribució normal estàndard.", ["z", "acumulada"], (a, ctx) => {
    const z = num(ctx, a[0]);
    return toNum(ctx.scalar(a[1])) ? normCdf(z) : Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI);
  }),
  def("NORM.DIST", S, "Distribució normal.", ["x", "mitjana", "desv_est", "acumulada"], (a, ctx) => {
    const x = num(ctx, a[0]), m = num(ctx, a[1]), sd = num(ctx, a[2]);
    if (sd <= 0) throw ERR.NUM;
    const z = (x - m) / sd;
    return toNum(ctx.scalar(a[3])) ? normCdf(z) : Math.exp(-z * z / 2) / (sd * Math.sqrt(2 * Math.PI));
  }),
];

function normCdf(z: number): number {
  // Aproximació d'Abramowitz-Stegun (error < 1e-7)
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989423 * Math.exp(-z * z / 2);
  const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return z > 0 ? 1 - p : p;
}
