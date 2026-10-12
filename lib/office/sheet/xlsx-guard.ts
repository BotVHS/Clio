/**
 * Preparació d'un XLSX abans de passar-lo a ExcelJS (servidor).
 *
 * ExcelJS 4.x materialitza CADA cel·la dels intervals de combinació (mergeCell),
 * de validació de dades (dataValidation@sqref) i dels noms definits en carregar el
 * fitxer: un `<mergeCell ref="A1:XFD1048576"/>` de 60 bytes consumeix minuts de CPU
 * i GB de memòria. Abans de cridar ExcelJS:
 *
 *  - es retallen els intervals massa grans a la zona amb dades (+ un marge) i es
 *    descarten els que, tot i així, superin el pressupost de cel·les;
 *  - es treuen de workbook.xml els noms definits amb intervals grans (els noms es
 *    llegeixen aquí directament de l'XML, sense ExcelJS, i es conserven tots:
 *    constants, fórmules, columnes senceres i àmbit de full).
 *
 * També s'extreu la informació que ExcelJS no exposa bé (date1904, noms amb àmbit).
 */

import type JSZipType from "jszip";
import type { DefinedName } from "./model";

/** Àrea a partir de la qual un interval es considera sospitós i es retalla */
const CLIP_AREA = 10_000;
/** Àrea màxima d'un interval (un cop retallat) */
const MAX_RANGE_AREA = 1_000_000;
/** Cel·les totals que ExcelJS pot materialitzar per combinacions i validacions */
const MAX_TOTAL_AREA = 2_000_000;
/** Marge que es deixa més enllà de l'última cel·la amb dades */
const MARGIN_ROWS = 100;
const MARGIN_COLS = 10;

export const XLSX_MAX_ROWS = 1_048_576;
export const XLSX_MAX_COLS = 16_384;

export interface XlsxPrep {
  /** Fitxer reescrit (null si no calia cap canvi) */
  buffer: Uint8Array | null;
  warnings: string[];
  /** Noms definits llegits directament de workbook.xml (sense els _xlnm.*) */
  definedNames: DefinedName[];
  /** Sistema de dates 1904 (Mac antic) */
  date1904: boolean;
  /** Noms dels fulls en l'ordre de workbook.xml */
  sheetNames: string[];
}

export function xmlUnescape(s: string): string {
  return s.replace(/&(lt|gt|amp|quot|apos|#\d+|#x[0-9a-f]+);/gi, (m, e: string) => {
    const l = e.toLowerCase();
    if (l === "lt") return "<";
    if (l === "gt") return ">";
    if (l === "amp") return "&";
    if (l === "quot") return '"';
    if (l === "apos") return "'";
    const code = l.startsWith("#x") ? parseInt(l.slice(2), 16) : parseInt(l.slice(1), 10);
    return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : m;
  });
}

export function xmlEscape(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function attr(tag: string, name: string): string | undefined {
  const m = new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)')`).exec(tag);
  return m ? xmlUnescape(m[2] ?? m[3] ?? "") : undefined;
}

function colNum(letters: string): number {
  let n = 0;
  for (const ch of letters.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n;
}

function colLetters(n: number): string {
  let s = "";
  while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); }
  return s;
}

/** Interval 1-based (A1, A1:B2, A:B, 1:3) */
interface Box { r1: number; c1: number; r2: number; c2: number }

export function parseBox(ref: string): Box | null {
  const t = ref.replace(/\$/g, "").trim();
  let m = /^([A-Z]{1,3})(\d{1,7})(?::([A-Z]{1,3})(\d{1,7}))?$/i.exec(t);
  if (m) {
    const r1 = Number(m[2]), c1 = colNum(m[1]);
    const r2 = m[4] ? Number(m[4]) : r1, c2 = m[3] ? colNum(m[3]) : c1;
    return { r1: Math.min(r1, r2), c1: Math.min(c1, c2), r2: Math.max(r1, r2), c2: Math.max(c1, c2) };
  }
  m = /^([A-Z]{1,3}):([A-Z]{1,3})$/i.exec(t);
  if (m) { const a = colNum(m[1]), b = colNum(m[2]); return { r1: 1, r2: XLSX_MAX_ROWS, c1: Math.min(a, b), c2: Math.max(a, b) }; }
  m = /^(\d{1,7}):(\d{1,7})$/.exec(t);
  if (m) { const a = Number(m[1]), b = Number(m[2]); return { r1: Math.min(a, b), r2: Math.max(a, b), c1: 1, c2: XLSX_MAX_COLS }; }
  return null;
}

const area = (b: Box) => (b.r2 - b.r1 + 1) * (b.c2 - b.c1 + 1);
const boxA1 = (b: Box) => {
  const a = colLetters(b.c1) + b.r1;
  return b.r1 === b.r2 && b.c1 === b.c2 ? a : `${a}:${colLetters(b.c2)}${b.r2}`;
};

/** Àrea total dels intervals d'un text de nom definit ('Full'!$A$1:$B$2,Full2!C:C) */
function refsArea(text: string): number {
  let total = 0;
  const re = /(\$?[A-Z]{1,3}\$?\d{1,7}(?::\$?[A-Z]{1,3}\$?\d{1,7})?|\$?[A-Z]{1,3}:\$?[A-Z]{1,3}|\$?\d{1,7}:\$?\d{1,7})(?![\w(])/gi;
  for (const m of text.replace(/"[^"]*"/g, "").matchAll(re)) {
    const b = parseBox(m[1]);
    if (b) total += area(b);
  }
  return total;
}

/** Última fila / columna amb dades d'un full (1-based), a partir de l'XML */
function sheetExtent(xml: string): { rows: number; cols: number } {
  let rows = 0, cols = 0;
  const reC = /<c\b[^>]*?\br="([A-Z]{1,3})(\d{1,7})"/g;
  let m: RegExpExecArray | null;
  while ((m = reC.exec(xml))) {
    const r = Number(m[2]), c = colNum(m[1]);
    if (r > rows) rows = r;
    if (c > cols) cols = c;
  }
  const reR = /<row\b[^>]*?\br="(\d{1,7})"/g;
  while ((m = reR.exec(xml))) { const r = Number(m[1]); if (r > rows) rows = r; }
  return { rows: Math.max(rows, 1), cols: Math.max(cols, 1) };
}

class Budget {
  used = 0;
  clipped = 0;
  dropped = 0;
}

/**
 * Retalla un interval gran a la zona amb dades. Retorna null si s'ha de descartar.
 * `single` indica si es pot quedar en una sola cel·la (una combinació d'1 cel·la no té sentit).
 */
function clip(b: Box, ext: () => { rows: number; cols: number }, budget: Budget, merge: boolean): Box | null {
  let out = b;
  if (area(b) > CLIP_AREA) {
    const e = ext();
    const maxR = Math.min(XLSX_MAX_ROWS, e.rows + MARGIN_ROWS), maxC = Math.min(XLSX_MAX_COLS, e.cols + MARGIN_COLS);
    if (b.r1 > maxR || b.c1 > maxC) { budget.dropped++; return null; }
    out = { r1: b.r1, c1: b.c1, r2: Math.min(b.r2, maxR), c2: Math.min(b.c2, maxC) };
    if (out.r2 !== b.r2 || out.c2 !== b.c2) budget.clipped++;
  }
  if (merge && out.r1 === out.r2 && out.c1 === out.c2) { budget.dropped++; return null; }
  const a = area(out);
  if (a > MAX_RANGE_AREA || budget.used + a > MAX_TOTAL_AREA) { budget.dropped++; return null; }
  budget.used += a;
  return out;
}

/** Retalla els intervals d'un full. Retorna l'XML nou o null si no hi ha canvis. */
export function boundSheetXml(xml: string, budget: Budget): string | null {
  let extent: { rows: number; cols: number } | null = null;
  const ext = () => (extent ??= sheetExtent(xml));
  let changed = false;

  // Combinacions
  let out = xml.replace(/<mergeCell\b[^>]*?\/>/g, (tag) => {
    const ref = attr(tag, "ref");
    const b = ref ? parseBox(ref) : null;
    if (!b) { changed = true; return ""; }
    const c = clip(b, ext, budget, true);
    if (!c) { changed = true; return ""; }
    if (c.r2 === b.r2 && c.c2 === b.c2) return tag;
    changed = true;
    return `<mergeCell ref="${boxA1(c)}"/>`;
  });

  // Validacions de dades (també les de l'extensió x14, que porten <xm:sqref>)
  const fixSqref = (sqref: string): string | null => {
    const parts: string[] = [];
    let partChanged = false;
    for (const p of sqref.trim().split(/\s+/)) {
      const b = parseBox(p);
      if (!b) { partChanged = true; continue; }
      const c = clip(b, ext, budget, false);
      if (!c) { partChanged = true; continue; }
      if (c.r2 !== b.r2 || c.c2 !== b.c2) partChanged = true;
      parts.push(boxA1(c));
    }
    if (!partChanged) return sqref;
    changed = true;
    return parts.length ? parts.join(" ") : null;
  };
  out = out.replace(/<dataValidation\b[^>]*?(\/>|>[\s\S]*?<\/dataValidation>)/g, (el) => {
    const open = /^<dataValidation\b[^>]*>/.exec(el)?.[0] ?? el;
    const sq = attr(open, "sqref");
    if (sq === undefined) return el;
    const fixed = fixSqref(sq);
    if (fixed === null) return "";
    if (fixed === sq) return el;
    return el.replace(/\bsqref\s*=\s*("[^"]*"|'[^']*')/, `sqref="${fixed}"`);
  });
  out = out.replace(/<x14:dataValidation\b[\s\S]*?<\/x14:dataValidation>/g, (el) => {
    const m = /<xm:sqref>([^<]*)<\/xm:sqref>/.exec(el);
    if (!m) return el;
    const fixed = fixSqref(m[1]);
    if (fixed === null) return "";
    return fixed === m[1] ? el : el.replace(m[0], `<xm:sqref>${fixed}</xm:sqref>`);
  });

  // Formats condicionals (no consumeixen pressupost, però es retallen igualment)
  out = out.replace(/<conditionalFormatting\b[^>]*>/g, (tag) => {
    const sq = attr(tag, "sqref");
    if (!sq) return tag;
    const parts: string[] = [];
    let ch = false;
    for (const p of sq.trim().split(/\s+/)) {
      const b = parseBox(p);
      if (!b) { ch = true; continue; }
      if (area(b) <= CLIP_AREA) { parts.push(p); continue; }
      const e = ext();
      const maxR = Math.min(XLSX_MAX_ROWS, e.rows + MARGIN_ROWS), maxC = Math.min(XLSX_MAX_COLS, e.cols + MARGIN_COLS);
      ch = true;
      if (b.r1 > maxR || b.c1 > maxC) continue;
      parts.push(boxA1({ r1: b.r1, c1: b.c1, r2: Math.min(b.r2, maxR), c2: Math.min(b.c2, maxC) }));
    }
    if (!ch) return tag;
    changed = true;
    return tag.replace(/\bsqref\s*=\s*("[^"]*"|'[^']*')/, `sqref="${parts.join(" ") || "A1"}"`);
  });

  // Enllaços amb interval: només la cel·la superior esquerra
  out = out.replace(/<hyperlink\b[^>]*>/g, (tag) => {
    const ref = attr(tag, "ref");
    const b = ref ? parseBox(ref) : null;
    if (!b || area(b) <= CLIP_AREA) return tag;
    changed = true;
    return tag.replace(/\bref\s*=\s*("[^"]*"|'[^']*')/, `ref="${colLetters(b.c1)}${b.r1}"`);
  });

  return changed ? out : null;
}

/** Noms definits i propietats de workbook.xml; retorna també l'XML per a ExcelJS (sense noms perillosos) */
export function parseWorkbookXml(xml: string): { names: DefinedName[]; date1904: boolean; sheetNames: string[]; safeXml: string | null } {
  const sheetNames: string[] = [];
  for (const m of xml.matchAll(/<sheet\b[^>]*>/g)) {
    const n = attr(m[0], "name");
    if (n !== undefined) sheetNames.push(n);
  }
  const wbPr = /<workbookPr\b[^>]*>/.exec(xml)?.[0];
  const d1904 = wbPr ? attr(wbPr, "date1904") : undefined;
  const date1904 = d1904 === "1" || d1904 === "true";
  const names: DefinedName[] = [];
  let changed = false;
  const safeXml = xml.replace(/<definedName\b([^>]*?)(?:\/>|>([\s\S]*?)<\/definedName>)/g, (el, attrs: string, body: string | undefined) => {
    const name = attr(`<x ${attrs}>`, "name") ?? "";
    const text = xmlUnescape(body ?? "").trim();
    const local = attr(`<x ${attrs}>`, "localSheetId");
    const big = refsArea(text) > CLIP_AREA;
    if (name && !/^_xlnm\./i.test(name)) {
      const sheetIdx = local !== undefined ? Number(local) : NaN;
      const comment = attr(`<x ${attrs}>`, "comment");
      names.push({
        name,
        ref: text.replace(/^=/, ""),
        ...(Number.isInteger(sheetIdx) && sheetNames[sheetIdx] !== undefined ? { sheet: sheetNames[sheetIdx] } : {}),
        ...(comment ? { comment } : {}),
      });
      // ExcelJS no els necessita (es llegeixen i s'escriuen aquí): fora, perquè no els expandeixi
      changed = true;
      return "";
    }
    if (big) { changed = true; return ""; }
    return el;
  });
  return { names, date1904, sheetNames, safeXml: changed ? safeXml.replace(/<definedNames\b[^>]*>\s*<\/definedNames>/, "").replace(/<definedNames\s*\/>/, "") : null };
}

/** Prepara un XLSX (ja comprovat amb assertSafeZip) perquè ExcelJS el pugui carregar sense risc */
export async function prepareXlsx(zip: JSZipType): Promise<XlsxPrep> {
  const warnings: string[] = [];
  let changed = false;
  const files = (zip as unknown as { files: Record<string, { dir: boolean }> }).files;
  const wbEntry = zip.file("xl/workbook.xml");
  let definedNames: DefinedName[] = [];
  let date1904 = false;
  let sheetNames: string[] = [];
  if (wbEntry) {
    const xml = await wbEntry.async("string");
    const p = parseWorkbookXml(xml);
    definedNames = p.names;
    date1904 = p.date1904;
    sheetNames = p.sheetNames;
    if (p.safeXml !== null) { zip.file("xl/workbook.xml", p.safeXml); changed = true; }
  }
  const budget = new Budget();
  for (const name of Object.keys(files)) {
    if (files[name].dir || !/^xl\/worksheets\/[^/]+\.xml$/i.test(name)) continue;
    const xml = await zip.file(name)!.async("string");
    if (!/<mergeCell\b|<dataValidation\b|<x14:dataValidation\b|<conditionalFormatting\b|<hyperlink\b/.test(xml)) continue;
    const fixed = boundSheetXml(xml, budget);
    if (fixed !== null) { zip.file(name, fixed); changed = true; }
  }
  if (budget.dropped || budget.clipped) {
    warnings.push("Algunes combinacions de cel·les o validacions de dades ocupaven intervals desmesurats i s'han retallat a la zona amb dades.");
  }
  const buffer = changed ? await zip.generateAsync({ type: "uint8array", compression: "DEFLATE", compressionOptions: { level: 1 } }) : null;
  return { buffer, warnings, definedNames, date1904, sheetNames };
}

/**
 * Afegeix els noms definits del model al workbook.xml generat per ExcelJS
 * (ExcelJS només admet rangs de cel·les i els expandeix cel·la a cel·la).
 */
export async function patchDefinedNames(xlsx: Uint8Array, names: DefinedName[], toFile: (f: string) => string): Promise<Uint8Array> {
  if (!names.length) return xlsx;
  const JSZip = (await import("jszip")).default;
  const zip = await JSZip.loadAsync(xlsx);
  const entry = zip.file("xl/workbook.xml");
  if (!entry) return xlsx;
  let xml = await entry.async("string");
  const sheetNames: string[] = [];
  for (const m of xml.matchAll(/<sheet\b[^>]*>/g)) { const n = attr(m[0], "name"); if (n !== undefined) sheetNames.push(n); }
  const lower = sheetNames.map((s) => s.toLowerCase());
  const els = names.filter((n) => n.name && n.ref).map((n) => {
    const idx = n.sheet !== undefined ? lower.indexOf(n.sheet.toLowerCase()) : -1;
    const local = idx >= 0 ? ` localSheetId="${idx}"` : "";
    const comment = n.comment ? ` comment="${xmlEscape(n.comment)}"` : "";
    return `<definedName name="${xmlEscape(n.name)}"${local}${comment}>${xmlEscape(toFile(n.ref))}</definedName>`;
  }).join("");
  if (!els) return xlsx;
  if (/<definedNames\b[^>]*>/.test(xml)) xml = xml.replace(/<\/definedNames>/, `${els}</definedNames>`);
  else if (/<definedNames\s*\/>/.test(xml)) xml = xml.replace(/<definedNames\s*\/>/, `<definedNames>${els}</definedNames>`);
  else xml = xml.replace(/<\/sheets>/, `</sheets><definedNames>${els}</definedNames>`);
  zip.file("xl/workbook.xml", xml);
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}
