/**
 * Formats numèrics d'Excel ("0.00", "#,##0 €", "dd/mm/yyyy", "0%", "# ?/?",
 * seccions amb ";", colors [Red], condicions [>100]…) amb configuració regional
 * catalana per a la visualització (coma decimal, punt de milers, mesos en català).
 *
 * Els codis de format es desen tal com els escriu Excel (punt decimal i coma de
 * milers dins el codi) per compatibilitat amb els fitxers.
 */

import type { CellPrimitive } from "./model";
import { isErrorValue } from "./model";
import { DAYS_CA, DAYS_CA_SHORT, MONTHS_CA, MONTHS_CA_SHORT, parseDateText, serialToParts } from "./dates";

export const DECIMAL_SEP = ",";
export const THOUSANDS_SEP = ".";
export const TRUE_TEXT = "VERTADER";
export const FALSE_TEXT = "FALS";

export interface FormatResult {
  text: string;
  /** Color del text definit pel format ([Red]…) */
  color?: string;
}

// ─── Anàlisi del codi de format ──────────────────────────────────────────────

type Tok =
  | { t: "lit"; s: string }
  | { t: "dig"; ch: "0" | "#" | "?" }
  | { t: "dot" }
  | { t: "comma" }
  | { t: "pct" }
  | { t: "exp"; plus: boolean }
  | { t: "slash" }
  | { t: "at" }
  | { t: "date"; s: string }
  | { t: "ampm"; s: string }
  | { t: "elapsed"; s: string }
  | { t: "general" };

interface Section {
  toks: Tok[];
  color?: string;
  cond?: { op: string; val: number };
  kind: "number" | "date" | "text" | "general" | "literal";
}

const COLORS: Record<string, string> = {
  black: "#000000", white: "#FFFFFF", red: "#FF0000", green: "#00B050", blue: "#0000FF",
  yellow: "#FFC000", magenta: "#FF00FF", cyan: "#00B0F0",
  negre: "#000000", blanc: "#FFFFFF", vermell: "#FF0000", verd: "#00B050", blau: "#0000FF", groc: "#FFC000",
};
const INDEXED = ["#000000", "#FFFFFF", "#FF0000", "#00FF00", "#0000FF", "#FFFF00", "#FF00FF", "#00FFFF"];

function splitSections(code: string): string[] {
  const out: string[] = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < code.length; i++) {
    const ch = code[i];
    if (ch === '"') { q = !q; cur += ch; continue; }
    if (!q && ch === "\\") { cur += ch + (code[i + 1] ?? ""); i++; continue; }
    if (!q && ch === ";") { out.push(cur); cur = ""; continue; }
    cur += ch;
  }
  out.push(cur);
  return out;
}

function parseSection(src: string): Section {
  const toks: Tok[] = [];
  let color: string | undefined;
  let cond: Section["cond"];
  let i = 0;
  const lit = (s: string) => {
    const last = toks[toks.length - 1];
    if (last && last.t === "lit") last.s += s; else toks.push({ t: "lit", s });
  };
  const lower = src.toLowerCase();
  while (i < src.length) {
    const ch = src[i];
    const lc = lower[i];
    if (ch === '"') {
      const j = src.indexOf('"', i + 1);
      lit(src.slice(i + 1, j < 0 ? undefined : j));
      i = j < 0 ? src.length : j + 1;
      continue;
    }
    if (ch === "\\") { lit(src[i + 1] ?? ""); i += 2; continue; }
    if (ch === "_") { lit(" "); i += 2; continue; }
    if (ch === "*") { i += 2; continue; }
    if (ch === "[") {
      const j = src.indexOf("]", i);
      const inner = src.slice(i + 1, j < 0 ? undefined : j);
      i = j < 0 ? src.length : j + 1;
      const il = inner.toLowerCase();
      if (/^(h+|m+|s+)$/.test(il)) { toks.push({ t: "elapsed", s: il }); continue; }
      const cm = /^(<=|>=|<>|<|>|=)\s*(-?[\d.]+)$/.exec(inner);
      if (cm) { cond = { op: cm[1], val: parseFloat(cm[2]) }; continue; }
      if (COLORS[il]) { color = COLORS[il]; continue; }
      const ci = /^colou?r\s*(\d+)$/.exec(il);
      if (ci) { color = INDEXED[(+ci[1] - 1) % INDEXED.length]; continue; }
      if (inner.startsWith("$")) {
        // [$€-403] → «€»
        const sym = inner.slice(1).split("-")[0];
        lit(sym);
        continue;
      }
      continue; // [DBNum1], [$-F800]… s'ignoren
    }
    if (lower.startsWith("general", i)) { toks.push({ t: "general" }); i += 7; continue; }
    if (ch === "0" || ch === "#" || ch === "?") { toks.push({ t: "dig", ch }); i++; continue; }
    if (ch === ".") {
      // «.0» darrere de segons = fraccions de segon
      toks.push({ t: "dot" }); i++; continue;
    }
    if (ch === ",") { toks.push({ t: "comma" }); i++; continue; }
    if (ch === "%") { toks.push({ t: "pct" }); i++; continue; }
    if ((ch === "E" || ch === "e") && (src[i + 1] === "+" || src[i + 1] === "-") && toks.some((t) => t.t === "dig")) {
      toks.push({ t: "exp", plus: src[i + 1] === "+" }); i += 2; continue;
    }
    if (ch === "/") { toks.push({ t: "slash" }); i++; continue; }
    if (ch === "@") { toks.push({ t: "at" }); i++; continue; }
    if (lower.startsWith("am/pm", i)) { toks.push({ t: "ampm", s: "AM/PM" }); i += 5; continue; }
    if (lower.startsWith("a/p", i)) { toks.push({ t: "ampm", s: "A/P" }); i += 3; continue; }
    if ("ymdhse".includes(lc) || (lc === "a" && /^a{3,4}/.test(lower.slice(i)))) {
      let j = i;
      while (j < src.length && lower[j] === lc) j++;
      let s = lower.slice(i, j);
      if (lc === "e") s = "yyyy";
      if (lc === "a") s = s.length >= 4 ? "dddd" : "ddd"; // aaaa (català/espanyol) = dia de la setmana
      toks.push({ t: "date", s });
      i = j;
      continue;
    }
    lit(ch);
    i++;
  }
  const hasDate = toks.some((t) => t.t === "date" || t.t === "elapsed" || t.t === "ampm");
  const hasDig = toks.some((t) => t.t === "dig");
  const kind: Section["kind"] = hasDate ? "date"
    : toks.some((t) => t.t === "at") ? "text"
    : toks.some((t) => t.t === "general") ? "general"
    : hasDig ? "number" : "literal";
  // En format de data, els "dot/comma/slash" són literals
  if (kind === "date" || kind === "text" || kind === "general" || kind === "literal") {
    const fixed: Tok[] = [];
    for (const t of toks) {
      let rep: Tok = t;
      if (t.t === "dot") rep = kind === "date" ? { t: "dot" } : { t: "lit", s: "." };
      else if (t.t === "comma") rep = { t: "lit", s: "," };
      else if (t.t === "slash") rep = { t: "lit", s: "/" };
      else if (t.t === "pct" && kind !== "general") rep = { t: "lit", s: "%" };
      else if (t.t === "dig" && kind === "date") rep = { t: "dig", ch: t.ch };
      const last = fixed[fixed.length - 1];
      if (rep.t === "lit" && last && last.t === "lit") last.s += rep.s; else fixed.push(rep.t === "lit" ? { ...rep } : rep);
    }
    return { toks: fixed, color, cond, kind };
  }
  return { toks, color, cond, kind };
}

interface ParsedFormat { sections: Section[] }

const cache = new Map<string, ParsedFormat>();

function parseFormat(code: string): ParsedFormat {
  let p = cache.get(code);
  if (p) return p;
  p = { sections: splitSections(code).map(parseSection) };
  if (cache.size > 2000) cache.clear();
  cache.set(code, p);
  return p;
}

// ─── Formatació de nombres ───────────────────────────────────────────────────

/**
 * Text de «General» per a la visualització (com Excel en una columna estàndard):
 * fins a 11 caràcters, notació científica per a valors molt grans o molt petits.
 */
export function formatGeneral(n: number): string {
  if (!isFinite(n)) return "#NUM!";
  if (n === 0) return "0";
  const a = Math.abs(n);
  if (a >= 1e11 || a < 1e-4) return formatScientific(n, 5, true);
  if (Number.isInteger(n)) return String(n);
  const intDigits = Math.max(1, Math.floor(Math.log10(a)) + 1);
  const dec = Math.max(0, 10 - intDigits);
  let s = Number(n.toPrecision(15)).toFixed(dec);
  if (s.includes(".")) s = s.replace(/0+$/, "").replace(/\.$/, "");
  if (s === "-0") s = "0";
  return s.replace(".", DECIMAL_SEP);
}

/**
 * Nombre → text amb tota la precisió (15 xifres significatives), com fa Excel en
 * convertir nombres a text dins les fórmules (=A1&"") i a la barra de fórmules.
 */
export function numberToText(n: number): string {
  if (!isFinite(n)) return "#NUM!";
  if (n === 0) return "0";
  const a = Math.abs(n);
  if (a >= 1e15 || a < 1e-9) return formatScientific(Number(n.toPrecision(15)), 14, true);
  const p = Number(n.toPrecision(15));
  let s = String(p);
  if (/e/i.test(s)) {
    const dec = Math.min(20, 15 - Math.floor(Math.log10(a)));
    s = p.toFixed(dec).replace(/0+$/, "").replace(/\.$/, "");
  }
  return s.replace(".", DECIMAL_SEP);
}

function formatScientific(n: number, decimals: number, trim: boolean): string {
  const parts = n.toExponential(decimals).split("e");
  let m = parts[0];
  const e = parts[1];
  if (trim) m = m.replace(/\.?0+$/, "");
  const exp = parseInt(e, 10);
  return m.replace(".", DECIMAL_SEP) + "E" + (exp < 0 ? "-" : "+") + String(Math.abs(exp)).padStart(2, "0");
}

function roundTo(n: number, dec: number): number {
  if (dec > 15) return n;
  const f = Math.pow(10, dec);
  // Correcció de coma flotant a 15 xifres significatives (2,675 → 2,68) sense afegir unitats espúries
  const x = Math.abs(n) * f;
  const r = Math.round(Number(x.toPrecision(15))) / f;
  return n < 0 ? -r : r;
}

/** Passa un nombre ≥ 0 a text decimal sense notació exponencial. */
function toPlain(n: number, dec: number): string {
  const s = n.toFixed(Math.min(dec, 20));
  return s;
}

function gcd(a: number, b: number): number { while (b) { [a, b] = [b, a % b]; } return a; }

/** Millor fracció amb denominador ≤ maxDen (fraccions contínues). */
function approxFraction(x: number, maxDen: number): [number, number] {
  let bestN = Math.round(x), bestD = 1, bestErr = Math.abs(x - bestN);
  for (let d = 1; d <= maxDen; d++) {
    const nn = Math.round(x * d);
    const err = Math.abs(x - nn / d);
    if (err < bestErr - 1e-12) { bestErr = err; bestN = nn; bestD = d; if (err < 1e-10) break; }
  }
  return [bestN, bestD];
}

function fillDigits(placeholders: ("0" | "#" | "?")[], digits: string, fromLeft: boolean): string[] {
  // Retorna un text per a cada marcador
  const out: string[] = new Array(placeholders.length).fill("");
  if (fromLeft) {
    for (let i = 0; i < placeholders.length; i++) {
      const d = digits[i];
      out[i] = d !== undefined ? d : placeholders[i] === "0" ? "0" : placeholders[i] === "?" ? " " : "";
    }
    return out;
  }
  let di = digits.length - 1;
  for (let i = placeholders.length - 1; i >= 0; i--) {
    if (di >= 0) {
      if (i === 0) { out[i] = digits.slice(0, di + 1); di = -1; }
      else { out[i] = digits[di]; di--; }
    } else out[i] = placeholders[i] === "0" ? "0" : placeholders[i] === "?" ? " " : "";
  }
  return out;
}

function formatNumberSection(sec: Section, value: number, showSign: boolean): string {
  const toks = sec.toks;
  let v = value;
  // Percentatge
  for (const t of toks) if (t.t === "pct") v *= 100;
  // Comes d'escala: comes immediatament després de l'últim dígit (abans del punt o del final)
  let lastDig = -1, dotIdx = -1, expIdx = -1, slashIdx = -1;
  toks.forEach((t, i) => {
    if (t.t === "dig") lastDig = i;
    if (t.t === "dot" && dotIdx < 0) dotIdx = i;
    if (t.t === "exp" && expIdx < 0) expIdx = i;
    if (t.t === "slash" && slashIdx < 0) slashIdx = i;
  });
  const intEnd = dotIdx >= 0 ? dotIdx : expIdx >= 0 ? expIdx : toks.length;
  let scaleCommas = 0;
  let thousands = false;
  const commaScale = new Set<number>();
  for (let i = 0; i < toks.length; i++) {
    if (toks[i].t !== "comma") continue;
    // coma d'escala si no hi ha cap dígit entre ella i el final de la part entera
    let digitAfter = false;
    for (let j = i + 1; j < intEnd; j++) if (toks[j].t === "dig") { digitAfter = true; break; }
    let digitBefore = false;
    for (let j = i - 1; j >= 0; j--) if (toks[j].t === "dig") { digitBefore = true; break; }
    if (i < intEnd && digitAfter && digitBefore) thousands = true;
    else if (digitBefore && !digitAfter && (i < intEnd || i > lastDig)) { scaleCommas++; commaScale.add(i); }
    else if (!digitBefore && digitAfter) thousands = true;
  }
  if (scaleCommas) v /= Math.pow(1000, scaleCommas);
  const neg = v < 0;
  v = Math.abs(v);

  // ── Fraccions ──
  if (slashIdx >= 0 && expIdx < 0) {
    // Separar: [part entera] espai [numerador] / [denominador]
    const before = toks.slice(0, slashIdx);
    const after = toks.slice(slashIdx + 1);
    // Grups de dígits abans de la barra: l'últim grup és el numerador
    const digGroups: number[][] = [];
    let cur: number[] = [];
    before.forEach((t, i) => {
      if (t.t === "dig") cur.push(i);
      else if (cur.length) { digGroups.push(cur); cur = []; }
    });
    if (cur.length) digGroups.push(cur);
    const numIdx = digGroups[digGroups.length - 1] ?? [];
    const intIdx = digGroups.length > 1 ? digGroups[0] : [];
    const denDigits = after.filter((t) => t.t === "dig").length;
    const fixedDen = (() => {
      const litNum = after.map((t) => (t.t === "lit" ? t.s : t.t === "dig" ? t.ch : "")).join("").trim();
      return /^\d+$/.test(litNum) && !after.some((t) => t.t === "dig" && t.ch !== "0") && after.every((t) => t.t !== "dig") ? parseInt(litNum, 10) : 0;
    })();
    let whole = intIdx.length ? Math.floor(v) : 0;
    let frac = v - whole;
    let num: number, den: number;
    if (fixedDen) { den = fixedDen; num = Math.round(frac * den); }
    else { [num, den] = approxFraction(frac, Math.pow(10, Math.max(1, denDigits)) - 1); }
    if (intIdx.length && num === den) { whole += 1; num = 0; }
    if (!intIdx.length && !fixedDen) { [num, den] = approxFraction(v, Math.pow(10, Math.max(1, denDigits)) - 1); whole = 0; frac = v; }
    const g = gcd(num, den) || 1;
    if (!fixedDen) { num /= g; den /= g; }
    let out = "";
    const showFrac = num !== 0 || !intIdx.length;
    before.forEach((t, i) => {
      if (intIdx.includes(i)) {
        if (i === intIdx[0]) out += whole || !showFrac ? String(whole) : "";
      } else if (numIdx.includes(i)) {
        if (i === numIdx[0]) out += showFrac ? String(num) : "";
      } else if (t.t === "lit") out += showFrac || i < (numIdx[0] ?? 0) ? t.s : t.s.replace(/\S/g, "");
    });
    out += showFrac ? "/" : " ";
    let denDone = false;
    for (const t of after) {
      if (t.t === "dig") { if (!denDone) { out += showFrac ? String(den).padEnd(denDigits, " ") : " ".repeat(denDigits); denDone = true; } }
      else if (t.t === "lit") out += fixedDen ? (denDone ? t.s : (denDone = true, showFrac ? String(den) : "")) : t.s;
      else if (t.t === "pct") out += "%";
    }
    return (neg && showSign && (whole || num) ? "-" : "") + out;
  }

  // ── Notació científica ──
  if (expIdx >= 0) {
    const mantToks = toks.slice(0, expIdx);
    const expToks = toks.slice(expIdx + 1);
    const intPh = mantToks.slice(0, dotIdx >= 0 && dotIdx < expIdx ? dotIdx : mantToks.length).filter((t) => t.t === "dig").length;
    const decPh = dotIdx >= 0 && dotIdx < expIdx ? mantToks.slice(dotIdx + 1).filter((t) => t.t === "dig").length : 0;
    let exp = v === 0 ? 0 : Math.floor(Math.log10(v));
    const step = intPh > 1 && mantToks.some((t) => t.t === "dig" && t.ch === "#") ? intPh : 1;
    if (step > 1) exp = Math.floor(exp / step) * step;
    else if (intPh > 1) exp -= intPh - 1;
    let mant = v / Math.pow(10, exp);
    mant = roundTo(mant, decPh);
    if (mant >= Math.pow(10, Math.max(1, step > 1 ? step : intPh))) { mant /= 10; exp += 1; mant = roundTo(mant, decPh); }
    const mantStr = renderFixed(mantToks, mant, decPh, dotIdx >= 0 && dotIdx < expIdx ? dotIdx : -1, false, new Set());
    const expPh = expToks.filter((t) => t.t === "dig").length;
    const expDigits = String(Math.abs(exp)).padStart(Math.max(1, expToks.filter((t) => t.t === "dig" && t.ch === "0").length), "0");
    let expStr = "E" + (exp < 0 ? "-" : exp >= 0 && toks[expIdx].t === "exp" && (toks[expIdx] as { plus: boolean }).plus ? "+" : "");
    let placed = false;
    for (const t of expToks) {
      if (t.t === "dig") { if (!placed) { expStr += expDigits; placed = true; } }
      else if (t.t === "lit") expStr += t.s;
    }
    void expPh;
    return (neg && showSign ? "-" : "") + mantStr + expStr;
  }

  const decPh = dotIdx >= 0 ? toks.slice(dotIdx + 1).filter((t) => t.t === "dig").length : 0;
  v = roundTo(v, decPh);
  const s = renderFixed(toks, v, decPh, dotIdx, thousands, commaScale);
  const isZero = v === 0;
  return (neg && showSign && !isZero ? "-" : "") + s;
}

function renderFixed(toks: Tok[], v: number, decPh: number, dotIdx: number, thousands: boolean, skipCommas: Set<number>): string {
  const plain = toPlain(v, decPh);
  const [intRaw, fracRaw = ""] = plain.split(".");
  const intToks: number[] = [];
  const fracToks: number[] = [];
  toks.forEach((t, i) => {
    if (t.t !== "dig") return;
    if (dotIdx >= 0 && i > dotIdx) fracToks.push(i); else intToks.push(i);
  });
  let intDigits = intRaw === "0" ? "" : intRaw;
  // Si no hi ha marcadors enters, la part entera s'afegeix davant del primer marcador
  const intPh = intToks.map((i) => (toks[i] as { ch: "0" | "#" | "?" }).ch);
  if (!intPh.length && intDigits) {
    // p.ex. ".00" amb valor 12,5 → "12,50"
  }
  const minZeros = intPh.filter((c) => c === "0").length;
  if (!intDigits && minZeros === 0) intDigits = "";
  const intFilled = fillDigits(intPh, intDigits, false);
  // Fracció: treure zeros finals que corresponguin a '#'
  const fracPh = fracToks.map((i) => (toks[i] as { ch: "0" | "#" | "?" }).ch);
  let fracDigits = fracRaw.slice(0, fracPh.length);
  for (let k = fracPh.length - 1; k >= 0; k--) {
    if (fracPh[k] === "0") break;
    if (fracDigits[k] === "0") fracDigits = fracDigits.slice(0, k);
    else break;
  }
  const fracFilled = fillDigits(fracPh, fracDigits, true);
  // Agrupació de milers: compta dígits reals des de la dreta
  const totalIntDigits = intFilled.join("").replace(/\D/g, "").length;
  let emitted = 0;
  let out = "";
  let prefixInt = intToks.length === 0 && intDigits ? intDigits : "";
  toks.forEach((t, i) => {
    switch (t.t) {
      case "dig": {
        const isInt = !(dotIdx >= 0 && i > dotIdx);
        if (isInt) {
          const txt = intFilled[intToks.indexOf(i)];
          for (const ch of txt) {
            out += ch;
            if (/\d/.test(ch)) {
              emitted++;
              const fromRight = totalIntDigits - emitted;
              if (thousands && fromRight > 0 && fromRight % 3 === 0) out += THOUSANDS_SEP;
            }
          }
        } else out += fracFilled[fracToks.indexOf(i)];
        break;
      }
      case "dot":
        if (prefixInt) { out += prefixInt; prefixInt = ""; }
        out += DECIMAL_SEP;
        break;
      case "comma":
        if (!skipCommas.has(i) && !thousands) out += "";
        break;
      case "pct": out += "%"; break;
      case "lit": out += t.s; break;
      case "general": out += formatGeneral(v); break;
      default: break;
    }
  });
  if (prefixInt) out = prefixInt + out;
  return out;
}

// ─── Dates ───────────────────────────────────────────────────────────────────

function formatDateSection(sec: Section, serial: number): string {
  const toks = sec.toks;
  // Precisió de les fraccions de segon (.0, .00, .000 després de s)
  let fracSecDigits = 0;
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (t.t === "dot" && toks[i - 1]?.t === "date" && (toks[i - 1] as { s: string }).s.startsWith("s")) {
      let j = i + 1;
      while (toks[j]?.t === "dig") { fracSecDigits++; j++; }
    }
  }
  const unit = Math.pow(10, fracSecDigits);
  const rounded = Math.round(serial * 86400 * unit) / (86400 * unit);
  const p = serialToParts(rounded);
  const hasAmPm = toks.some((t) => t.t === "ampm");
  let out = "";
  // Distingir m (mes) de m (minut): minut si va després d'h o abans de s
  const dateToks = toks.map((t, i) => ({ t, i })).filter((x) => x.t.t === "date" || x.t.t === "elapsed");
  const isMinute = (idx: number): boolean => {
    const pos = dateToks.findIndex((x) => x.i === idx);
    const prev = dateToks[pos - 1]?.t as { t: string; s: string } | undefined;
    const next = dateToks[pos + 1]?.t as { t: string; s: string } | undefined;
    return !!(prev && prev.s.startsWith("h")) || !!(next && next.s.startsWith("s"));
  };
  const totalSec = Math.round(serial * 86400 * unit) / unit;
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (t.t === "lit") { out += t.s; continue; }
    if (t.t === "dot") {
      if (toks[i + 1]?.t === "dig" && toks[i - 1]?.t === "date") {
        let n = 0; let j = i + 1;
        while (toks[j]?.t === "dig") { n++; j++; }
        const frac = Math.round((p.ms / 1000) * Math.pow(10, n));
        out += DECIMAL_SEP + String(frac).padStart(n, "0");
        i = j - 1;
      } else out += ".";
      continue;
    }
    if (t.t === "dig") { out += t.ch === "#" ? "" : t.ch; continue; }
    if (t.t === "ampm") {
      const pm = p.H >= 12;
      out += t.s === "A/P" ? (pm ? "p" : "a") : pm ? "p. m." : "a. m.";
      continue;
    }
    if (t.t === "elapsed") {
      const c = t.s[0];
      const n = t.s.length;
      const val = c === "h" ? Math.floor(totalSec / 3600) : c === "m" ? Math.floor(totalSec / 60) : Math.floor(totalSec);
      out += String(val).padStart(n, "0");
      continue;
    }
    if (t.t !== "date") continue;
    const s = t.s;
    const c = s[0];
    switch (c) {
      case "y": out += s.length <= 2 ? String(p.y % 100).padStart(2, "0") : String(p.y); break;
      case "d":
        if (s.length === 1) out += String(p.d);
        else if (s.length === 2) out += String(p.d).padStart(2, "0");
        else if (s.length === 3) out += DAYS_CA_SHORT[p.dow];
        else out += DAYS_CA[p.dow];
        break;
      case "h": {
        let h = p.H;
        if (hasAmPm) { h = h % 12; if (h === 0) h = 12; }
        out += s.length >= 2 ? String(h).padStart(2, "0") : String(h);
        break;
      }
      case "s": out += s.length >= 2 ? String(p.S).padStart(2, "0") : String(p.S); break;
      case "m":
        if (s.length <= 2 && isMinute(i)) out += s.length === 2 ? String(p.M).padStart(2, "0") : String(p.M);
        else if (s.length === 1) out += String(p.m);
        else if (s.length === 2) out += String(p.m).padStart(2, "0");
        else if (s.length === 3) out += MONTHS_CA_SHORT[p.m - 1];
        else if (s.length === 5) out += MONTHS_CA[p.m - 1][0];
        else out += MONTHS_CA[p.m - 1];
        break;
      default: break;
    }
  }
  return out;
}

// ─── API ─────────────────────────────────────────────────────────────────────

function condMatch(cond: { op: string; val: number }, v: number): boolean {
  switch (cond.op) {
    case "<": return v < cond.val;
    case "<=": return v <= cond.val;
    case ">": return v > cond.val;
    case ">=": return v >= cond.val;
    case "=": return v === cond.val;
    case "<>": return v !== cond.val;
    default: return false;
  }
}

function pickSection(fmt: ParsedFormat, v: number): { sec: Section; showSign: boolean } {
  const s = fmt.sections;
  const hasCond = s.some((x) => x.cond);
  if (hasCond) {
    for (let i = 0; i < Math.min(s.length, 2); i++) {
      if (s[i].cond && condMatch(s[i].cond!, v)) return { sec: s[i], showSign: i === 0 ? true : !s[i].cond || v >= 0 ? true : false };
    }
    const rest = s.find((x, i) => i >= 1 && !x.cond && x.kind !== "text");
    return { sec: rest ?? s[s.length - 1], showSign: true };
  }
  if (s.length === 1 || (s.length === 2 && s[1].kind === "text")) return { sec: s[0], showSign: true };
  if (v > 0) return { sec: s[0], showSign: true };
  if (v < 0) return { sec: s[1], showSign: false };
  return { sec: s.length >= 3 && s[2].kind !== "text" ? s[2] : s[0], showSign: true };
}

/** Formata un valor de cel·la amb un codi de format d'Excel. */
export function formatValue(v: CellPrimitive, code?: string | null): FormatResult {
  if (v === null || v === undefined) return { text: "" };
  if (typeof v === "boolean") return { text: v ? TRUE_TEXT : FALSE_TEXT };
  if (typeof v === "string") {
    if (isErrorValue(v)) return { text: v };
    if (!code || code === "General" || code === "@") return { text: v };
    const fmt = parseFormat(code);
    const textSec = fmt.sections.length >= 4 ? fmt.sections[3] : fmt.sections.find((s) => s.kind === "text");
    if (!textSec) return { text: v };
    let out = "";
    for (const t of textSec.toks) out += t.t === "at" ? v : t.t === "lit" ? t.s : "";
    return { text: out, color: textSec.color };
  }
  if (!isFinite(v)) return { text: "#NUM!" };
  if (!code || code === "General") return { text: formatGeneral(v) };
  const fmt = parseFormat(code);
  const { sec, showSign } = pickSection(fmt, v);
  try {
    switch (sec.kind) {
      case "general": {
        let out = "";
        for (const t of sec.toks) out += t.t === "general" ? formatGeneral(showSign ? v : Math.abs(v)) : t.t === "lit" ? t.s : t.t === "pct" ? "%" : "";
        return { text: out, color: sec.color };
      }
      case "date": {
        if (v < 0 || v > 2958465.99999) return { text: "#".repeat(10), color: sec.color };
        return { text: formatDateSection(sec, v), color: sec.color };
      }
      case "text": {
        let out = "";
        for (const t of sec.toks) out += t.t === "at" ? formatGeneral(v) : t.t === "lit" ? t.s : "";
        return { text: out, color: sec.color };
      }
      case "literal": {
        let out = "";
        for (const t of sec.toks) out += t.t === "lit" ? t.s : "";
        return { text: (showSign && v < 0 && fmt.sections.length === 1 ? "-" : "") + out, color: sec.color };
      }
      default:
        return { text: formatNumberSection(sec, v, showSign), color: sec.color };
    }
  } catch {
    return { text: formatGeneral(v) };
  }
}

/** El format és de data/hora? */
export function isDateFormat(code?: string | null): boolean {
  if (!code || code === "General") return false;
  const f = parseFormat(code);
  return f.sections[0]?.kind === "date";
}

export function isTimeOnlyFormat(code?: string | null): boolean {
  if (!isDateFormat(code)) return false;
  const toks = parseFormat(code!).sections[0].toks;
  return !toks.some((t) => t.t === "date" && /^[yd]/.test(t.s)) && !toks.some((t) => t.t === "date" && /^m{3,}/.test(t.s));
}

/** Nombre de decimals d'un format (per als botons d'augmentar/reduir decimals). */
export function formatDecimals(code?: string | null): number {
  if (!code || code === "General") return -1;
  const sec = splitSections(code)[0];
  const m = /\.([0#?]+)/.exec(sec.replace(/"[^"]*"/g, ""));
  return m ? m[1].length : 0;
}

/** Augmenta o redueix els decimals d'un format (General → 0.0 / 0). */
export function changeDecimals(code: string | undefined, delta: 1 | -1, sample?: number): string {
  if (!code || code === "General") {
    // Partir del nombre de decimals que es veuen ara
    let dec = 0;
    if (typeof sample === "number" && !Number.isInteger(sample)) {
      const g = formatGeneral(sample);
      dec = (g.split(DECIMAL_SEP)[1] ?? "").replace(/E.*/, "").length;
    }
    dec = Math.max(0, dec + delta);
    return dec ? "0." + "0".repeat(dec) : "0";
  }
  if (isDateFormat(code)) return code;
  return splitSections(code).map((sec) => {
    let done = false;
    // Darrer grup de dígits de la part numèrica
    return sec.replace(/(\.)?([0#?]+)(?![^"]*"(?:[^"]*"[^"]*")*[^"]*$)/g, (m, dot: string | undefined, digs: string, offset: number, whole: string) => {
      if (done) return m;
      const rest = whole.slice(offset + m.length).replace(/"[^"]*"/g, "");
      if (/[0#?]/.test(rest.replace(/E[+-][0#]+/i, ""))) return m; // no és l'últim grup
      done = true;
      if (dot) {
        if (delta > 0) return dot + digs + "0";
        return digs.length > 1 ? dot + digs.slice(0, -1) : "";
      }
      return delta > 0 ? digs + ".0" : digs;
    });
  }).join(";");
}

// ─── Entrada de l'usuari ─────────────────────────────────────────────────────

export interface ParsedInput {
  v: CellPrimitive;
  t?: "n" | "s" | "b";
  /** Format suggerit si la cel·la és General (data, %, moneda…) */
  numFmt?: string;
}

/** Interpreta un nombre escrit a la catalana o a l'anglesa: "1.234,5", "1234.5", "-3,2E+4". */
export function parseNumberText(text: string): number | null {
  let s = text.trim().replace(/ /g, " ");
  if (!s) return null;
  let neg = false;
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1).trim(); }
  // Espais entre xifres («93 123 45 67», «1 2»): és text (configuració catalana)
  if (/\d\s+[\d.,]|[\d.,]\s+\d/.test(s)) return null;
  if (!/^[+-]?[\d.,\s]*\d[\d.,\s]*(?:[eE][+-]?\d+)?$/.test(s)) return null;
  s = s.replace(/\s/g, "");
  let mant = s, exp = "";
  const em = /[eE][+-]?\d+$/.exec(s);
  if (em) { mant = s.slice(0, em.index); exp = em[0]; }
  const hasComma = mant.includes(","), hasDot = mant.includes(".");
  if (hasComma && hasDot) {
    if (mant.lastIndexOf(",") > mant.lastIndexOf(".")) mant = mant.replace(/\./g, "").replace(",", ".");
    else mant = mant.replace(/,/g, "");
  } else if (hasComma) {
    if ((mant.match(/,/g) ?? []).length > 1) {
      if (!/^[+-]?\d{1,3}(,\d{3})+$/.test(mant)) return null;
      mant = mant.replace(/,/g, "");
    } else mant = mant.replace(",", ".");
  } else if (hasDot) {
    // «1.234.567» = milers; «1.234» = milers (convenció catalana); «3.5» = decimal
    if (/^[+-]?\d{1,3}(\.\d{3})+$/.test(mant)) mant = mant.replace(/\./g, "");
    else if ((mant.match(/\./g) ?? []).length > 1) return null;
  }
  const n = Number(mant + exp);
  if (!isFinite(n)) return null;
  return neg ? -n : n;
}

/** Interpreta el text que escriu l'usuari en una cel·la (no fórmules). */
export function parseInput(raw: string, currentFmt?: string): ParsedInput {
  const text = raw;
  if (text === "") return { v: null };
  if (text.startsWith("'")) return { v: text.slice(1), t: "s" };
  if (currentFmt === "@") return { v: text, t: "s" };
  const s = text.trim();
  const up = s.toUpperCase();
  if (up === "VERTADER" || up === "TRUE" || up === "CERT") return { v: true, t: "b" };
  if (up === "FALS" || up === "FALSE") return { v: false, t: "b" };
  // Percentatge
  let m = /^([+-]?[\d.,\s]+)\s*%$/.exec(s);
  if (m) {
    const n = parseNumberText(m[1]);
    if (n !== null) {
      const dec = (m[1].split(/[,.]/)[1] ?? "").length;
      return { v: n / 100, t: "n", numFmt: currentFmt && currentFmt !== "General" ? undefined : dec ? "0." + "0".repeat(Math.min(dec, 4)) + "%" : "0%" };
    }
  }
  // Moneda
  m = /^([+-]?)\s*(?:€\s*([\d.,\s]+)|([\d.,\s]+)\s*€)$/.exec(s);
  if (m) {
    const n = parseNumberText(m[2] ?? m[3]);
    if (n !== null) return { v: m[1] === "-" ? -n : n, t: "n", numFmt: currentFmt && currentFmt !== "General" ? undefined : "#,##0.00 €" };
  }
  m = /^([+-]?)\s*\$\s*([\d.,\s]+)$/.exec(s);
  if (m) {
    const n = parseNumberText(m[2]);
    if (n !== null) return { v: m[1] === "-" ? -n : n, t: "n", numFmt: currentFmt && currentFmt !== "General" ? undefined : "$#,##0.00" };
  }
  const n = parseNumberText(s);
  if (n !== null) {
    const thousands = /\d\.\d{3}(?!\d)/.test(s) && !/,/.test(s) ? true : /\d\.\d{3}.*,/.test(s);
    return { v: n, t: "n", numFmt: thousands && (!currentFmt || currentFmt === "General") ? (Number.isInteger(n) ? "#,##0" : "#,##0.00") : undefined };
  }
  // Fracció «1/2» o «1 1/2» només si el format és de fracció
  if (currentFmt && /\?\/|#\/|\/\d/.test(currentFmt)) {
    m = /^(-?)(?:(\d+)\s+)?(\d+)\/(\d+)$/.exec(s);
    if (m && +m[4] !== 0) {
      const val = (m[2] ? +m[2] : 0) + +m[3] / +m[4];
      return { v: m[1] ? -val : val, t: "n" };
    }
  }
  const d = parseDateText(s);
  if (d) return { v: d.serial, t: "n", numFmt: currentFmt && isDateFormat(currentFmt) ? undefined : d.fmt };
  return { v: text, t: "s" };
}

/** Text per editar una cel·la (el que es veu a la barra de fórmules). */
export function editText(v: CellPrimitive, fmt?: string): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "boolean") return v ? TRUE_TEXT : FALSE_TEXT;
  if (typeof v === "string") return v;
  if (fmt && isDateFormat(fmt)) {
    if (isTimeOnlyFormat(fmt) && v < 1) return formatValue(v, "hh:mm:ss").text;
    const hasTime = Math.abs(v - Math.floor(v)) > 1e-9;
    return formatValue(v, hasTime ? "dd/mm/yyyy hh:mm:ss" : "dd/mm/yyyy").text;
  }
  if (fmt && /%/.test(fmt.replace(/"[^"]*"/g, ""))) return numberToText(v * 100) + "%";
  return numberToText(v);
}

// ─── Catàleg de formats per a la interfície ──────────────────────────────────

export interface FormatPreset { id: string; label: string; code: string; }

export const NUMBER_FORMAT_PRESETS: FormatPreset[] = [
  { id: "general", label: "General", code: "General" },
  { id: "number", label: "Número", code: "#,##0.00" },
  { id: "currency", label: "Moneda", code: "#,##0.00 €" },
  { id: "accounting", label: "Comptabilitat", code: '_-* #,##0.00 €_-;-* #,##0.00 €_-;_-* "-"?? €_-;_-@_-' },
  { id: "shortDate", label: "Data curta", code: "dd/mm/yyyy" },
  { id: "longDate", label: "Data llarga", code: 'dddd, d" de "mmmm" de "yyyy' },
  { id: "time", label: "Hora", code: "hh:mm:ss" },
  { id: "percent", label: "Percentatge", code: "0.00%" },
  { id: "fraction", label: "Fracció", code: "# ?/?" },
  { id: "scientific", label: "Científic", code: "0.00E+00" },
  { id: "text", label: "Text", code: "@" },
];

export const FORMAT_CATEGORIES: { id: string; label: string; codes: string[] }[] = [
  { id: "general", label: "General", codes: ["General"] },
  { id: "number", label: "Número", codes: ["0", "0.00", "#,##0", "#,##0.00", "#,##0.00;[Red]-#,##0.00", "#,##0;[Red]-#,##0", "0.000"] },
  { id: "currency", label: "Moneda", codes: ["#,##0.00 €", "#,##0 €", "#,##0.00 €;[Red]-#,##0.00 €", "$#,##0.00", "£#,##0.00", "#,##0.00 [$USD]"] },
  { id: "accounting", label: "Comptabilitat", codes: ['_-* #,##0.00 €_-;-* #,##0.00 €_-;_-* "-"?? €_-;_-@_-', '_-* #,##0 €_-;-* #,##0 €_-;_-* "-" €_-;_-@_-'] },
  { id: "date", label: "Data", codes: ["dd/mm/yyyy", "d/m/yy", "d-mmm", "d-mmm-yy", "mmm-yy", "mmmm yyyy", 'dddd, d" de "mmmm" de "yyyy', "yyyy-mm-dd", "dd/mm/yyyy hh:mm"] },
  { id: "time", label: "Hora", codes: ["hh:mm", "hh:mm:ss", "h:mm AM/PM", "[h]:mm:ss", "mm:ss.0"] },
  { id: "percent", label: "Percentatge", codes: ["0%", "0.0%", "0.00%"] },
  { id: "fraction", label: "Fracció", codes: ["# ?/?", "# ??/??", "# ?/2", "# ?/4", "# ?/8", "# ??/100"] },
  { id: "scientific", label: "Científic", codes: ["0.00E+00", "0.0E+0", "##0.0E+0"] },
  { id: "text", label: "Text", codes: ["@"] },
  { id: "special", label: "Especial", codes: ["00000", "000 00 00 00", "000-00-0000"] },
];

/** Categoria d'un codi de format (per al desplegable de la cinta). */
export function formatCategory(code?: string | null): string {
  if (!code || code === "General") return "general";
  if (code === "@") return "text";
  if (isDateFormat(code)) return isTimeOnlyFormat(code) ? "time" : "date";
  const c = code.replace(/"[^"]*"/g, "");
  if (/^_-\*/.test(code) || /\*\s/.test(code)) return "accounting";
  if (/%/.test(c)) return "percent";
  if (/E[+-]/i.test(c)) return "scientific";
  if (/[?#0]\s*\/\s*[?#0-9]/.test(c)) return "fraction";
  if (/[€$£¥]|\[\$/.test(code)) return "currency";
  return "number";
}
