import { dateSerial, daysInMonth, nowSerial, parseDateText, serialToParts, timeSerial, todaySerial } from "../../dates";
import { ERR, FErr, type EvalResult } from "../types";
import { num, numbers, str, textToNumber } from "./helpers";
import { def, type FnCtx, type FnSpec } from "./spec";

const D = "date" as const;

/** Data com a nombre de sèrie (accepta text de data) */
function dateArg(ctx: FnCtx, x: EvalResult | undefined): number {
  const v = x === undefined ? null : ctx.scalar(x);
  if (v instanceof FErr) throw v;
  if (typeof v === "string") {
    const d = parseDateText(v);
    if (d) return d.serial;
    const n = textToNumber(v);
    if (n === null) throw ERR.VALUE;
    return n;
  }
  const n = num(ctx, x, 0);
  if (n < 0) throw ERR.NUM;
  return n;
}

function weekday(serial: number, type: number): number {
  const dow = serialToParts(serial).dow; // 0 = diumenge
  switch (type) {
    case 1: case 17: return dow + 1;
    case 2: case 11: return ((dow + 6) % 7) + 1;
    case 3: return (dow + 6) % 7;
    case 12: return ((dow + 5) % 7) + 1;
    case 13: return ((dow + 4) % 7) + 1;
    case 14: return ((dow + 3) % 7) + 1;
    case 15: return ((dow + 2) % 7) + 1;
    case 16: return ((dow + 1) % 7) + 1;
    default: throw ERR.NUM;
  }
}

function isoWeek(serial: number): number {
  const p = serialToParts(serial);
  const d = new Date(Date.UTC(p.y, p.m - 1, p.d));
  const day = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - day + 3);
  const ft = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  ft.setUTCDate(ft.getUTCDate() - ((ft.getUTCDay() + 6) % 7) + 3);
  return 1 + Math.round((d.getTime() - ft.getTime()) / (7 * 86400000));
}

function addMonths(serial: number, months: number): { y: number; m: number; d: number } {
  const p = serialToParts(serial);
  const total = p.y * 12 + (p.m - 1) + months;
  const y = Math.floor(total / 12), m = (total % 12) + 1;
  return { y, m, d: Math.min(p.d, daysInMonth(y, m)) };
}

function holidaySet(ctx: FnCtx, x: EvalResult | undefined): Set<number> {
  if (x === undefined || x === null) return new Set();
  return new Set(numbers(ctx, [x]).map(Math.floor));
}

/** Dia laborable segons cap de setmana (codi 1 = dissabte+diumenge) */
function isWorkday(serial: number, holidays: Set<number>, weekendMask = "0000011"): boolean {
  const dow = serialToParts(serial).dow; // 0 diumenge
  const monFirst = (dow + 6) % 7; // 0 dilluns
  if (weekendMask[monFirst] === "1") return false;
  return !holidays.has(Math.floor(serial));
}

function weekendMaskOf(ctx: FnCtx, x: EvalResult | undefined): string {
  if (x === undefined || x === null) return "0000011";
  const v = ctx.scalar(x);
  if (typeof v === "string" && /^[01]{7}$/.test(v)) return v;
  const n = Math.trunc(num(ctx, x));
  const masks: Record<number, string> = {
    1: "0000011", 2: "1000001", 3: "1100000", 4: "0110000", 5: "0011000", 6: "0001100", 7: "0000110",
    11: "0000001", 12: "1000000", 13: "0100000", 14: "0010000", 15: "0001000", 16: "0000100", 17: "0000010",
  };
  if (!masks[n]) throw ERR.NUM;
  return masks[n];
}

function networkdays(start: number, end: number, hol: Set<number>, mask: string): number {
  let s = Math.floor(start), e = Math.floor(end), sign = 1;
  if (s > e) { [s, e] = [e, s]; sign = -1; }
  let n = 0;
  for (let d = s; d <= e; d++) if (isWorkday(d, hol, mask)) n++;
  return n * sign;
}

function workday(start: number, days: number, hol: Set<number>, mask: string): number {
  let d = Math.floor(start);
  const step = days >= 0 ? 1 : -1;
  let left = Math.abs(Math.trunc(days));
  if (!mask.includes("0")) throw ERR.VALUE;
  while (left > 0) { d += step; if (isWorkday(d, hol, mask)) left--; }
  return d;
}

function days360(s: number, e: number, european: boolean): number {
  const a = serialToParts(s), b = serialToParts(e);
  let d1 = a.d, d2 = b.d;
  if (european) { if (d1 === 31) d1 = 30; if (d2 === 31) d2 = 30; }
  else {
    const lastFebA = a.m === 2 && a.d === daysInMonth(a.y, 2);
    if (lastFebA) d1 = 30;
    if (d1 === 31) d1 = 30;
    if (d2 === 31 && d1 >= 30) d2 = 30;
  }
  return (b.y - a.y) * 360 + (b.m - a.m) * 30 + (d2 - d1);
}

/** Hora, minuts i segons arrodonits al segon (com Excel: HOUR(0,99999999) = 0) */
function timeOf(serial: number): { H: number; M: number; S: number } {
  const secs = Math.round((serial - Math.floor(serial)) * 86400) % 86400;
  return { H: Math.floor(secs / 3600), M: Math.floor((secs % 3600) / 60), S: secs % 60 };
}

export const DATE_FUNCTIONS: FnSpec[] = [
  def("TODAY", D, "Data d'avui.", [], () => todaySerial(), { volatile: true }),
  def("NOW", D, "Data i hora actuals.", [], () => nowSerial(), { volatile: true }),
  def("DATE", D, "Crea una data a partir de l'any, el mes i el dia.", ["any", "mes", "dia"], (a, ctx) => {
    let y = Math.trunc(num(ctx, a[0]));
    const m = Math.trunc(num(ctx, a[1])), d = Math.trunc(num(ctx, a[2]));
    if (y >= 0 && y < 1900) y += 1900;
    if (y < 0 || y > 9999) throw ERR.NUM;
    const s = dateSerial(y, m, d);
    if (s < 0) throw ERR.NUM;
    return s;
  }),
  def("TIME", D, "Crea una hora a partir d'hores, minuts i segons.", ["hora", "minut", "segon"], (a, ctx) => {
    const t = timeSerial(Math.trunc(num(ctx, a[0])), Math.trunc(num(ctx, a[1])), Math.trunc(num(ctx, a[2])));
    if (t < 0) throw ERR.NUM;
    return t - Math.floor(t);
  }),
  def("YEAR", D, "Any d'una data.", ["data"], (a, ctx) => serialToParts(dateArg(ctx, a[0])).y),
  def("MONTH", D, "Mes d'una data (1 a 12).", ["data"], (a, ctx) => serialToParts(dateArg(ctx, a[0])).m),
  def("DAY", D, "Dia del mes d'una data (1 a 31).", ["data"], (a, ctx) => serialToParts(dateArg(ctx, a[0])).d),
  def("HOUR", D, "Hora d'un valor de temps (0 a 23).", ["hora"], (a, ctx) => timeOf(dateArg(ctx, a[0])).H),
  def("MINUTE", D, "Minuts d'un valor de temps.", ["hora"], (a, ctx) => timeOf(dateArg(ctx, a[0])).M),
  def("SECOND", D, "Segons d'un valor de temps.", ["hora"], (a, ctx) => timeOf(dateArg(ctx, a[0])).S),
  def("WEEKDAY", D, "Dia de la setmana (1 diumenge … 7 dissabte; tipus 2: 1 dilluns).", ["data", "[tipus]"], (a, ctx) => weekday(dateArg(ctx, a[0]), Math.trunc(num(ctx, a[1], 1)))),
  def("WEEKNUM", D, "Número de setmana de l'any.", ["data", "[tipus]"], (a, ctx) => {
    const s = dateArg(ctx, a[0]);
    const type = Math.trunc(num(ctx, a[1], 1));
    if (type === 21) return isoWeek(s);
    const startDow = type === 1 || type === 17 ? 0 : type === 2 || type === 11 ? 1 : type >= 12 && type <= 16 ? type - 10 : -1;
    if (startDow < 0) throw ERR.NUM;
    const p = serialToParts(s);
    const jan1 = dateSerial(p.y, 1, 1);
    const jan1Dow = serialToParts(jan1).dow;
    const offset = (jan1Dow - startDow + 7) % 7;
    return Math.floor((Math.floor(s) - jan1 + offset) / 7) + 1;
  }),
  def("ISOWEEKNUM", D, "Número de setmana ISO de l'any.", ["data"], (a, ctx) => isoWeek(dateArg(ctx, a[0]))),
  def("EDATE", D, "Data que és un nombre de mesos abans o després d'una data.", ["data_inicial", "mesos"], (a, ctx) => {
    const r = addMonths(dateArg(ctx, a[0]), Math.trunc(num(ctx, a[1])));
    return dateSerial(r.y, r.m, r.d);
  }),
  def("EOMONTH", D, "Últim dia del mes, un nombre de mesos abans o després.", ["data_inicial", "mesos"], (a, ctx) => {
    const r = addMonths(dateArg(ctx, a[0]), Math.trunc(num(ctx, a[1])));
    return dateSerial(r.y, r.m, daysInMonth(r.y, r.m));
  }),
  def("DATEDIF", D, "Diferència entre dues dates en anys (\"Y\"), mesos (\"M\"), dies (\"D\"), \"MD\", \"YM\" o \"YD\".", ["data_inicial", "data_final", "unitat"], (a, ctx) => {
    const s = Math.floor(dateArg(ctx, a[0])), e = Math.floor(dateArg(ctx, a[1]));
    if (s > e) throw ERR.NUM;
    const u = str(ctx, a[2]).toUpperCase();
    const p = serialToParts(s), q = serialToParts(e);
    let months = (q.y - p.y) * 12 + (q.m - p.m);
    if (q.d < p.d) months--;
    switch (u) {
      case "D": return e - s;
      case "M": return months;
      case "Y": return Math.floor(months / 12);
      case "YM": return months % 12;
      case "MD": {
        let d = q.d - p.d;
        if (d < 0) { const pm = q.m === 1 ? 12 : q.m - 1; const py = q.m === 1 ? q.y - 1 : q.y; d += daysInMonth(py, pm); }
        return d;
      }
      case "YD": {
        let start = dateSerial(q.y, p.m, p.d);
        if (start > e) start = dateSerial(q.y - 1, p.m, p.d);
        return e - start;
      }
      default: throw ERR.NUM;
    }
  }),
  def("DAYS", D, "Nombre de dies entre dues dates.", ["data_final", "data_inicial"], (a, ctx) => Math.floor(dateArg(ctx, a[0])) - Math.floor(dateArg(ctx, a[1]))),
  def("DAYS360", D, "Dies entre dues dates segons un any de 360 dies.", ["data_inicial", "data_final", "[mètode]"], (a, ctx) =>
    days360(dateArg(ctx, a[0]), dateArg(ctx, a[1]), a[2] !== undefined && !!ctx.scalar(a[2]))),
  def("NETWORKDAYS", D, "Dies laborables entre dues dates (sense caps de setmana ni festius).", ["data_inicial", "data_final", "[festius]"], (a, ctx) =>
    networkdays(dateArg(ctx, a[0]), dateArg(ctx, a[1]), holidaySet(ctx, a[2]), "0000011")),
  def("NETWORKDAYS.INTL", D, "Dies laborables amb cap de setmana personalitzat.", ["data_inicial", "data_final", "[cap_de_setmana]", "[festius]"], (a, ctx) =>
    networkdays(dateArg(ctx, a[0]), dateArg(ctx, a[1]), holidaySet(ctx, a[3]), weekendMaskOf(ctx, a[2]))),
  def("WORKDAY", D, "Data després d'un nombre de dies laborables.", ["data_inicial", "dies", "[festius]"], (a, ctx) =>
    workday(dateArg(ctx, a[0]), num(ctx, a[1]), holidaySet(ctx, a[2]), "0000011")),
  def("WORKDAY.INTL", D, "Data després d'un nombre de dies laborables (cap de setmana personalitzat).", ["data_inicial", "dies", "[cap_de_setmana]", "[festius]"], (a, ctx) =>
    workday(dateArg(ctx, a[0]), num(ctx, a[1]), holidaySet(ctx, a[3]), weekendMaskOf(ctx, a[2]))),
  def("DATEVALUE", D, "Converteix un text de data en nombre de sèrie.", ["text_data"], (a, ctx) => {
    const d = parseDateText(str(ctx, a[0]));
    if (!d) throw ERR.VALUE;
    return Math.floor(d.serial);
  }),
  def("TIMEVALUE", D, "Converteix un text d'hora en nombre decimal.", ["text_hora"], (a, ctx) => {
    const d = parseDateText(str(ctx, a[0]));
    if (!d) throw ERR.VALUE;
    return d.serial - Math.floor(d.serial);
  }),
  def("YEARFRAC", D, "Fracció d'any entre dues dates.", ["data_inicial", "data_final", "[base]"], (a, ctx) => {
    let s = Math.floor(dateArg(ctx, a[0])), e = Math.floor(dateArg(ctx, a[1]));
    if (s > e) [s, e] = [e, s];
    const basis = Math.trunc(num(ctx, a[2], 0));
    switch (basis) {
      case 0: return days360(s, e, false) / 360;
      case 1: {
        const p = serialToParts(s), q = serialToParts(e);
        const years = q.y - p.y + 1;
        let totalDays = 0;
        for (let y = p.y; y <= q.y; y++) totalDays += dateSerial(y + 1, 1, 1) - dateSerial(y, 1, 1);
        const avg = p.y === q.y || (q.y - p.y === 1 && (q.m < p.m || (q.m === p.m && q.d <= p.d))) ? (dateSerial(p.y + 1, p.m, p.d) - s) : totalDays / years;
        return (e - s) / avg;
      }
      case 2: return (e - s) / 360;
      case 3: return (e - s) / 365;
      case 4: return days360(s, e, true) / 360;
      default: throw ERR.NUM;
    }
  }),
];
