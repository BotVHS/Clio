"use client";

/**
 * Extensions TipTap pròpies de l'editor de documents: format de paràgraf (sagnats,
 * espaiat, interlineat), estils Títol/Subtítol, salts de pàgina, tabulacions,
 * números de pàgina, notes al peu, taula de continguts, atributs de taula i cel·la,
 * imatges redimensionables i alineables, cerca i substitució, marques de format i
 * paginació visual.
 */

import { Extension, Node, mergeAttributes, type Editor } from "@tiptap/core";
import { Plugin, PluginKey, TextSelection, type EditorState, type Transaction } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView, type NodeView } from "@tiptap/pm/view";
import type { Node as PMNode } from "@tiptap/pm/model";
import ImageBase from "@tiptap/extension-image";
import { TableCell, TableHeader, Table } from "@tiptap/extension-table";
import { cssLengthToPt, normalizeColor, round } from "@/lib/office/docx/units";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    wordParagraph: {
      setParagraphFormat: (attrs: Partial<ParagraphFormatAttrs>) => ReturnType;
      changeIndent: (deltaPt: number) => ReturnType;
      setParagraphStyle: (style: "Title" | "Subtitle" | null) => ReturnType;
    };
    wordPageBreak: { setPageBreak: () => ReturnType };
    wordTab: { insertTab: () => ReturnType };
    wordFields: { insertPageNumber: () => ReturnType; insertPageCount: () => ReturnType };
    wordFootnote: { insertFootnote: (text: string) => ReturnType };
    wordSearch: {
      setSearch: (q: SearchQuery) => ReturnType;
      clearSearch: () => ReturnType;
      gotoMatch: (dir: 1 | -1) => ReturnType;
      replaceMatch: (replacement: string) => ReturnType;
      replaceAllMatches: (replacement: string) => ReturnType;
    };
  }
}

export interface ParagraphFormatAttrs {
  indentLeft: string | null;
  indentRight: string | null;
  textIndent: string | null;
  spaceBefore: string | null;
  spaceAfter: string | null;
  lineHeight: string | null;
  backgroundColor: string | null;
}

const styleAttr = (jsProp: keyof CSSStyleDeclaration) => ({
  default: null,
  parseHTML: (el: HTMLElement) => {
    const v = el.style[jsProp] as string | undefined;
    if (!v || v === "normal" || v === "initial" || v === "inherit") return null;
    return v;
  },
});

/** Atributs de format de paràgraf (paràgrafs i títols). */
export const ParagraphFormat = Extension.create({
  name: "wordParagraph",
  addGlobalAttributes() {
    const mk = (css: string, js: keyof CSSStyleDeclaration, name: string) => {
      const base = styleAttr(js);
      return {
        ...base,
        renderHTML: (attrs: Record<string, unknown>) => (attrs[name] ? { style: `${css}: ${attrs[name]}` } : {}),
      };
    };
    return [
      {
        types: ["paragraph", "heading"],
        attributes: {
          indentLeft: mk("margin-left", "marginLeft", "indentLeft"),
          indentRight: mk("margin-right", "marginRight", "indentRight"),
          textIndent: mk("text-indent", "textIndent", "textIndent"),
          spaceBefore: mk("margin-top", "marginTop", "spaceBefore"),
          spaceAfter: mk("margin-bottom", "marginBottom", "spaceAfter"),
          lineHeight: mk("line-height", "lineHeight", "lineHeight"),
          backgroundColor: mk("background-color", "backgroundColor", "backgroundColor"),
        },
      },
      {
        types: ["paragraph"],
        attributes: {
          styleName: {
            default: null,
            parseHTML: (el: HTMLElement) => el.getAttribute("data-style"),
            renderHTML: (a: Record<string, unknown>) => (a.styleName ? { "data-style": a.styleName } : {}),
          },
        },
      },
      {
        types: ["heading"],
        attributes: {
          id: {
            default: null,
            parseHTML: (el: HTMLElement) => el.getAttribute("id"),
            renderHTML: (a: Record<string, unknown>) => (a.id ? { id: a.id } : {}),
          },
        },
      },
      {
        types: ["blockquote"],
        attributes: {
          variant: {
            default: null,
            parseHTML: (el: HTMLElement) => el.getAttribute("data-variant"),
            renderHTML: (a: Record<string, unknown>) => (a.variant ? { "data-variant": a.variant } : {}),
          },
        },
      },
      {
        types: ["bulletList", "orderedList"],
        attributes: {
          listStyleType: {
            default: null,
            parseHTML: (el: HTMLElement) => el.style.listStyleType || null,
            renderHTML: (a: Record<string, unknown>) => (a.listStyleType ? { style: `list-style-type: ${a.listStyleType}` } : {}),
          },
        },
      },
      {
        types: ["textStyle"],
        attributes: {
          textTransform: {
            default: null,
            parseHTML: (el: HTMLElement) => (el.style.textTransform && el.style.textTransform !== "none" ? el.style.textTransform : null),
            renderHTML: (a: Record<string, unknown>) => (a.textTransform ? { style: `text-transform: ${a.textTransform}` } : {}),
          },
          fontVariant: {
            default: null,
            parseHTML: (el: HTMLElement) => (el.style.fontVariant === "small-caps" ? "small-caps" : null),
            renderHTML: (a: Record<string, unknown>) => (a.fontVariant ? { style: `font-variant: ${a.fontVariant}` } : {}),
          },
        },
      },
    ];
  },
  addCommands() {
    const each = (state: EditorState, tr: Transaction, f: (node: PMNode, pos: number) => void) => {
      const { from, to } = state.selection;
      state.doc.nodesBetween(from, to, (node, pos) => {
        if (node.type.name === "paragraph" || node.type.name === "heading") { f(node, pos); return false; }
        return true;
      });
    };
    return {
      setParagraphFormat: (attrs) => ({ state, tr, dispatch }) => {
        if (dispatch) each(state, tr, (node, pos) => tr.setNodeMarkup(pos, undefined, { ...node.attrs, ...attrs }));
        return true;
      },
      changeIndent: (delta) => ({ state, tr, dispatch }) => {
        if (dispatch) each(state, tr, (node, pos) => {
          const cur = cssLengthToPt(node.attrs.indentLeft as string | null) ?? 0;
          const next = Math.max(0, round(cur + delta, 1));
          tr.setNodeMarkup(pos, undefined, { ...node.attrs, indentLeft: next ? `${next}pt` : null });
        });
        return true;
      },
      setParagraphStyle: (style) => ({ state, tr, dispatch }) => {
        if (dispatch) {
          const { from, to } = state.selection;
          const para = state.schema.nodes.paragraph;
          state.doc.nodesBetween(from, to, (node, pos) => {
            if (node.type.name === "heading" || node.type.name === "paragraph") {
              const { level: _l, id: _i, ...rest } = node.attrs as Record<string, unknown>;
              void _l; void _i;
              tr.setNodeMarkup(pos, para, { ...rest, styleName: style });
              return false;
            }
            return true;
          });
        }
        return true;
      },
    };
  },
});

/** Salt de pàgina (Ctrl+Intro). */
export const PageBreak = Node.create({
  name: "pageBreak",
  group: "block",
  atom: true,
  selectable: true,
  parseHTML() { return [{ tag: 'div[data-type="page-break"]' }]; },
  renderHTML() { return ["div", { "data-type": "page-break", class: "word-page-break", contenteditable: "false" }]; },
  addCommands() {
    return {
      setPageBreak: () => ({ chain }) => chain().insertContent([{ type: this.name }, { type: "paragraph" }]).run(),
    };
  },
  addKeyboardShortcuts() {
    return { "Mod-Enter": () => this.editor.commands.setPageBreak() };
  },
});

/** Tabulació (Tab fora de llistes i taules). */
export const TabNode = Node.create({
  name: "tab",
  group: "inline",
  inline: true,
  atom: true,
  selectable: false,
  parseHTML() { return [{ tag: 'span[data-type="tab"]' }]; },
  renderHTML() { return ["span", { "data-type": "tab" }, "\t"]; },
  renderText() { return "\t"; },
  addCommands() {
    return { insertTab: () => ({ commands }) => commands.insertContent({ type: this.name }) };
  },
});

export const PageNumber = Node.create({
  name: "pageNumber",
  group: "inline",
  inline: true,
  atom: true,
  parseHTML() { return [{ tag: 'span[data-type="page-number"]', priority: 100 }]; },
  renderHTML() { return ["span", { "data-type": "page-number" }]; },
  renderText() { return "#"; },
  addCommands() {
    return {
      insertPageNumber: () => ({ commands }) => commands.insertContent({ type: this.name }),
      insertPageCount: () => ({ commands }) => commands.insertContent({ type: "pageCount" }),
    };
  },
});

export const PageCount = Node.create({
  name: "pageCount",
  group: "inline",
  inline: true,
  atom: true,
  parseHTML() { return [{ tag: 'span[data-type="page-count"]', priority: 100 }]; },
  renderHTML() { return ["span", { "data-type": "page-count" }]; },
  renderText() { return "#"; },
});

export const Footnote = Node.create({
  name: "footnote",
  group: "inline",
  inline: true,
  atom: true,
  addAttributes() {
    return { text: { default: "", parseHTML: (el) => el.getAttribute("data-text") ?? "", renderHTML: (a) => ({ "data-text": a.text }) } };
  },
  parseHTML() { return [{ tag: 'sup[data-type="footnote"]', priority: 100 }]; },
  renderHTML({ HTMLAttributes }) { return ["sup", mergeAttributes({ "data-type": "footnote", title: HTMLAttributes["data-text"] }, HTMLAttributes)]; },
  renderText() { return ""; },
  addCommands() {
    return { insertFootnote: (text) => ({ commands }) => commands.insertContent({ type: this.name, attrs: { text } }) };
  },
});

export const TableOfContents = Node.create({
  name: "tableOfContents",
  group: "block",
  content: "paragraph+",
  isolating: true,
  defining: true,
  parseHTML() { return [{ tag: 'div[data-type="toc"]' }]; },
  renderHTML() { return ["div", { "data-type": "toc", class: "word-toc" }, 0]; },
});

// ─── Taules ──────────────────────────────────────────────────────────────────

const cellAttrs = {
  backgroundColor: {
    default: null,
    parseHTML: (el: HTMLElement) => normalizeColor(el.getAttribute("data-background")) || normalizeColor(el.style.backgroundColor) || null,
    renderHTML: (a: Record<string, unknown>) => {
      const c = normalizeColor(a.backgroundColor as string | null);
      return c ? { "data-background": c, style: `background-color: ${c}` } : {};
    },
  },
  verticalAlign: {
    default: null,
    parseHTML: (el: HTMLElement) => {
      const v = el.getAttribute("data-valign") || el.style.verticalAlign;
      return v === "middle" || v === "bottom" ? v : null;
    },
    renderHTML: (a: Record<string, unknown>) => (a.verticalAlign === "middle" || a.verticalAlign === "bottom" ? { "data-valign": a.verticalAlign, style: `vertical-align: ${a.verticalAlign}` } : {}),
  },
};

export const WordTableCell = TableCell.extend({
  addAttributes() { return { ...this.parent?.(), ...cellAttrs }; },
});
export const WordTableHeader = TableHeader.extend({
  addAttributes() { return { ...this.parent?.(), ...cellAttrs }; },
});
export const WordTable = Table.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      borders: {
        default: null,
        parseHTML: (el: HTMLElement) => el.getAttribute("data-borders"),
        renderHTML: (a: Record<string, unknown>) => (a.borders ? { "data-borders": a.borders } : {}),
      },
    };
  },
});

// ─── Imatges ─────────────────────────────────────────────────────────────────

class ImageView implements NodeView {
  dom: HTMLElement;
  img: HTMLImageElement;
  private node: PMNode;
  constructor(node: PMNode, private view: EditorView, private getPos: () => number | undefined, private editor: Editor) {
    this.node = node;
    this.dom = document.createElement("span");
    this.dom.className = "word-img";
    this.dom.contentEditable = "false";
    this.img = document.createElement("img");
    this.img.draggable = false;
    this.dom.appendChild(this.img);
    for (const dir of ["nw", "ne", "sw", "se"]) {
      const h = document.createElement("span");
      h.className = `word-img-handle word-img-${dir}`;
      h.dataset.dir = dir;
      h.addEventListener("mousedown", (e) => this.startResize(e, dir));
      h.addEventListener("touchstart", (e) => this.startResize(e, dir), { passive: false });
      this.dom.appendChild(h);
    }
    this.apply();
  }
  private apply() {
    const a = this.node.attrs as Record<string, string | number | null>;
    this.img.src = String(a.src ?? "");
    this.img.alt = String(a.alt ?? "");
    if (a.title) this.img.title = String(a.title); else this.img.removeAttribute("title");
    if (a.width) this.img.style.width = `${a.width}px`; else this.img.style.removeProperty("width");
    this.img.style.removeProperty("height");
    if (a.align) this.dom.dataset.align = String(a.align); else delete this.dom.dataset.align;
  }
  private startResize(e: MouseEvent | TouchEvent, dir: string) {
    if (!this.editor.isEditable) return;
    e.preventDefault();
    e.stopPropagation();
    const pt = "touches" in e ? e.touches[0] : e;
    const startX = pt.clientX;
    const rect = this.img.getBoundingClientRect();
    const scale = rect.width / (this.img.offsetWidth || rect.width || 1);
    const w0 = this.img.offsetWidth, h0 = this.img.offsetHeight;
    const ratio = h0 / Math.max(1, w0);
    const maxW = (this.view.dom as HTMLElement).clientWidth || 2000;
    let w = w0;
    const move = (ev: MouseEvent | TouchEvent) => {
      const p = "touches" in ev ? ev.touches[0] : ev;
      const dx = (p.clientX - startX) / scale;
      w = Math.round(Math.min(maxW, Math.max(16, dir.includes("e") ? w0 + dx : w0 - dx)));
      this.img.style.width = `${w}px`;
    };
    const up = () => {
      document.removeEventListener("mousemove", move);
      document.removeEventListener("mouseup", up);
      document.removeEventListener("touchmove", move);
      document.removeEventListener("touchend", up);
      const pos = this.getPos();
      if (pos === undefined) return;
      const tr = this.view.state.tr.setNodeMarkup(pos, undefined, { ...this.node.attrs, width: w, height: Math.round(w * ratio) });
      this.view.dispatch(tr);
    };
    document.addEventListener("mousemove", move);
    document.addEventListener("mouseup", up);
    document.addEventListener("touchmove", move, { passive: false });
    document.addEventListener("touchend", up);
  }
  update(node: PMNode) {
    if (node.type !== this.node.type) return false;
    this.node = node;
    this.apply();
    return true;
  }
  selectNode() { this.dom.classList.add("is-selected"); }
  deselectNode() { this.dom.classList.remove("is-selected"); }
  stopEvent(e: Event) { return (e.target as HTMLElement)?.classList?.contains("word-img-handle") ?? false; }
  ignoreMutation() { return true; }
}

export const WordImage = ImageBase.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      width: { default: null, parseHTML: (el) => numAttr(el.getAttribute("width") ?? el.style.width), renderHTML: (a) => (a.width ? { width: a.width } : {}) },
      height: { default: null, parseHTML: (el) => numAttr(el.getAttribute("height") ?? el.style.height), renderHTML: (a) => (a.height ? { height: a.height } : {}) },
      align: {
        default: null,
        parseHTML: (el) => el.getAttribute("data-align") || (el.style.float === "left" ? "float-left" : el.style.float === "right" ? "float-right" : null),
        renderHTML: (a) => (a.align ? { "data-align": a.align } : {}),
      },
    };
  },
  addNodeView() {
    return ({ node, view, getPos, editor }) => new ImageView(node, view, getPos as () => number | undefined, editor);
  },
}).configure({ inline: true, allowBase64: true });

function numAttr(v: string | null | undefined): number | null {
  if (!v) return null;
  const n = parseFloat(v);
  if (!Number.isFinite(n) || n <= 0) return null;
  if (/pt$/.test(v)) return Math.round(n / 0.75);
  return Math.round(n);
}

// ─── Teclat ──────────────────────────────────────────────────────────────────

export const WordKeymap = Extension.create({
  name: "wordKeymap",
  priority: 50,
  addKeyboardShortcuts() {
    return {
      Tab: () => {
        const ed = this.editor;
        if (ed.isActive("table") || ed.isActive("codeBlock")) return false;
        if (ed.isActive("listItem") || ed.isActive("taskItem")) return ed.commands.sinkListItem(ed.isActive("taskItem") ? "taskItem" : "listItem") || true;
        return ed.commands.insertTab();
      },
      "Shift-Tab": () => {
        const ed = this.editor;
        if (ed.isActive("table")) return false;
        if (ed.isActive("listItem")) return ed.commands.liftListItem("listItem");
        if (ed.isActive("taskItem")) return ed.commands.liftListItem("taskItem");
        return ed.commands.changeIndent(-36);
      },
      "Mod-m": () => this.editor.commands.changeIndent(36),
      "Mod-Shift-m": () => this.editor.commands.changeIndent(-36),
      "Mod-1": () => this.editor.commands.setParagraphFormat({ lineHeight: "1" }),
      "Mod-2": () => this.editor.commands.setParagraphFormat({ lineHeight: "2" }),
      "Mod-5": () => this.editor.commands.setParagraphFormat({ lineHeight: "1.5" }),
    };
  },
});

// ─── Cerca i substitució ─────────────────────────────────────────────────────

export interface SearchQuery {
  term: string;
  caseSensitive?: boolean;
  wholeWord?: boolean;
  regex?: boolean;
}

interface SearchHit { from: number; to: number; groups: string[]; named?: Record<string, string> }

interface SearchState {
  query: SearchQuery | null;
  results: SearchHit[];
  index: number;
  deco: DecorationSet;
  error: string | null;
}

/**
 * Expandeix $&, $1…$99, $<nom> i $$ amb els grups capturats en cercar (amb el
 * context complet del paràgraf, de manera que lookahead/lookbehind funcionen).
 */
export function expandReplacement(repl: string, hit: SearchHit): string {
  return repl.replace(/\$(\$|&|<([^>]+)>|\d{1,2})/g, (m, tok: string, name?: string) => {
    if (tok === "$") return "$";
    if (tok === "&") return hit.groups[0] ?? "";
    if (name !== undefined) return hit.named?.[name] ?? "";
    const i = parseInt(tok, 10);
    return i < hit.groups.length ? hit.groups[i] : m;
  });
}

export const searchKey = new PluginKey<SearchState>("wordSearch");

function buildRegex(q: SearchQuery): RegExp | null {
  if (!q.term) return null;
  let src = q.regex ? q.term : q.term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  if (q.wholeWord) src = `(?<![\\p{L}\\p{N}_])(?:${src})(?![\\p{L}\\p{N}_])`;
  return new RegExp(src, `g${q.caseSensitive ? "" : "i"}u`);
}

export function findAll(doc: PMNode, q: SearchQuery | null): { results: SearchHit[]; error: string | null } {
  const results: SearchHit[] = [];
  if (!q || !q.term) return { results, error: null };
  let re: RegExp | null;
  try { re = buildRegex(q); } catch { return { results, error: "Expressió regular no vàlida" }; }
  if (!re) return { results, error: null };
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    let text = "";
    const map: number[] = [];
    node.forEach((child, offset) => {
      const p = pos + 1 + offset;
      if (child.isText) { for (let i = 0; i < child.text!.length; i++) map.push(p + i); text += child.text; }
      else { map.push(p); text += "￼"; }
    });
    re!.lastIndex = 0;
    let m: RegExpExecArray | null;
    let guard = 0;
    while ((m = re!.exec(text)) !== null && guard++ < 10000) {
      if (!m[0].length) { re!.lastIndex++; continue; }
      const from = map[m.index];
      const last = map[m.index + m[0].length - 1];
      results.push({ from, to: last + 1, groups: Array.from(m, (g) => g ?? ""), named: m.groups as Record<string, string> | undefined });
    }
    return false;
  });
  return { results, error: null };
}

function searchDeco(doc: PMNode, results: SearchState["results"], index: number): DecorationSet {
  if (!results.length) return DecorationSet.empty;
  return DecorationSet.create(doc, results.slice(0, 5000).map((r, i) =>
    Decoration.inline(r.from, r.to, { class: i === index ? "word-search-hit word-search-current" : "word-search-hit" })));
}

export const SearchReplace = Extension.create({
  name: "wordSearch",
  addProseMirrorPlugins() {
    return [new Plugin<SearchState>({
      key: searchKey,
      state: {
        init: () => ({ query: null, results: [], index: 0, deco: DecorationSet.empty, error: null }),
        apply(tr, prev, _old, state) {
          const meta = tr.getMeta(searchKey) as Partial<SearchState> | undefined;
          if (!meta && !tr.docChanged) return prev;
          const query = meta && "query" in meta ? meta.query ?? null : prev.query;
          const { results, error } = findAll(state.doc, query);
          let index = meta?.index ?? prev.index;
          if (index >= results.length) index = results.length ? results.length - 1 : 0;
          return { query, results, index, deco: searchDeco(state.doc, results, index), error };
        },
      },
      props: { decorations: (state) => searchKey.getState(state)?.deco ?? null },
    })];
  },
  addCommands() {
    const scrollTo = (view: EditorView, pos: number) => {
      requestAnimationFrame(() => {
        try {
          const dom = view.domAtPos(pos).node as HTMLElement;
          const el = dom.nodeType === 3 ? dom.parentElement : dom;
          el?.scrollIntoView({ block: "center", behavior: "smooth" });
        } catch { /* fora del document */ }
      });
    };
    return {
      setSearch: (q) => ({ tr, dispatch, state }) => {
        if (dispatch) {
          const { results } = findAll(state.doc, q);
          const from = state.selection.from;
          let idx = results.findIndex((r) => r.from >= from);
          if (idx < 0) idx = 0;
          tr.setMeta(searchKey, { query: q, index: idx });
        }
        return true;
      },
      clearSearch: () => ({ tr, dispatch }) => { if (dispatch) tr.setMeta(searchKey, { query: null, index: 0 }); return true; },
      gotoMatch: (dir) => ({ tr, dispatch, state, view }) => {
        const st = searchKey.getState(state);
        if (!st || !st.results.length) return false;
        const index = (st.index + dir + st.results.length) % st.results.length;
        if (dispatch) {
          const r = st.results[index];
          tr.setMeta(searchKey, { index }).setSelection(TextSelection.create(tr.doc, r.from, r.to));
          scrollTo(view, r.from);
        }
        return true;
      },
      replaceMatch: (replacement) => ({ tr, dispatch, state }) => {
        const st = searchKey.getState(state);
        if (!st || !st.results.length || !st.query) return false;
        const r = st.results[st.index];
        if (dispatch) {
          const out = st.query.regex ? expandReplacement(replacement, r) : replacement;
          if (out) tr.insertText(out, r.from, r.to); else tr.delete(r.from, r.to);
          tr.setMeta(searchKey, { index: st.index });
        }
        return true;
      },
      replaceAllMatches: (replacement) => ({ tr, dispatch, state }) => {
        const st = searchKey.getState(state);
        if (!st || !st.results.length || !st.query) return false;
        if (dispatch) {
          for (let i = st.results.length - 1; i >= 0; i--) {
            const r = st.results[i];
            const out = st.query.regex ? expandReplacement(replacement, r) : replacement;
            if (out) tr.insertText(out, r.from, r.to); else tr.delete(r.from, r.to);
          }
          tr.setMeta(searchKey, { index: 0 });
        }
        return true;
      },
    };
  },
});

// ─── Marques de format (¶ i ·) ──────────────────────────────────────────────

export const marksKey = new PluginKey<{ on: boolean; deco: DecorationSet }>("wordMarks");

function marksDeco(doc: PMNode): DecorationSet {
  const decos: Decoration[] = [];
  doc.descendants((node, pos) => {
    if (!node.isText) return true;
    const t = node.text ?? "";
    for (let i = 0; i < t.length && decos.length < 20000; i++) {
      if (t[i] === " " || t[i] === " ") decos.push(Decoration.inline(pos + i, pos + i + 1, { class: t[i] === " " ? "wm-space" : "wm-nbsp" }));
    }
    return false;
  });
  return DecorationSet.create(doc, decos);
}

export const FormattingMarks = Extension.create({
  name: "wordMarks",
  addProseMirrorPlugins() {
    return [new Plugin({
      key: marksKey,
      state: {
        init: () => ({ on: false, deco: DecorationSet.empty }),
        apply(tr, prev, _o, state) {
          const meta = tr.getMeta(marksKey) as boolean | undefined;
          const on = meta ?? prev.on;
          if (!on) return { on, deco: DecorationSet.empty };
          if (meta !== undefined || tr.docChanged) return { on, deco: marksDeco(state.doc) };
          return prev;
        },
      },
      props: { decorations: (state) => marksKey.getState(state)?.deco ?? null },
    })];
  },
});

// ─── Paginació visual ────────────────────────────────────────────────────────

export interface PageBreakInfo { pos: number; height: number; page: number; remaining: number }

export const paginationKey = new PluginKey<{ breaks: PageBreakInfo[]; deco: DecorationSet }>("wordPagination");

export const Pagination = Extension.create<{ render: (info: PageBreakInfo) => HTMLElement }>({
  name: "wordPagination",
  addOptions() {
    return { render: () => document.createElement("div") };
  },
  addProseMirrorPlugins() {
    const render = () => this.options.render;
    return [new Plugin({
      key: paginationKey,
      state: {
        init: () => ({ breaks: [] as PageBreakInfo[], deco: DecorationSet.empty }),
        apply(tr, prev, _o, state) {
          const meta = tr.getMeta(paginationKey) as PageBreakInfo[] | undefined;
          if (meta) {
            const decos = meta.filter((b) => b.pos <= state.doc.content.size).map((b) =>
              Decoration.widget(b.pos, () => render()(b), { side: -1, key: `pg-${b.page}-${Math.round(b.height)}-${b.pos}`, ignoreSelection: true, stopEvent: () => true }));
            return { breaks: meta, deco: DecorationSet.create(state.doc, decos) };
          }
          if (tr.docChanged) return { breaks: prev.breaks, deco: prev.deco.map(tr.mapping, tr.doc) };
          return prev;
        },
      },
      props: { decorations: (state) => paginationKey.getState(state)?.deco ?? null },
    })];
  },
});

/**
 * Calcula on cauen els salts de pàgina (per blocs de primer nivell) a partir de
 * l'alçada real de cada bloc al DOM. `contentH` és l'alçada útil de pàgina (px).
 */
export function measureBreaks(view: EditorView, contentH: number, extraH: number): PageBreakInfo[] {
  const dom = view.dom as HTMLElement;
  const doc = view.state.doc;
  const spacers = (Array.from(dom.querySelectorAll(":scope > .word-page-spacer")) as HTMLElement[])
    .map((el) => ({ top: el.offsetTop, h: el.offsetHeight }));
  const nodes: { pos: number; node: PMNode; el: HTMLElement }[] = [];
  doc.forEach((node, offset) => {
    const el = view.nodeDOM(offset) as HTMLElement | null;
    if (el && el.nodeType === 1) nodes.push({ pos: offset, node, el });
  });
  const tops: number[] = [];
  const heights: number[] = [];
  for (const { el } of nodes) {
    const t = el.offsetTop;
    let acc = 0;
    for (const s of spacers) if (s.top < t) acc += s.h;
    tops.push(t - acc);
    const mb = parseFloat(getComputedStyle(el).marginBottom) || 0;
    heights.push(el.offsetHeight + mb);
  }
  const breaks: PageBreakInfo[] = [];
  if (!tops.length || contentH < 100) return breaks;
  let pageStart = 0;
  for (let k = 0; k < tops.length; k++) {
    const top = tops[k];
    const bottom = k + 1 < tops.length ? Math.max(tops[k + 1], top + heights[k] * 0.5) : top + heights[k];
    if (nodes[k].node.type.name === "pageBreak" && k + 1 < tops.length) {
      const nextTop = tops[k + 1];
      const remaining = Math.max(0, pageStart + contentH - nextTop);
      breaks.push({ pos: nodes[k + 1].pos, height: remaining + extraH, page: breaks.length + 1, remaining });
      pageStart = nextTop;
      continue;
    }
    if (bottom - pageStart > contentH + 1 && top > pageStart + 1) {
      const remaining = Math.max(0, pageStart + contentH - top);
      // Blocs més alts que una pàgina (taules llargues…): només es passen a la pàgina següent
      // si a l'actual queda poc espai; si no, continuen on són (i desborden).
      const oversized = heights[k] > contentH;
      if (!oversized || remaining < contentH * 0.3) {
        breaks.push({ pos: nodes[k].pos, height: remaining + extraH, page: breaks.length + 1, remaining });
        pageStart = top;
      }
    }
    // Desbordament d'un bloc alt: les pàgines "virtuals" que ocupa
    while (bottom - pageStart > contentH * 2) pageStart += contentH;
  }
  return breaks;
}

/** Insereix o actualitza (si ja n'hi ha) la taula de continguts. */
export function upsertToc(editor: Editor, html: string) {
  let found: { pos: number; size: number } | null = null;
  editor.state.doc.descendants((n, pos) => {
    if (!found && n.type.name === "tableOfContents") found = { pos, size: n.nodeSize };
    return !found;
  });
  const f = found as { pos: number; size: number } | null;
  if (f) editor.chain().focus().insertContentAt({ from: f.pos, to: f.pos + f.size }, html).run();
  else editor.chain().focus().insertContent(html).run();
}

/**
 * Posicions reals (coordenades del full, px sense escalar) del capdamunt de cada
 * pàgina, a partir dels separadors inserits; afegeix pàgines de desbordament quan un
 * bloc no cap en una pàgina.
 */
export function pageTops(view: EditorView, contentH: number, pageH: number): number[] {
  const dom = view.dom as HTMLElement;
  const sp = Array.from(dom.querySelectorAll(":scope > .word-page-spacer")) as HTMLElement[];
  const starts = [0, ...sp.map((e) => e.offsetTop + e.offsetHeight)];
  const ends = [...sp.map((e) => e.offsetTop + (parseFloat(e.dataset.remaining ?? "0") || 0)), dom.offsetHeight];
  const tops: number[] = [];
  starts.forEach((st, i) => {
    tops.push(st);
    let used = ends[i] - st;
    let t = st;
    while (used > contentH + 1) { t += pageH; used -= pageH; tops.push(t); }
  });
  return tops;
}
