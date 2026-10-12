/**
 * Emplenament automàtic (ansa d'emplenar, Emplenar sèrie): continua sèries de
 * nombres, dates, dies de la setmana i mesos en català, i textos amb número
 * final («Item 1» → «Item 2»). Les fórmules es copien desplaçant les refs relatives.
 */

import { dateSerial, daysInMonth, serialToParts, DAYS_CA, DAYS_CA_SHORT, MONTHS_CA, MONTHS_CA_SHORT } from "./dates";
import { shiftFormula } from "./formula/refs";
import type { CellModel } from "./model";

const LISTS: string[][] = [
  DAYS_CA.slice(1).concat(DAYS_CA[0]),
  DAYS_CA_SHORT.slice(1).concat(DAYS_CA_SHORT[0]).map((d) => d.replace(".", "")),
  DAYS_CA_SHORT.slice(1).concat(DAYS_CA_SHORT[0]),
  MONTHS_CA,
  MONTHS_CA_SHORT.map((m) => m.replace(".", "")),
  ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"],
  ["mon", "tue", "wed", "thu", "fri", "sat", "sun"],
  ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"],
  ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"],
  ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"],
  ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"],
  ["primer trimestre", "segon trimestre", "tercer trimestre", "quart trimestre"],
  ["t1", "t2", "t3", "t4"],
];

function matchCase(sample: string, word: string): string {
  if (sample === sample.toUpperCase() && sample !== sample.toLowerCase()) return word.toUpperCase();
  if (sample[0] && sample[0] === sample[0].toUpperCase() && sample[0] !== sample[0].toLowerCase()) return word[0].toUpperCase() + word.slice(1);
  return word;
}

function listIndex(s: string): { list: string[]; idx: number } | null {
  const low = s.trim().toLowerCase();
  for (const list of LISTS) {
    const i = list.indexOf(low);
    if (i >= 0) return { list, idx: i };
  }
  return null;
}

export interface FillSource {
  cell: CellModel | undefined;
  /** El valor és una data (format de data) */
  isDate?: boolean;
}

/**
 * Genera `count` cel·les a continuació de la sèrie `src` (en l'ordre d'emplenament).
 * `offset(k)` dona el desplaçament (files, columnes) de la cel·la k-èsima respecte de la seva font.
 * Si `copy` és cert, es repeteix el patró sense incrementar.
 */
export function fillSeries(src: FillSource[], count: number, step: { dr: number; dc: number }, copy = false): (CellModel | undefined)[] {
  const n = src.length;
  const out: (CellModel | undefined)[] = [];
  if (!n) return out;
  const cells = src.map((s) => s.cell);
  const values = cells.map((c) => (c && c.f === undefined ? c.v : null));
  const allNumbers = n > 0 && cells.every((c) => c && c.f === undefined && typeof c.v === "number");
  const anyFormula = cells.some((c) => c?.f !== undefined);

  // Sèrie numèrica / de dates
  if (!copy && allNumbers && !anyFormula) {
    const nums = values as number[];
    const isDate = src.every((s) => s.isDate);
    if (isDate) {
      // Mesos o anys si totes les dates comparteixen el dia
      const parts = nums.map((v) => serialToParts(v));
      if (n >= 2 && parts.every((p) => p.d === parts[0].d)) {
        const months = parts.map((p) => p.y * 12 + p.m - 1);
        const dm = months[1] - months[0];
        const arith = months.every((m, i) => i === 0 || m - months[i - 1] === dm);
        if (arith && dm !== 0) {
          for (let k = 1; k <= count; k++) {
            const total = months[n - 1] + dm * k;
            const y = Math.floor(total / 12), m = (total % 12) + 1;
            const d = Math.min(parts[0].d, daysInMonth(y, m));
            out.push({ ...cells[(n - 1 + k) % n]!, ...cells[n - 1]!, v: dateSerial(y, m, d) + (nums[n - 1] % 1) });
          }
          return out;
        }
      }
      const d = n >= 2 ? (nums[n - 1] - nums[0]) / (n - 1) : 1;
      for (let k = 1; k <= count; k++) out.push({ ...cells[n - 1]!, v: nums[n - 1] + d * k });
      return out;
    }
    if (n === 1) {
      for (let k = 1; k <= count; k++) out.push({ ...cells[0]! });
      return out;
    }
    // Tendència lineal (mínims quadrats, com Excel)
    const mx = (n - 1) / 2;
    const my = nums.reduce((a, b) => a + b, 0) / n;
    let sxy = 0, sxx = 0;
    nums.forEach((y, i) => { sxy += (i - mx) * (y - my); sxx += (i - mx) ** 2; });
    const slope = sxx ? sxy / sxx : 0;
    const icpt = my - slope * mx;
    for (let k = 1; k <= count; k++) {
      const v = icpt + slope * (n - 1 + k);
      out.push({ ...cells[(n - 1 + k) % n]!, v: Number(v.toPrecision(15)) });
    }
    return out;
  }

  // Text amb número final o llistes (dies, mesos)
  for (let k = 1; k <= count; k++) {
    const i = (n - 1 + k) % n; // font que es repeteix
    const base = cells[i];
    const cycle = Math.floor((n - 1 + k) / n); // quantes vegades s'ha repetit el patró
    if (!base) { out.push(undefined); continue; }
    if (base.f !== undefined) {
      out.push({ ...base, f: shiftFormula(base.f, step.dr * cycle * n, step.dc * cycle * n), v: null });
      continue;
    }
    if (!copy && typeof base.v === "string") {
      const li = listIndex(base.v);
      if (li) {
        // Pas: si hi ha dues entrades consecutives de la mateixa llista, el seu increment
        let d = 1;
        if (n >= 2 && typeof values[1] === "string" && typeof values[0] === "string") {
          const a = listIndex(values[0] as string), b = listIndex(values[1] as string);
          if (a && b && a.list === b.list) d = (b.idx - a.idx + a.list.length) % a.list.length || 1;
        }
        const len = li.list.length;
        const idx = (((li.idx + (n === 1 ? k : d * n * cycle)) % len) + len) % len;
        out.push({ ...base, v: matchCase(base.v, li.list[idx]) });
        continue;
      }
      const m = /^(.*?)(\d+)(\D*)$/.exec(base.v);
      if (m) {
        let d = 1;
        if (n >= 2) {
          const a = /^(.*?)(\d+)(\D*)$/.exec(String(values[0] ?? "")), b = /^(.*?)(\d+)(\D*)$/.exec(String(values[1] ?? ""));
          if (a && b && a[1] === b[1]) d = parseInt(b[2], 10) - parseInt(a[2], 10);
        }
        const num = parseInt(m[2], 10) + (n === 1 ? k : d * n * cycle);
        const padded = m[2].startsWith("0") ? String(Math.abs(num)).padStart(m[2].length, "0") : String(num);
        out.push({ ...base, v: m[1] + padded + m[3] });
        continue;
      }
    }
    out.push({ ...base });
  }
  return out;
}

/** Sèrie explícita (diàleg «Sèrie»): lineal, geomètrica o de dates per unitat. */
export function makeSeries(start: number, stepValue: number, count: number, type: "linear" | "growth" | "date", dateUnit: "day" | "weekday" | "month" | "year" = "day", stop?: number): number[] {
  const out: number[] = [];
  let v = start;
  for (let i = 0; i < count; i++) {
    if (stop !== undefined && ((stepValue >= 0 && v > stop) || (stepValue < 0 && v < stop))) break;
    out.push(v);
    if (type === "linear") v = Number((v + stepValue).toPrecision(15));
    else if (type === "growth") v = Number((v * stepValue).toPrecision(15));
    else {
      const p = serialToParts(v);
      if (dateUnit === "day") v += stepValue;
      else if (dateUnit === "weekday") {
        let left = Math.abs(stepValue);
        const dir = stepValue >= 0 ? 1 : -1;
        while (left > 0) { v += dir; const dow = serialToParts(v).dow; if (dow !== 0 && dow !== 6) left--; }
      } else if (dateUnit === "month") {
        const total = p.y * 12 + p.m - 1 + stepValue;
        const y = Math.floor(total / 12), m = (total % 12) + 1;
        v = dateSerial(y, m, Math.min(p.d, daysInMonth(y, m)));
      } else v = dateSerial(p.y + stepValue, p.m, Math.min(p.d, daysInMonth(p.y + stepValue, p.m)));
    }
  }
  return out;
}
