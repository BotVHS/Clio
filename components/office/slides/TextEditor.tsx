"use client";

/**
 * Editor de text in situ per a quadres de text, formes i cel·les de taula.
 *
 * El contentEditable només s'encarrega d'escriure caràcters; totes les operacions
 * estructurals (Intro, Retrocés entre paràgrafs, Tab, enganxar, format) es fan sobre
 * el model amb lib/office/slides/text-ops i el DOM es reconstrueix. El DOM es llegeix
 * de nou en cada `input` (els fragments porten data-pi/data-ri per recuperar-ne l'estil).
 */

import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, type CSSProperties, type Ref } from "react";
import { computeNumbering, type Paragraph, type RunStyle, type TextBody, type TextRun } from "@/lib/office/slides/model";
import {
  changeLevel, deleteRange, insertText, isCollapsed, normRange, paraText, splitParagraph, styleAt, styleOf, normalizeRuns,
  type TextPos, type TextRange,
} from "@/lib/office/slides/text-ops";
import { bulletVars, fitScale, paraCss, runCss } from "./render";

export interface TextEditorApi {
  getRange(): TextRange;
  setRange(r: TextRange): void;
  /** Rang que s'aplicarà quan arribin els paràgrafs nous (després d'un format) */
  setPendingRange(r: TextRange): void;
  focus(): void;
  element(): HTMLElement | null;
}

export type TextEditorCommand = "bold" | "italic" | "underline" | "escape" | "selectAll";

interface Props {
  body: TextBody;
  slideNo: number;
  lang?: string;
  spellcheck?: boolean;
  /** Text de cel·la: flux normal (sense posicionament absolut) */
  flow?: boolean;
  initial?: "all" | "end" | { x: number; y: number } | "replace";
  onChange: (paras: Paragraph[], range: TextRange) => void;
  onSelection?: (range: TextRange) => void;
  onCommand?: (cmd: TextEditorCommand) => boolean;
  onFitScale?: (s: number) => void;
  /** Alçada de contingut (pt) per a l'ajust "resize" */
  onContentHeight?: (h: number) => void;
  apiRef?: Ref<TextEditorApi>;
  readOnly?: boolean;
}

function applyCss(el: HTMLElement, css: CSSProperties) {
  for (const [k, v] of Object.entries(css)) {
    if (v === undefined || v === null) continue;
    if (k.startsWith("--")) el.style.setProperty(k, String(v));
    else (el.style as unknown as Record<string, string>)[k] = typeof v === "number" && k !== "fontWeight" && k !== "opacity" ? `${v}px` : String(v);
  }
}

function buildDom(container: HTMLElement, paras: Paragraph[], body: TextBody, slideNo: number) {
  container.textContent = "";
  const numbering = computeNumbering(paras);
  paras.forEach((p, pi) => {
    const div = document.createElement("div");
    div.className = "clio-sl-p";
    div.dataset.pi = String(pi);
    const first = p.runs[0] ?? p.defaults;
    const size = first?.size ?? p.defaults?.size ?? 18;
    applyCss(div, runCss(p.defaults ?? first ?? {}));
    applyCss(div, paraCss(p, size, body));
    const bv = bulletVars(p, numbering[pi], first);
    applyCss(div, bv.style);
    if (bv.attr) div.dataset.bullet = bv.attr;
    p.runs.forEach((r, ri) => {
      const span = document.createElement("span");
      span.dataset.pi = String(pi);
      span.dataset.ri = String(ri);
      applyCss(span, runCss(r, { inheritSize: size }));
      if (r.field) {
        span.contentEditable = "false";
        span.dataset.field = r.field;
        span.textContent = r.field === "slidenum" ? String(slideNo) : r.text || new Date().toLocaleDateString("ca-ES");
      } else {
        r.text.split("\n").forEach((t, i) => {
          if (i) { const br = document.createElement("br"); br.dataset.br = "1"; span.appendChild(br); }
          if (t) span.appendChild(document.createTextNode(t));
        });
      }
      div.appendChild(span);
    });
    if (!p.runs.length || p.runs[p.runs.length - 1].text.endsWith("\n")) {
      const br = document.createElement("br");
      br.dataset.trail = "1";
      div.appendChild(br);
    }
    container.appendChild(div);
  });
}

/** Blocs (paràgrafs) del DOM actual */
function blocks(container: HTMLElement): HTMLElement[] {
  return Array.from(container.children).filter((c): c is HTMLElement => c instanceof HTMLElement);
}

function parseDom(container: HTMLElement, last: Paragraph[]): Paragraph[] {
  const out: Paragraph[] = [];
  // Text solt directament dins el contenidor → paràgraf propi
  const groups: Node[][] = [];
  let loose: Node[] = [];
  for (const n of Array.from(container.childNodes)) {
    if (n instanceof HTMLElement && (n.tagName === "DIV" || n.tagName === "P")) {
      if (loose.length) { groups.push(loose); loose = []; }
      groups.push([n]);
    } else loose.push(n);
  }
  if (loose.length) groups.push(loose);
  for (const g of groups) {
    const head = g[0];
    const pi = head instanceof HTMLElement && head.dataset.pi !== undefined ? Number(head.dataset.pi) : out.length;
    const base = last[Math.min(pi, last.length - 1)] ?? { runs: [] };
    const baseStyle: RunStyle = styleOf(base.defaults ?? base.runs[0]);
    const runs: TextRun[] = [];
    const walk = (n: Node, style: RunStyle) => {
      if (n.nodeType === Node.TEXT_NODE) {
        const t = (n.nodeValue ?? "").replace(/​/g, "").replace(/ /g, " ");
        if (t) runs.push({ ...style, text: t });
        return;
      }
      if (!(n instanceof HTMLElement)) return;
      if (n.tagName === "BR") {
        if (n.dataset.trail) return;
        runs.push({ ...style, text: "\n" });
        return;
      }
      let st = style;
      if (n.dataset.ri !== undefined) {
        const sp = last[Number(n.dataset.pi ?? pi)];
        const r = sp?.runs[Number(n.dataset.ri)];
        if (r) {
          if (n.dataset.field && r.field) { runs.push({ ...r }); return; }
          st = styleOf(r);
        }
      }
      n.childNodes.forEach((c) => walk(c, st));
    };
    for (const n of g) {
      if (n instanceof HTMLElement && (n.tagName === "DIV" || n.tagName === "P")) n.childNodes.forEach((c) => walk(c, baseStyle));
      else walk(n, baseStyle);
    }
    // Un "\n" final sol és l'artefacte d'un <br> afegit pel navegador
    if (runs.length && runs[runs.length - 1].text === "\n" && !(head instanceof HTMLElement && head.querySelector("br[data-trail]"))) runs.pop();
    const { runs: _r, ...props } = base;
    void _r;
    out.push({ ...props, runs: normalizeRuns(runs), defaults: base.defaults ?? baseStyle });
  }
  if (!out.length) out.push({ ...(last[0] ?? { runs: [] }), runs: [] });
  return out;
}

/** Longitud de text d'un node (els <br> no finals compten 1) */
function nodeLen(n: Node): number {
  if (n.nodeType === Node.TEXT_NODE) return (n.nodeValue ?? "").replace(/​/g, "").length;
  if (n instanceof HTMLElement) {
    if (n.tagName === "BR") return n.dataset.trail ? 0 : 1;
    if (n.dataset.field) return (n.textContent ?? "").length;
  }
  let s = 0;
  n.childNodes.forEach((c) => { s += nodeLen(c); });
  return s;
}

function domToPos(container: HTMLElement, node: Node, offset: number): TextPos {
  const bl = blocks(container);
  if (node === container) {
    const idx = Math.min(offset, bl.length);
    if (idx >= bl.length) { const last = bl.length - 1; return { p: Math.max(0, last), o: last >= 0 ? nodeLen(bl[last]) : 0 }; }
    return { p: idx, o: 0 };
  }
  let block: Node | null = node;
  while (block && block.parentNode !== container) block = block.parentNode;
  const p = block ? Math.max(0, bl.indexOf(block as HTMLElement)) : 0;
  if (!block) return { p: 0, o: 0 };
  // Compta els caràcters anteriors al punt (node, offset)
  let count = 0;
  let found = false;
  const walk = (n: Node): void => {
    if (found) return;
    if (n === node) {
      if (n.nodeType === Node.TEXT_NODE) count += Math.min(offset, (n.nodeValue ?? "").length) - ((n.nodeValue ?? "").slice(0, offset).match(/​/g)?.length ?? 0);
      else for (let i = 0; i < Math.min(offset, n.childNodes.length); i++) count += nodeLen(n.childNodes[i]);
      found = true;
      return;
    }
    if (n.nodeType === Node.TEXT_NODE || (n instanceof HTMLElement && (n.tagName === "BR" || n.dataset.field))) {
      if (n instanceof HTMLElement && n.dataset.field && n.contains(node)) { count += nodeLen(n); found = true; return; }
      count += nodeLen(n);
      return;
    }
    n.childNodes.forEach(walk);
  };
  walk(block);
  return { p, o: count };
}

function posToDom(container: HTMLElement, pos: TextPos): { node: Node; offset: number } {
  const bl = blocks(container);
  const block = bl[Math.max(0, Math.min(pos.p, bl.length - 1))];
  if (!block) return { node: container, offset: 0 };
  let remaining = pos.o;
  let result: { node: Node; offset: number } | null = null;
  const walk = (n: Node): void => {
    if (result) return;
    if (n.nodeType === Node.TEXT_NODE) {
      const len = (n.nodeValue ?? "").length;
      if (remaining <= len) { result = { node: n, offset: remaining }; return; }
      remaining -= len;
      return;
    }
    if (n instanceof HTMLElement && (n.tagName === "BR" || n.dataset.field)) {
      const len = nodeLen(n);
      const parent = n.parentNode!;
      const idx = Array.prototype.indexOf.call(parent.childNodes, n) as number;
      if (remaining === 0) { result = { node: parent, offset: idx }; return; }
      if (remaining <= len && n.dataset.field) { result = { node: parent, offset: idx + 1 }; return; }
      remaining -= len;
      if (remaining === 0 && n.tagName === "BR") { result = { node: parent, offset: idx + 1 }; return; }
      return;
    }
    n.childNodes.forEach(walk);
  };
  walk(block);
  if (result) return result;
  // Al final del bloc (abans del <br> final si n'hi ha)
  const trail = block.querySelector("br[data-trail]");
  if (trail && trail.parentNode) return { node: trail.parentNode, offset: Array.prototype.indexOf.call(trail.parentNode.childNodes, trail) as number };
  return { node: block, offset: block.childNodes.length };
}

export function TextEditor({
  body, slideNo, lang, spellcheck = true, flow, initial = "end", onChange, onSelection, onCommand, onFitScale, onContentHeight, apiRef, readOnly,
}: Props) {
  const outerRef = useRef<HTMLDivElement>(null);
  const ref = useRef<HTMLDivElement>(null);
  const lastRef = useRef<Paragraph[] | null>(null);
  const bodyRef = useRef(body);
  bodyRef.current = body;
  const pendingRef = useRef<TextRange | null>(null);
  const lastRangeRef = useRef<TextRange>({ start: { p: 0, o: 0 }, end: { p: 0, o: 0 } });
  const composing = useRef(false);
  const cbRef = useRef({ onChange, onSelection, onCommand, onFitScale, onContentHeight });
  cbRef.current = { onChange, onSelection, onCommand, onFitScale, onContentHeight };

  const getRange = useCallback((): TextRange => {
    const el = ref.current;
    const sel = typeof window !== "undefined" ? window.getSelection() : null;
    if (!el || !sel || !sel.rangeCount) return lastRangeRef.current;
    const r = sel.getRangeAt(0);
    if (!el.contains(r.startContainer) || !el.contains(r.endContainer)) return lastRangeRef.current;
    const start = domToPos(el, sel.anchorNode ?? r.startContainer, sel.anchorNode ? sel.anchorOffset : r.startOffset);
    const end = domToPos(el, sel.focusNode ?? r.endContainer, sel.focusNode ? sel.focusOffset : r.endOffset);
    const range = { start, end };
    lastRangeRef.current = range;
    return range;
  }, []);

  const setRange = useCallback((range: TextRange) => {
    const el = ref.current;
    if (!el) return;
    lastRangeRef.current = range;
    const a = posToDom(el, range.start), b = posToDom(el, range.end);
    const sel = window.getSelection();
    if (!sel) return;
    try {
      sel.setBaseAndExtent(a.node, a.offset, b.node, b.offset);
    } catch { /* posició invàlida */ }
  }, []);

  const afterLayout = useCallback(() => {
    const outer = outerRef.current;
    const b = bodyRef.current;
    if (!outer) return;
    if (b.autofit === "shrink" && !flow) {
      const s = fitScale(outer, b.fontScale);
      if (Math.abs(s - (b.fontScale ?? 1)) > 0.02) cbRef.current.onFitScale?.(s);
    } else outer.style.setProperty("--fs", "1");
    if (b.autofit === "resize" && ref.current) {
      const ins = b.insets ?? { l: 7.2, t: 3.6, r: 7.2, b: 3.6 };
      cbRef.current.onContentHeight?.(ref.current.scrollHeight + ins.t + ins.b);
    }
  }, [flow]);

  const rebuild = useCallback((paras: Paragraph[], range?: TextRange | null) => {
    const el = ref.current;
    if (!el) return;
    buildDom(el, paras, bodyRef.current, slideNo);
    lastRef.current = paras;
    if (range) setRange(range);
    afterLayout();
  }, [afterLayout, setRange, slideNo]);

  /** Aplica un canvi estructural fet al model i el notifica */
  const commit = useCallback((paras: Paragraph[], range: TextRange) => {
    rebuild(paras, range);
    cbRef.current.onChange(paras, range);
  }, [rebuild]);

  useImperativeHandle(apiRef, () => ({
    getRange,
    setRange,
    setPendingRange: (r) => { pendingRef.current = r; },
    focus: () => ref.current?.focus({ preventScroll: true }),
    element: () => ref.current,
  }), [getRange, setRange]);

  // Paràgrafs nous des de fora (format, desfer…): reconstrueix el DOM
  useLayoutEffect(() => {
    if (body.paragraphs === lastRef.current) { afterLayout(); return; }
    const focused = typeof document !== "undefined" && document.activeElement === ref.current;
    const r = pendingRef.current ?? (focused ? lastRangeRef.current : null);
    pendingRef.current = null;
    rebuild(body.paragraphs, r);
  }, [body.paragraphs, body.vAlign, body.insets, body.autofit, rebuild, afterLayout]);

  // Selecció inicial i focus
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus({ preventScroll: true });
    const paras = bodyRef.current.paragraphs;
    const last = paras.length - 1;
    const endPos = { p: Math.max(0, last), o: last >= 0 ? paraText(paras[last]).length : 0 };
    if (initial === "all" || initial === "replace") setRange({ start: { p: 0, o: 0 }, end: endPos });
    else if (initial === "end") setRange({ start: endPos, end: endPos });
    else {
      const doc = document as Document & { caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null };
      let node: Node | null = null, offset = 0;
      const probe = (x: number, y: number) => {
        if (doc.caretPositionFromPoint) {
          const cp = doc.caretPositionFromPoint(x, y);
          if (cp) { node = cp.offsetNode; offset = cp.offset; }
        } else if (document.caretRangeFromPoint) {
          const cr = document.caretRangeFromPoint(x, y);
          if (cr) { node = cr.startContainer; offset = cr.startOffset; }
        }
      };
      probe(initial.x, initial.y);
      if (!node || !el.contains(node)) {
        // Clic fora del text (p.ex. text centrat verticalment): punt més proper dins el text
        const r = el.getBoundingClientRect();
        probe(Math.max(r.left + 1, Math.min(r.right - 1, initial.x)), Math.max(r.top + 1, Math.min(r.bottom - 1, initial.y)));
      }
      if (node && el.contains(node)) {
        const pos = domToPos(el, node, offset);
        setRange({ start: pos, end: pos });
      } else setRange({ start: endPos, end: endPos });
    }
    cbRef.current.onSelection?.(lastRangeRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Canvis de selecció
  useEffect(() => {
    const onSel = () => {
      const el = ref.current;
      const sel = window.getSelection();
      if (!el || !sel || !sel.rangeCount || !el.contains(sel.anchorNode)) return;
      cbRef.current.onSelection?.(getRange());
    };
    document.addEventListener("selectionchange", onSel);
    return () => document.removeEventListener("selectionchange", onSel);
  }, [getRange]);

  const current = () => lastRef.current ?? bodyRef.current.paragraphs;

  const onInput = () => {
    if (composing.current || !ref.current) return;
    const paras = parseDom(ref.current, current());
    const range = getRange();
    // Normalitza el DOM si el navegador ha creat estructura desconeguda
    const bl = blocks(ref.current);
    const messy = bl.length !== paras.length || bl.some((b, i) => b.dataset.pi !== String(i)) || ref.current.querySelector("font,b,i,u,strike,[style]:not([data-pi]):not([data-ri])");
    if (messy) rebuild(paras, range);
    else { lastRef.current = paras; afterLayout(); }
    cbRef.current.onChange(paras, range);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (readOnly) return;
    const mod = e.ctrlKey || e.metaKey;
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); cbRef.current.onCommand?.("escape"); return; }
    if (mod && !e.shiftKey && !e.altKey) {
      const k = e.key.toLowerCase();
      if (k === "b" || k === "i" || k === "u") {
        e.preventDefault();
        e.stopPropagation();
        cbRef.current.onCommand?.(k === "b" ? "bold" : k === "i" ? "italic" : "underline");
        return;
      }
      if (k === "a") {
        e.preventDefault();
        e.stopPropagation();
        const paras = current();
        const last = paras.length - 1;
        setRange({ start: { p: 0, o: 0 }, end: { p: last, o: paraText(paras[last]).length } });
        return;
      }
      // Desfer/refer: el gestiona l'editor (model)
      if (k === "z" || k === "y") { e.preventDefault(); return; }
    }
    // Les dreceres globals de l'editor (Ctrl+S, F5, F7…) continuen; la resta de tecles no
    if (!mod && !/^F\d+$/.test(e.key)) e.stopPropagation();
    if (mod) return;
    if (e.nativeEvent.isComposing) return;
    const range = normRange(getRange());
    const paras = current();
    if (e.key === "Enter") {
      e.preventDefault();
      if (e.shiftKey) {
        const res = insertText(paras, range, "\v");
        commit(res.paras, { start: res.pos, end: res.pos });
        return;
      }
      const del = deleteRange(paras, range);
      const res = splitParagraph(del.paras, del.pos);
      commit(res.paras, { start: res.pos, end: res.pos });
      return;
    }
    if (e.key === "Tab") {
      e.preventDefault();
      const multi = range.start.p !== range.end.p;
      if (multi || range.start.o === 0 || e.shiftKey) {
        const next = changeLevel(paras, range, e.shiftKey ? -1 : 1);
        commit(next, range);
      } else {
        const res = insertText(paras, range, "\t");
        commit(res.paras, { start: res.pos, end: res.pos });
      }
      return;
    }
    if (e.key === "Backspace" || e.key === "Delete") {
      if (!isCollapsed(range)) {
        if (range.start.p !== range.end.p) {
          e.preventDefault();
          const res = deleteRange(paras, range);
          commit(res.paras, { start: res.pos, end: res.pos });
        }
        return;
      }
      const pos = range.start;
      if (e.key === "Backspace" && pos.o === 0) {
        e.preventDefault();
        const p = paras[pos.p];
        if ((p.bullet && p.bullet !== "none") || (p.level ?? 0) > 0) {
          // Primer treu el pic / nivell (com PowerPoint)
          const next = paras.map((x, i) => (i === pos.p ? ((x.level ?? 0) > 0 ? { ...x, level: (x.level ?? 1) - 1 || undefined } : { ...x, bullet: "none" as const, marginLeft: 0, indent: 0 }) : x));
          commit(next, range);
          return;
        }
        if (pos.p === 0) return;
        const prevLen = paraText(paras[pos.p - 1]).length;
        const res = deleteRange(paras, { start: { p: pos.p - 1, o: prevLen }, end: pos });
        commit(res.paras, { start: res.pos, end: res.pos });
        return;
      }
      if (e.key === "Delete" && pos.o === paraText(paras[pos.p]).length) {
        e.preventDefault();
        if (pos.p >= paras.length - 1) return;
        const res = deleteRange(paras, { start: pos, end: { p: pos.p + 1, o: 0 } });
        commit(res.paras, { start: res.pos, end: res.pos });
      }
      return;
    }
    // Escriure amb una selecció de diversos paràgrafs: s'esborra al model primer
    if (e.key.length === 1 && !mod && range.start.p !== range.end.p) {
      e.preventDefault();
      const res = insertText(paras, range, e.key, styleAt(paras, range.start));
      commit(res.paras, { start: res.pos, end: res.pos });
    }
  };

  const onPaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (readOnly) return;
    const text = e.clipboardData.getData("text/plain");
    if (!text) return;
    const range = getRange();
    const res = insertText(current(), range, text.replace(/\t/g, "\t"));
    commit(res.paras, { start: res.pos, end: res.pos });
  };

  const ins = body.insets ?? { l: 7.2, t: 3.6, r: 7.2, b: 3.6 };
  const outerStyle: CSSProperties = flow
    ? { position: "relative", padding: `${ins.t}px ${ins.r}px ${ins.b}px ${ins.l}px` }
    : {
      position: "absolute", inset: 0,
      padding: `${ins.t}px ${ins.r}px ${ins.b}px ${ins.l}px`,
      display: "flex", flexDirection: "column",
      justifyContent: body.vAlign === "middle" ? "center" : body.vAlign === "bottom" ? "flex-end" : "flex-start",
      overflow: "visible",
      ...(body.vert === "vert" ? { writingMode: "vertical-rl" } : {}),
    };
  return (
    <div ref={outerRef} className="clio-sl-text" style={{ ...outerStyle, ["--fs" as string]: String(body.autofit === "shrink" ? body.fontScale ?? 1 : 1) } as CSSProperties}>
      <div
        ref={ref}
        className="clio-sl-editor"
        contentEditable={!readOnly}
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label="Text"
        lang={lang}
        spellCheck={spellcheck}
        onInput={onInput}
        onKeyDown={onKeyDown}
        onPaste={onPaste}
        onCompositionStart={() => { composing.current = true; }}
        onCompositionEnd={() => { composing.current = false; onInput(); }}
        onPointerDown={(e) => e.stopPropagation()}
        onDoubleClick={(e) => e.stopPropagation()}
        style={{ outline: "none", minHeight: "1em", cursor: "text", caretColor: "#B7472A", userSelect: "text", WebkitUserSelect: "text" }}
      />
    </div>
  );
}
