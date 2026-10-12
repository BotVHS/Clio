/**
 * EditorDoc (HTML de l'editor) → DOCX amb la llibreria `docx`. Isomòrfic: funciona
 * al servidor (desar) i al navegador (descarregar com a DOCX sense desar).
 */

import {
  AlignmentType, BorderStyle, Bookmark, Document, ExternalHyperlink, Footer, FootnoteReferenceRun, Header,
  HeadingLevel, HorizontalPositionAlign, HorizontalPositionRelativeFrom, ImageRun, InternalHyperlink, LevelFormat,
  LineRuleType, Packer, PageBreak, PageNumber, PageOrientation, Paragraph, ShadingType, Tab, Table, TableCell,
  TableRow, TextRun, TextWrappingSide, TextWrappingType, VerticalAlignTable, VerticalPositionRelativeFrom, WidthType,
  type IParagraphOptions, type IRunOptions, type ILevelsOptions, type ParagraphChild, type FileChild,
} from "docx";
import type { EditorDoc, StyleKey, TextStyleDef } from "./types";
import { normalizePage } from "./types";
import { resolveStyles } from "./styles";
import { normalizeEditorDoc } from "./doc";
import { DocumentTooComplexError, MAX_CELLS, MAX_COLS, MAX_SPAN, clampInt } from "./limits";
import { parseHtml, textContent, elChildren, type HEl, type HNode } from "./html";
import {
  cssLengthToPt, firstFontFamily, hexToHighlightName, imageSize, mmToPx, mmToTwip, normalizeColor, parseDataUri,
  parseStyle, ptToTwip, pxToTwip,
} from "./units";
import { escXml } from "./xml";

type Align = (typeof AlignmentType)[keyof typeof AlignmentType];

interface RunFmt {
  bold?: boolean; italics?: boolean; underline?: boolean; strike?: boolean; subScript?: boolean; superScript?: boolean;
  color?: string; shading?: string; highlight?: string; font?: string; size?: number; allCaps?: boolean; smallCaps?: boolean;
  code?: boolean; link?: string;
}

interface Ctx {
  numbering: { reference: string; levels: ILevelsOptions[] }[];
  footnotes: Record<string, { children: Paragraph[] }>;
  fnId: number;
  listSeq: number;
  contentWidthPx: number;
  baseSizePt: number;
  pendingPageBreak: boolean;
  /** Capçalera/peu: la llibreria docx no hi registra la numeració → vinyetes/números com a text */
  literalLists?: boolean;
}

const ALIGN: Record<string, Align> = {
  left: AlignmentType.LEFT, start: AlignmentType.LEFT, center: AlignmentType.CENTER, right: AlignmentType.RIGHT,
  end: AlignmentType.RIGHT, justify: AlignmentType.JUSTIFIED,
};

const LIST_FORMATS: Record<string, (typeof LevelFormat)[keyof typeof LevelFormat]> = {
  decimal: LevelFormat.DECIMAL, "lower-alpha": LevelFormat.LOWER_LETTER, "lower-latin": LevelFormat.LOWER_LETTER,
  "upper-alpha": LevelFormat.UPPER_LETTER, "upper-latin": LevelFormat.UPPER_LETTER, "lower-roman": LevelFormat.LOWER_ROMAN,
  "upper-roman": LevelFormat.UPPER_ROMAN, "decimal-leading-zero": LevelFormat.DECIMAL_ZERO,
};
const BULLETS: Record<string, string> = { disc: "•", circle: "◦", square: "▪" };
const DEFAULT_ORDERED = ["decimal", "lower-alpha", "lower-roman"];
const DEFAULT_BULLET = ["disc", "circle", "square"];

const hex6 = (c: string | null | undefined) => (c ? c.replace("#", "").toUpperCase() : undefined);

// ─── Paràgrafs ───────────────────────────────────────────────────────────────

function paragraphProps(el: HEl, ctx: Ctx): Partial<IParagraphOptions> {
  const st = parseStyle(el.attrs.style);
  const o: Record<string, unknown> = {};
  const align = (st["text-align"] ?? el.attrs.align ?? "").toLowerCase();
  if (ALIGN[align]) o.alignment = ALIGN[align];
  const indent: Record<string, number> = {};
  const ml = cssLengthToPt(st["margin-left"] ?? st["padding-left"], ctx.baseSizePt);
  const mr = cssLengthToPt(st["margin-right"], ctx.baseSizePt);
  const ti = cssLengthToPt(st["text-indent"], ctx.baseSizePt);
  if (ml !== null && ml !== 0) indent.left = ptToTwip(ml);
  if (mr !== null && mr !== 0) indent.right = ptToTwip(mr);
  if (ti !== null && ti > 0) indent.firstLine = ptToTwip(ti);
  if (ti !== null && ti < 0) indent.hanging = ptToTwip(-ti);
  if (Object.keys(indent).length) o.indent = indent;
  const spacing: Record<string, unknown> = {};
  const mt = cssLengthToPt(st["margin-top"], ctx.baseSizePt);
  const mb = cssLengthToPt(st["margin-bottom"], ctx.baseSizePt);
  if (mt !== null) spacing.before = ptToTwip(mt);
  if (mb !== null) spacing.after = ptToTwip(mb);
  const lh = st["line-height"];
  if (lh && lh !== "normal") {
    if (/^[\d.]+$/.test(lh)) { spacing.line = Math.round(parseFloat(lh) * 240); spacing.lineRule = LineRuleType.AUTO; }
    else if (lh.endsWith("%")) { spacing.line = Math.round((parseFloat(lh) / 100) * 240); spacing.lineRule = LineRuleType.AUTO; }
    else { const pt = cssLengthToPt(lh, ctx.baseSizePt); if (pt) { spacing.line = ptToTwip(pt); spacing.lineRule = LineRuleType.AT_LEAST; } }
  }
  if (Object.keys(spacing).length) o.spacing = spacing;
  const bg = normalizeColor(st["background-color"] ?? st.background);
  if (bg) o.shading = { type: ShadingType.CLEAR, fill: hex6(bg), color: "auto" };
  if (ctx.pendingPageBreak) { o.pageBreakBefore = true; ctx.pendingPageBreak = false; }
  return o as Partial<IParagraphOptions>;
}

function fmtFromEl(el: HEl, f: RunFmt, ctx: Ctx): RunFmt {
  const n: RunFmt = { ...f };
  switch (el.tag) {
    case "strong": case "b": n.bold = !/font-weight:\s*(normal|400)/i.test(el.attrs.style ?? ""); break;
    case "em": case "i": n.italics = true; break;
    case "u": case "ins": n.underline = true; break;
    case "s": case "strike": case "del": n.strike = true; break;
    case "sub": n.subScript = true; break;
    case "sup": n.superScript = true; break;
    case "code": case "kbd": case "samp": n.code = true; break;
    case "mark": {
      const c = normalizeColor(el.attrs["data-color"] ?? parseStyle(el.attrs.style)["background-color"]) ?? "#FFFF00";
      const name = hexToHighlightName(c);
      if (name) { n.highlight = name; n.shading = undefined; } else { n.shading = c; n.highlight = undefined; }
      break;
    }
    case "a": {
      const href = el.attrs.href;
      if (href) n.link = href;
      break;
    }
  }
  const st = parseStyle(el.attrs.style);
  const color = normalizeColor(st.color);
  if (color && el.tag !== "mark") n.color = color;
  const ff = firstFontFamily(st["font-family"]);
  if (ff) n.font = ff;
  const fs = cssLengthToPt(st["font-size"], ctx.baseSizePt);
  if (fs && fs > 0) n.size = fs;
  const bg = normalizeColor(st["background-color"]);
  if (bg && el.tag !== "mark") { const name = hexToHighlightName(bg); if (name) n.highlight = name; else n.shading = bg; }
  if (/uppercase/.test(st["text-transform"] ?? "")) n.allCaps = true;
  if (/small-caps/.test(st["font-variant"] ?? "")) n.smallCaps = true;
  const td = st["text-decoration"] ?? st["text-decoration-line"] ?? "";
  if (td.includes("underline")) n.underline = true;
  if (td.includes("line-through")) n.strike = true;
  if (/^(bold|[6-9]00)$/.test(st["font-weight"] ?? "")) n.bold = true;
  if (st["font-style"] === "italic") n.italics = true;
  return n;
}

function runOpts(f: RunFmt): IRunOptions {
  const o: Record<string, unknown> = {};
  if (f.bold) o.bold = true;
  if (f.italics) o.italics = true;
  if (f.underline) o.underline = {};
  if (f.strike) o.strike = true;
  if (f.subScript) o.subScript = true;
  if (f.superScript) o.superScript = true;
  if (f.color) o.color = hex6(f.color);
  if (f.highlight) o.highlight = f.highlight;
  else if (f.shading) o.shading = { type: ShadingType.CLEAR, fill: hex6(f.shading), color: "auto" };
  if (f.code) { o.font = "Consolas"; if (!f.shading && !f.highlight) o.shading = { type: ShadingType.CLEAR, fill: "F1F3F5", color: "auto" }; }
  if (f.font) o.font = f.font;
  if (f.size) o.size = Math.round(f.size * 2);
  if (f.allCaps) o.allCaps = true;
  if (f.smallCaps) o.smallCaps = true;
  if (f.link && !f.color) { o.style = "Hyperlink"; }
  return o as IRunOptions;
}

function imageRun(el: HEl, ctx: Ctx): ImageRun | null {
  const data = parseDataUri(el.attrs.src ?? "");
  if (!data) return null;
  const type = data.mime.includes("png") ? "png" : data.mime.includes("jpeg") || data.mime.includes("jpg") ? "jpg"
    : data.mime.includes("gif") ? "gif" : data.mime.includes("bmp") ? "bmp" : null;
  if (!type) return null;
  const st = parseStyle(el.attrs.style);
  let w = parseFloat(el.attrs.width ?? "") || (cssLengthToPt(st.width) ?? 0) / 0.75;
  let h = parseFloat(el.attrs.height ?? "") || (cssLengthToPt(st.height) ?? 0) / 0.75;
  const nat = imageSize(data.bytes);
  if ((!w || !h) && nat) {
    if (w && !h) h = (w * nat.height) / nat.width;
    else if (h && !w) w = (h * nat.width) / nat.height;
    else { w = nat.width; h = nat.height; }
  }
  if (!w || !h) { w = 300; h = 200; }
  if (w > ctx.contentWidthPx) { h = (h * ctx.contentWidthPx) / w; w = ctx.contentWidthPx; }
  const align = el.attrs["data-align"];
  const alt = el.attrs.alt ?? "";
  const floating = align === "float-left" || align === "float-right" ? {
    horizontalPosition: { relative: HorizontalPositionRelativeFrom.COLUMN, align: align === "float-left" ? HorizontalPositionAlign.LEFT : HorizontalPositionAlign.RIGHT },
    verticalPosition: { relative: VerticalPositionRelativeFrom.PARAGRAPH, offset: 0 },
    wrap: { type: TextWrappingType.SQUARE, side: TextWrappingSide.BOTH_SIDES },
    margins: { left: 114300, right: 114300, top: 0, bottom: 0 },
  } : undefined;
  return new ImageRun({
    type, data: data.bytes,
    transformation: { width: Math.round(w), height: Math.round(h) },
    ...(floating ? { floating } : {}),
    altText: { name: alt || "Imatge", description: alt, title: alt },
  } as ConstructorParameters<typeof ImageRun>[0]);
}

function inlineChildren(nodes: HNode[], f: RunFmt, ctx: Ctx, out: ParagraphChild[], pre = false) {
  const flushLink = (children: ParagraphChild[], href: string) => {
    if (href.startsWith("#")) out.push(new InternalHyperlink({ anchor: href.slice(1), children }));
    else if (!/^\s*(javascript|vbscript|data|file):/i.test(href)) out.push(new ExternalHyperlink({ link: href, children }));
    else out.push(...children);
  };
  for (const n of nodes) {
    if (n.type === "text") {
      let text = pre ? n.text : n.text.replace(/[\r\n\t]+/g, " ");
      if (!text) continue;
      if (pre && text.includes("\n")) {
        const lines = text.split("\n");
        lines.forEach((ln, i) => out.push(new TextRun({ text: ln, ...runOpts(f), ...(i > 0 ? { break: 1 } : {}) })));
        continue;
      }
      text = text.replace(/ /g, " ");
      out.push(new TextRun({ text, ...runOpts(f) }));
      continue;
    }
    const el = n;
    const type = el.attrs["data-type"];
    if (el.tag === "br") { out.push(new TextRun({ text: "", break: 1, ...runOpts(f) })); continue; }
    if (el.tag === "img") { const r = imageRun(el, ctx); if (r) out.push(r); continue; }
    if (type === "tab") { out.push(new TextRun({ children: [new Tab()], ...runOpts(f) })); continue; }
    if (type === "page-number") { out.push(new TextRun({ children: [PageNumber.CURRENT], ...runOpts(f) })); continue; }
    if (type === "page-count") { out.push(new TextRun({ children: [PageNumber.TOTAL_PAGES], ...runOpts(f) })); continue; }
    if (type === "footnote") {
      const id = ++ctx.fnId;
      ctx.footnotes[String(id)] = { children: [new Paragraph({ children: [new TextRun(el.attrs["data-text"] ?? "")] })] };
      out.push(new FootnoteReferenceRun(id));
      continue;
    }
    if (el.tag === "label" && el.children.some((c) => c.type === "el" && c.tag === "input")) continue;
    if (el.tag === "input") continue;
    const nf = fmtFromEl(el, f, ctx);
    if (el.tag === "a" && nf.link && nf.link !== f.link) {
      const inner: ParagraphChild[] = [];
      inlineChildren(el.children, nf, ctx, inner, pre);
      flushLink(inner, nf.link);
      continue;
    }
    inlineChildren(el.children, nf, ctx, out, pre);
  }
}

const BLOCK_TAGS = new Set(["p", "h1", "h2", "h3", "h4", "h5", "h6", "ul", "ol", "table", "blockquote", "pre", "hr", "div", "section", "article", "figure", "header", "footer", "li", "dl", "dt", "dd", "address"]);

function isBlock(n: HNode): boolean {
  return n.type === "el" && BLOCK_TAGS.has(n.tag);
}

// ─── Blocs ───────────────────────────────────────────────────────────────────

function para(el: HEl, ctx: Ctx, extra: Partial<IParagraphOptions> = {}, f: RunFmt = {}): Paragraph {
  const children: ParagraphChild[] = [];
  inlineChildren(el.children, f, ctx, children);
  return new Paragraph({ ...paragraphProps(el, ctx), ...extra, children } as IParagraphOptions);
}

const HEADINGS = [HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3, HeadingLevel.HEADING_4, HeadingLevel.HEADING_5, HeadingLevel.HEADING_6];

function convertBlocks(nodes: HNode[], ctx: Ctx, opt: { quote?: string; inCell?: boolean } = {}): FileChild[] {
  const out: FileChild[] = [];
  let inlineBuf: HNode[] = [];
  const flushInline = () => {
    if (!inlineBuf.some((n) => n.type === "el" || n.text.trim())) { inlineBuf = []; return; }
    out.push(para({ type: "el", tag: "p", attrs: {}, children: inlineBuf }, ctx, opt.quote ? { style: opt.quote } : {}));
    inlineBuf = [];
  };
  for (const n of nodes) {
    if (!isBlock(n)) { inlineBuf.push(n); continue; }
    flushInline();
    const el = n as HEl;
    const type = el.attrs["data-type"];
    switch (el.tag) {
      case "p": {
        const ds = el.attrs["data-style"];
        const extra: Partial<IParagraphOptions> = {};
        if (ds === "Title") (extra as Record<string, unknown>).heading = HeadingLevel.TITLE;
        else if (ds === "Subtitle") (extra as Record<string, unknown>).style = "Subtitle";
        else if (opt.quote) (extra as Record<string, unknown>).style = opt.quote;
        out.push(para(el, ctx, extra));
        break;
      }
      case "h1": case "h2": case "h3": case "h4": case "h5": case "h6": {
        const lvl = parseInt(el.tag[1], 10);
        const children: ParagraphChild[] = [];
        inlineChildren(el.children, {}, ctx, children);
        const id = el.attrs.id;
        out.push(new Paragraph({
          ...paragraphProps(el, ctx), heading: HEADINGS[lvl - 1],
          children: id ? [new Bookmark({ id, children })] : children,
        } as IParagraphOptions));
        break;
      }
      case "blockquote":
        out.push(...convertBlocks(el.children, ctx, { ...opt, quote: el.attrs["data-variant"] === "intense" ? "IntenseQuote" : "Quote" }));
        break;
      case "pre": {
        const text = textContent(el).replace(/\n$/, "");
        const lines = text.split("\n");
        lines.forEach((ln, i) => {
          const o: Record<string, unknown> = { style: "Code", children: [new TextRun({ text: ln })] };
          if (i === 0 && ctx.pendingPageBreak) { o.pageBreakBefore = true; ctx.pendingPageBreak = false; }
          out.push(new Paragraph(o as IParagraphOptions));
        });
        break;
      }
      case "hr":
        out.push(new Paragraph({ border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: "A6A6A6", space: 1 } }, children: [] }));
        break;
      case "ul": case "ol":
        if (type === "taskList") out.push(...taskList(el, ctx, 0));
        else out.push(...list(el, ctx, 0, null));
        break;
      case "table": {
        if (ctx.pendingPageBreak) { out.push(new Paragraph({ children: [new PageBreak()] })); ctx.pendingPageBreak = false; }
        out.push(table(el, ctx));
        break;
      }
      case "div": {
        if (type === "page-break") {
          if (opt.inCell) break;
          if (ctx.pendingPageBreak) out.push(new Paragraph({ children: [new PageBreak()] }));
          ctx.pendingPageBreak = true;
          break;
        }
        out.push(...convertBlocks(el.children, ctx, opt));
        break;
      }
      default:
        out.push(...convertBlocks(el.children, ctx, opt));
    }
  }
  flushInline();
  return out;
}

function listItemParts(li: HEl): { first: HEl | null; nested: HEl[]; rest: HNode[] } {
  const kidsArr = li.children;
  let first: HEl | null = null;
  const nested: HEl[] = [];
  const rest: HNode[] = [];
  const inlineBuf: HNode[] = [];
  for (const k of kidsArr) {
    if (k.type === "el" && (k.tag === "ul" || k.tag === "ol")) nested.push(k);
    else if (k.type === "el" && (k.tag === "p" || /^h[1-6]$/.test(k.tag)) && !first) first = k;
    else if (k.type === "el" && isBlock(k)) rest.push(k);
    else if (!first) inlineBuf.push(k);
    else rest.push(k);
  }
  if (!first && inlineBuf.length) first = { type: "el", tag: "p", attrs: {}, children: inlineBuf };
  return { first, nested, rest };
}

type Anc = { ul: number; ol: number };
/** Nivell per defecte com el CSS de l'editor (ol ol → a., ol ol ol → i.; ul ul → ◦, ul ul ul → ▪) */
const ancIdx = (el: HEl, anc: Anc) => Math.min(2, el.tag === "ol" ? anc.ol : anc.ul);
const nextAnc = (el: HEl, anc: Anc): Anc => ({ ul: anc.ul + (el.tag === "ul" ? 1 : 0), ol: anc.ol + (el.tag === "ol" ? 1 : 0) });

function list(el: HEl, ctx: Ctx, level: number, ref: { reference: string; levels: ILevelsOptions[] } | null, anc: Anc = { ul: 0, ol: 0 }): FileChild[] {
  const out: FileChild[] = [];
  const ordered = el.tag === "ol";
  if (!ref) {
    ref = { reference: `clio-list-${++ctx.listSeq}`, levels: [] };
    ctx.numbering.push(ref);
  }
  const lvl = Math.min(8, level);
  if (!ref.levels[lvl]) {
    const cssType = (parseStyle(el.attrs.style)["list-style-type"] ?? el.attrs.type ?? "").toLowerCase();
    const start = parseInt(el.attrs.start ?? "1", 10) || 1;
    const indent = { left: 720 * (lvl + 1), hanging: 360 };
    if (ordered) {
      const t = LIST_FORMATS[cssType] ? cssType : DEFAULT_ORDERED[ancIdx(el, anc)];
      ref.levels[lvl] = { level: lvl, format: LIST_FORMATS[t], text: `%${lvl + 1}.`, start, alignment: AlignmentType.LEFT, style: { paragraph: { indent } } };
    } else {
      const t = BULLETS[cssType] ? cssType : DEFAULT_BULLET[ancIdx(el, anc)];
      ref.levels[lvl] = { level: lvl, format: LevelFormat.BULLET, text: BULLETS[t], alignment: AlignmentType.LEFT, style: { paragraph: { indent } } };
    }
  }
  let n = parseInt(el.attrs.start ?? "1", 10) || 1;
  for (const li of elChildren(el)) {
    if (li.tag !== "li") continue;
    const { first, nested, rest } = listItemParts(li);
    const p = first ?? { type: "el" as const, tag: "p", attrs: {}, children: [] };
    if (ctx.literalLists) {
      const lv = ref.levels[lvl];
      const label = lv.format === LevelFormat.BULLET ? String(lv.text) : `${formatLabel(n++, lv.format)}.`;
      const kids: ParagraphChild[] = [new TextRun({ text: label }), new TextRun({ children: [new Tab()] })];
      inlineChildren(p.children, {}, ctx, kids);
      out.push(new Paragraph({ ...paragraphProps(p, ctx), indent: { left: 720 * (lvl + 1), hanging: 360 }, children: kids } as IParagraphOptions));
    } else out.push(para(p, ctx, { numbering: { reference: ref.reference, level: lvl } }));
    if (rest.length) out.push(...convertBlocks(rest, ctx));
    for (const n of nested) {
      if (n.attrs["data-type"] === "taskList") out.push(...taskList(n, ctx, level + 1));
      else out.push(...list(n, ctx, level + 1, ref, nextAnc(el, anc)));
    }
  }
  return out;
}

function formatLabel(n: number, f: unknown): string {
  const roman = (x: number) => { const t: [number, string][] = [[1000, "m"], [900, "cm"], [500, "d"], [400, "cd"], [100, "c"], [90, "xc"], [50, "l"], [40, "xl"], [10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"]]; let o = ""; for (const [v, s] of t) while (x >= v) { o += s; x -= v; } return o; };
  const letter = (x: number) => { let o = ""; while (x > 0) { x--; o = String.fromCharCode(97 + (x % 26)) + o; x = Math.floor(x / 26); } return o; };
  if (f === LevelFormat.LOWER_ROMAN) return roman(n);
  if (f === LevelFormat.UPPER_ROMAN) return roman(n).toUpperCase();
  if (f === LevelFormat.LOWER_LETTER) return letter(n);
  if (f === LevelFormat.UPPER_LETTER) return letter(n).toUpperCase();
  if (f === LevelFormat.DECIMAL_ZERO) return n < 10 ? `0${n}` : String(n);
  return String(n);
}

function taskList(el: HEl, ctx: Ctx, level: number): FileChild[] {
  const out: FileChild[] = [];
  for (const li of elChildren(el)) {
    if (li.tag !== "li") continue;
    const checked = li.attrs["data-checked"] === "true";
    const content = elChildren(li).find((c) => c.tag === "div") ?? li;
    const { first, nested } = listItemParts(content);
    const children: ParagraphChild[] = [new TextRun({ text: checked ? "☒ " : "☐ " })];
    if (first) inlineChildren(first.children, {}, ctx, children);
    out.push(new Paragraph({ ...(first ? paragraphProps(first, ctx) : {}), indent: { left: 360 * level }, children } as IParagraphOptions));
    for (const n of nested) out.push(...(n.attrs["data-type"] === "taskList" ? taskList(n, ctx, level + 1) : list(n, ctx, level + 1, null)));
  }
  return out;
}

function table(el: HEl, ctx: Ctx): Table {
  const rowsEl: HEl[] = [];
  const collect = (e: HEl) => {
    for (const c of elChildren(e)) {
      if (c.tag === "tr") rowsEl.push(c);
      else if (c.tag === "thead" || c.tag === "tbody" || c.tag === "tfoot") collect(c);
    }
  };
  collect(el);
  const borders = el.attrs["data-borders"];
  // Amplades de columna (colwidth de TipTap o <col style="width">)
  let widths: number[] = [];
  const cg = elChildren(el).find((c) => c.tag === "colgroup");
  if (cg) widths = elChildren(cg).map((c) => cssLengthToPt(parseStyle(c.attrs.style).width) ?? 0).map((pt) => pt / 0.75);
  if (rowsEl[0] && (!widths.length || widths.some((w) => !w))) {
    const w2: number[] = [];
    for (const c of elChildren(rowsEl[0])) {
      const span = clampInt(c.attrs.colspan, 1, MAX_SPAN, 1);
      const cw = (c.attrs.colwidth ?? "").split(",").map((x) => parseFloat(x));
      for (let i = 0; i < span; i++) w2.push(cw[i] && Number.isFinite(cw[i]) ? cw[i] : 0);
    }
    if (w2.length >= widths.length) widths = w2;
  }
  // Nombre de columnes real (tenint en compte rowspan)
  let nCols = widths.length;
  for (const r of rowsEl) nCols = Math.max(nCols, elChildren(r).reduce((s, c) => s + clampInt(c.attrs.colspan, 1, MAX_SPAN, 1), 0));
  if (nCols > MAX_COLS || rowsEl.length * Math.max(1, nCols) > MAX_CELLS) throw new DocumentTooComplexError("La taula és massa gran");
  const known = widths.filter((w) => w > 0);
  const knownSum = known.reduce((a, b) => a + b, 0);
  const missing = nCols - known.length;
  const fill = missing > 0 ? Math.max(40, (ctx.contentWidthPx - knownSum) / missing) : 0;
  widths = Array.from({ length: nCols }, (_, i) => (widths[i] && widths[i] > 0 ? widths[i] : fill));
  const total = widths.reduce((a, b) => a + b, 0);
  if (total > ctx.contentWidthPx * 1.05) widths = widths.map((w) => (w * ctx.contentWidthPx) / total);
  const colTw = widths.map((w) => pxToTwip(w));

  const bd = borders === "none"
    ? { style: BorderStyle.NONE, size: 0, color: "FFFFFF" }
    : { style: BorderStyle.SINGLE, size: 4, color: "8C8C8C" };
  const none = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };
  const tblBorders = {
    top: bd, bottom: bd, insideHorizontal: bd,
    left: borders === "horizontal" ? none : bd, right: borders === "horizontal" ? none : bd,
    insideVertical: borders === "horizontal" ? none : bd,
  };

  // Posició de columna de cada cel·la (per calcular amplades amb rowspan)
  const occupied: boolean[][] = [];
  const rows = rowsEl.map((tr, ri) => {
    const cells: TableCell[] = [];
    let col = 0;
    const isHeader = elChildren(tr).length > 0 && elChildren(tr).every((c) => c.tag === "th");
    for (const c of elChildren(tr)) {
      if (c.tag !== "td" && c.tag !== "th") continue;
      while (occupied[ri]?.[col]) col++;
      const colspan = clampInt(c.attrs.colspan, 1, MAX_SPAN, 1);
      const rowspan = clampInt(c.attrs.rowspan, 1, MAX_SPAN, 1);
      for (let r = ri; r < ri + rowspan; r++) for (let k = col; k < col + colspan; k++) { (occupied[r] ??= [])[k] = true; }
      const st = parseStyle(c.attrs.style);
      const bg = normalizeColor(c.attrs["data-background"] ?? st["background-color"]);
      const va = c.attrs["data-valign"] ?? st["vertical-align"];
      const w = colTw.slice(col, col + colspan).reduce((a, b) => a + b, 0);
      cells.push(new TableCell({
        // Les capçaleres es mostren en negreta a l'editor
        children: cellContent(c, ctx, c.tag === "th"),
        columnSpan: colspan > 1 ? colspan : undefined,
        rowSpan: rowspan > 1 ? rowspan : undefined,
        width: { size: w, type: WidthType.DXA },
        shading: bg ? { type: ShadingType.CLEAR, fill: hex6(bg), color: "auto" } : undefined,
        verticalAlign: va === "middle" || va === "center" ? VerticalAlignTable.CENTER : va === "bottom" ? VerticalAlignTable.BOTTOM : undefined,
      }));
      col += colspan;
    }
    return new TableRow({ children: cells, tableHeader: isHeader && ri === 0 ? true : undefined });
  });
  return new Table({
    rows,
    columnWidths: colTw,
    width: { size: colTw.reduce((a, b) => a + b, 0), type: WidthType.DXA },
    borders: tblBorders,
  });
}

/** Contingut d'una cel·la (les de capçalera, amb el text en negreta). */
function cellContent(cell: HEl, ctx: Ctx, bold: boolean): (Paragraph | Table)[] {
  const wrap = (nodes: HNode[]): HNode[] => nodes.map((n) => {
    if (n.type === "el" && (n.tag === "p" || /^h[1-6]$/.test(n.tag))) return { ...n, children: [{ type: "el", tag: "strong", attrs: {}, children: n.children }] };
    return n;
  });
  const content = convertBlocks(bold ? wrap(cell.children) : cell.children, ctx, { inCell: true });
  return (content.length ? content : [new Paragraph({ children: [] })]) as (Paragraph | Table)[];
}

// ─── Estils ──────────────────────────────────────────────────────────────────

function runStyle(d: TextStyleDef, heading: boolean) {
  const r: Record<string, unknown> = {};
  if (d.fontFamily) r.font = d.fontFamily;
  if (d.fontSizePt) r.size = Math.round(d.fontSizePt * 2);
  if (d.color) r.color = hex6(d.color);
  if (heading) r.bold = d.bold ?? true;
  else if (d.bold !== undefined) r.bold = d.bold;
  if (d.italic !== undefined) r.italics = d.italic;
  if (d.allCaps) r.allCaps = true;
  if (d.underline) r.underline = {};
  return r;
}

function paraStyle(d: TextStyleDef) {
  const p: Record<string, unknown> = {};
  const spacing: Record<string, unknown> = {};
  if (d.spaceBeforePt !== undefined) spacing.before = ptToTwip(d.spaceBeforePt);
  if (d.spaceAfterPt !== undefined) spacing.after = ptToTwip(d.spaceAfterPt);
  if (d.lineHeight !== undefined) { spacing.line = Math.round(d.lineHeight * 240); spacing.lineRule = LineRuleType.AUTO; }
  if (Object.keys(spacing).length) p.spacing = spacing;
  if (d.align && ALIGN[d.align]) p.alignment = ALIGN[d.align];
  if (d.indentLeftPt) p.indent = { left: ptToTwip(d.indentLeftPt), right: ptToTwip(d.indentLeftPt) };
  return p;
}

function buildStyles(doc: EditorDoc) {
  const s = resolveStyles(doc.styles);
  const h = (k: StyleKey) => ({ run: runStyle(s[k], true), paragraph: { ...paraStyle(s[k]), keepNext: true, keepLines: true } });
  const lang = doc.lang ? { language: { value: langTag(doc.lang) } } : {};
  return {
    default: {
      document: { run: { ...runStyle(s.normal, false), ...lang }, paragraph: paraStyle(s.normal) },
      title: { run: runStyle(s.title, false), paragraph: paraStyle(s.title) },
      heading1: h("h1"), heading2: h("h2"), heading3: h("h3"), heading4: h("h4"), heading5: h("h5"), heading6: h("h6"),
      hyperlink: { run: { color: "0563C1", underline: {} } },
    },
    paragraphStyles: [
      { id: "Subtitle", name: "Subtitle", basedOn: "Normal", next: "Normal", quickFormat: true, run: runStyle(s.subtitle, false), paragraph: paraStyle(s.subtitle) },
      { id: "Quote", name: "Quote", basedOn: "Normal", next: "Normal", quickFormat: true, run: runStyle(s.quote, false), paragraph: paraStyle(s.quote) },
      {
        id: "IntenseQuote", name: "Intense Quote", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: runStyle(s.intenseQuote, false),
        paragraph: {
          ...paraStyle(s.intenseQuote),
          border: {
            top: { style: BorderStyle.SINGLE, size: 4, color: hex6(s.intenseQuote.borderColor ?? "#2F5496"), space: 10 },
            bottom: { style: BorderStyle.SINGLE, size: 4, color: hex6(s.intenseQuote.borderColor ?? "#2F5496"), space: 10 },
          },
        },
      },
      {
        id: "Code", name: "Code", basedOn: "Normal", quickFormat: true, run: runStyle(s.code, false),
        paragraph: { ...paraStyle(s.code), shading: { type: ShadingType.CLEAR, fill: "F4F5F7", color: "auto" }, contextualSpacing: true },
      },
    ],
  };
}

function langTag(l: string): string {
  const m: Record<string, string> = { ca: "ca-ES", es: "es-ES", en: "en-US", fr: "fr-FR", it: "it-IT", de: "de-DE", pt: "pt-PT", oc: "oc-FR" };
  return m[l] ?? l;
}

// ─── Document ────────────────────────────────────────────────────────────────

function headerFooterChildren(html: string | undefined, ctx: Ctx): (Paragraph | Table)[] {
  if (!html) return [];
  // El mateix context (comptadors de llistes i notes compartits: referències de numeració úniques)
  const saved = ctx.pendingPageBreak;
  ctx.pendingPageBreak = false;
  ctx.literalLists = true;
  const blocks = convertBlocks(parseHtml(html).children, ctx, { inCell: true });
  ctx.literalLists = false;
  ctx.pendingPageBreak = saved;
  // Paràgrafs i taules (p.ex. capçaleres amb logotip + text en una taula)
  return blocks.filter((b): b is Paragraph | Table => b instanceof Paragraph || b instanceof Table);
}

export async function buildDocx(input: EditorDoc, opts: { creator?: string } = {}): Promise<Uint8Array> {
  const doc = normalizeEditorDoc(input);
  const page = normalizePage(doc.page);
  const styles = resolveStyles(doc.styles);
  const ctx: Ctx = {
    numbering: [], footnotes: {}, fnId: 0, listSeq: 0,
    contentWidthPx: mmToPx(page.widthMm - page.marginLeftMm - page.marginRightMm),
    baseSizePt: styles.normal.fontSizePt ?? 11,
    pendingPageBreak: false,
  };
  const root = parseHtml(doc.html || "<p></p>");
  const children = convertBlocks(root.children, ctx);
  if (ctx.pendingPageBreak) children.push(new Paragraph({ pageBreakBefore: true, children: [] }));
  if (!children.length) children.push(new Paragraph({ children: [] }));

  const headerKids = headerFooterChildren(doc.headerHtml, ctx);
  const footerKids = headerFooterChildren(doc.footerHtml, ctx);
  const needHeader = headerKids.length > 0 || !!doc.watermark;

  const borderColor = doc.pageBorder ? hex6(normalizeColor(doc.pageBorder) ?? "#000000") : undefined;
  const pb = borderColor ? { style: BorderStyle.SINGLE, size: 12, color: borderColor, space: 24 } : undefined;

  const document = new Document({
    creator: opts.creator ?? doc.author ?? "Clio",
    title: doc.title,
    lastModifiedBy: "Clio",
    styles: buildStyles(doc) as ConstructorParameters<typeof Document>[0]["styles"],
    numbering: { config: ctx.numbering.map((n) => ({ reference: n.reference, levels: fillLevels(n.levels) })) },
    footnotes: ctx.footnotes,
    background: doc.pageColor ? { color: hex6(normalizeColor(doc.pageColor) ?? "#FFFFFF") } : undefined,
    sections: [{
      properties: {
        page: {
          size: {
            width: mmToTwip(page.orientation === "landscape" ? page.heightMm : page.widthMm),
            height: mmToTwip(page.orientation === "landscape" ? page.widthMm : page.heightMm),
            orientation: page.orientation === "landscape" ? PageOrientation.LANDSCAPE : PageOrientation.PORTRAIT,
          },
          margin: {
            top: mmToTwip(page.marginTopMm), bottom: mmToTwip(page.marginBottomMm),
            left: mmToTwip(page.marginLeftMm), right: mmToTwip(page.marginRightMm),
            header: mmToTwip(page.headerMm ?? 12.5), footer: mmToTwip(page.footerMm ?? 12.5),
          },
          ...(pb ? { borders: { pageBorderTop: pb, pageBorderBottom: pb, pageBorderLeft: pb, pageBorderRight: pb } } : {}),
        },
      },
      headers: needHeader ? { default: new Header({ children: headerKids.length ? headerKids : [new Paragraph({ children: [] })] }) } : undefined,
      footers: footerKids.length ? { default: new Footer({ children: footerKids }) } : undefined,
      children,
    }],
  });

  const ab = await Packer.toArrayBuffer(document);
  if (!doc.watermark && !doc.pageColor) return new Uint8Array(ab);
  return postProcess(new Uint8Array(ab), doc);
}

function fillLevels(levels: ILevelsOptions[]): ILevelsOptions[] {
  const out: ILevelsOptions[] = [];
  const base = levels.find(Boolean);
  const ordered = base?.format !== LevelFormat.BULLET;
  for (let i = 0; i < 9; i++) {
    if (levels[i]) { out.push(levels[i]); continue; }
    const indent = { left: 720 * (i + 1), hanging: 360 };
    out.push(ordered
      ? { level: i, format: LIST_FORMATS[DEFAULT_ORDERED[i % 3]], text: `%${i + 1}.`, start: 1, alignment: AlignmentType.LEFT, style: { paragraph: { indent } } }
      : { level: i, format: LevelFormat.BULLET, text: BULLETS[DEFAULT_BULLET[i % 3]], alignment: AlignmentType.LEFT, style: { paragraph: { indent } } });
  }
  return out;
}

/** Afegeix la filigrana (VML a la capçalera) i activa el color de pàgina a settings.xml. */
async function postProcess(bytes: Uint8Array, doc: EditorDoc): Promise<Uint8Array> {
  const JSZip = (await import("jszip")).default;
  const zip = await JSZip.loadAsync(bytes);
  if (doc.watermark) {
    const headers = Object.keys(zip.files).filter((p) => /^word\/header\d*\.xml$/.test(p));
    const wm = escXml(doc.watermark);
    const vml =
      `<w:p><w:pPr><w:pStyle w:val="Header"/></w:pPr><w:r><w:rPr><w:noProof/></w:rPr><w:pict>` +
      `<v:shapetype id="_x0000_t136" coordsize="21600,21600" o:spt="136" adj="10800" path="m@7,l@8,m@5,21600l@6,21600e">` +
      `<v:path textpathok="t" o:connecttype="custom"/><v:textpath on="t" fitshape="t"/></v:shapetype>` +
      `<v:shape id="PowerPlusWaterMarkObject" o:spid="_x0000_s2049" type="#_x0000_t136" ` +
      `style="position:absolute;margin-left:0;margin-top:0;width:468pt;height:117pt;rotation:315;z-index:-251654144;mso-position-horizontal:center;mso-position-horizontal-relative:margin;mso-position-vertical:center;mso-position-vertical-relative:margin" ` +
      `o:allowincell="f" fillcolor="silver" stroked="f"><v:fill opacity=".5"/>` +
      `<v:textpath style="font-family:&quot;Calibri&quot;;font-size:1pt" string="${wm}"/></v:shape></w:pict></w:r></w:p>`;
    for (const h of headers) {
      let xml = await zip.file(h)!.async("string");
      const ns = [
        ['xmlns:v="', 'xmlns:v="urn:schemas-microsoft-com:vml"'],
        ['xmlns:o="', 'xmlns:o="urn:schemas-microsoft-com:office:office"'],
        ['xmlns:w10="', 'xmlns:w10="urn:schemas-microsoft-com:office:word"'],
      ];
      for (const [probe, decl] of ns) if (!xml.includes(probe)) xml = xml.replace(/<w:hdr\b/, `<w:hdr ${decl}`);
      xml = xml.replace(/(<w:hdr\b[^>]*>)/, `$1${vml}`);
      zip.file(h, xml);
    }
  }
  if (doc.pageColor) {
    const f = zip.file("word/settings.xml");
    if (f) {
      let xml = await f.async("string");
      if (!xml.includes("w:displayBackgroundShape")) xml = xml.replace(/(<w:settings\b[^>]*>)/, "$1<w:displayBackgroundShape/>");
      zip.file("word/settings.xml", xml);
    }
  }
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
}
