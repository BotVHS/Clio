/**
 * Coercions i utilitats compartides per les funcions (a l'estil d'Excel).
 * Els helpers que reben un error el LLANCEN (propagació); el motor el captura.
 */

import { parseDateText } from "../../dates";
import { formatGeneral, parseNumberText, TRUE_TEXT, FALSE_TEXT } from "../../numfmt";
import { ERR, FErr, isErr, isMatrix, isRef, type EvalResult, type Scalar } from "../types";
import type { FnCtx } from "./spec";

export function throwIfErr<T extends Scalar>(v: T): Exclude<T, FErr> {
  if (v instanceof FErr) throw v;
  return v as Exclude<T, FErr>;
}

/** Text → nombre (accepta "1,5", "1.5", "50%", dates "12/03/2024") o null */
export function textToNumber(s: string): number | null {
  const t = s.trim();
  if (!t) return null;
  const n = parseNumberText(t);
  if (n !== null) return n;
  const pm = /^([+-]?[\d.,]+)\s*%$/.exec(t);
  if (pm) { const p = parseNumberText(pm[1]); if (p !== null) return p / 100; }
  const cm = /^([+-]?[\d.,]+)\s*€$/.exec(t) ?? /^€\s*([+-]?[\d.,]+)$/.exec(t);
  if (cm) { const p = parseNumberText(cm[1]); if (p !== null) return p; }
  const d = parseDateText(t);
  if (d) return d.serial;
  return null;
}

export function toNum(v: Scalar): number {
  if (typeof v === "number") return v;
  if (v === null) return 0;
  if (typeof v === "boolean") return v ? 1 : 0;
  if (v instanceof FErr) throw v;
  const n = textToNumber(v);
  if (n === null) throw ERR.VALUE;
  return n;
}

export function toStr(v: Scalar): string {
  if (typeof v === "string") return v;
  if (v === null) return "";
  if (typeof v === "boolean") return v ? TRUE_TEXT : FALSE_TEXT;
  if (v instanceof FErr) throw v;
  return formatGeneral(v);
}

export function toBool(v: Scalar): boolean {
  if (typeof v === "boolean") return v;
  if (v === null) return false;
  if (typeof v === "number") return v !== 0;
  if (v instanceof FErr) throw v;
  const u = v.trim().toUpperCase();
  if (u === "TRUE" || u === TRUE_TEXT) return true;
  if (u === "FALSE" || u === FALSE_TEXT) return false;
  throw ERR.VALUE;
}

export function toInt(v: Scalar): number { return Math.trunc(toNum(v)); }

/** Escalar d'un argument (refs → intersecció implícita) */
export function sc(ctx: FnCtx, x: EvalResult | undefined): Scalar {
  if (x === undefined) return null;
  return ctx.scalar(x);
}

export function num(ctx: FnCtx, x: EvalResult | undefined, dflt?: number): number {
  if (x === undefined) { if (dflt === undefined) throw ERR.VALUE; return dflt; }
  return toNum(ctx.scalar(x));
}

export function str(ctx: FnCtx, x: EvalResult | undefined, dflt?: string): string {
  if (x === undefined) { if (dflt === undefined) throw ERR.VALUE; return dflt; }
  return toStr(ctx.scalar(x));
}

export function bool(ctx: FnCtx, x: EvalResult | undefined, dflt?: boolean): boolean {
  if (x === undefined) { if (dflt === undefined) throw ERR.VALUE; return dflt; }
  return toBool(ctx.scalar(x));
}

/**
 * Nombres d'un conjunt d'arguments a l'estil de SUM: dins rangs només compten els
 * nombres (text, booleans i buits s'ignoren); com a arguments directes es converteixen.
 */
export function numbers(ctx: FnCtx, args: EvalResult[], opts: { errors?: "throw" | "skip"; textAsZero?: boolean; boolsInRefs?: boolean } = {}): number[] {
  const out: number[] = [];
  for (const a of args) {
    if (a === null) continue;
    if (isRef(a) || isMatrix(a)) {
      ctx.each(a, (v) => {
        if (typeof v === "number") out.push(v);
        else if (v instanceof FErr) { if (opts.errors !== "skip") throw v; }
        else if (opts.textAsZero && typeof v === "string") out.push(0);
        else if ((opts.textAsZero || opts.boolsInRefs) && typeof v === "boolean") out.push(v ? 1 : 0);
      });
    } else {
      if (a instanceof FErr) { if (opts.errors === "skip") continue; throw a; }
      out.push(toNum(a));
    }
  }
  return out;
}

/** Tots els valors (aplanats) en ordre de files */
export function flat(ctx: FnCtx, x: EvalResult): Scalar[] {
  const m = ctx.matrix(x);
  const out: Scalar[] = [];
  for (const row of m) for (const v of row) out.push(v);
  return out;
}

// ─── Comparació ──────────────────────────────────────────────────────────────

function typeRank(v: Scalar): number {
  if (typeof v === "number") return 1;
  if (typeof v === "string") return 2;
  if (typeof v === "boolean") return 3;
  return 0;
}

/** Compara com Excel: nombres < text < booleans; text sense distingir majúscules. */
export function compare(a: Scalar, b: Scalar): number {
  if (a instanceof FErr) throw a;
  if (b instanceof FErr) throw b;
  if (a === null) a = typeof b === "string" ? "" : typeof b === "boolean" ? false : 0;
  if (b === null) b = typeof a === "string" ? "" : typeof a === "boolean" ? false : 0;
  const ta = typeRank(a), tb = typeRank(b);
  if (ta !== tb) return ta - tb;
  if (typeof a === "number") return a === b ? 0 : a < (b as number) ? -1 : 1;
  if (typeof a === "string") {
    const x = a.toLowerCase(), y = (b as string).toLowerCase();
    return x === y ? 0 : x.localeCompare(y, "ca") < 0 ? -1 : 1;
  }
  return a === b ? 0 : a ? 1 : -1;
}

// ─── Comodins i criteris (COUNTIF, SUMIF, MATCH…) ────────────────────────────

const reCache = new Map<string, RegExp>();
export function wildcardRegex(pattern: string): RegExp {
  let re = reCache.get(pattern);
  if (re) return re;
  let s = "";
  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i];
    if (ch === "~" && i + 1 < pattern.length) { s += escapeRe(pattern[++i]); continue; }
    if (ch === "*") s += "[\\s\\S]*";
    else if (ch === "?") s += "[\\s\\S]";
    else s += escapeRe(ch);
  }
  re = new RegExp(`^${s}$`, "i");
  if (reCache.size > 500) reCache.clear();
  reCache.set(pattern, re);
  return re;
}

function escapeRe(s: string) { return s.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&"); }

export function hasWildcard(s: string): boolean { return /(^|[^~])[*?]/.test(s); }

export type Matcher = (v: Scalar) => boolean;

/** Construeix un comparador a partir d'un criteri d'Excel (">5", "<>a*", 3, "", "=")… */
export function criteria(crit: Scalar): Matcher {
  if (crit instanceof FErr) return (v) => v instanceof FErr && v.code === crit.code;
  if (crit === null) return (v) => v === null || v === "";
  if (typeof crit === "number") return (v) => (typeof v === "number" ? v === crit : typeof v === "string" ? textToNumber(v) === crit : false);
  if (typeof crit === "boolean") return (v) => v === crit;
  const m = /^(<=|>=|<>|<|>|=)?([\s\S]*)$/.exec(crit)!;
  const op = m[1] ?? "=";
  const rhs = m[2];
  if (!m[1] && rhs === "") return (v) => v === null || v === "";
  if (op === "=" && rhs === "") return (v) => v === null || v === "";
  if (op === "<>" && rhs === "") return (v) => v !== null && v !== "";
  const n = textToNumber(rhs);
  const up = rhs.toUpperCase();
  const b = up === "TRUE" || up === TRUE_TEXT ? true : up === "FALSE" || up === FALSE_TEXT ? false : null;
  if (n !== null) {
    return (v) => {
      let x: number | null = null;
      if (typeof v === "number") x = v;
      else if (typeof v === "string" && (op === "=" || op === "<>")) x = textToNumber(v);
      if (x === null) return op === "<>";
      switch (op) {
        case "=": return x === n;
        case "<>": return x !== n;
        case "<": return x < n;
        case "<=": return x <= n;
        case ">": return x > n;
        default: return x >= n;
      }
    };
  }
  if (b !== null) return (v) => (op === "<>" ? v !== b : op === "=" ? v === b : false);
  if (op === "=" || op === "<>") {
    const re = hasWildcard(rhs) ? wildcardRegex(rhs) : null;
    const low = rhs.toLowerCase();
    const eq = (v: Scalar) => (typeof v === "string" ? (re ? re.test(v) : v.toLowerCase() === low) : false);
    return op === "=" ? eq : (v) => !eq(v);
  }
  return (v) => {
    if (typeof v !== "string") return false;
    const c = v.toLowerCase().localeCompare(rhs.toLowerCase(), "ca");
    switch (op) {
      case "<": return c < 0;
      case "<=": return c <= 0;
      case ">": return c > 0;
      default: return c >= 0;
    }
  };
}

/** Dues matrius han de tenir les mateixes dimensions (SUMIFS…) */
export function sameShape(a: Scalar[][], b: Scalar[][]): boolean {
  return a.length === b.length && (a[0]?.length ?? 0) === (b[0]?.length ?? 0);
}

/** Igualtat per a cerques exactes (MATCH tipus 0, VLOOKUP FALSE): comodins en text */
export function lookupEquals(needle: Scalar, v: Scalar): boolean {
  if (typeof needle === "string" && typeof v === "string") {
    if (hasWildcard(needle)) return wildcardRegex(needle).test(v);
    return needle.toLowerCase() === v.toLowerCase();
  }
  if (typeof needle === "number" && typeof v === "number") return Math.abs(needle - v) < 1e-12 * Math.max(1, Math.abs(needle));
  return needle === v;
}

/** Cerca aproximada en vector ordenat ascendent (o descendent): l'índex de l'últim ≤ (o ≥) */
export function approxIndex(vec: Scalar[], needle: Scalar, desc = false): number {
  // Cerca binària com Excel (sobre valors del mateix tipus)
  let lo = 0, hi = vec.length - 1, found = -1;
  const sameType = (v: Scalar) => v !== null && typeRank(v) === typeRank(needle);
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    // Saltar buits/tipus diferents cap avall
    let m = mid;
    while (m >= lo && !sameType(vec[m])) m--;
    if (m < lo) { lo = mid + 1; continue; }
    const c = compare(vec[m], needle);
    if (desc ? c >= 0 : c <= 0) { found = m; lo = mid + 1; } else hi = m - 1;
  }
  return found;
}

export function ensureFinite(n: number): number {
  if (!isFinite(n) || isNaN(n)) throw ERR.NUM;
  return n;
}

export { isErr };
