import { formatValue, isDateFormat, DECIMAL_SEP, THOUSANDS_SEP } from "../../numfmt";
import { ERR, FErr, isMatrix, isRef, type EvalResult } from "../types";
import { num, str, textToNumber, toStr, wildcardRegex } from "./helpers";
import { def, type FnCtx, type FnSpec } from "./spec";

const T = "text" as const;

function allText(ctx: FnCtx, args: EvalResult[], skipEmpty: boolean): string[] {
  const out: string[] = [];
  for (const a of args) {
    if (isRef(a) || isMatrix(a)) {
      for (const row of ctx.matrix(a)) for (const v of row) {
        if (v instanceof FErr) throw v;
        const s = toStr(v);
        if (!skipEmpty || s !== "") out.push(s);
      }
    } else {
      const s = toStr(ctx.scalar(a));
      if (!skipEmpty || s !== "") out.push(s);
    }
  }
  return out;
}

/** Converteix els codis de format «catalans» comuns a la sintaxi d'Excel per a TEXT() */
function normalizeTextFormat(fmt: string): string {
  const f = fmt.replace(/aaaa/gi, "yyyy").replace(/aa/gi, "yy");
  // Format escrit a la catalana («#.##0,00», «0,00»): el separador que apareix l'últim és el decimal
  if (/^[#0?.,\s€%$-]+$/.test(f)) {
    const lc = f.lastIndexOf(","), ld = f.lastIndexOf(".");
    const catalan = (lc > ld && ld >= 0) || (ld < 0 && /,[0#?]{1,2}(?![0#?])|,[0#?]{4,}/.test(f));
    if (catalan) return f.replace(/\./g, "\u0001").replace(/,/g, ".").replace(/\u0001/g, ",");
  }
  return f;
}

export const TEXT_FUNCTIONS: FnSpec[] = [
  def("CONCAT", T, "Uneix textos i rangs.", ["text1", "[text2]", "…"], (a, ctx) => allText(ctx, a, false).join("")),
  def("CONCATENATE", T, "Uneix diversos textos en un de sol.", ["text1", "[text2]", "…"], (a, ctx) => a.map((x) => toStr(ctx.scalar(x))).join("")),
  def("TEXTJOIN", T, "Uneix textos amb un delimitador, opcionalment ometent els buits.", ["delimitador", "ignora_buits", "text1", "[text2]", "…"], (a, ctx) => {
    const d = str(ctx, a[0]);
    const skip = !!(ctx.scalar(a[1]) ?? false);
    return allText(ctx, a.slice(2), skip).join(d);
  }, { min: 3 }),
  def("LEFT", T, "Caràcters de l'inici d'un text.", ["text", "[nombre_caràcters]"], (a, ctx) => {
    const n = Math.trunc(num(ctx, a[1], 1));
    if (n < 0) throw ERR.VALUE;
    return [...str(ctx, a[0])].slice(0, n).join("");
  }),
  def("RIGHT", T, "Caràcters del final d'un text.", ["text", "[nombre_caràcters]"], (a, ctx) => {
    const n = Math.trunc(num(ctx, a[1], 1));
    if (n < 0) throw ERR.VALUE;
    const chars = [...str(ctx, a[0])];
    return n === 0 ? "" : chars.slice(-n).join("");
  }),
  def("MID", T, "Caràcters del mig d'un text, a partir d'una posició.", ["text", "posició_inicial", "nombre_caràcters"], (a, ctx) => {
    const s = [...str(ctx, a[0])];
    const st = Math.trunc(num(ctx, a[1])), n = Math.trunc(num(ctx, a[2]));
    if (st < 1 || n < 0) throw ERR.VALUE;
    return s.slice(st - 1, st - 1 + n).join("");
  }),
  def("LEN", T, "Nombre de caràcters d'un text.", ["text"], (a, ctx) => [...str(ctx, a[0])].length),
  def("UPPER", T, "Converteix un text a majúscules.", ["text"], (a, ctx) => str(ctx, a[0]).toLocaleUpperCase("ca")),
  def("LOWER", T, "Converteix un text a minúscules.", ["text"], (a, ctx) => str(ctx, a[0]).toLocaleLowerCase("ca")),
  def("PROPER", T, "Posa en majúscula la primera lletra de cada paraula.", ["text"], (a, ctx) =>
    str(ctx, a[0]).toLocaleLowerCase("ca").replace(/(^|[^\p{L}\p{N}'’·])(\p{L})/gu, (_m, p: string, l: string) => p + l.toLocaleUpperCase("ca"))),
  def("TRIM", T, "Treu els espais sobrants (deixa un sol espai entre paraules).", ["text"], (a, ctx) => str(ctx, a[0]).replace(/ +/g, " ").trim()),
  def("CLEAN", T, "Treu els caràcters no imprimibles.", ["text"], (a, ctx) => str(ctx, a[0]).replace(/[\x00-\x1F]/g, "")),
  def("SUBSTITUTE", T, "Substitueix un text per un altre (totes les aparicions o la n-èsima).", ["text", "text_antic", "text_nou", "[núm_aparició]"], (a, ctx) => {
    const s = str(ctx, a[0]), o = str(ctx, a[1]), n = str(ctx, a[2]);
    if (!o) return s;
    if (a[3] === undefined) return s.split(o).join(n);
    const k = Math.trunc(num(ctx, a[3]));
    if (k < 1) throw ERR.VALUE;
    let idx = -1;
    for (let i = 0; i < k; i++) { idx = s.indexOf(o, idx + 1); if (idx < 0) return s; }
    return s.slice(0, idx) + n + s.slice(idx + o.length);
  }),
  def("REPLACE", T, "Reemplaça part d'un text a partir d'una posició.", ["text_antic", "posició_inicial", "nombre_caràcters", "text_nou"], (a, ctx) => {
    const s = str(ctx, a[0]);
    const st = Math.trunc(num(ctx, a[1])), n = Math.trunc(num(ctx, a[2]));
    if (st < 1 || n < 0) throw ERR.VALUE;
    return s.slice(0, st - 1) + str(ctx, a[3]) + s.slice(st - 1 + n);
  }),
  def("FIND", T, "Posició d'un text dins un altre (distingeix majúscules).", ["text_cercat", "dins_text", "[posició_inicial]"], (a, ctx) => {
    const f = str(ctx, a[0]), s = str(ctx, a[1]);
    const st = Math.trunc(num(ctx, a[2], 1));
    if (st < 1 || st > s.length + 1) throw ERR.VALUE;
    const i = s.indexOf(f, st - 1);
    if (i < 0) throw ERR.VALUE;
    return i + 1;
  }),
  def("SEARCH", T, "Posició d'un text dins un altre (sense distingir majúscules; admet comodins * i ?).", ["text_cercat", "dins_text", "[posició_inicial]"], (a, ctx) => {
    const f = str(ctx, a[0]), s = str(ctx, a[1]);
    const st = Math.trunc(num(ctx, a[2], 1));
    if (st < 1 || st > s.length + 1) throw ERR.VALUE;
    if (/[*?]/.test(f)) {
      const re = wildcardRegex(f);
      const src = re.source.slice(1, -1);
      const r2 = new RegExp(src, "i");
      const m = r2.exec(s.slice(st - 1));
      if (!m) throw ERR.VALUE;
      return m.index + st;
    }
    const i = s.toLowerCase().indexOf(f.toLowerCase(), st - 1);
    if (i < 0) throw ERR.VALUE;
    return i + 1;
  }),
  def("TEXT", T, "Converteix un valor en text amb un format numèric (p. ex. \"0.00\", \"dd/mm/yyyy\").", ["valor", "format"], (a, ctx) => {
    const v = ctx.scalar(a[0]);
    if (v instanceof FErr) throw v;
    const f = normalizeTextFormat(str(ctx, a[1]));
    let x = v;
    if (typeof v === "string") { const n = textToNumber(v); if (n !== null) x = n; }
    // Data/hora negativa o massa gran: Excel retorna #VALUE! (no «#####»)
    if (typeof x === "number" && (x < 0 || x >= 2958466) && isDateFormat(f)) throw ERR.VALUE;
    return formatValue(x, f).text;
  }),
  def("VALUE", T, "Converteix un text que representa un nombre en nombre.", ["text"], (a, ctx) => {
    const v = ctx.scalar(a[0]);
    if (v instanceof FErr) throw v;
    if (typeof v === "number") return v;
    if (v === null) return 0;
    const n = textToNumber(String(v));
    if (n === null) throw ERR.VALUE;
    return n;
  }),
  def("NUMBERVALUE", T, "Converteix text en nombre amb separadors indicats.", ["text", "[separador_decimal]", "[separador_grups]"], (a, ctx) => {
    let s = str(ctx, a[0]).replace(/\s/g, "");
    const dec = a[1] !== undefined ? str(ctx, a[1]) : DECIMAL_SEP;
    const grp = a[2] !== undefined ? str(ctx, a[2]) : THOUSANDS_SEP;
    if (grp) s = s.split(grp).join("");
    if (dec) s = s.replace(dec, ".");
    let pct = 0;
    while (s.endsWith("%")) { pct++; s = s.slice(0, -1); }
    const n = Number(s);
    if (!s || !isFinite(n)) throw ERR.VALUE;
    return n / Math.pow(100, pct);
  }),
  def("FIXED", T, "Formata un nombre amb decimals fixos com a text.", ["nombre", "[decimals]", "[sense_milers]"], (a, ctx) => {
    const n = num(ctx, a[0]);
    const d = Math.trunc(num(ctx, a[1], 2));
    const noSep = a[2] !== undefined && !!ctx.scalar(a[2]);
    const code = (noSep ? "0" : "#,##0") + (d > 0 ? "." + "0".repeat(d) : "");
    return formatValue(d < 0 ? Math.round(n / Math.pow(10, -d)) * Math.pow(10, -d) : n, code).text;
  }),
  def("DOLLAR", T, "Formata un nombre com a moneda (euros).", ["nombre", "[decimals]"], (a, ctx) => {
    const d = Math.max(0, Math.trunc(num(ctx, a[1], 2)));
    return formatValue(num(ctx, a[0]), "#,##0" + (d ? "." + "0".repeat(d) : "") + " €").text;
  }),
  def("REPT", T, "Repeteix un text un nombre de vegades.", ["text", "nombre_vegades"], (a, ctx) => {
    const n = Math.trunc(num(ctx, a[1]));
    if (n < 0) throw ERR.VALUE;
    const s = str(ctx, a[0]);
    if (s.length * n > 32767) throw ERR.VALUE;
    return s.repeat(n);
  }),
  def("EXACT", T, "Comprova si dos textos són exactament iguals (distingeix majúscules).", ["text1", "text2"], (a, ctx) => str(ctx, a[0]) === str(ctx, a[1])),
  def("CHAR", T, "Caràcter corresponent a un codi.", ["nombre"], (a, ctx) => {
    const n = Math.trunc(num(ctx, a[0]));
    if (n < 1 || n > 255) throw ERR.VALUE;
    return String.fromCharCode(n);
  }),
  def("CODE", T, "Codi numèric del primer caràcter d'un text.", ["text"], (a, ctx) => {
    const s = str(ctx, a[0]);
    if (!s) throw ERR.VALUE;
    return s.charCodeAt(0);
  }),
  def("UNICHAR", T, "Caràcter Unicode corresponent a un codi.", ["nombre"], (a, ctx) => {
    const n = Math.trunc(num(ctx, a[0]));
    if (n < 1 || n > 0x10ffff) throw ERR.VALUE;
    return String.fromCodePoint(n);
  }),
  def("UNICODE", T, "Codi Unicode del primer caràcter.", ["text"], (a, ctx) => {
    const s = str(ctx, a[0]);
    if (!s) throw ERR.VALUE;
    return s.codePointAt(0)!;
  }),
  def("T", T, "Retorna el text si el valor és text; si no, un text buit.", ["valor"], (a, ctx) => { const v = ctx.scalar(a[0]); if (v instanceof FErr) throw v; return typeof v === "string" ? v : ""; }),
  def("TEXTBEFORE", T, "Text anterior a un delimitador.", ["text", "delimitador", "[núm_instància]"], (a, ctx) => {
    const s = str(ctx, a[0]), d = str(ctx, a[1]);
    const n = Math.trunc(num(ctx, a[2], 1));
    if (n === 0) throw ERR.VALUE;
    const parts = s.split(d);
    if (parts.length - 1 < Math.abs(n)) throw ERR.NA;
    return n > 0 ? parts.slice(0, n).join(d) : parts.slice(0, parts.length + n).join(d);
  }),
  def("TEXTAFTER", T, "Text posterior a un delimitador.", ["text", "delimitador", "[núm_instància]"], (a, ctx) => {
    const s = str(ctx, a[0]), d = str(ctx, a[1]);
    const n = Math.trunc(num(ctx, a[2], 1));
    if (n === 0) throw ERR.VALUE;
    const parts = s.split(d);
    if (parts.length - 1 < Math.abs(n)) throw ERR.NA;
    return n > 0 ? parts.slice(n).join(d) : parts.slice(parts.length + n).join(d);
  }),
];
