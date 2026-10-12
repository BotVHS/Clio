/**
 * Avaluació del format condicional per a la visualització: per a cada cel·la
 * calcula l'estil diferencial (color, fons, negreta…), el color d'escala o la
 * barra de dades. Les estadístiques de cada regla (mitjana, llindars del top 10,
 * recomptes de duplicats, mínim/màxim) es calculen una sola vegada per versió.
 */

import type { SheetData } from "./data";
import type { FormulaEngine } from "./formula/engine";
import { scalarOp } from "./formula/engine";
import { shiftFormula } from "./formula/refs";
import { FErr, type Scalar } from "./formula/types";
import { toBool, textToNumber } from "./formula/functions/helpers";
import { parseMultiRange, type CfStyle, type ConditionalFormat, type ConditionalRule, type RangeAddr } from "./model";

export interface CfResult {
  style?: CfStyle;
  /** Color de fons d'una escala de colors */
  scaleFill?: string;
  /** Barra de dades: fracció 0..1 i color */
  bar?: { frac: number; color: string };
}

interface RuleCache {
  rule: ConditionalRule;
  ranges: RangeAddr[];
  avg?: number;
  threshold?: number;
  counts?: Map<string, number>;
  min?: number;
  max?: number;
  mid?: number;
}

function keyOf(v: Scalar): string {
  if (v instanceof FErr) return "e:" + v.code;
  if (typeof v === "string") return "s:" + v.toLowerCase();
  return typeof v + ":" + String(v);
}

function lerpColor(a: string, b: string, t: number): string {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const ch = (x: number, s: number) => (x >> s) & 255;
  const m = (s: number) => Math.round(ch(pa, s) + (ch(pb, s) - ch(pa, s)) * t);
  return "#" + [m(16), m(8), m(0)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

export class CfEvaluator {
  private caches: RuleCache[] = [];

  constructor(private sheet: SheetData, private sheetIndex: number, private engine: FormulaEngine) {
    const cfs: ConditionalFormat[] = sheet.meta.conditionalFormats ?? [];
    for (const cf of cfs) {
      const ranges = parseMultiRange(cf.ref);
      for (const rule of cf.rules) this.caches.push({ rule, ranges });
    }
  }

  get empty(): boolean { return this.caches.length === 0; }

  private values(rc: RuleCache): Scalar[] {
    const out: Scalar[] = [];
    for (const rg of rc.ranges) {
      const r2 = Math.min(rg.r2, this.sheet.usedRows - 1), c2 = Math.min(rg.c2, this.sheet.usedCols - 1);
      this.sheet.each(rg.r1, rg.c1, r2, c2, (r, c) => out.push(this.engine.getValue(this.sheetIndex, r, c)));
    }
    return out;
  }

  private prepare(rc: RuleCache) {
    const rule = rc.rule;
    if (rule.type === "aboveAverage" && rc.avg === undefined) {
      const nums = this.values(rc).filter((v): v is number => typeof v === "number");
      rc.avg = nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : NaN;
    } else if (rule.type === "top10" && rc.threshold === undefined) {
      const nums = this.values(rc).filter((v): v is number => typeof v === "number").sort((a, b) => (rule.bottom ? a - b : b - a));
      const k = rule.percent ? Math.max(1, Math.floor((nums.length * rule.rank) / 100)) : rule.rank;
      rc.threshold = nums.length ? nums[Math.min(nums.length, k) - 1] : NaN;
    } else if (rule.type === "duplicates" && !rc.counts) {
      rc.counts = new Map();
      for (const v of this.values(rc)) {
        if (v === null || v === "") continue;
        const k = keyOf(v);
        rc.counts.set(k, (rc.counts.get(k) ?? 0) + 1);
      }
    } else if ((rule.type === "colorScale" || rule.type === "dataBar") && rc.min === undefined) {
      const nums = this.values(rc).filter((v): v is number => typeof v === "number");
      rc.min = nums.length ? Math.min(...nums) : 0;
      rc.max = nums.length ? Math.max(...nums) : 0;
      if (rule.type === "colorScale" && rule.colors.length >= 3) {
        const s = [...nums].sort((a, b) => a - b);
        const m = s.length >> 1;
        rc.mid = s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : 0;
      }
    }
  }

  private cellIs(rule: Extract<ConditionalRule, { type: "cellIs" }>, v: Scalar, r: number, c: number, rg: RangeAddr): boolean {
    const evalArg = (x: string): Scalar => {
      const n = textToNumber(x);
      if (n !== null && /^[-+]?[\d.,]+%?$/.test(x.trim())) return n;
      if (/^".*"$/.test(x.trim())) return x.trim().slice(1, -1);
      return this.engine.evaluate(shiftFormula(x.replace(/^=/, ""), r - rg.r1, c - rg.c1), this.sheetIndex, r, c);
    };
    if (v === null) v = 0;
    const a = evalArg(rule.values[0] ?? "");
    const test = (op: string, b: Scalar) => {
      const res = scalarOp(op, v, b);
      return res === true;
    };
    switch (rule.operator) {
      case "greaterThan": return test(">", a);
      case "lessThan": return test("<", a);
      case "greaterThanOrEqual": return test(">=", a);
      case "lessThanOrEqual": return test("<=", a);
      case "equal": return test("=", a);
      case "notEqual": return test("<>", a);
      case "between": case "notBetween": {
        const b = evalArg(rule.values[1] ?? "");
        const inside = (test(">=", a) && test("<=", b)) || (test(">=", b) && test("<=", a));
        return rule.operator === "between" ? inside : !inside;
      }
      default: return false;
    }
  }

  /** Resultat del format condicional per a una cel·la (null si no n'hi ha). */
  at(r: number, c: number): CfResult | null {
    let res = null as CfResult | null;
    for (const rc of this.caches) {
      if (!rc.ranges.some((x) => r >= x.r1 && r <= x.r2 && c >= x.c1 && c <= x.c2)) continue;
      // Les fórmules són relatives a la cel·la superior esquerra del primer interval (com a Excel)
      const rg = rc.ranges[0];
      const rule = rc.rule;
      const v = this.engine.getValue(this.sheetIndex, r, c);
      let hit = false;
      switch (rule.type) {
        case "cellIs": hit = !(v instanceof FErr) && this.cellIs(rule, v, r, c, rg); break;
        case "containsText": {
          const s = v === null ? "" : v instanceof FErr ? v.code : typeof v === "boolean" ? (v ? "VERTADER" : "FALS") : String(v);
          const low = s.toLowerCase(), t = rule.text.toLowerCase();
          hit = rule.operator === "contains" ? low.includes(t) : rule.operator === "notContains" ? !low.includes(t)
            : rule.operator === "beginsWith" ? low.startsWith(t) : low.endsWith(t);
          break;
        }
        case "blanks": {
          const blank = v === null || (typeof v === "string" && v.trim() === "");
          hit = rule.not ? !blank : blank;
          break;
        }
        case "duplicates": {
          this.prepare(rc);
          if (v === null || v === "") break;
          const n = rc.counts!.get(keyOf(v)) ?? 0;
          hit = rule.unique ? n === 1 : n > 1;
          break;
        }
        case "top10":
          this.prepare(rc);
          hit = typeof v === "number" && !isNaN(rc.threshold!) && (rule.bottom ? v <= rc.threshold! : v >= rc.threshold!);
          break;
        case "aboveAverage":
          this.prepare(rc);
          hit = typeof v === "number" && !isNaN(rc.avg!) && (rule.below ? v < rc.avg! : v > rc.avg!);
          break;
        case "expression": {
          const f = shiftFormula(rule.formula.replace(/^=/, ""), r - rg.r1, c - rg.c1);
          const out = this.engine.evaluate(f, this.sheetIndex, r, c);
          try { hit = !(out instanceof FErr) && toBool(out); } catch { hit = false; }
          break;
        }
        case "colorScale": {
          if (typeof v !== "number") break;
          this.prepare(rc);
          const min = rc.min!, max = rc.max!;
          const cols = rule.colors;
          let color: string;
          if (max === min) color = cols[cols.length >= 3 ? 1 : 0];
          else if (cols.length >= 3) {
            const mid = rc.mid!;
            color = v <= mid ? lerpColor(cols[0], cols[1], mid === min ? 1 : (v - min) / (mid - min)) : lerpColor(cols[1], cols[2], max === mid ? 1 : (v - mid) / (max - mid));
          } else color = lerpColor(cols[0], cols[1], (v - min) / (max - min));
          res = { ...(res ?? {}), scaleFill: res?.scaleFill ?? color };
          continue;
        }
        case "dataBar": {
          if (typeof v !== "number") break;
          this.prepare(rc);
          const min = Math.min(0, rc.min!), max = rc.max!;
          const frac = max === min ? 1 : Math.max(0, Math.min(1, (v - min) / (max - min)));
          res = { ...(res ?? {}), bar: res?.bar ?? { frac, color: rule.color } };
          continue;
        }
      }
      if (hit && "style" in rule) {
        // La primera regla que coincideix té prioritat per a cada propietat
        res = { ...(res ?? {}), style: { ...rule.style, ...(res?.style ?? {}) } };
      }
    }
    return res;
  }
}
