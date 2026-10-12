/**
 * Analitzador lèxic de fórmules (sintaxi anglesa d'Excel; també accepta «;» com a
 * separador d'arguments). Conserva les posicions de cada testimoni per poder
 * reescriure referències (copiar, inserir files…) i acolorir-les a l'editor.
 */

import { colIndex, MAX_COLS, MAX_ROWS } from "../model";

export type TokType =
  | "num" | "str" | "bool" | "err" | "ref" | "name" | "func"
  | "op" | "lparen" | "rparen" | "sep" | "lbrace" | "rbrace" | "rowsep" | "ws" | "unknown";

export interface RefInfo {
  sheet?: string;
  /** El nom del full anava entre cometes al text original */
  quoted?: boolean;
  kind: "cell" | "range" | "cols" | "rows";
  r1: number; c1: number; r2: number; c2: number;
  ar1: boolean; ac1: boolean; ar2: boolean; ac2: boolean;
}

export interface Token {
  type: TokType;
  text: string;
  start: number;
  end: number;
  ref?: RefInfo;
}

const ERR_RE = /^#(?:DIV\/0!|N\/A|NAME\?|NULL!|NUM!|REF!|VALUE!|CIRC!|SPILL!|CALC!|GETTING_DATA)/i;
const NUM_RE = /^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/;
const CELL = "(\\$?)([A-Za-z]{1,3})(\\$?)(\\d{1,7})";
const CELL_RANGE_RE = new RegExp(`^${CELL}(?:\\s*:\\s*${CELL})?(?![A-Za-z0-9_.(\\\\])`);
const COL_RANGE_RE = /^(\$?)([A-Za-z]{1,3})\s*:\s*(\$?)([A-Za-z]{1,3})(?![A-Za-z0-9_(])/;
const ROW_RANGE_RE = /^(\$?)(\d{1,7})\s*:\s*(\$?)(\d{1,7})(?![\d.A-Za-z_(])/;
const SHEET_RE = /^(?:'((?:[^']|'')+)'|([A-Za-z0-9_.À-￿]+))!/;
const IDENT_RE = /^[A-Za-z_\\À-￿][A-Za-z0-9_.À-￿]*/;

function matchRef(src: string): { len: number; ref: RefInfo } | null {
  let m = CELL_RANGE_RE.exec(src);
  if (m) {
    const c1 = colIndex(m[2]), r1 = parseInt(m[4], 10) - 1;
    if (c1 < 0 || c1 >= MAX_COLS || r1 < 0 || r1 >= MAX_ROWS) return null;
    if (m[6]) {
      const c2 = colIndex(m[6]), r2 = parseInt(m[8], 10) - 1;
      if (c2 < 0 || c2 >= MAX_COLS || r2 < 0 || r2 >= MAX_ROWS) return null;
      return { len: m[0].length, ref: { kind: "range", r1, c1, r2, c2, ac1: !!m[1], ar1: !!m[3], ac2: !!m[5], ar2: !!m[7] } };
    }
    return { len: m[0].length, ref: { kind: "cell", r1, c1, r2: r1, c2: c1, ac1: !!m[1], ar1: !!m[3], ac2: !!m[1], ar2: !!m[3] } };
  }
  m = COL_RANGE_RE.exec(src);
  if (m) {
    const c1 = colIndex(m[2]), c2 = colIndex(m[4]);
    if (c1 < 0 || c2 < 0 || c1 >= MAX_COLS || c2 >= MAX_COLS) return null;
    return { len: m[0].length, ref: { kind: "cols", r1: 0, c1, r2: MAX_ROWS - 1, c2, ac1: !!m[1], ar1: true, ac2: !!m[3], ar2: true } };
  }
  m = ROW_RANGE_RE.exec(src);
  if (m) {
    const r1 = parseInt(m[2], 10) - 1, r2 = parseInt(m[4], 10) - 1;
    if (r1 < 0 || r2 < 0 || r1 >= MAX_ROWS || r2 >= MAX_ROWS) return null;
    return { len: m[0].length, ref: { kind: "rows", r1, c1: 0, r2, c2: MAX_COLS - 1, ac1: true, ar1: !!m[1], ac2: true, ar2: !!m[3] } };
  }
  return null;
}

/** Divideix una fórmula (sense "=") en testimonis. No llança mai: el que no reconeix és "unknown". */
export function tokenize(src: string): Token[] {
  const toks: Token[] = [];
  let i = 0;
  let braceDepth = 0;
  const prevSignificant = () => {
    for (let k = toks.length - 1; k >= 0; k--) if (toks[k].type !== "ws") return toks[k];
    return undefined;
  };
  while (i < src.length) {
    const rest = src.slice(i);
    const ch = src[i];
    // Espais
    if (/\s/.test(ch)) {
      let j = i;
      while (j < src.length && /\s/.test(src[j])) j++;
      toks.push({ type: "ws", text: src.slice(i, j), start: i, end: j });
      i = j;
      continue;
    }
    if (ch === '"') {
      let j = i + 1;
      while (j < src.length) {
        if (src[j] === '"') { if (src[j + 1] === '"') { j += 2; continue; } break; }
        j++;
      }
      const end = Math.min(src.length, j + 1);
      toks.push({ type: "str", text: src.slice(i, end), start: i, end });
      i = end;
      continue;
    }
    if (ch === "#") {
      const m = ERR_RE.exec(rest);
      if (m) { toks.push({ type: "err", text: m[0], start: i, end: i + m[0].length }); i += m[0].length; continue; }
    }
    // Referències amb full: Full1!A1, 'Full 1'!A1:B2
    const sm = SHEET_RE.exec(rest);
    if (sm) {
      const after = rest.slice(sm[0].length);
      const r = matchRef(after);
      if (r) {
        const len = sm[0].length + r.len;
        const sheet = sm[1] !== undefined ? sm[1].replace(/''/g, "'") : sm[2];
        toks.push({ type: "ref", text: src.slice(i, i + len), start: i, end: i + len, ref: { ...r.ref, sheet, quoted: sm[1] !== undefined } });
        i += len;
        continue;
      }
      if (after.startsWith("#REF!")) {
        const len = sm[0].length + 5;
        toks.push({ type: "err", text: "#REF!", start: i, end: i + len });
        i += len;
        continue;
      }
      // Nom definit d'àmbit de full: Full1!Nom
      const idm = IDENT_RE.exec(after);
      if (idm) {
        const len = sm[0].length + idm[0].length;
        toks.push({ type: "name", text: src.slice(i, i + len), start: i, end: i + len });
        i += len;
        continue;
      }
    }
    // Rangs de files "1:3" abans que nombres
    if (/[\d$]/.test(ch)) {
      const prev = prevSignificant();
      const canBeRef = !prev || prev.type === "op" || prev.type === "lparen" || prev.type === "sep" || prev.type === "lbrace";
      if (canBeRef) {
        const r = ROW_RANGE_RE.exec(rest);
        if (r) {
          const m = matchRef(rest);
          if (m) { toks.push({ type: "ref", text: rest.slice(0, m.len), start: i, end: i + m.len, ref: m.ref }); i += m.len; continue; }
        }
      }
    }
    if (/[\d.]/.test(ch)) {
      const m = NUM_RE.exec(rest);
      if (m) { toks.push({ type: "num", text: m[0], start: i, end: i + m[0].length }); i += m[0].length; continue; }
    }
    if (ch === "$" || /[A-Za-z]/.test(ch)) {
      const m = matchRef(rest);
      if (m) {
        toks.push({ type: "ref", text: rest.slice(0, m.len), start: i, end: i + m.len, ref: m.ref });
        i += m.len;
        continue;
      }
    }
    const id = IDENT_RE.exec(rest);
    if (id) {
      const end = i + id[0].length;
      let j = end;
      while (j < src.length && src[j] === " ") j++;
      const up = id[0].toUpperCase();
      if (src[j] === "(") toks.push({ type: "func", text: id[0], start: i, end });
      else if (up === "TRUE" || up === "FALSE") toks.push({ type: "bool", text: id[0], start: i, end });
      else toks.push({ type: "name", text: id[0], start: i, end });
      i = end;
      continue;
    }
    const two = src.slice(i, i + 2);
    if (two === "<=" || two === ">=" || two === "<>") { toks.push({ type: "op", text: two, start: i, end: i + 2 }); i += 2; continue; }
    if ("+-*/^&=<>%:".includes(ch)) { toks.push({ type: "op", text: ch, start: i, end: i + 1 }); i++; continue; }
    if (ch === "(") { toks.push({ type: "lparen", text: ch, start: i, end: i + 1 }); i++; continue; }
    if (ch === ")") { toks.push({ type: "rparen", text: ch, start: i, end: i + 1 }); i++; continue; }
    if (ch === "{") { braceDepth++; toks.push({ type: "lbrace", text: ch, start: i, end: i + 1 }); i++; continue; }
    if (ch === "}") { braceDepth = Math.max(0, braceDepth - 1); toks.push({ type: "rbrace", text: ch, start: i, end: i + 1 }); i++; continue; }
    if (ch === ",") { toks.push({ type: "sep", text: ch, start: i, end: i + 1 }); i++; continue; }
    if (ch === ";") { toks.push({ type: braceDepth > 0 ? "rowsep" : "sep", text: ch, start: i, end: i + 1 }); i++; continue; }
    toks.push({ type: "unknown", text: ch, start: i, end: i + 1 });
    i++;
  }
  return toks;
}
