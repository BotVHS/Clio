/**
 * Operacions pures sobre paràgrafs de text enriquit (posicions = paràgraf + desplaçament
 * de caràcter). Les fa servir l'editor in situ, la cinta (format sobre la selecció),
 * cercar/reemplaçar i el corrector ortogràfic. Isomòrfic.
 */

import type { Paragraph, RunStyle, TextRun } from "./model";

export interface TextPos { p: number; o: number }
export interface TextRange { start: TextPos; end: TextPos }

export function paraText(p: Paragraph): string {
  return p.runs.map((r) => r.text).join("");
}

export function cmpPos(a: TextPos, b: TextPos): number {
  return a.p !== b.p ? a.p - b.p : a.o - b.o;
}

export function normRange(r: TextRange): TextRange {
  return cmpPos(r.start, r.end) <= 0 ? r : { start: r.end, end: r.start };
}

export function isCollapsed(r: TextRange): boolean {
  return r.start.p === r.end.p && r.start.o === r.end.o;
}

export function fullRange(paras: Paragraph[]): TextRange {
  const last = Math.max(0, paras.length - 1);
  return { start: { p: 0, o: 0 }, end: { p: last, o: paras[last] ? paraText(paras[last]).length : 0 } };
}

const STYLE_KEYS: (keyof RunStyle)[] = ["bold", "italic", "underline", "strike", "color", "highlight", "size", "font", "link", "baseline", "caps", "spacing", "outline", "shadow"];

export function styleOf(r: RunStyle | undefined): RunStyle {
  const out: RunStyle = {};
  if (!r) return out;
  for (const k of STYLE_KEYS) if (r[k] !== undefined) (out as Record<string, unknown>)[k] = r[k];
  return out;
}

function sameStyle(a: TextRun, b: TextRun): boolean {
  if (a.field || b.field) return false;
  return JSON.stringify(styleOf(a)) === JSON.stringify(styleOf(b));
}

export function normalizeRuns(runs: TextRun[]): TextRun[] {
  const out: TextRun[] = [];
  for (const r of runs) {
    if (!r.text && !r.field) continue;
    const prev = out[out.length - 1];
    if (prev && sameStyle(prev, r)) out[out.length - 1] = { ...prev, text: prev.text + r.text };
    else out.push({ ...r });
  }
  return out;
}

/** Divideix els fragments perquè hi hagi una frontera a `o` */
function splitAt(runs: TextRun[], o: number): TextRun[] {
  const out: TextRun[] = [];
  let pos = 0;
  for (const r of runs) {
    const len = r.text.length;
    if (o > pos && o < pos + len && !r.field) {
      out.push({ ...r, text: r.text.slice(0, o - pos) }, { ...r, text: r.text.slice(o - pos) });
    } else out.push(r);
    pos += len;
  }
  return out;
}

/** Estil al punt (caràcter anterior; si no n'hi ha, el següent o els valors per defecte del paràgraf) */
export function styleAt(paras: Paragraph[], pos: TextPos): RunStyle {
  const p = paras[pos.p];
  if (!p) return {};
  let acc = 0;
  let prev: TextRun | undefined;
  for (const r of p.runs) {
    if (pos.o <= acc + r.text.length && pos.o > acc) return styleOf(r);
    if (acc >= pos.o && !prev) return styleOf(r);
    prev = r;
    acc += r.text.length;
  }
  if (prev) return styleOf(prev);
  return styleOf(p.defaults);
}

/** Estil comú dins un rang (els valors que difereixen queden undefined) */
export function styleInRange(paras: Paragraph[], range: TextRange): RunStyle {
  const r = normRange(range);
  if (isCollapsed(r)) return styleAt(paras, r.start);
  const styles: RunStyle[] = [];
  forEachRunInRange(paras, r, (run) => styles.push(styleOf(run)));
  if (!styles.length) return styleAt(paras, r.start);
  const out: RunStyle = { ...styles[0] };
  for (const s of styles.slice(1)) {
    for (const k of STYLE_KEYS) {
      if (JSON.stringify(out[k]) !== JSON.stringify(s[k])) delete out[k];
    }
  }
  return out;
}

function forEachRunInRange(paras: Paragraph[], r: TextRange, fn: (run: TextRun) => void) {
  for (let pi = r.start.p; pi <= r.end.p; pi++) {
    const p = paras[pi];
    if (!p) continue;
    const from = pi === r.start.p ? r.start.o : 0;
    const to = pi === r.end.p ? r.end.o : Infinity;
    let acc = 0;
    for (const run of p.runs) {
      const a = acc, b = acc + run.text.length;
      if (b > from && a < to) fn(run);
      acc = b;
    }
  }
}

/** Rang de la paraula al voltant d'una posició */
export function wordRange(paras: Paragraph[], pos: TextPos): TextRange {
  const t = paras[pos.p] ? paraText(paras[pos.p]) : "";
  const isW = (c: string) => /[\p{L}\p{N}_'’·-]/u.test(c);
  let a = pos.o, b = pos.o;
  while (a > 0 && isW(t[a - 1])) a--;
  while (b < t.length && isW(t[b])) b++;
  return { start: { p: pos.p, o: a }, end: { p: pos.p, o: b } };
}

export type RunPatch = Partial<RunStyle> | ((r: RunStyle) => RunStyle);

function applyPatch<T extends RunStyle>(r: T, patch: RunPatch): T {
  if (typeof patch === "function") return { ...r, ...patch(r) } as T;
  const out = { ...r } as T;
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined || v === null) delete (out as Record<string, unknown>)[k];
    else (out as Record<string, unknown>)[k] = v;
  }
  return out;
}

/**
 * Aplica un format de caràcter a un rang. Si el rang és buit s'aplica a la paraula;
 * si no hi ha paraula, als valors per defecte del paràgraf (text que s'escrigui).
 */
export function applyRunStyle(paras: Paragraph[], range: TextRange, patch: RunPatch): { paras: Paragraph[]; range: TextRange } {
  let r = normRange(range);
  if (isCollapsed(r)) {
    const w = wordRange(paras, r.start);
    if (isCollapsed(w)) {
      const out = paras.map((p, i) => (i === r.start.p ? { ...p, defaults: applyPatch(p.defaults ?? styleAt(paras, r.start), patch), runs: p.runs.length ? p.runs : [] } : p));
      return { paras: out, range };
    }
    r = w;
  }
  const out = paras.map((p, pi) => {
    if (pi < r.start.p || pi > r.end.p) return p;
    const len = paraText(p).length;
    const from = pi === r.start.p ? r.start.o : 0;
    const to = pi === r.end.p ? r.end.o : len;
    let runs = splitAt(splitAt(p.runs, from), to);
    let acc = 0;
    runs = runs.map((run) => {
      const a = acc, b = acc + run.text.length;
      acc = b;
      return b > from && a < to ? applyPatch(run, patch) : run;
    });
    const whole = from === 0 && to >= len;
    return { ...p, runs: normalizeRuns(runs), ...(whole || !p.runs.length ? { defaults: applyPatch(p.defaults ?? {}, patch) } : {}) };
  });
  return { paras: out, range: isCollapsed(normRange(range)) ? range : r };
}

/** Aplica propietats de paràgraf als paràgrafs del rang */
export function applyParaProps(paras: Paragraph[], range: TextRange, patch: Partial<Paragraph> | ((p: Paragraph, index: number) => Partial<Paragraph>)): Paragraph[] {
  const r = normRange(range);
  return paras.map((p, i) => {
    if (i < r.start.p || i > r.end.p) return p;
    const pt = typeof patch === "function" ? patch(p, i) : patch;
    const out = { ...p } as Paragraph;
    for (const [k, v] of Object.entries(pt)) {
      if (v === undefined) delete (out as unknown as Record<string, unknown>)[k];
      else (out as unknown as Record<string, unknown>)[k] = v;
    }
    return out;
  });
}

/** Desplaça una posició fora d'un camp (els camps són atòmics) */
export function snapPos(paras: Paragraph[], pos: TextPos): TextPos {
  const p = paras[pos.p];
  if (!p) return pos;
  let acc = 0;
  for (const r of p.runs) {
    const a = acc, b = acc + r.text.length;
    acc = b;
    if (r.field && pos.o > a && pos.o < b) return { p: pos.p, o: b };
  }
  return pos;
}

function sliceRuns(runs: TextRun[], from: number, to: number): TextRun[] {
  const out: TextRun[] = [];
  let acc = 0;
  for (const r of runs) {
    const a = acc, b = acc + r.text.length;
    acc = b;
    // Els camps (número de diapositiva, data) només es conserven si queden sencers dins el tros
    if (r.field) { if (a >= from && b <= to && !(a === b && (a < from || a >= to))) out.push(r); continue; }
    if (b <= from || a >= to) continue;
    out.push({ ...r, text: r.text.slice(Math.max(0, from - a), Math.min(r.text.length, to - a)) });
  }
  return out;
}

/** Esborra el contingut d'un rang (fusiona paràgrafs) */
export function deleteRange(paras: Paragraph[], range: TextRange): { paras: Paragraph[]; pos: TextPos } {
  const r = normRange(range);
  if (isCollapsed(r)) return { paras, pos: r.start };
  const a = paras[r.start.p], b = paras[r.end.p];
  if (!a || !b) return { paras, pos: r.start };
  const head = sliceRuns(a.runs, 0, r.start.o);
  const tail = sliceRuns(b.runs, r.end.o, Infinity);
  const merged: Paragraph = { ...a, runs: normalizeRuns([...head, ...tail]) };
  if (!merged.runs.length) merged.defaults = a.defaults ?? styleAt(paras, r.start);
  const out = [...paras.slice(0, r.start.p), merged, ...paras.slice(r.end.p + 1)];
  return { paras: out, pos: r.start };
}

/**
 * Insereix text (amb "\n" = paràgraf nou, "\v" = salt de línia) a un rang,
 * amb l'estil indicat o el del punt d'inserció.
 */
export function insertText(paras: Paragraph[], range: TextRange, text: string, style?: RunStyle): { paras: Paragraph[]; pos: TextPos } {
  const base = style ?? styleAt(paras, normRange(range).start);
  const del = deleteRange(paras, range);
  let ps = del.paras;
  let pos = snapPos(del.paras, del.pos);
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  lines.forEach((line, i) => {
    if (i > 0) {
      const s = splitParagraph(ps, pos);
      ps = s.paras; pos = s.pos;
    }
    if (line) {
      const t = line.replace(/\v/g, "\n");
      const p = ps[pos.p];
      const runs = splitAt(p.runs, pos.o);
      let acc = 0, idx = runs.length;
      for (let k = 0; k < runs.length; k++) { if (acc >= pos.o) { idx = k; break; } acc += runs[k].text.length; }
      const newRuns = [...runs.slice(0, idx), { ...base, text: t }, ...runs.slice(idx)];
      ps = ps.map((pp, j) => (j === pos.p ? { ...pp, runs: normalizeRuns(newRuns) } : pp));
      pos = { p: pos.p, o: pos.o + t.length };
    }
  });
  return { paras: ps, pos };
}

/** Divideix un paràgraf (Intro) */
export function splitParagraph(paras: Paragraph[], at: TextPos): { paras: Paragraph[]; pos: TextPos } {
  const pos = snapPos(paras, at);
  const p = paras[pos.p];
  if (!p) return { paras, pos };
  const st = styleAt(paras, pos);
  const head = sliceRuns(p.runs, 0, pos.o);
  const tail = sliceRuns(p.runs, pos.o, Infinity);
  const a: Paragraph = { ...p, runs: normalizeRuns(head), ...(head.length ? {} : { defaults: p.defaults ?? st }) };
  const b: Paragraph = { ...p, runs: normalizeRuns(tail), defaults: { ...(p.defaults ?? {}), ...st } };
  return { paras: [...paras.slice(0, pos.p), a, b, ...paras.slice(pos.p + 1)], pos: { p: pos.p + 1, o: 0 } };
}

/** Text pla d'un rang ("\n" entre paràgrafs) */
export function rangeText(paras: Paragraph[], range: TextRange): string {
  const r = normRange(range);
  const out: string[] = [];
  for (let i = r.start.p; i <= r.end.p; i++) {
    const t = paras[i] ? paraText(paras[i]) : "";
    out.push(t.slice(i === r.start.p ? r.start.o : 0, i === r.end.p ? r.end.o : undefined));
  }
  return out.join("\n");
}

/** Substitueix text d'un paràgraf conservant el format (diff mínim) */
export function replaceParagraphText(p: Paragraph, newText: string): Paragraph {
  const old = paraText(p);
  if (old === newText) return p;
  let a = 0;
  while (a < old.length && a < newText.length && old[a] === newText[a]) a++;
  let b = 0;
  while (b < old.length - a && b < newText.length - a && old[old.length - 1 - b] === newText[newText.length - 1 - b]) b++;
  const ins = newText.slice(a, newText.length - b);
  const res = insertText([p], { start: { p: 0, o: a }, end: { p: 0, o: old.length - b } }, ins.replace(/\n/g, "\v"), styleAt([p], { p: 0, o: a === 0 && old.length ? Math.min(1, old.length) : a }));
  return res.paras[0];
}

export type CaseMode = "lower" | "upper" | "sentence" | "title" | "toggle";

export function changeCase(paras: Paragraph[], range: TextRange, mode: CaseMode): Paragraph[] {
  const r = normRange(range);
  let atSentenceStart = true;
  return paras.map((p, pi) => {
    if (pi < r.start.p || pi > r.end.p) return p;
    const from = pi === r.start.p ? r.start.o : 0;
    const to = pi === r.end.p ? r.end.o : Infinity;
    let acc = 0;
    let prevCh = " ";
    atSentenceStart = true;
    const runs = p.runs.map((run) => {
      let t = "";
      for (let i = 0; i < run.text.length; i++) {
        const ch = run.text[i];
        const pos = acc + i;
        let out = ch;
        if (pos >= from && pos < to) {
          switch (mode) {
            case "lower": out = ch.toLocaleLowerCase("ca"); break;
            case "upper": out = ch.toLocaleUpperCase("ca"); break;
            case "toggle": out = ch === ch.toLocaleUpperCase("ca") ? ch.toLocaleLowerCase("ca") : ch.toLocaleUpperCase("ca"); break;
            case "title": out = /\s|^$/.test(prevCh) || prevCh === "-" ? ch.toLocaleUpperCase("ca") : ch.toLocaleLowerCase("ca"); break;
            case "sentence": out = atSentenceStart && /\p{L}/u.test(ch) ? ch.toLocaleUpperCase("ca") : ch.toLocaleLowerCase("ca"); break;
          }
        }
        if (/\p{L}/u.test(ch)) atSentenceStart = false;
        if (/[.!?]/.test(ch)) atSentenceStart = true;
        prevCh = ch;
        t += out;
      }
      acc += run.text.length;
      return { ...run, text: t };
    });
    return { ...p, runs };
  });
}

/** Cerca totes les aparicions d'un text en uns paràgrafs */
export function findInParagraphs(paras: Paragraph[], query: string, opts: { matchCase?: boolean; wholeWord?: boolean } = {}): TextRange[] {
  if (!query) return [];
  const out: TextRange[] = [];
  const q = opts.matchCase ? query : query.toLocaleLowerCase("ca");
  paras.forEach((p, pi) => {
    const t0 = paraText(p);
    const t = opts.matchCase ? t0 : t0.toLocaleLowerCase("ca");
    let i = t.indexOf(q);
    while (i >= 0) {
      const before = t[i - 1], after = t[i + q.length];
      const ok = !opts.wholeWord || ((!before || !/[\p{L}\p{N}]/u.test(before)) && (!after || !/[\p{L}\p{N}]/u.test(after)));
      if (ok) out.push({ start: { p: pi, o: i }, end: { p: pi, o: i + q.length } });
      i = t.indexOf(q, i + Math.max(1, q.length));
    }
  });
  return out;
}

/** Canvia el nivell de sagnat (Tab / Maj+Tab) */
export function changeLevel(paras: Paragraph[], range: TextRange, delta: number): Paragraph[] {
  return applyParaProps(paras, range, (p) => {
    const lvl = Math.max(0, Math.min(8, (p.level ?? 0) + delta));
    const bullet = p.bullet && p.bullet !== "none";
    const out: Partial<Paragraph> = { level: lvl || undefined };
    if (p.marginLeft !== undefined || bullet) out.marginLeft = (bullet ? 20 : 0) + lvl * 24 + (bullet ? 0 : 0);
    // Mida més petita als nivells interiors (com PowerPoint)
    const shrink = (s: number | undefined) => (s ? Math.max(8, Math.round(s * (delta > 0 ? 0.9 : 1 / 0.9) * 2) / 2) : s);
    if (bullet) out.runs = p.runs.map((r) => ({ ...r, size: shrink(r.size) }));
    return out;
  });
}
