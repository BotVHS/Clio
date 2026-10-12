/**
 * Conversió entre la sintaxi de fórmules d'Excel (la del model) i OpenFormula (ODS).
 *
 * SheetJS ho fa amb substitucions de text que corrompen literals ("a,b" → "a;b"),
 * referències a altres fulls ('Full 2'!A1) i matrius; aquí es treballa amb testimonis.
 *
 *   Excel:       SUM('Full 2'!A1:B2;C3)&"a,b"   {1,2;3,4}
 *   OpenFormula: of:=SUM(['Full 2'.A1:.B2];[.C3])&"a,b"   {1;2|3;4}
 */

import { colName, MAX_ROWS } from "../model";
import { tokenize } from "./tokenizer";

/** Funcions que LibreOffice desa amb el prefix COM.MICROSOFT. */
const MS_FUNCS = new Set([
  "IFS", "SWITCH", "MAXIFS", "MINIFS", "CONCAT", "TEXTJOIN", "XLOOKUP", "XMATCH", "FILTER", "SORT", "SORTBY", "UNIQUE",
  "SEQUENCE", "RANDARRAY", "LET", "STDEV.S", "STDEV.P", "VAR.S", "VAR.P", "MODE.SNGL", "MODE.MULT", "PERCENTILE.INC",
  "PERCENTILE.EXC", "QUARTILE.INC", "QUARTILE.EXC", "RANK.EQ", "RANK.AVG", "NORM.DIST", "NORM.INV", "NORM.S.DIST",
  "NORM.S.INV", "CEILING.MATH", "FLOOR.MATH", "CEILING.PRECISE", "FLOOR.PRECISE", "WORKDAY.INTL", "NETWORKDAYS.INTL",
  "T.DIST", "T.INV", "CHISQ.DIST", "BINOM.DIST", "POISSON.DIST", "EXPON.DIST", "GAMMA.DIST", "LOGNORM.DIST",
  "WEIBULL.DIST", "COVARIANCE.P", "COVARIANCE.S", "AGGREGATE",
]);

function quoteOdsSheet(name: string): string {
  return `'${name.replace(/'/g, "''")}'`;
}

function cellOf(c: number, r: number, ac: boolean, ar: boolean): string {
  return `${ac ? "$" : ""}${colName(c)}${ar ? "$" : ""}${r + 1}`;
}

/** Fórmula del model (sense "=") → valor de l'atribut table:formula (amb "of:=") */
export function excelToOpenFormula(f: string): string {
  const toks = tokenize(f);
  let out = "";
  let braces = 0;
  for (const t of toks) {
    switch (t.type) {
      case "ref": {
        const r = t.ref;
        if (!r) { out += t.text; break; }
        const sheet = r.sheet !== undefined ? quoteOdsSheet(r.sheet) : "";
        let a: string, b: string | null = null;
        if (r.kind === "cell") a = cellOf(r.c1, r.r1, r.ac1, r.ar1);
        else if (r.kind === "range") { a = cellOf(r.c1, r.r1, r.ac1, r.ar1); b = cellOf(r.c2, r.r2, r.ac2, r.ar2); }
        else if (r.kind === "cols") { a = cellOf(r.c1, 0, r.ac1, true); b = cellOf(r.c2, MAX_ROWS - 1, r.ac2, true); }
        else { a = `$A${r.ar1 ? "$" : ""}${r.r1 + 1}`; b = `$XFD${r.ar2 ? "$" : ""}${r.r2 + 1}`; }
        out += `[${sheet}.${a}${b ? `:.${b}` : ""}]`;
        break;
      }
      case "sep": out += ";"; break;
      case "rowsep": out += braces > 0 ? "|" : ";"; break;
      case "lbrace": braces++; out += "{"; break;
      case "rbrace": braces = Math.max(0, braces - 1); out += "}"; break;
      case "func": {
        const name = t.text.replace(/^_xlfn\./i, "");
        const up = name.toUpperCase().replace(/\s*\($/, "");
        out += MS_FUNCS.has(up) ? `COM.MICROSOFT.${name}` : name;
        break;
      }
      case "err":
        out += t.text.toUpperCase() === "#REF!" ? "[.#REF!]" : t.text;
        break;
      default: out += t.text;
    }
  }
  return "of:=" + out;
}

/** Valor de table:formula (of:=…, o sense prefix) → fórmula del model (sense "=") */
export function openFormulaToExcel(src: string): string {
  let f = src.trim();
  const ns = /^[a-z]+:/i.exec(f);
  if (ns) f = f.slice(ns[0].length);
  if (f.startsWith("=")) f = f.slice(1);
  let out = "";
  let braces = 0;
  for (let i = 0; i < f.length;) {
    const ch = f[i];
    if (ch === '"') {
      // Literal: es copia tal qual ("" dins el text)
      let j = i + 1;
      while (j < f.length) { if (f[j] === '"') { if (f[j + 1] === '"') { j += 2; continue; } break; } j++; }
      out += f.slice(i, j + 1);
      i = j + 1;
      continue;
    }
    if (ch === "[") {
      const j = f.indexOf("]", i);
      if (j < 0) { out += f.slice(i); break; }
      out += convertOdsRef(f.slice(i + 1, j));
      i = j + 1;
      continue;
    }
    if (ch === "'" ) {
      // Nom de full fora de claudàtors (no estàndard): es copia
      let j = i + 1;
      while (j < f.length) { if (f[j] === "'") { if (f[j + 1] === "'") { j += 2; continue; } break; } j++; }
      out += f.slice(i, j + 1);
      i = j + 1;
      continue;
    }
    if (ch === "{") { braces++; out += ch; i++; continue; }
    if (ch === "}") { braces = Math.max(0, braces - 1); out += ch; i++; continue; }
    if (ch === ";") { out += ","; i++; continue; }
    if (ch === "|" && braces > 0) { out += ";"; i++; continue; }
    if (ch === "~") { out += ","; i++; continue; }
    const m = /^COM\.MICROSOFT\./i.exec(f.slice(i, i + 14));
    if (m) { i += m[0].length; continue; }
    out += ch;
    i++;
  }
  return out;
}

/** Contingut d'una referència entre claudàtors: .A1 | $Full.A1:.B2 | 'Full 2'.A1:'Full 2'.B2 | .A:.A */
function convertOdsRef(body: string): string {
  if (/#REF!/i.test(body)) return "#REF!";
  const parts = splitTopColon(body);
  const conv = parts.map((p) => {
    let s = p.trim();
    let sheet: string | undefined;
    if (s.startsWith("$")) s = s.slice(1);
    if (s.startsWith("'")) {
      let j = 1;
      while (j < s.length) { if (s[j] === "'") { if (s[j + 1] === "'") { j += 2; continue; } break; } j++; }
      sheet = s.slice(1, j).replace(/''/g, "'");
      s = s.slice(j + 1);
    } else {
      const dot = s.lastIndexOf(".");
      if (dot > 0) { sheet = s.slice(0, dot); s = s.slice(dot); }
    }
    if (s.startsWith(".")) s = s.slice(1);
    return { sheet, cell: s };
  });
  const first = conv[0];
  const prefix = first.sheet !== undefined ? `${/^[A-Za-z_][A-Za-z0-9_.]*$/.test(first.sheet) && !/^[A-Za-z]{1,3}\d+$/.test(first.sheet) ? first.sheet : `'${first.sheet.replace(/'/g, "''")}'`}!` : "";
  return prefix + conv.map((c) => c.cell).join(":");
}

function splitTopColon(s: string): string[] {
  const out: string[] = [];
  let cur = "", q = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === "'") q = !q;
    if (ch === ":" && !q) { out.push(cur); cur = ""; continue; }
    cur += ch;
  }
  out.push(cur);
  return out;
}

// ─── Marcadors per substituir les fórmules dins content.xml ──────────────────

/** Marcador sense dígits ni majúscules (SheetJS no hi reconeix cap referència) */
export function odsPlaceholder(n: number): string {
  let s = "";
  let x = n;
  do { s = String.fromCharCode(97 + (x % 26)) + s; x = Math.floor(x / 26); } while (x > 0);
  return `__clio__${s}__`;
}

export function odsPlaceholderIndex(text: string): number | null {
  const m = /^\s*(?:of:)?=?\s*__clio__([a-z]+)__\s*$/.exec(text);
  if (!m) return null;
  let n = 0;
  for (const ch of m[1]) n = n * 26 + (ch.charCodeAt(0) - 97);
  return n;
}
