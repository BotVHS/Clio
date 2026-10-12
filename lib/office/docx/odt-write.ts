/**
 * EditorDoc (HTML de l'editor) → ODT (OpenDocument Text) vàlid. Isomòrfic.
 * Genera content.xml (estils automàtics per a paràgrafs, text, llistes, taules i
 * imatges), styles.xml (estils amb nom, disposició de pàgina, capçalera/peu),
 * meta.xml i META-INF/manifest.xml (amb `mimetype` primer i sense comprimir).
 */

import type { EditorDoc, StyleKey, TextStyleDef } from "./types";
import { normalizePage } from "./types";
import { resolveStyles } from "./styles";
import { normalizeEditorDoc } from "./doc";
import { DocumentTooComplexError, MAX_CELLS, MAX_COLS, MAX_SPAN, clampInt } from "./limits";
import { parseHtml, textContent, elChildren, type HEl, type HNode } from "./html";
import { escXml } from "./xml";
import {
  cssLengthToPt, extOfMime, firstFontFamily, imageSize, mmToPx, normalizeColor, parseDataUri, parseStyle, round,
} from "./units";

const NS = [
  'xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"',
  'xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0"',
  'xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"',
  'xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0"',
  'xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0"',
  'xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0"',
  'xmlns:xlink="http://www.w3.org/1999/xlink"',
  'xmlns:dc="http://purl.org/dc/elements/1.1/"',
  'xmlns:meta="urn:oasis:names:tc:opendocument:xmlns:meta:1.0"',
  'xmlns:number="urn:oasis:names:tc:opendocument:xmlns:datastyle:1.0"',
  'xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0"',
  'xmlns:loext="urn:org:documentfoundation:names:experimental:office:xmlns:loext:1.0"',
].join(" ");

const cm = (pt: number) => `${round(pt / 28.3465, 3)}cm`;
const mmS = (mm: number) => `${round(mm / 10, 3)}cm`;

interface RunFmt {
  bold?: boolean; italic?: boolean; underline?: boolean; strike?: boolean; sub?: boolean; sup?: boolean;
  color?: string; bg?: string; font?: string; size?: number; caps?: boolean; smallCaps?: boolean; code?: boolean;
}

class AutoStyles {
  private map = new Map<string, string>();
  xml: string[] = [];
  private n = { P: 0, T: 0, L: 0, Ta: 0, Ce: 0, fr: 0 };
  constructor(private prefix = "") {}
  add(kind: keyof AutoStyles["n"], key: string, build: (name: string) => string): string {
    const k = `${kind}|${key}`;
    const found = this.map.get(k);
    if (found) return found;
    const name = `${this.prefix}${kind}${++this.n[kind]}`;
    this.map.set(k, name);
    this.xml.push(build(name));
    return name;
  }
  /** Estil sense deduplicar (llistes, taules) */
  unique(kind: keyof AutoStyles["n"], build: (name: string) => string): string {
    const name = `${this.prefix}${kind}${++this.n[kind]}`;
    this.xml.push(build(name));
    return name;
  }
}

interface Ctx {
  auto: AutoStyles;
  files: Map<string, { bytes: Uint8Array; mime: string }>;
  fonts: Set<string>;
  imgSeq: { n: number };
  fnSeq: { n: number };
  tableSeq: { n: number };
  pendingBreak: boolean;
  contentWidthPx: number;
  baseSizePt: number;
}


function textPropsXml(f: RunFmt, ctx: Ctx): string {
  const a: string[] = [];
  if (f.bold) a.push('fo:font-weight="bold" style:font-weight-asian="bold" style:font-weight-complex="bold"');
  if (f.italic) a.push('fo:font-style="italic" style:font-style-asian="italic" style:font-style-complex="italic"');
  if (f.underline) a.push('style:text-underline-style="solid" style:text-underline-width="auto" style:text-underline-color="font-color"');
  if (f.strike) a.push('style:text-line-through-style="solid" style:text-line-through-type="single"');
  if (f.sup) a.push('style:text-position="super 58%"');
  if (f.sub) a.push('style:text-position="sub 58%"');
  if (f.color) a.push(`fo:color="${f.color.toLowerCase()}"`);
  const font = f.code ? "Consolas" : f.font;
  if (font) { ctx.fonts.add(font); a.push(`style:font-name="${escXml(font)}"`); }
  if (f.bg) a.push(`fo:background-color="${f.bg.toLowerCase()}"`);
  else if (f.code) a.push('fo:background-color="#f1f3f5"');
  if (f.size) a.push(`fo:font-size="${round(f.size, 1)}pt" style:font-size-asian="${round(f.size, 1)}pt" style:font-size-complex="${round(f.size, 1)}pt"`);
  if (f.caps) a.push('fo:text-transform="uppercase"');
  if (f.smallCaps) a.push('fo:font-variant="small-caps"');
  return a.join(" ");
}

function fmtFromEl(el: HEl, f: RunFmt, ctx: Ctx): RunFmt {
  const n: RunFmt = { ...f };
  switch (el.tag) {
    case "strong": case "b": n.bold = true; break;
    case "em": case "i": n.italic = true; break;
    case "u": case "ins": n.underline = true; break;
    case "s": case "strike": case "del": n.strike = true; break;
    case "sub": n.sub = true; break;
    case "sup": n.sup = true; break;
    case "code": case "kbd": n.code = true; break;
    case "mark": n.bg = normalizeColor(el.attrs["data-color"] ?? parseStyle(el.attrs.style)["background-color"]) ?? "#FFFF00"; break;
  }
  const st = parseStyle(el.attrs.style);
  const color = normalizeColor(st.color);
  if (color && el.tag !== "mark") n.color = color;
  const ff = firstFontFamily(st["font-family"]);
  if (ff) n.font = ff;
  const fs = cssLengthToPt(st["font-size"], ctx.baseSizePt);
  if (fs && fs > 0) n.size = fs;
  const bg = normalizeColor(st["background-color"]);
  if (bg && el.tag !== "mark") n.bg = bg;
  if (/uppercase/.test(st["text-transform"] ?? "")) n.caps = true;
  if (/small-caps/.test(st["font-variant"] ?? "")) n.smallCaps = true;
  const td = st["text-decoration"] ?? "";
  if (td.includes("underline")) n.underline = true;
  if (td.includes("line-through")) n.strike = true;
  if (/^(bold|[6-9]00)$/.test(st["font-weight"] ?? "")) n.bold = true;
  if (st["font-style"] === "italic") n.italic = true;
  return n;
}

function textXml(s: string, pre = false): string {
  let out = escXml(s);
  if (!pre) out = out.replace(/[\r\n\t]+/g, " ");
  out = out.replace(/\t/g, "<text:tab/>").replace(/\n/g, "<text:line-break/>");
  out = out.replace(/ {2,}/g, (m) => ` <text:s text:c="${m.length - 1}"/>`);
  return out;
}

function imageXml(el: HEl, ctx: Ctx): string {
  const data = parseDataUri(el.attrs.src ?? "");
  if (!data) return "";
  const ext = extOfMime(data.mime);
  if (ext === "bin") return "";
  const path = `Pictures/img${++ctx.imgSeq.n}.${ext}`;
  ctx.files.set(path, { bytes: data.bytes, mime: data.mime });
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
  const float = align === "float-left" || align === "float-right";
  const style = ctx.auto.add("fr", align ?? "inline", (name) => float
    ? `<style:style style:name="${name}" style:family="graphic" style:parent-style-name="Graphics"><style:graphic-properties style:wrap="${align === "float-left" ? "right" : "left"}" style:number-wrapped-paragraphs="no-limit" style:wrap-contour="false" style:vertical-pos="top" style:vertical-rel="paragraph" style:horizontal-pos="${align === "float-left" ? "left" : "right"}" style:horizontal-rel="paragraph" fo:margin-left="0.2cm" fo:margin-right="0.2cm"/></style:style>`
    : `<style:style style:name="${name}" style:family="graphic" style:parent-style-name="Graphics"><style:graphic-properties style:vertical-pos="top" style:vertical-rel="baseline" style:horizontal-pos="center" style:horizontal-rel="paragraph"/></style:style>`);
  const alt = el.attrs.alt ?? "";
  const wPt = w * 0.75, hPt = h * 0.75;
  return `<draw:frame draw:style-name="${style}" draw:name="Imatge${ctx.imgSeq.n}" text:anchor-type="${float ? "char" : "as-char"}" svg:width="${cm(wPt)}" svg:height="${cm(hPt)}" draw:z-index="${ctx.imgSeq.n}">` +
    `<draw:image xlink:href="${path}" xlink:type="simple" xlink:show="embed" xlink:actuate="onLoad"/>` +
    (alt ? `<svg:desc>${escXml(alt)}</svg:desc>` : "") + `</draw:frame>`;
}

function inlineXml(nodes: HNode[], f: RunFmt, ctx: Ctx, pre = false): string {
  let out = "";
  for (const n of nodes) {
    if (n.type === "text") {
      if (!n.text) continue;
      const t = textXml(n.text, pre);
      const props = textPropsXml(f, ctx);
      if (props) {
        const name = ctx.auto.add("T", props, (nm) => `<style:style style:name="${nm}" style:family="text"><style:text-properties ${props}/></style:style>`);
        out += `<text:span text:style-name="${name}">${t}</text:span>`;
      } else out += t;
      continue;
    }
    const el = n;
    const type = el.attrs["data-type"];
    if (el.tag === "br") { out += "<text:line-break/>"; continue; }
    if (el.tag === "img") { out += imageXml(el, ctx); continue; }
    if (type === "tab") { out += "<text:tab/>"; continue; }
    if (type === "page-number") { out += '<text:page-number text:select-page="current">1</text:page-number>'; continue; }
    if (type === "page-count") { out += "<text:page-count>1</text:page-count>"; continue; }
    if (type === "footnote") {
      const id = ++ctx.fnSeq.n;
      out += `<text:note text:id="ftn${id}" text:note-class="footnote"><text:note-citation>${id}</text:note-citation><text:note-body><text:p text:style-name="Footnote">${textXml(el.attrs["data-text"] ?? "")}</text:p></text:note-body></text:note>`;
      continue;
    }
    if (el.tag === "input" || (el.tag === "label" && el.children.some((c) => c.type === "el" && c.tag === "input"))) continue;
    const nf = fmtFromEl(el, f, ctx);
    if (el.tag === "a" && el.attrs.href && /^(https?:|mailto:|tel:|ftp:|#|\/|\.{0,2}\/|[^:]*$)/i.test(el.attrs.href.trim()) && !/^\s*(javascript|vbscript|data|file):/i.test(el.attrs.href)) {
      out += `<text:a xlink:type="simple" xlink:href="${escXml(el.attrs.href)}" text:style-name="Internet_20_link" text:visited-style-name="Visited_20_Internet_20_Link">${inlineXml(el.children, nf, ctx, pre)}</text:a>`;
      continue;
    }
    out += inlineXml(el.children, nf, ctx, pre);
  }
  return out;
}

function paraStyleName(el: HEl | null, parent: string, ctx: Ctx, opts: { inList?: boolean } = {}): string {
  const st = parseStyle(el?.attrs.style);
  const a: string[] = [];
  const align = (st["text-align"] ?? "").toLowerCase();
  if (align) a.push(`fo:text-align="${align === "left" ? "start" : align === "right" ? "end" : align}"`);
  if (!opts.inList) {
    const ml = cssLengthToPt(st["margin-left"], ctx.baseSizePt);
    if (ml) a.push(`fo:margin-left="${cm(ml)}"`);
    const mr = cssLengthToPt(st["margin-right"], ctx.baseSizePt);
    if (mr) a.push(`fo:margin-right="${cm(mr)}"`);
    const ti = cssLengthToPt(st["text-indent"], ctx.baseSizePt);
    if (ti) a.push(`fo:text-indent="${cm(ti)}"`);
  }
  const mt = cssLengthToPt(st["margin-top"], ctx.baseSizePt);
  if (mt !== null) a.push(`fo:margin-top="${cm(mt)}"`);
  const mb = cssLengthToPt(st["margin-bottom"], ctx.baseSizePt);
  if (mb !== null) a.push(`fo:margin-bottom="${cm(mb)}"`);
  const lh = st["line-height"];
  if (lh && /^[\d.]+$/.test(lh)) a.push(`fo:line-height="${Math.round(parseFloat(lh) * 100)}%"`);
  else if (lh) { const pt = cssLengthToPt(lh, ctx.baseSizePt); if (pt) a.push(`style:line-height-at-least="${cm(pt)}"`); }
  const bg = normalizeColor(st["background-color"]);
  if (bg) a.push(`fo:background-color="${bg.toLowerCase()}"`);
  if (ctx.pendingBreak) { a.push('fo:break-before="page"'); ctx.pendingBreak = false; }
  if (!a.length) return parent;
  const props = a.join(" ");
  return ctx.auto.add("P", `${parent}|${props}`, (name) =>
    `<style:style style:name="${name}" style:family="paragraph" style:parent-style-name="${parent}"><style:paragraph-properties ${props}/></style:style>`);
}

function p(el: HEl, parent: string, ctx: Ctx, f: RunFmt = {}, opts: { inList?: boolean } = {}): string {
  const style = paraStyleName(el, parent, ctx, opts);
  return `<text:p text:style-name="${style}">${inlineXml(el.children, f, ctx)}</text:p>`;
}

const BLOCK = new Set(["p", "h1", "h2", "h3", "h4", "h5", "h6", "ul", "ol", "table", "blockquote", "pre", "hr", "div", "section", "article", "figure", "header", "footer", "li", "address"]);

function blocksXml(nodes: HNode[], ctx: Ctx, opt: { quote?: string; inCell?: boolean; bold?: boolean } = {}): string {
  let out = "";
  let inline: HNode[] = [];
  const flush = () => {
    if (inline.some((n) => n.type === "el" || n.text.trim())) out += p({ type: "el", tag: "p", attrs: {}, children: inline }, opt.quote ?? "Standard", ctx, opt.bold ? { bold: true } : {});
    inline = [];
  };
  for (const n of nodes) {
    if (n.type === "text" || !BLOCK.has(n.tag)) { inline.push(n); continue; }
    flush();
    const el = n;
    const type = el.attrs["data-type"];
    const f: RunFmt = opt.bold ? { bold: true } : {};
    switch (el.tag) {
      case "p": {
        const ds = el.attrs["data-style"];
        out += p(el, ds === "Title" ? "Title" : ds === "Subtitle" ? "Subtitle" : opt.quote ?? (opt.inCell ? "Table_20_Contents" : "Standard"), ctx, f);
        break;
      }
      case "h1": case "h2": case "h3": case "h4": case "h5": case "h6": {
        const lvl = el.tag[1];
        const style = paraStyleName(el, `Heading_20_${lvl}`, ctx);
        const bm = el.attrs.id ? `<text:bookmark text:name="${escXml(el.attrs.id)}"/>` : "";
        out += `<text:h text:style-name="${style}" text:outline-level="${lvl}">${bm}${inlineXml(el.children, f, ctx)}</text:h>`;
        break;
      }
      case "blockquote":
        out += blocksXml(el.children, ctx, { ...opt, quote: el.attrs["data-variant"] === "intense" ? "Intense_20_Quote" : "Quotations" });
        break;
      case "pre": {
        const lines = textContent(el).replace(/\n$/, "").split("\n");
        lines.forEach((ln, i) => {
          const style = i === 0 ? paraStyleName(null, "Preformatted_20_Text", ctx) : "Preformatted_20_Text";
          out += `<text:p text:style-name="${style}">${textXml(ln, true)}</text:p>`;
        });
        break;
      }
      case "hr": out += `<text:p text:style-name="${paraStyleName(null, "Horizontal_20_Line", ctx)}"/>`; break;
      case "ul": case "ol":
        out += type === "taskList" ? taskXml(el, ctx, 0) : listXml(el, ctx, 0, null);
        break;
      case "table": out += tableXml(el, ctx); break;
      case "div":
        if (type === "page-break") {
          if (opt.inCell) break;
          if (ctx.pendingBreak) out += `<text:p text:style-name="${paraStyleName(null, "Standard", ctx)}"/>`;
          ctx.pendingBreak = true;
          break;
        }
        out += blocksXml(el.children, ctx, opt);
        break;
      default: out += blocksXml(el.children, ctx, opt);
    }
  }
  flush();
  return out;
}

const NUM_FMT: Record<string, string> = { decimal: "1", "lower-alpha": "a", "lower-latin": "a", "upper-alpha": "A", "upper-latin": "A", "lower-roman": "i", "upper-roman": "I", "decimal-leading-zero": "1" };
const BULLET: Record<string, string> = { disc: "•", circle: "◦", square: "▪" };

interface ListDef { levels: string[] }

type Anc = { ul: number; ol: number };
const ancIdx = (el: HEl, anc: Anc) => Math.min(2, el.tag === "ol" ? anc.ol : anc.ul);
const nextAnc = (el: HEl, anc: Anc): Anc => ({ ul: anc.ul + (el.tag === "ul" ? 1 : 0), ol: anc.ol + (el.tag === "ol" ? 1 : 0) });

function levelXml(lvl: number, el: HEl, anc: Anc = { ul: lvl, ol: lvl }): string {
  const css = (parseStyle(el.attrs.style)["list-style-type"] ?? "").toLowerCase();
  const props = `<style:list-level-properties text:list-level-position-and-space-mode="label-alignment"><style:list-level-label-alignment text:label-followed-by="listtab" text:list-tab-stop-position="${round(0.635 * (lvl + 2), 3)}cm" fo:text-indent="-0.635cm" fo:margin-left="${round(0.635 * (lvl + 2), 3)}cm"/></style:list-level-properties>`;
  if (el.tag === "ol") {
    const fmt = NUM_FMT[css] ?? ["1", "a", "i"][ancIdx(el, anc)];
    const start = parseInt(el.attrs.start ?? "1", 10) || 1;
    return `<text:list-level-style-number text:level="${lvl + 1}" style:num-suffix="." style:num-format="${fmt}"${start !== 1 ? ` text:start-value="${start}"` : ""}>${props}</text:list-level-style-number>`;
  }
  const ch = BULLET[css] ?? ["•", "◦", "▪"][ancIdx(el, anc)];
  return `<text:list-level-style-bullet text:level="${lvl + 1}" text:bullet-char="${ch}">${props}</text:list-level-style-bullet>`;
}

function listXml(el: HEl, ctx: Ctx, level: number, def: ListDef | null, anc: Anc = { ul: 0, ol: 0 }): string {
  let styleAttr = "";
  if (!def) {
    def = { levels: [] };
    const d = def;
    const name = ctx.auto.unique("L", (nm) => `\u0000LIST:${nm}`);
    styleAttr = ` text:style-name="${name}"`;
    // Es completa en acabar (quan es coneixen tots els nivells)
    queueMicrotaskList(ctx, name, d);
  }
  const lvl = Math.min(9, level);
  if (!def.levels[lvl]) def.levels[lvl] = levelXml(lvl, el, anc);
  let items = "";
  for (const li of elChildren(el)) {
    if (li.tag !== "li") continue;
    let inner = "";
    let hasPara = false;
    let inlineBuf: HNode[] = [];
    const flushInline = () => {
      if (inlineBuf.some((n) => n.type === "el" || n.text.trim())) { inner += p({ type: "el", tag: "p", attrs: {}, children: inlineBuf }, "Standard", ctx, {}, { inList: true }); hasPara = true; }
      inlineBuf = [];
    };
    for (const c of li.children) {
      if (c.type === "el" && (c.tag === "ul" || c.tag === "ol")) {
        flushInline();
        if (!hasPara) { inner += `<text:p text:style-name="Standard"/>`; hasPara = true; }
        inner += c.attrs["data-type"] === "taskList" ? taskXml(c, ctx, level + 1) : listXml(c, ctx, level + 1, def, nextAnc(el, anc));
      } else if (c.type === "el" && (c.tag === "p" || /^h[1-6]$/.test(c.tag))) {
        flushInline();
        inner += p(c, "Standard", ctx, {}, { inList: true });
        hasPara = true;
      } else if (c.type === "el" && BLOCK.has(c.tag)) {
        flushInline();
        inner += blocksXml([c], ctx);
      } else inlineBuf.push(c);
    }
    flushInline();
    if (!inner) inner = `<text:p text:style-name="Standard"/>`;
    items += `<text:list-item>${inner}</text:list-item>`;
  }
  return `<text:list${styleAttr}>${items}</text:list>`;
}

/** Les llistes es defineixen quan ja se'n coneixen tots els nivells. */
const pendingLists = new WeakMap<Ctx, { name: string; def: ListDef }[]>();
function queueMicrotaskList(ctx: Ctx, name: string, def: ListDef) {
  const arr = pendingLists.get(ctx) ?? [];
  arr.push({ name, def });
  pendingLists.set(ctx, arr);
}
function finalizeLists(ctx: Ctx) {
  const arr = pendingLists.get(ctx) ?? [];
  for (const { name, def } of arr) {
    const idx = ctx.auto.xml.indexOf(`\u0000LIST:${name}`);
    const levels: string[] = [];
    for (let i = 0; i < 10; i++) {
      levels.push(def.levels[i] ?? levelXml(i, { type: "el", tag: def.levels[0]?.includes("number") ? "ol" : "ul", attrs: {}, children: [] }));
    }
    const xml = `<text:list-style style:name="${name}">${levels.join("")}</text:list-style>`;
    if (idx >= 0) ctx.auto.xml[idx] = xml;
  }
  pendingLists.delete(ctx);
}

function taskXml(el: HEl, ctx: Ctx, level: number): string {
  let out = "";
  for (const li of elChildren(el)) {
    if (li.tag !== "li") continue;
    const checked = li.attrs["data-checked"] === "true";
    const content = elChildren(li).find((c) => c.tag === "div") ?? li;
    const first = elChildren(content).find((c) => c.tag === "p");
    const indent = level ? `fo:margin-left="${round(0.635 * level, 3)}cm"` : "";
    const style = indent ? ctx.auto.add("P", `task|${indent}`, (n) => `<style:style style:name="${n}" style:family="paragraph" style:parent-style-name="Standard"><style:paragraph-properties ${indent}/></style:style>`) : paraStyleName(null, "Standard", ctx);
    out += `<text:p text:style-name="${style}">${checked ? "☒" : "☐"} ${first ? inlineXml(first.children, {}, ctx) : ""}</text:p>`;
    for (const n of elChildren(content)) if (n.tag === "ul" || n.tag === "ol") out += n.attrs["data-type"] === "taskList" ? taskXml(n, ctx, level + 1) : listXml(n, ctx, level + 1, null);
  }
  return out;
}

function tableXml(el: HEl, ctx: Ctx): string {
  const rows: HEl[] = [];
  const collect = (e: HEl) => { for (const c of elChildren(e)) { if (c.tag === "tr") rows.push(c); else if (["thead", "tbody", "tfoot"].includes(c.tag)) collect(c); } };
  collect(el);
  // Graella: posició de cada cel·la
  const occ: (null | "covered" | HEl)[][] = [];
  if (rows.length > MAX_CELLS) throw new DocumentTooComplexError("La taula és massa gran");
  let nCols = 0;
  rows.forEach((tr, ri) => {
    let col = 0;
    for (const c of elChildren(tr)) {
      if (c.tag !== "td" && c.tag !== "th") continue;
      while (occ[ri]?.[col]) col++;
      const cs = clampInt(c.attrs.colspan, 1, MAX_SPAN, 1);
      const rs = Math.min(rows.length - ri, clampInt(c.attrs.rowspan, 1, MAX_SPAN, 1));
      for (let r = ri; r < ri + rs; r++) for (let k = col; k < col + cs; k++) (occ[r] ??= [])[k] = r === ri && k === col ? c : "covered";
      col += cs;
      nCols = Math.max(nCols, col);
    }
  });
  if (nCols > MAX_COLS || rows.length * Math.max(1, nCols) > MAX_CELLS) throw new DocumentTooComplexError("La taula és massa gran");
  // Amplades
  const widths: number[] = Array(nCols).fill(0);
  const cg = elChildren(el).find((c) => c.tag === "colgroup");
  if (cg) elChildren(cg).forEach((c, i) => { const w = cssLengthToPt(parseStyle(c.attrs.style).width); if (w && i < nCols) widths[i] = w / 0.75; });
  occ.forEach((row) => row.forEach((c, k) => {
    if (c && c !== "covered" && !widths[k]) {
      const cw = (c.attrs.colwidth ?? "").split(",").map(parseFloat);
      cw.forEach((w, j) => { if (Number.isFinite(w) && w > 0 && !widths[k + j]) widths[k + j] = w; });
    }
  }));
  const known = widths.filter((w) => w > 0);
  const fill = nCols - known.length > 0 ? Math.max(40, (ctx.contentWidthPx - known.reduce((a, b) => a + b, 0)) / (nCols - known.length)) : 0;
  let ws = widths.map((w) => w || fill);
  const total = ws.reduce((a, b) => a + b, 0);
  if (total > ctx.contentWidthPx * 1.05) ws = ws.map((w) => (w * ctx.contentWidthPx) / total);

  const tn = ++ctx.tableSeq.n;
  const brk = ctx.pendingBreak ? ' fo:break-before="page"' : "";
  ctx.pendingBreak = false;
  const totalPt = ws.reduce((a, b) => a + b, 0) * 0.75;
  const tStyle = ctx.auto.unique("Ta", (name) => `<style:style style:name="${name}" style:family="table"><style:table-properties style:width="${cm(totalPt)}" table:align="left"${brk}/></style:style>`);
  const colStyles = ws.map((w) => ctx.auto.add("Ta", `col|${round(w, 1)}`, (name) => `<style:style style:name="${name}" style:family="table-column"><style:table-column-properties style:column-width="${cm(w * 0.75)}"/></style:style>`));
  const borders = el.attrs["data-borders"];
  const bd = borders === "none" ? "none" : "0.5pt solid #8c8c8c";
  const side = borders === "horizontal" ? "none" : bd;
  const cellStyle = (bg: string | null, va: string | undefined) => {
    const a = [`fo:padding="0.097cm"`, `fo:border-top="${bd}"`, `fo:border-bottom="${bd}"`, `fo:border-left="${side}"`, `fo:border-right="${side}"`];
    if (bg) a.push(`fo:background-color="${bg.toLowerCase()}"`);
    if (va === "middle" || va === "center") a.push('style:vertical-align="middle"');
    else if (va === "bottom") a.push('style:vertical-align="bottom"');
    const props = a.join(" ");
    return ctx.auto.add("Ce", props, (name) => `<style:style style:name="${name}" style:family="table-cell"><style:table-cell-properties ${props}/></style:style>`);
  };
  let header = "";
  let body = "";
  rows.forEach((tr, ri) => {
    let cells = "";
    for (let k = 0; k < nCols; k++) {
      const c = occ[ri]?.[k];
      if (!c || c === "covered") { cells += "<table:covered-table-cell/>"; continue; }
      const cs = clampInt(c.attrs.colspan, 1, MAX_SPAN, 1);
      const rs = clampInt(c.attrs.rowspan, 1, MAX_SPAN, 1);
      const st = parseStyle(c.attrs.style);
      const bg = normalizeColor(c.attrs["data-background"] ?? st["background-color"]);
      const name = cellStyle(bg, c.attrs["data-valign"] ?? st["vertical-align"]);
      const inner = blocksXml(c.children, ctx, { inCell: true, bold: c.tag === "th" }) || `<text:p text:style-name="Table_20_Contents"/>`;
      cells += `<table:table-cell table:style-name="${name}" office:value-type="string"${cs > 1 ? ` table:number-columns-spanned="${cs}"` : ""}${rs > 1 ? ` table:number-rows-spanned="${rs}"` : ""}>${inner}</table:table-cell>`;
    }
    const row = `<table:table-row>${cells}</table:table-row>`;
    const isHeader = ri === 0 && elChildren(tr).length > 0 && elChildren(tr).every((c) => c.tag === "th");
    if (isHeader) header += row; else body += row;
  });
  return `<table:table table:name="Taula${tn}" table:style-name="${tStyle}">` +
    colStyles.map((s) => `<table:table-column table:style-name="${s}"/>`).join("") +
    (header ? `<table:table-header-rows>${header}</table:table-header-rows>` : "") + body + `</table:table>`;
}

// ─── styles.xml ──────────────────────────────────────────────────────────────

function styleTextProps(d: TextStyleDef, heading: boolean, fonts: Set<string>): string {
  const a: string[] = [];
  if (d.fontFamily) { fonts.add(d.fontFamily); a.push(`style:font-name="${escXml(d.fontFamily)}"`); }
  if (d.fontSizePt) a.push(`fo:font-size="${d.fontSizePt}pt" style:font-size-asian="${d.fontSizePt}pt" style:font-size-complex="${d.fontSizePt}pt"`);
  if (d.color) a.push(`fo:color="${d.color.toLowerCase()}"`);
  const bold = heading ? d.bold ?? true : d.bold;
  if (bold !== undefined) a.push(`fo:font-weight="${bold ? "bold" : "normal"}" style:font-weight-asian="${bold ? "bold" : "normal"}"`);
  if (d.italic !== undefined) a.push(`fo:font-style="${d.italic ? "italic" : "normal"}"`);
  if (d.allCaps) a.push('fo:text-transform="uppercase"');
  return a.length ? `<style:text-properties ${a.join(" ")}/>` : "";
}

function styleParaProps(d: TextStyleDef, extra = ""): string {
  const a: string[] = [];
  if (d.spaceBeforePt !== undefined) a.push(`fo:margin-top="${cm(d.spaceBeforePt)}"`);
  if (d.spaceAfterPt !== undefined) a.push(`fo:margin-bottom="${cm(d.spaceAfterPt)}"`);
  if (d.lineHeight !== undefined) a.push(`fo:line-height="${Math.round(d.lineHeight * 100)}%"`);
  if (d.align) a.push(`fo:text-align="${d.align === "left" ? "start" : d.align === "right" ? "end" : d.align}"`);
  if (d.indentLeftPt) a.push(`fo:margin-left="${cm(d.indentLeftPt)}" fo:margin-right="${cm(d.indentLeftPt)}"`);
  if (extra) a.push(extra);
  return a.length ? `<style:paragraph-properties ${a.join(" ")}/>` : "";
}

function langAttrs(lang?: string): string {
  if (!lang) return "";
  const m: Record<string, [string, string]> = { ca: ["ca", "ES"], es: ["es", "ES"], en: ["en", "US"], fr: ["fr", "FR"], it: ["it", "IT"], de: ["de", "DE"], pt: ["pt", "PT"] };
  const [l, c] = m[lang] ?? [lang, ""];
  return ` fo:language="${l}"${c ? ` fo:country="${c}"` : ""}`;
}

function namedStyles(doc: EditorDoc, fonts: Set<string>): string {
  const s = resolveStyles(doc.styles);
  const st = (name: string, display: string, parent: string | null, d: TextStyleDef, heading = false, extraAttrs = "", extraPara = "", cls = "text") =>
    `<style:style style:name="${name}" style:display-name="${display}" style:family="paragraph"${parent ? ` style:parent-style-name="${parent}"` : ""} style:class="${cls}"${extraAttrs}>${styleParaProps(d, extraPara)}${styleTextProps(d, heading, fonts)}</style:style>`;
  const headings = [1, 2, 3, 4, 5, 6].map((i) =>
    st(`Heading_20_${i}`, `Heading ${i}`, "Heading", s[`h${i}` as StyleKey], true, ` style:next-style-name="Standard" style:default-outline-level="${i}"`, 'fo:keep-with-next="always"')).join("");
  fonts.add(s.normal.fontFamily ?? "Calibri");
  return `<office:styles>` +
    `<style:default-style style:family="graphic"><style:graphic-properties draw:fill="none" draw:stroke="none"/></style:default-style>` +
    `<style:default-style style:family="paragraph"><style:paragraph-properties fo:hyphenation-ladder-count="no-limit" style:writing-mode="page" style:tab-stop-distance="1.25cm"/>` +
    `<style:text-properties style:font-name="${escXml(s.normal.fontFamily ?? "Calibri")}" fo:font-size="${s.normal.fontSizePt ?? 11}pt"${langAttrs(doc.lang)} style:font-size-asian="${s.normal.fontSizePt ?? 11}pt"/></style:default-style>` +
    `<style:default-style style:family="table"><style:table-properties table:border-model="collapsing"/></style:default-style>` +
    `<style:style style:name="Standard" style:family="paragraph" style:class="text">${styleParaProps(s.normal)}${styleTextProps(s.normal, false, fonts)}</style:style>` +
    `<style:style style:name="Heading" style:family="paragraph" style:parent-style-name="Standard" style:next-style-name="Standard" style:class="text"><style:paragraph-properties fo:keep-with-next="always"/></style:style>` +
    headings +
    st("Title", "Title", "Standard", s.title, false, ' style:next-style-name="Subtitle"', "", "chapter") +
    st("Subtitle", "Subtitle", "Standard", s.subtitle, false, ' style:next-style-name="Standard"', "", "chapter") +
    st("Quotations", "Quotations", "Standard", s.quote) +
    st("Intense_20_Quote", "Intense Quote", "Standard", s.intenseQuote, false, "", `fo:border-top="0.5pt solid ${(s.intenseQuote.borderColor ?? "#2F5496").toLowerCase()}" fo:border-bottom="0.5pt solid ${(s.intenseQuote.borderColor ?? "#2F5496").toLowerCase()}" fo:padding="0.2cm"`) +
    st("Preformatted_20_Text", "Preformatted Text", "Standard", { ...s.code, fontFamily: s.code.fontFamily ?? "Consolas" }, false, "", 'fo:background-color="#f4f5f7"', "html") +
    `<style:style style:name="Horizontal_20_Line" style:display-name="Horizontal Line" style:family="paragraph" style:parent-style-name="Standard" style:class="html"><style:paragraph-properties fo:margin-top="0cm" fo:margin-bottom="0.25cm" fo:border-bottom="0.75pt solid #a6a6a6" fo:padding="0cm"/><style:text-properties fo:font-size="6pt"/></style:style>` +
    `<style:style style:name="Table_20_Contents" style:display-name="Table Contents" style:family="paragraph" style:parent-style-name="Standard" style:class="extra"><style:paragraph-properties fo:margin-top="0cm" fo:margin-bottom="0cm"/></style:style>` +
    `<style:style style:name="Header" style:family="paragraph" style:parent-style-name="Standard" style:class="extra"><style:paragraph-properties fo:margin-top="0cm" fo:margin-bottom="0cm"/></style:style>` +
    `<style:style style:name="Footer" style:family="paragraph" style:parent-style-name="Standard" style:class="extra"><style:paragraph-properties fo:margin-top="0cm" fo:margin-bottom="0cm"/></style:style>` +
    `<style:style style:name="Footnote" style:family="paragraph" style:parent-style-name="Standard" style:class="extra"><style:paragraph-properties fo:margin-left="0.6cm" fo:text-indent="-0.6cm" fo:margin-top="0cm" fo:margin-bottom="0cm"/><style:text-properties fo:font-size="10pt"/></style:style>` +
    `<style:style style:name="Internet_20_link" style:display-name="Internet link" style:family="text"><style:text-properties fo:color="#0563c1" style:text-underline-style="solid" style:text-underline-width="auto" style:text-underline-color="font-color"/></style:style>` +
    `<style:style style:name="Visited_20_Internet_20_Link" style:display-name="Visited Internet Link" style:family="text"><style:text-properties fo:color="#954f72" style:text-underline-style="solid" style:text-underline-width="auto" style:text-underline-color="font-color"/></style:style>` +
    `<style:style style:name="Graphics" style:family="graphic"><style:graphic-properties text:anchor-type="paragraph" svg:x="0cm" svg:y="0cm" style:wrap="dynamic" style:number-wrapped-paragraphs="no-limit" style:wrap-contour="false" style:vertical-pos="top" style:vertical-rel="paragraph" style:horizontal-pos="center" style:horizontal-rel="paragraph"/></style:style>` +
    `<text:notes-configuration text:note-class="footnote" style:num-format="1" text:start-value="0" text:footnotes-position="page" text:start-numbering-at="document"/>` +
    `</office:styles>`;
}

function fontDecls(fonts: Set<string>): string {
  return `<office:font-face-decls>${[...fonts].map((f) => {
    const fam = /\s/.test(f) ? `'${f}'` : f;
    const generic = /mono|courier|consolas/i.test(f) ? "modern" : /times|georgia|garamond|cambria|serif|palatino|book/i.test(f) ? "roman" : "swiss";
    return `<style:font-face style:name="${escXml(f)}" svg:font-family="${escXml(fam)}" style:font-family-generic="${generic}"${generic === "modern" ? ' style:font-pitch="fixed"' : ' style:font-pitch="variable"'}/>`;
  }).join("")}</office:font-face-decls>`;
}

// ─── Document ────────────────────────────────────────────────────────────────

export async function buildOdt(input: EditorDoc): Promise<Uint8Array> {
  const doc = normalizeEditorDoc(input);
  const page = normalizePage(doc.page);
  const styles = resolveStyles(doc.styles);
  const files = new Map<string, { bytes: Uint8Array; mime: string }>();
  const fonts = new Set<string>();
  const shared = { imgSeq: { n: 0 }, fnSeq: { n: 0 }, tableSeq: { n: 0 } };
  const contentWidthPx = mmToPx(page.widthMm - page.marginLeftMm - page.marginRightMm);
  const baseSizePt = styles.normal.fontSizePt ?? 11;
  const ctx: Ctx = { auto: new AutoStyles(), files, fonts, ...shared, pendingBreak: false, contentWidthPx, baseSizePt };
  let body = blocksXml(parseHtml(doc.html || "<p></p>").children, ctx);
  if (ctx.pendingBreak) body += `<text:p text:style-name="${paraStyleName(null, "Standard", ctx)}"/>`;
  if (!body) body = '<text:p text:style-name="Standard"/>';
  finalizeLists(ctx);

  const hctx: Ctx = { auto: new AutoStyles("M"), files, fonts, ...shared, pendingBreak: false, contentWidthPx, baseSizePt };
  const hf = (html: string | undefined, parent: string) => {
    if (!html) return "";
    hctx.pendingBreak = false;
    let x = blocksXml(parseHtml(html).children, hctx, { inCell: true });
    x = x.replace(/text:style-name="Table_20_Contents"/g, `text:style-name="${parent}"`);
    return x;
  };
  let headerXml = hf(doc.headerHtml, "Header");
  const footerXml = hf(doc.footerHtml, "Footer");
  finalizeLists(hctx);
  if (doc.watermark) {
    // Text gran, gris i girat 45° dins una forma sense farciment (es repeteix a cada pàgina via la capçalera)
    const wmStyle = `<style:style style:name="Mgr1" style:family="graphic"><style:graphic-properties draw:stroke="none" draw:fill="none" draw:textarea-horizontal-align="center" draw:textarea-vertical-align="middle" draw:auto-grow-height="false" draw:auto-grow-width="false" fo:padding-top="0cm" fo:padding-bottom="0cm" fo:padding-left="0cm" fo:padding-right="0cm" style:run-through="background" style:wrap="run-through" style:number-wrapped-paragraphs="no-limit" style:vertical-pos="middle" style:vertical-rel="page" style:horizontal-pos="center" style:horizontal-rel="page" draw:wrap-influence-on-position="once-concurrent" style:flow-with-text="false"/></style:style>`;
    const len = Math.max(4, doc.watermark.length);
    const wCm = round(Math.min(20, (page.widthMm / 10) * 0.85), 2);
    const sizePt = Math.round(Math.min(110, (wCm * 28.35 * 1.6) / len));
    const hCm = round((sizePt * 1.6) / 28.35, 2);
    hctx.auto.xml.push(wmStyle, `<style:style style:name="MPwm" style:family="paragraph"><style:paragraph-properties fo:text-align="center"/><style:text-properties fo:font-size="${sizePt}pt" fo:font-weight="bold" fo:color="#d0d0d0" style:font-name="Calibri"/></style:style>`);
    fonts.add("Calibri");
    headerXml = `<text:p text:style-name="Header"><draw:custom-shape text:anchor-type="char" draw:z-index="0" draw:name="PowerPlusWaterMarkObject" draw:style-name="Mgr1" draw:text-style-name="MPwm" svg:width="${wCm}cm" svg:height="${hCm}cm" draw:transform="rotate (0.785398163397448) translate (${round((page.widthMm / 10 - wCm * 0.7071 - hCm * 0.7071) / 2, 2)}cm ${round(page.heightMm / 20 + wCm * 0.3535, 2)}cm)"><text:p text:style-name="MPwm">${escXml(doc.watermark)}</text:p><draw:enhanced-geometry svg:viewBox="0 0 21600 21600" draw:type="rectangle" draw:enhanced-path="M 0 0 L 21600 0 21600 21600 0 21600 0 0 Z N"/></draw:custom-shape></text:p>` + headerXml;
  }

  const hasHeader = !!headerXml, hasFooter = !!footerXml;
  const headerMm = page.headerMm ?? 12.5, footerMm = page.footerMm ?? 12.5;
  const bg = doc.pageColor ? normalizeColor(doc.pageColor) : null;
  const border = doc.pageBorder ? normalizeColor(doc.pageBorder) : null;
  const pageLayout =
    `<style:page-layout style:name="pm1"><style:page-layout-properties fo:page-width="${mmS(page.widthMm)}" fo:page-height="${mmS(page.heightMm)}" style:num-format="1" style:print-orientation="${page.orientation}" ` +
    `fo:margin-top="${mmS(hasHeader ? headerMm : page.marginTopMm)}" fo:margin-bottom="${mmS(hasFooter ? footerMm : page.marginBottomMm)}" fo:margin-left="${mmS(page.marginLeftMm)}" fo:margin-right="${mmS(page.marginRightMm)}" style:writing-mode="lr-tb"` +
    `${bg ? ` fo:background-color="${bg.toLowerCase()}"` : ""}${border ? ` fo:border="1.5pt solid ${border.toLowerCase()}" fo:padding="0.4cm"` : ""}>` +
    `${bg ? `<style:background-image/>` : ""}</style:page-layout-properties>` +
    `<style:header-style>${hasHeader ? `<style:header-footer-properties fo:min-height="0cm" fo:margin-bottom="${mmS(Math.max(0, page.marginTopMm - headerMm))}" fo:margin-left="0cm" fo:margin-right="0cm" style:dynamic-spacing="false"/>` : ""}</style:header-style>` +
    `<style:footer-style>${hasFooter ? `<style:header-footer-properties fo:min-height="0cm" fo:margin-top="${mmS(Math.max(0, page.marginBottomMm - footerMm))}" fo:margin-left="0cm" fo:margin-right="0cm" style:dynamic-spacing="false"/>` : ""}</style:footer-style>` +
    `</style:page-layout>`;

  const named = namedStyles(doc, fonts);
  const stylesXml =
    `<?xml version="1.0" encoding="UTF-8"?>\n<office:document-styles ${NS} office:version="1.3">` +
    fontDecls(fonts) + named +
    `<office:automatic-styles>${pageLayout}${hctx.auto.xml.join("")}</office:automatic-styles>` +
    `<office:master-styles><style:master-page style:name="Standard" style:page-layout-name="pm1">` +
    (hasHeader ? `<style:header>${headerXml}</style:header>` : "") +
    (hasFooter ? `<style:footer>${footerXml}</style:footer>` : "") +
    `</style:master-page></office:master-styles></office:document-styles>`;

  const contentXml =
    `<?xml version="1.0" encoding="UTF-8"?>\n<office:document-content ${NS} office:version="1.3">` +
    fontDecls(fonts) +
    `<office:automatic-styles>${ctx.auto.xml.join("")}</office:automatic-styles>` +
    `<office:body><office:text>${body}</office:text></office:body></office:document-content>`;

  const now = new Date().toISOString().replace(/\.\d+Z$/, "");
  const metaXml =
    `<?xml version="1.0" encoding="UTF-8"?>\n<office:document-meta ${NS} office:version="1.3"><office:meta>` +
    `<meta:generator>Clio</meta:generator>` +
    (doc.title ? `<dc:title>${escXml(doc.title)}</dc:title>` : "") +
    (doc.author ? `<meta:initial-creator>${escXml(doc.author)}</meta:initial-creator><dc:creator>${escXml(doc.author)}</dc:creator>` : "") +
    `<dc:date>${now}</dc:date>${doc.lang ? `<dc:language>${escXml(doc.lang)}</dc:language>` : ""}</office:meta></office:document-meta>`;

  const manifest =
    `<?xml version="1.0" encoding="UTF-8"?>\n<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.3">` +
    `<manifest:file-entry manifest:full-path="/" manifest:version="1.3" manifest:media-type="application/vnd.oasis.opendocument.text"/>` +
    `<manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/>` +
    `<manifest:file-entry manifest:full-path="styles.xml" manifest:media-type="text/xml"/>` +
    `<manifest:file-entry manifest:full-path="meta.xml" manifest:media-type="text/xml"/>` +
    [...files.entries()].map(([path, f]) => `<manifest:file-entry manifest:full-path="${path}" manifest:media-type="${f.mime}"/>`).join("") +
    `</manifest:manifest>`;

  const JSZip = (await import("jszip")).default;
  const zip = new JSZip();
  zip.file("mimetype", "application/vnd.oasis.opendocument.text", { compression: "STORE" });
  zip.file("META-INF/manifest.xml", manifest);
  zip.file("content.xml", contentXml);
  zip.file("styles.xml", stylesXml);
  zip.file("meta.xml", metaXml);
  for (const [path, f] of files) zip.file(path, f.bytes, { compression: "STORE" });
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE", mimeType: "application/vnd.oasis.opendocument.text" });
}
