/**
 * Reescriptura de referències dins les fórmules (treballa sobre testimonis per
 * conservar el text original): copiar/emplenar (refs relatives), inserir o
 * eliminar files/columnes, canviar el nom o eliminar fulls, moure rangs.
 */

import { colName, MAX_COLS, MAX_ROWS, quoteSheetName, type RangeAddr } from "../model";
import { tokenize, type RefInfo, type Token } from "./tokenizer";

function cellText(c: number, r: number, ac: boolean, ar: boolean): string {
  return `${ac ? "$" : ""}${colName(c)}${ar ? "$" : ""}${r + 1}`;
}

/** Text d'una referència (sense el prefix del full). */
export function refBody(ref: RefInfo): string {
  switch (ref.kind) {
    case "cell": return cellText(ref.c1, ref.r1, ref.ac1, ref.ar1);
    case "range": return `${cellText(ref.c1, ref.r1, ref.ac1, ref.ar1)}:${cellText(ref.c2, ref.r2, ref.ac2, ref.ar2)}`;
    case "cols": return `${ref.ac1 ? "$" : ""}${colName(ref.c1)}:${ref.ac2 ? "$" : ""}${colName(ref.c2)}`;
    case "rows": return `${ref.ar1 ? "$" : ""}${ref.r1 + 1}:${ref.ar2 ? "$" : ""}${ref.r2 + 1}`;
  }
}

function sheetPrefix(tok: Token): string {
  const i = tok.text.lastIndexOf("!");
  return i >= 0 ? tok.text.slice(0, i + 1) : "";
}

function rebuild(src: string, map: (tok: Token) => string | null): string {
  const toks = tokenize(src);
  let out = "";
  let changed = false;
  for (const t of toks) {
    const rep = map(t);
    if (rep !== null && rep !== t.text) { out += rep; changed = true; } else out += t.text;
  }
  return changed ? out : src;
}

/**
 * Desplaça les referències relatives d'una fórmula (copiar d'una cel·la a una altra).
 * Les referències que surten del full es converteixen en #REF!.
 */
export function shiftFormula(src: string, dr: number, dc: number): string {
  if (!dr && !dc) return src;
  return rebuild(src, (t) => {
    if (t.type !== "ref" || !t.ref) return null;
    const r = { ...t.ref };
    if (r.kind !== "cols") { if (!r.ar1) r.r1 += dr; if (!r.ar2) r.r2 += dr; }
    if (r.kind !== "rows") { if (!r.ac1) r.c1 += dc; if (!r.ac2) r.c2 += dc; }
    if (r.r1 < 0 || r.r2 < 0 || r.c1 < 0 || r.c2 < 0 || r.r1 >= MAX_ROWS || r.r2 >= MAX_ROWS || r.c1 >= MAX_COLS || r.c2 >= MAX_COLS) {
      return sheetPrefix(t) + "#REF!";
    }
    return sheetPrefix(t) + refBody(r);
  });
}

function sameSheet(ref: RefInfo, target: string, formulaSheet: string): boolean {
  const s = ref.sheet ?? formulaSheet;
  return s.toLowerCase() === target.toLowerCase();
}

/** Nova posició d'un índex després d'inserir (count > 0) o eliminar (count < 0) a `index`. */
function mapIndex(p: number, index: number, count: number): number | null {
  if (count > 0) return p >= index ? p + count : p;
  const k = -count;
  if (p < index) return p;
  if (p >= index + k) return p - k;
  return null;
}

function mapSpan(a: number, b: number, index: number, count: number, max: number): [number, number] | null {
  if (count > 0) {
    const na = a >= index ? a + count : a;
    const nb = b >= index ? b + count : b;
    if (na >= max) return null;
    return [na, Math.min(nb, max - 1)];
  }
  const k = -count;
  const end = index + k - 1;
  const na = a < index ? a : a > end ? a - k : index;
  const nb = b < index ? b : b > end ? b - k : index - 1;
  if (na > nb) return null;
  return [na, nb];
}

export interface StructureChange {
  /** Full on s'insereix/elimina */
  sheet: string;
  axis: "row" | "col";
  index: number;
  /** > 0 inserir, < 0 eliminar */
  count: number;
}

/** Ajusta una fórmula (escrita al full `formulaSheet`) per una inserció/eliminació de files o columnes. */
export function adjustFormulaForStructure(src: string, formulaSheet: string, ch: StructureChange): string {
  return rebuild(src, (t) => {
    if (t.type !== "ref" || !t.ref || !sameSheet(t.ref, ch.sheet, formulaSheet)) return null;
    const r = { ...t.ref };
    if (ch.axis === "row") {
      if (r.kind === "cols") return null;
      if (r.kind === "cell") {
        const n = mapIndex(r.r1, ch.index, ch.count);
        if (n === null || n >= MAX_ROWS) return sheetPrefix(t) + "#REF!";
        r.r1 = r.r2 = n;
      } else {
        const sp = mapSpan(r.r1, r.r2, ch.index, ch.count, MAX_ROWS);
        if (!sp) return sheetPrefix(t) + "#REF!";
        [r.r1, r.r2] = sp;
      }
    } else {
      if (r.kind === "rows") return null;
      if (r.kind === "cell") {
        const n = mapIndex(r.c1, ch.index, ch.count);
        if (n === null || n >= MAX_COLS) return sheetPrefix(t) + "#REF!";
        r.c1 = r.c2 = n;
      } else {
        const sp = mapSpan(r.c1, r.c2, ch.index, ch.count, MAX_COLS);
        if (!sp) return sheetPrefix(t) + "#REF!";
        [r.c1, r.c2] = sp;
      }
    }
    return sheetPrefix(t) + refBody(r);
  });
}

/**
 * Inserir/eliminar cel·les desplaçant només una franja: `axis` "row" desplaça les files
 * a partir d'`index` (count > 0 avall, < 0 amunt eliminant) però només a les columnes
 * lo..hi (i a l'inrevés per a "col"). Només s'ajusten les referències que cauen
 * completament dins la franja; les eliminades passen a #REF!.
 */
export interface BandShift extends StructureChange { lo: number; hi: number }

export function adjustFormulaForBandShift(src: string, formulaSheet: string, ch: BandShift): string {
  return rebuild(src, (t) => {
    if (t.type !== "ref" || !t.ref || !sameSheet(t.ref, ch.sheet, formulaSheet)) return null;
    const r = { ...t.ref };
    if (ch.axis === "row") {
      if (r.kind === "cols" || r.kind === "rows") return null;
      if (r.c1 < ch.lo || r.c2 > ch.hi) return null;
      const sp = r.kind === "cell" ? (() => { const n = mapIndex(r.r1, ch.index, ch.count); return n === null ? null : [n, n] as [number, number]; })()
        : mapSpan(r.r1, r.r2, ch.index, ch.count, MAX_ROWS);
      if (!sp || sp[1] >= MAX_ROWS) return sheetPrefix(t) + "#REF!";
      [r.r1, r.r2] = sp;
    } else {
      if (r.kind === "cols" || r.kind === "rows") return null;
      if (r.r1 < ch.lo || r.r2 > ch.hi) return null;
      const sp = r.kind === "cell" ? (() => { const n = mapIndex(r.c1, ch.index, ch.count); return n === null ? null : [n, n] as [number, number]; })()
        : mapSpan(r.c1, r.c2, ch.index, ch.count, MAX_COLS);
      if (!sp || sp[1] >= MAX_COLS) return sheetPrefix(t) + "#REF!";
      [r.c1, r.c2] = sp;
    }
    return sheetPrefix(t) + refBody(r);
  });
}

/** Rang dins una franja desplaçada (vegeu adjustFormulaForBandShift). undefined = sense canvis; null = desapareix */
export function adjustRangeForBandShift(rg: RangeAddr, ch: BandShift): RangeAddr | null | undefined {
  if (ch.axis === "row") {
    if (rg.c1 < ch.lo || rg.c2 > ch.hi) return undefined;
    const sp = mapSpan(rg.r1, rg.r2, ch.index, ch.count, MAX_ROWS);
    return sp ? { ...rg, r1: sp[0], r2: sp[1] } : null;
  }
  if (rg.r1 < ch.lo || rg.r2 > ch.hi) return undefined;
  const sp = mapSpan(rg.c1, rg.c2, ch.index, ch.count, MAX_COLS);
  return sp ? { ...rg, c1: sp[0], c2: sp[1] } : null;
}

/** Ajusta un rang (fusions, formats condicionals…) a una inserció/eliminació. null si desapareix. */
export function adjustRangeForStructure(rg: RangeAddr, axis: "row" | "col", index: number, count: number): RangeAddr | null {
  if (axis === "row") {
    const sp = mapSpan(rg.r1, rg.r2, index, count, MAX_ROWS);
    return sp ? { ...rg, r1: sp[0], r2: sp[1] } : null;
  }
  const sp = mapSpan(rg.c1, rg.c2, index, count, MAX_COLS);
  return sp ? { ...rg, c1: sp[0], c2: sp[1] } : null;
}

/** Canvia el nom d'un full a totes les referències. */
export function renameSheetInFormula(src: string, oldName: string, newName: string): string {
  const q = quoteSheetName(newName);
  return rebuild(src, (t) => {
    if ((t.type === "ref" && t.ref?.sheet && t.ref.sheet.toLowerCase() === oldName.toLowerCase())) {
      return `${q}!${refBody(t.ref)}`;
    }
    if (t.type === "name" && t.text.includes("!")) {
      const i = t.text.lastIndexOf("!");
      let s = t.text.slice(0, i);
      if (s.startsWith("'")) s = s.slice(1, -1).replace(/''/g, "'");
      if (s.toLowerCase() === oldName.toLowerCase()) return `${q}!${t.text.slice(i + 1)}`;
    }
    return null;
  });
}

/** Referències a un full eliminat → #REF! */
export function invalidateSheetInFormula(src: string, sheetName: string): string {
  return rebuild(src, (t) => {
    if (t.type === "ref" && t.ref?.sheet && t.ref.sheet.toLowerCase() === sheetName.toLowerCase()) return "#REF!";
    return null;
  });
}

/** Retallar i enganxar: les referències que apunten dins `src` es mouen (dr, dc). */
export function relocateRefsInFormula(f: string, formulaSheet: string, movedSheet: string, src: RangeAddr, dr: number, dc: number, toSheet?: string): string {
  return rebuild(f, (t) => {
    if (t.type !== "ref" || !t.ref || t.ref.kind === "cols" || t.ref.kind === "rows" || !sameSheet(t.ref, movedSheet, formulaSheet)) return null;
    const r = { ...t.ref };
    if (r.r1 < src.r1 || r.r2 > src.r2 || r.c1 < src.c1 || r.c2 > src.c2) return null;
    r.r1 += dr; r.r2 += dr; r.c1 += dc; r.c2 += dc;
    if (r.r1 < 0 || r.c1 < 0 || r.r2 >= MAX_ROWS || r.c2 >= MAX_COLS) return "#REF!";
    let prefix = sheetPrefix(t);
    if (toSheet && toSheet.toLowerCase() !== movedSheet.toLowerCase()) prefix = `${quoteSheetName(toSheet)}!`;
    else if (toSheet && !prefix && formulaSheet.toLowerCase() !== movedSheet.toLowerCase()) prefix = `${quoteSheetName(toSheet)}!`;
    return prefix + refBody(r);
  });
}

/**
 * Fórmula d'una cel·la que es mou (retallar i enganxar): les referències dins el bloc
 * mogut el segueixen; les de fora queden igual (qualificades amb el full d'origen si
 * el bloc canvia de full).
 */
export function relocateMovedFormula(f: string, fromSheet: string, src: RangeAddr, dr: number, dc: number, toSheet: string): string {
  const crossSheet = fromSheet.toLowerCase() !== toSheet.toLowerCase();
  return rebuild(f, (t) => {
    if (t.type !== "ref" || !t.ref) return null;
    const own = !t.ref.sheet || t.ref.sheet.toLowerCase() === fromSheet.toLowerCase();
    const r = { ...t.ref };
    const inside = own && r.kind !== "cols" && r.kind !== "rows" && r.r1 >= src.r1 && r.r2 <= src.r2 && r.c1 >= src.c1 && r.c2 <= src.c2;
    if (inside) {
      r.r1 += dr; r.r2 += dr; r.c1 += dc; r.c2 += dc;
      if (r.r1 < 0 || r.c1 < 0 || r.r2 >= MAX_ROWS || r.c2 >= MAX_COLS) return "#REF!";
      return (t.ref.sheet && crossSheet ? "" : sheetPrefix(t)) + refBody(r);
    }
    if (crossSheet && !t.ref.sheet) return `${quoteSheetName(fromSheet)}!${refBody(r)}`;
    return null;
  });
}

/** Alterna $ d'una referència (F4): A1 → $A$1 → A$1 → $A1 → A1 */
export function cycleAbsolute(ref: RefInfo): RefInfo {
  const r = { ...ref };
  const state = (r.ac1 ? 2 : 0) + (r.ar1 ? 1 : 0);
  const nextState = state === 0 ? 3 : state === 3 ? 1 : state === 1 ? 2 : 0;
  r.ac1 = r.ac2 = (nextState & 2) !== 0;
  r.ar1 = r.ar2 = (nextState & 1) !== 0;
  return r;
}

/** Funcions «noves» que Excel desa amb el prefix _xlfn. als fitxers XLSX. */
const XLFN = new Set([
  "XLOOKUP", "XMATCH", "IFS", "SWITCH", "CONCAT", "TEXTJOIN", "MAXIFS", "MINIFS", "IFNA", "DAYS", "ISOWEEKNUM",
  "STDEV.S", "STDEV.P", "VAR.S", "VAR.P", "MODE.SNGL", "RANK.EQ", "RANK.AVG", "PERCENTILE.INC", "PERCENTILE.EXC",
  "QUARTILE.INC", "QUARTILE.EXC", "CEILING.MATH", "FLOOR.MATH", "FORECAST.LINEAR", "UNICHAR", "UNICODE", "XOR",
  "NUMBERVALUE", "TEXTBEFORE", "TEXTAFTER", "SEQUENCE", "UNIQUE", "SORT", "FILTER", "COVARIANCE.P", "COVARIANCE.S",
]);

/** Text de fórmula per desar al fitxer (afegeix _xlfn. on cal). */
export function toFileFormula(f: string): string {
  return rebuild(f, (t) => (t.type === "func" && XLFN.has(t.text.toUpperCase()) ? `_xlfn.${t.text.toUpperCase()}` : null));
}

/** Text de fórmula llegit d'un fitxer (treu prefixos _xlfn. / _xlws.). */
export function fromFileFormula(f: string): string {
  return f.replace(/_xlfn\.|_xlws\./gi, "");
}

/** Llista de referències d'una fórmula (per acolorir-les a l'editor). */
export function formulaRefs(src: string): { start: number; end: number; ref: RefInfo }[] {
  return tokenize(src).filter((t) => t.type === "ref" && t.ref).map((t) => ({ start: t.start, end: t.end, ref: t.ref! }));
}
