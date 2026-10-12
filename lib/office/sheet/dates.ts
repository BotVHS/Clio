/**
 * Dates d'Excel (sistema 1900, amb el famós 29/02/1900 inexistent que Excel
 * compta per compatibilitat amb Lotus 1-2-3): nombre de sèrie ↔ components.
 */

const MS_DAY = 86_400_000;
/** 30/12/1899 en UTC: origen per a sèries ≥ 61 */
const EPOCH = Date.UTC(1899, 11, 30);

export interface DateParts {
  y: number; m: number; d: number;
  H: number; M: number; S: number; ms: number;
  /** 0 = diumenge */
  dow: number;
}

/**
 * Nombre de sèrie a partir d'any, mes (1-12, pot desbordar) i dia (pot desbordar), com DATE().
 * Segueix el calendari d'Excel, on febrer de 1900 té 29 dies (DATE(1900;2;29) = 60).
 */
export function dateSerial(y: number, m: number, d: number): number {
  const first = Date.UTC(y, m - 1, 1);
  let serial = Math.round((first - EPOCH) / MS_DAY);
  // Primer dia del mes anterior a l'1/3/1900: abans del 29/02/1900 fictici
  if (serial < 61) serial -= 1;
  return serial + (d - 1);
}

export function timeSerial(h: number, m: number, s: number): number {
  return (h * 3600 + m * 60 + s) / 86400;
}

/** Components d'una data a partir del nombre de sèrie (arrodonit al mil·lisegon). */
export function serialToParts(serial: number): DateParts {
  let day = Math.floor(serial);
  let msOfDay = Math.round((serial - day) * MS_DAY);
  if (msOfDay >= MS_DAY) { day += 1; msOfDay -= MS_DAY; }
  const H = Math.floor(msOfDay / 3_600_000);
  const M = Math.floor((msOfDay % 3_600_000) / 60_000);
  const S = Math.floor((msOfDay % 60_000) / 1000);
  const ms = msOfDay % 1000;
  // Dia de la setmana a l'estil d'Excel (1/1/1900 = diumenge): coincideix amb el real a partir de l'1/3/1900
  const dow = (((day + 6) % 7) + 7) % 7;
  if (day === 60) return { y: 1900, m: 2, d: 29, H, M, S, ms, dow };
  if (day === 0) return { y: 1900, m: 1, d: 0, H, M, S, ms, dow };
  const days = day < 60 ? day + 1 : day;
  const dt = new Date(EPOCH + days * MS_DAY);
  return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate(), H, M, S, ms, dow };
}

/**
 * Data JS (UTC) → nombre de sèrie. Conversió lineal, la inversa exacta de com ExcelJS
 * construeix les dates (25569 = 1/1/1970): així les hores i durades (0,5 → 12:00,
 * 1,75 → 42:00) no es desplacen.
 */
export function jsDateToSerial(d: Date): number {
  return d.getTime() / MS_DAY + 25569;
}

/** Nombre de sèrie → data JS (UTC), inversa de jsDateToSerial */
export function serialToJsDate(serial: number): Date {
  return new Date(Math.round((serial - 25569) * MS_DAY));
}

/** Data local actual → nombre de sèrie (TODAY/NOW) */
export function nowSerial(): number {
  const n = new Date();
  return dateSerial(n.getFullYear(), n.getMonth() + 1, n.getDate()) + timeSerial(n.getHours(), n.getMinutes(), n.getSeconds());
}

export function todaySerial(): number {
  const n = new Date();
  return dateSerial(n.getFullYear(), n.getMonth() + 1, n.getDate());
}

export function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function isLeapYear(y: number): boolean {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

export const MONTHS_CA = ["gener", "febrer", "març", "abril", "maig", "juny", "juliol", "agost", "setembre", "octubre", "novembre", "desembre"];
export const MONTHS_CA_SHORT = ["gen.", "febr.", "març", "abr.", "maig", "juny", "jul.", "ag.", "set.", "oct.", "nov.", "des."];
export const DAYS_CA = ["diumenge", "dilluns", "dimarts", "dimecres", "dijous", "divendres", "dissabte"];
export const DAYS_CA_SHORT = ["dg.", "dl.", "dt.", "dc.", "dj.", "dv.", "ds."];

/**
 * Interpreta un text com a data/hora en format català (dd/mm/aaaa, d-mmm-aa, aaaa-mm-dd,
 * hh:mm[:ss]). Retorna el nombre de sèrie i un format suggerit.
 */
export function parseDateText(text: string): { serial: number; fmt: string } | null {
  const s = text.trim().toLowerCase();
  if (!s) return null;
  let m: RegExpExecArray | null;
  // Hora sola
  if ((m = /^(\d{1,2}):(\d{2})(?::(\d{2}(?:[.,]\d+)?))?\s*(a\.?\s*m\.?|p\.?\s*m\.?|am|pm)?$/.exec(s))) {
    let h = +m[1];
    const mi = +m[2];
    const sec = m[3] ? parseFloat(m[3].replace(",", ".")) : 0;
    if (m[4]) { const pm = m[4].startsWith("p"); if (h === 12) h = pm ? 12 : 0; else if (pm) h += 12; }
    if (mi > 59 || sec >= 60) return null;
    return { serial: timeSerial(h, mi, sec), fmt: m[3] ? "hh:mm:ss" : "hh:mm" };
  }
  let datePart = s, timePart = "";
  const sp = /^(\S+)\s+(\d{1,2}:\d{2}(?::\d{2})?)$/.exec(s);
  if (sp) { datePart = sp[1]; timePart = sp[2]; }
  let y = 0, mo = 0, d = 0, fmt = "dd/mm/yyyy";
  if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(datePart))) {
    y = +m[1]; mo = +m[2]; d = +m[3]; fmt = "yyyy-mm-dd";
  } else if ((m = /^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?$/.exec(datePart))) {
    d = +m[1]; mo = +m[2];
    y = m[3] ? +m[3] : new Date().getFullYear();
    if (m[3] && m[3].length === 2) y += y < 30 ? 2000 : 1900;
    fmt = m[3] ? "dd/mm/yyyy" : "d-mmm";
    if (datePart.includes(".") && !m[3]) return null; // «1.5» és un nombre
  } else if ((m = /^(\d{1,2})[\s-]([a-zç.]+)[\s-]?(\d{2,4})?$/.exec(datePart))) {
    const name = m[2].replace(/\.$/, "");
    const idx = MONTHS_CA.findIndex((x, i) => x.startsWith(name) || MONTHS_CA_SHORT[i].replace(".", "") === name || EN_MONTHS[i] === name.slice(0, 3));
    if (idx < 0 || name.length < 3) return null;
    d = +m[1]; mo = idx + 1;
    y = m[3] ? +m[3] : new Date().getFullYear();
    if (m[3] && m[3].length === 2) y += y < 30 ? 2000 : 1900;
    fmt = m[3] ? "d-mmm-yy" : "d-mmm";
  } else return null;
  const feb29_1900 = y === 1900 && mo === 2 && d === 29;
  if (mo < 1 || mo > 12 || d < 1 || (d > daysInMonth(y, mo) && !feb29_1900) || y < 1900 || y > 9999) return null;
  let serial = dateSerial(y, mo, d);
  if (timePart) {
    const t = parseDateText(timePart);
    if (!t) return null;
    serial += t.serial;
    fmt = "dd/mm/yyyy hh:mm";
  }
  return { serial, fmt };
}

const EN_MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
