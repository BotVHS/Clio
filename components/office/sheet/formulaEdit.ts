/**
 * Ajudes per editar fórmules: colors de les referències, context
 * d'autocompletat, argument actual de la funció i punts on es pot inserir una
 * referència fent clic a la graella.
 */

import { getFunction, type FnSpec, ALL_FUNCTIONS } from "@/lib/office/sheet/formula/functions";
import { refBody } from "@/lib/office/sheet/formula/refs";
import { tokenize, type RefInfo } from "@/lib/office/sheet/formula/tokenizer";
import { quoteSheetName, rangeToA1, type DefinedName, type RangeAddr } from "@/lib/office/sheet/model";

export const REF_COLORS = ["#1F6FE0", "#D83B01", "#8A3FB8", "#107C10", "#C30052", "#00838F", "#9A6B00", "#5B3F9E"];

export interface RefSpan { start: number; end: number; ref: RefInfo; color: string }

/** Referències d'una fórmula (text amb "=") amb un color per referència diferent */
export function refSpans(text: string): RefSpan[] {
  if (!text.startsWith("=")) return [];
  const toks = tokenize(text.slice(1));
  const colors = new Map<string, string>();
  const out: RefSpan[] = [];
  for (const t of toks) {
    if (t.type !== "ref" || !t.ref) continue;
    const key = `${t.ref.sheet?.toLowerCase() ?? ""}!${refBody({ ...t.ref, ar1: false, ac1: false, ar2: false, ac2: false })}`;
    let color = colors.get(key);
    if (!color) { color = REF_COLORS[colors.size % REF_COLORS.length]; colors.set(key, color); }
    out.push({ start: t.start + 1, end: t.end + 1, ref: t.ref, color });
  }
  return out;
}

/** Testimonis per acolorir el text de l'editor */
export function highlightTokens(text: string): { text: string; color?: string; bold?: boolean }[] {
  if (!text.startsWith("=")) return [{ text }];
  const spans = refSpans(text);
  const toks = tokenize(text.slice(1));
  const out: { text: string; color?: string; bold?: boolean }[] = [{ text: "=" }];
  for (const t of toks) {
    const sp = spans.find((s) => s.start === t.start + 1);
    if (sp) out.push({ text: t.text, color: sp.color });
    else if (t.type === "str") out.push({ text: t.text, color: "#A31515" });
    else if (t.type === "num" || t.type === "bool") out.push({ text: t.text, color: "#0B5394" });
    else if (t.type === "err") out.push({ text: t.text, color: "#C00000" });
    else if (t.type === "func") out.push({ text: t.text, color: getFunction(t.text.replace(/^_xlfn\./i, "")) ? "#1F1F1F" : "#C00000" });
    else out.push({ text: t.text });
  }
  return out;
}

function inString(text: string, caret: number): boolean {
  let q = false;
  for (let i = 0; i < caret; i++) if (text[i] === '"') q = !q;
  return q;
}

/** Prefix de funció/nom que s'està escrivint just abans del cursor */
export function autocompleteContext(text: string, caret: number): { prefix: string; start: number } | null {
  if (!text.startsWith("=") || inString(text, caret)) return null;
  const before = text.slice(0, caret);
  const m = /([A-Za-z_À-ɏ][A-Za-z0-9_.À-ɏ]*)$/.exec(before);
  if (!m) return null;
  const start = caret - m[1].length;
  const prev = before.slice(0, start).replace(/\s+$/, "");
  const ch = prev[prev.length - 1];
  if (!(prev === "=" || "(,;+-*/^&=<>:".includes(ch ?? ""))) return null;
  // Si és una referència vàlida (A1, AB12) i el que segueix no és "(", no s'autocompleta
  if (/^[A-Za-z]{1,3}\d+$/.test(m[1])) return null;
  if (text[caret] === "(") return null;
  return { prefix: m[1], start };
}

export interface Suggestion { name: string; kind: "fn" | "name"; spec?: FnSpec; desc: string }

export function suggestions(prefix: string, names: DefinedName[]): Suggestion[] {
  const p = prefix.toUpperCase();
  const fns = ALL_FUNCTIONS.filter((f) => f.name.startsWith(p)).sort((a, b) => a.name.length - b.name.length || a.name.localeCompare(b.name));
  const out: Suggestion[] = fns.slice(0, 40).map((f) => ({ name: f.name, kind: "fn", spec: f, desc: f.desc }));
  for (const n of names) if (n.name.toUpperCase().startsWith(p)) out.push({ name: n.name, kind: "name", desc: `Nom definit: ${n.ref}` });
  return out;
}

/** Funció més interna que conté el cursor i l'índex de l'argument */
export function argContext(text: string, caret: number): { spec: FnSpec; arg: number } | null {
  if (!text.startsWith("=")) return null;
  const toks = tokenize(text.slice(1));
  const stack: { name: string; arg: number; isFn: boolean }[] = [];
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (t.start + 1 >= caret) break;
    if (t.type === "func") {
      // el següent lparen obre la funció
      continue;
    }
    if (t.type === "lparen") {
      const prev = toks.slice(0, i).reverse().find((x) => x.type !== "ws");
      stack.push({ name: prev?.type === "func" ? prev.text.toUpperCase() : "", arg: 0, isFn: prev?.type === "func" });
    } else if (t.type === "rparen") stack.pop();
    else if (t.type === "sep" && stack.length) stack[stack.length - 1].arg++;
  }
  for (let i = stack.length - 1; i >= 0; i--) {
    if (!stack[i].isFn) continue;
    const spec = getFunction(stack[i].name);
    if (spec) return { spec, arg: stack[i].arg };
  }
  return null;
}

/** Es pot inserir una referència al cursor (després d'un operador, "(", "," o "=") */
export function canInsertRef(text: string, caret: number, pointSpan: { start: number; end: number } | null): boolean {
  if (!text.startsWith("=") || inString(text, caret)) return false;
  if (pointSpan && caret === pointSpan.end) return true;
  const before = text.slice(0, caret).replace(/\s+$/, "");
  const ch = before[before.length - 1];
  return before === "=" || "(,;+-*/^&=<>:".includes(ch ?? "");
}

/** Text de la referència d'un rang (amb el full si és diferent del de la fórmula) */
export function refText(rg: RangeAddr, viewSheet: string, formulaSheet: string): string {
  const body = rangeToA1(rg);
  return viewSheet.toLowerCase() === formulaSheet.toLowerCase() ? body : `${quoteSheetName(viewSheet)}!${body}`;
}

/** Text d'argument amb el número d'argument actual (per al rètol d'ajuda) */
export function argParts(spec: FnSpec, arg: number): { text: string; current: boolean }[] {
  const args = spec.args;
  const rep = args.indexOf("…");
  let idx = arg;
  if (rep >= 0 && arg >= rep) {
    // Arguments repetibles: el patró anterior a «…»
    const before = args.slice(0, rep);
    const optStart = before.findIndex((a) => a.startsWith("["));
    const group = optStart >= 0 ? rep - optStart : 1;
    idx = rep - group + ((arg - (rep - group)) % group);
  }
  const parts: { text: string; current: boolean }[] = [{ text: spec.name + "(", current: false }];
  args.forEach((a, i) => {
    if (i > 0) parts.push({ text: ", ", current: false });
    parts.push({ text: a, current: i === idx });
  });
  parts.push({ text: ")", current: false });
  return parts;
}
