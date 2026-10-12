/**
 * Lector ODT (OpenDocument Text) → EditorDoc. Analitza content.xml, styles.xml i
 * meta.xml amb herència d'estils, llistes niades, taules amb combinacions, imatges,
 * enllaços, notes al peu, capçalera/peu i configuració de pàgina. Pur (rep un JSZip validat).
 */

import type JSZipType from "jszip";
import type { DocStyles, EditorDoc, PageSetup, StyleKey, TextStyleDef } from "./types";
import { normalizePage } from "./types";
import { parseXml, kid, kids, find, findAll, textOf, type XEl, type XNode } from "./xml";
import { escapeAttr, escapeHtml, sanitizeHtml } from "./html";
import { segsToHtml, segsText, stripTaskBox, type Fmt, type Seg } from "./docx-read";
import { Budget, DocumentTooComplexError, MAX_COLS, MAX_IMAGE_PX, MAX_REPEAT, MAX_SPAN, MAX_TABLE_DEPTH, clampInt } from "./limits";
import { MIME_BY_EXT, bytesToBase64, cssLengthToPt, mmToPx, normalizeColor, round } from "./units";

interface TProps {
  b?: boolean; i?: boolean; u?: boolean; strike?: boolean; color?: string; hl?: string | null;
  size?: number; sizePct?: number; font?: string; va?: "sub" | "sup" | null; caps?: boolean; smallCaps?: boolean; lang?: string;
}
interface PProps {
  align?: string; indL?: number; indR?: number; first?: number; before?: number; after?: number;
  lineMult?: number; linePt?: number; bg?: string; breakBefore?: boolean; breakAfter?: boolean; borderBottom?: boolean;
}
interface OStyle {
  name: string; family: string; parent?: string; display?: string; listStyle?: string; masterPage?: string;
  text: TProps; para: PProps;
  cell?: { bg?: string; valign?: string; borders?: boolean };
  colWidth?: number;
  graphic?: { wrap?: string; hpos?: string };
}
interface ListLevel { type: "number" | "bullet"; fmt: string; char: string; start: number }

type Kind = StyleKey | "hr";

const NUM_CSS: Record<string, string> = { "1": "decimal", a: "lower-alpha", A: "upper-alpha", i: "lower-roman", I: "upper-roman" };

function decodeName(n: string): string {
  return n.replace(/_([0-9a-f]{2})_/gi, (_m, h: string) => String.fromCharCode(parseInt(h, 16)));
}

function kindFromName(raw: string): Kind | null {
  const n = decodeName(raw).toLowerCase().trim();
  const m = /^heading\s*([1-9])$/.exec(n) ?? /^(?:t[ií]tol|t[ií]tulo|encabezado)\s*([1-9])$/.exec(n);
  if (m) return `h${Math.min(6, parseInt(m[1], 10))}` as Kind;
  if (n === "title" || n === "títol") return "title";
  if (n === "subtitle" || n === "subtítol") return "subtitle";
  if (n === "quotations" || n === "quote" || n === "cita") return "quote";
  if (n === "intense quote") return "intenseQuote";
  if (n === "preformatted text" || n === "source text" || n === "code") return "code";
  if (n === "horizontal line") return "hr";
  return null;
}

const ptLen = (v: string | undefined, base = 12) => (v ? cssLengthToPt(v, base) : null);

export class OdtReader {
  private styles = new Map<string, OStyle>();
  private defaults = new Map<string, OStyle>();
  private lists = new Map<string, ListLevel[]>();
  private fonts = new Map<string, string>();
  private media = new Map<string, string>();
  private normalName = "Standard";
  warnings = new Set<string>();
  private watermark?: string;
  private contentWidthPx = 600;
  private resolvedCache = new Map<string, { t: TProps; p: PProps }>();
  private tableDepth = 0;
  private budget = new Budget();

  constructor(private zip: JSZipType) {}

  private async read(path: string): Promise<string | null> {
    const f = this.zip.file(path);
    return f ? f.async("string") : null;
  }

  private parseText(tp: XEl | undefined): TProps {
    if (!tp) return {};
    const a = tp.attrs;
    const t: TProps = {};
    if (a["fo:font-weight"]) t.b = a["fo:font-weight"] === "bold" || parseInt(a["fo:font-weight"], 10) >= 600;
    if (a["fo:font-style"]) t.i = a["fo:font-style"] === "italic" || a["fo:font-style"] === "oblique";
    if (a["style:text-underline-style"]) t.u = a["style:text-underline-style"] !== "none";
    if (a["style:text-line-through-style"]) t.strike = a["style:text-line-through-style"] !== "none";
    const c = normalizeColor(a["fo:color"]);
    if (c) t.color = c;
    if (a["fo:background-color"]) t.hl = normalizeColor(a["fo:background-color"]);
    const fs = a["fo:font-size"];
    if (fs) { if (fs.endsWith("%")) t.sizePct = parseFloat(fs); else { const v = ptLen(fs); if (v) t.size = round(v, 1); } }
    const fn = a["style:font-name"];
    const ff = a["fo:font-family"];
    if (fn) t.font = this.fonts.get(fn) ?? decodeName(fn);
    else if (ff) t.font = ff.replace(/^['"]|['"]$/g, "");
    const pos = a["style:text-position"];
    if (pos) t.va = /^super|^\d/.test(pos) && !/^0%?(\s|$)/.test(pos) ? "sup" : /^sub|^-/.test(pos) ? "sub" : null;
    if (a["fo:text-transform"]) t.caps = a["fo:text-transform"] === "uppercase";
    if (a["fo:font-variant"]) t.smallCaps = a["fo:font-variant"] === "small-caps";
    if (a["fo:language"] && a["fo:language"] !== "zxx") t.lang = a["fo:language"];
    return t;
  }

  private parsePara(pp: XEl | undefined): PProps {
    if (!pp) return {};
    const a = pp.attrs;
    const p: PProps = {};
    const ta = a["fo:text-align"];
    if (ta) p.align = ta === "center" ? "center" : ta === "end" || ta === "right" ? "right" : ta === "justify" ? "justify" : "left";
    const ml = ptLen(a["fo:margin-left"] ?? a["fo:margin"]);
    if (ml !== null) p.indL = ml;
    const mr = ptLen(a["fo:margin-right"] ?? a["fo:margin"]);
    if (mr !== null) p.indR = mr;
    const ti = ptLen(a["fo:text-indent"]);
    if (ti !== null) p.first = ti;
    const mt = ptLen(a["fo:margin-top"] ?? a["fo:margin"]);
    if (mt !== null) p.before = mt;
    const mb = ptLen(a["fo:margin-bottom"] ?? a["fo:margin"]);
    if (mb !== null) p.after = mb;
    const lh = a["fo:line-height"];
    if (lh) {
      if (lh.endsWith("%")) p.lineMult = parseFloat(lh) / 100;
      else if (lh !== "normal") { const v = ptLen(lh); if (v) p.linePt = v; }
    }
    const atLeast = ptLen(a["style:line-height-at-least"]);
    if (atLeast) p.linePt = atLeast;
    const bg = normalizeColor(a["fo:background-color"]);
    if (bg && bg !== "#FFFFFF") p.bg = bg;
    if (a["fo:break-before"] === "page") p.breakBefore = true;
    if (a["fo:break-after"] === "page") p.breakAfter = true;
    const bb = a["fo:border-bottom"] ?? a["fo:border"];
    if (bb && bb !== "none" && !/^0(\.0+)?\w*\s/.test(bb)) p.borderBottom = true;
    return p;
  }

  private parseStyles(section: XEl | undefined) {
    if (!section) return;
    for (const el of kids(section)) {
      if (el.name === "style:style" || el.name === "style:default-style") {
        const name = el.attrs["style:name"] ?? "";
        const s: OStyle = {
          name, family: el.attrs["style:family"] ?? "paragraph",
          parent: el.attrs["style:parent-style-name"],
          display: el.attrs["style:display-name"],
          listStyle: el.attrs["style:list-style-name"],
          masterPage: el.attrs["style:master-page-name"],
          text: this.parseText(kid(el, "style:text-properties")),
          para: this.parsePara(kid(el, "style:paragraph-properties")),
        };
        const tp = kid(el, "style:table-properties");
        if (tp?.attrs["fo:break-before"] === "page") s.para.breakBefore = true;
        const cp = kid(el, "style:table-cell-properties");
        if (cp) {
          const a = cp.attrs;
          const bg = normalizeColor(a["fo:background-color"]);
          const bords = [a["fo:border"], a["fo:border-top"], a["fo:border-bottom"], a["fo:border-left"], a["fo:border-right"]].filter(Boolean) as string[];
          s.cell = {
            bg: bg && bg !== "#FFFFFF" ? bg : undefined,
            valign: a["style:vertical-align"] === "middle" ? "middle" : a["style:vertical-align"] === "bottom" ? "bottom" : undefined,
            borders: bords.length ? bords.some((b) => b !== "none" && !/^0(\.0+)?(pt|cm|in|mm)?\s/.test(b)) : undefined,
          };
        }
        const colp = kid(el, "style:table-column-properties");
        if (colp) { const w = ptLen(colp.attrs["style:column-width"]); if (w) s.colWidth = w / 0.75; }
        const gp = kid(el, "style:graphic-properties");
        if (gp) s.graphic = { wrap: gp.attrs["style:wrap"], hpos: gp.attrs["style:horizontal-pos"] };
        if (el.name === "style:default-style") this.defaults.set(s.family, s);
        else this.styles.set(name, s);
      } else if (el.name === "text:list-style") {
        const levels: ListLevel[] = [];
        for (const l of kids(el)) {
          const lv = parseInt(l.attrs["text:level"] ?? "1", 10) - 1;
          if (l.name === "text:list-level-style-number") {
            levels[lv] = { type: "number", fmt: l.attrs["style:num-format"] ?? "1", char: "", start: parseInt(l.attrs["text:start-value"] ?? "1", 10) || 1 };
          } else if (l.name === "text:list-level-style-bullet") {
            levels[lv] = { type: "bullet", fmt: "", char: l.attrs["text:bullet-char"] ?? "•", start: 1 };
          } else if (l.name === "text:list-level-style-image") {
            levels[lv] = { type: "bullet", fmt: "", char: "•", start: 1 };
          }
        }
        this.lists.set(el.attrs["style:name"] ?? "", levels);
      }
    }
  }

  private chain(name: string | undefined): OStyle[] {
    const out: OStyle[] = [];
    const seen = new Set<string>();
    let cur = name ? this.styles.get(name) : undefined;
    while (cur && !seen.has(cur.name) && out.length < 20) {
      seen.add(cur.name);
      out.unshift(cur);
      cur = cur.parent ? this.styles.get(cur.parent) : undefined;
    }
    return out;
  }

  private resolved(name: string | undefined, family = "paragraph"): { t: TProps; p: PProps } {
    const key = `${family}:${name ?? ""}`;
    const c = this.resolvedCache.get(key);
    if (c) return c;
    const def = this.defaults.get(family) ?? this.defaults.get("paragraph");
    let t: TProps = { ...(def?.text ?? {}) };
    let p: PProps = { ...(def?.para ?? {}) };
    if (!t.size) t.size = 12;
    for (const s of this.chain(name)) {
      const { sizePct, ...rest } = s.text;
      t = { ...t, ...rest };
      if (sizePct && !rest.size) t.size = round(((t.size ?? 12) * sizePct) / 100, 1);
      const { breakBefore: _b, breakAfter: _a, ...pr } = s.para;
      void _b; void _a;
      p = { ...p, ...pr };
    }
    const r = { t, p };
    this.resolvedCache.set(key, r);
    return r;
  }

  /** Estil amb nom (no automàtic) més proper de la cadena. */
  private kindOf(name: string | undefined): Kind {
    for (const s of this.chain(name).reverse()) {
      const k = kindFromName(s.display ?? s.name) ?? kindFromName(s.name);
      if (k) return k;
    }
    return "normal";
  }

  private namedStyleFor(kind: Kind): string | undefined {
    if (kind === "normal") return this.normalName;
    for (const s of this.styles.values()) {
      if (s.family !== "paragraph") continue;
      if ((kindFromName(s.display ?? s.name) ?? kindFromName(s.name)) === kind) return s.name;
    }
    return undefined;
  }

  private textStyleProps(name: string | undefined): TProps {
    let t: TProps = {};
    for (const s of this.chain(name)) t = { ...t, ...s.text };
    return t;
  }

  async convert(): Promise<EditorDoc> {
    const contentXml = await this.read("content.xml");
    if (!contentXml) throw new Error("ODT sense content.xml");
    const stylesXml = (await this.read("styles.xml")) ?? "";
    const content = parseXml(contentXml);
    const stylesDoc = stylesXml ? parseXml(stylesXml) : null;

    for (const decls of [kid(stylesDoc, "office:font-face-decls"), kid(content, "office:font-face-decls")]) {
      for (const ff of kids(decls, "style:font-face")) {
        const fam = (ff.attrs["svg:font-family"] ?? ff.attrs["style:name"] ?? "").replace(/^['"]|['"]$/g, "");
        this.fonts.set(ff.attrs["style:name"], fam);
      }
    }
    this.parseStyles(kid(stylesDoc, "office:styles"));
    this.parseStyles(kid(stylesDoc, "office:automatic-styles"));
    this.parseStyles(kid(content, "office:automatic-styles"));

    // Imatges
    const jobs: Promise<void>[] = [];
    this.zip.forEach((path, f) => {
      if (f.dir) return;
      const mime = MIME_BY_EXT[path.slice(path.lastIndexOf(".") + 1).toLowerCase()];
      if (!mime) return;
      jobs.push(f.async("uint8array").then((b) => { this.media.set(path, `data:${mime};base64,${bytesToBase64(b)}`); }));
    });
    await Promise.all(jobs);

    const text = find(kid(content, "office:body"), "office:text");
    if (!text) throw new Error("ODT sense cos de text");

    // Estil «normal»: el més usat pels paràgrafs normals
    const counts = new Map<string, number>();
    // Només paràgrafs del cos (no de cel·les, notes ni quadres de text)
    const bodyParas: XEl[] = [];
    const walkBody = (el: XEl) => {
      for (const c of kids(el)) {
        if (c.name === "text:p") bodyParas.push(c);
        else if (c.name === "text:section" || c.name === "text:list" || c.name === "text:list-item" || c.name === "text:list-header") walkBody(c);
      }
    };
    walkBody(text);
    for (const p of bodyParas) {
      const ch = this.chain(p.attrs["text:style-name"]);
      const named = [...ch].reverse().find((s) => !this.isAutomatic(s.name));
      const nm = named?.name ?? "Standard";
      if (this.kindOf(nm) === "normal") counts.set(nm, (counts.get(nm) ?? 0) + 1);
    }
    let best = 0;
    for (const [k, v] of counts) if (v > best) { best = v; this.normalName = k; }
    if (!counts.size && !this.styles.has("Standard")) this.normalName = "";

    // Pàgina
    const masterStyles = kid(stylesDoc, "office:master-styles");
    const firstP = find(text, "text:p") ?? find(text, "text:h");
    const firstMaster = this.chain(firstP?.attrs["text:style-name"]).reverse().find((s) => s.masterPage)?.masterPage;
    const masters = kids(masterStyles, "style:master-page");
    const master = masters.find((m) => m.attrs["style:name"] === firstMaster) ?? masters.find((m) => m.attrs["style:name"] === "Standard") ?? masters[0];
    const page = this.pageSetup(stylesDoc, master);
    this.contentWidthPx = mmToPx(page.widthMm - page.marginLeftMm - page.marginRightMm);

    if (find(text, "office:annotation")) this.warnings.add("comentaris");
    if (find(content, "text:tracked-changes")) this.warnings.add("control de canvis");

    const html = this.blocks(text, {});
    const hdr = kid(master, "style:header");
    const ftr = kid(master, "style:footer");
    const headerHtml = hdr && hdr.attrs["style:display"] !== "false" ? this.blocks(hdr, {}).trim() : "";
    const footerHtml = ftr && ftr.attrs["style:display"] !== "false" ? this.blocks(ftr, {}).trim() : "";

    // Estils del document
    const styles: DocStyles = {};
    for (const k of ["normal", "title", "subtitle", "h1", "h2", "h3", "h4", "h5", "h6", "quote", "intenseQuote", "code"] as StyleKey[]) {
      const nm = this.namedStyleFor(k);
      if (nm === undefined || (nm && !this.styles.has(nm) && k !== "normal")) continue;
      const { t, p } = this.resolved(nm || undefined);
      const d: TextStyleDef = {
        fontFamily: t.font, fontSizePt: t.size, color: t.color,
        bold: k === "normal" ? undefined : !!t.b, italic: k === "normal" ? undefined : !!t.i,
        spaceBeforePt: round(p.before ?? 0, 1), spaceAfterPt: round(p.after ?? 0, 1),
        lineHeight: p.lineMult ? round(p.lineMult, 2) : k === "normal" ? 1 : undefined,
        align: p.align && p.align !== "left" ? (p.align as TextStyleDef["align"]) : undefined,
      };
      if (k === "normal" && !d.color) d.color = "#000000";
      const clean: TextStyleDef = {};
      for (const [kk, v] of Object.entries(d)) if (v !== undefined) (clean as Record<string, unknown>)[kk] = v;
      styles[k] = clean;
    }

    const meta = await this.read("meta.xml");
    let title: string | undefined;
    let author: string | undefined;
    if (meta) {
      const m = parseXml(meta);
      title = textOf(find(m, "dc:title")).trim() || undefined;
      author = (textOf(find(m, "meta:initial-creator")) || textOf(find(m, "dc:creator"))).trim() || undefined;
    }
    const lang = this.defaults.get("paragraph")?.text.lang ?? this.resolved(this.normalName || undefined).t.lang;

    return {
      html: sanitizeHtml(html) || "<p></p>",
      page,
      headerHtml: headerHtml && headerHtml !== "<p></p>" ? sanitizeHtml(headerHtml) : undefined,
      footerHtml: footerHtml && footerHtml !== "<p></p>" ? sanitizeHtml(footerHtml) : undefined,
      styles,
      pageColor: page.pageColor,
      pageBorder: page.border,
      watermark: this.watermark,
      lang: lang ? lang.slice(0, 2).toLowerCase() : undefined,
      title, author,
      warnings: this.warnings.size ? [...this.warnings] : undefined,
    } as EditorDoc;
  }

  private isAutomatic(name: string): boolean {
    // Els estils automàtics (P1, T1…) no tenen display-name i no són a office:styles
    return /^(P|T|L|Table|fr|gr|Sect|ce|co|ro|ta|MP|MT)\d+/.test(name);
  }

  private pageSetup(stylesDoc: XEl | null, master: XEl | undefined): PageSetup & { pageColor?: string; border?: string } {
    const layoutName = master?.attrs["style:page-layout-name"];
    const layouts = findAll(stylesDoc, "style:page-layout");
    const layout = layouts.find((l) => l.attrs["style:name"] === layoutName) ?? layouts[0];
    const pl = kid(layout, "style:page-layout-properties");
    const a = pl?.attrs ?? {};
    const mm = (v: string | undefined, d: number) => { const pt = ptLen(v); return pt === null ? d : round(pt / 2.83465, 1); };
    let top = mm(a["fo:margin-top"], 20), bottom = mm(a["fo:margin-bottom"], 20);
    let headerMm = 12.5, footerMm = 12.5;
    const hasHeader = !!kid(master, "style:header");
    const hasFooter = !!kid(master, "style:footer");
    const hp = kid(kid(layout, "style:header-style"), "style:header-footer-properties");
    const fp = kid(kid(layout, "style:footer-style"), "style:header-footer-properties");
    if (hasHeader && hp) {
      headerMm = top;
      top = round(top + mm(hp.attrs["fo:min-height"], 5) + mm(hp.attrs["fo:margin-bottom"], 2.5), 1);
    }
    if (hasFooter && fp) {
      footerMm = bottom;
      bottom = round(bottom + mm(fp.attrs["fo:min-height"], 5) + mm(fp.attrs["fo:margin-top"], 2.5), 1);
    }
    const p = normalizePage({
      widthMm: mm(a["fo:page-width"], 210), heightMm: mm(a["fo:page-height"], 297),
      orientation: a["style:print-orientation"] === "landscape" ? "landscape" : undefined as unknown as "portrait",
      marginTopMm: top, marginBottomMm: bottom,
      marginLeftMm: mm(a["fo:margin-left"], 20), marginRightMm: mm(a["fo:margin-right"], 20),
      headerMm, footerMm,
    });
    const bg = normalizeColor(a["fo:background-color"]);
    const border = a["fo:border"] && a["fo:border"] !== "none" ? (normalizeColor(a["fo:border"].split(/\s+/).pop()) ?? "#000000") : undefined;
    return { ...p, pageColor: bg && bg !== "#FFFFFF" ? bg : undefined, border };
  }

  // ── Blocs ──

  private blocks(container: XEl, ctx: { inCell?: boolean; headerCell?: boolean }): string {
    let out = "";
    let group: { kind: "quote" | "intenseQuote" | "code" | "task"; items: string[] } | null = null;
    const flush = () => {
      if (!group) return;
      if (group.kind === "code") out += `<pre><code>${group.items.join("\n")}</code></pre>`;
      else if (group.kind === "task") out += `<ul data-type="taskList">${group.items.join("")}</ul>`;
      else out += `<blockquote${group.kind === "intenseQuote" ? ' data-variant="intense"' : ""}>${group.items.join("")}</blockquote>`;
      group = null;
    };
    const addGroup = (kind: "quote" | "intenseQuote" | "code" | "task", html: string) => {
      if (group && group.kind !== kind) flush();
      if (!group) group = { kind, items: [] };
      group.items.push(html);
    };
    const raw = (h: string) => { flush(); out += h; };

    for (const el of kids(container)) {
      switch (el.name) {
        case "text:p": case "text:h": {
          const r = this.paragraph(el, ctx);
          if (!r) break;
          if (r.breakBefore && !ctx.inCell) raw('<div data-type="page-break"></div>');
          if (r.group) addGroup(r.group, r.html);
          else raw(r.html);
          for (const x of r.extra) raw(x);
          if (r.breakAfter && !ctx.inCell) raw('<div data-type="page-break"></div>');
          break;
        }
        case "text:list": raw(this.list(el, el.attrs["text:style-name"], 0)); break;
        case "table:table": {
          const st = this.styles.get(el.attrs["table:style-name"] ?? "");
          if (st?.para.breakBefore && !ctx.inCell) raw('<div data-type="page-break"></div>');
          raw(this.table(el));
          break;
        }
        case "text:section": case "text:index-body": case "office:forms": case "text:soft-page-break":
          if (el.name !== "text:soft-page-break") { flush(); out += this.blocks(el, ctx); }
          break;
        case "text:table-of-content": case "text:alphabetical-index": case "text:illustration-index": case "text:bibliography": case "text:user-index": {
          const body = kid(el, "text:index-body");
          if (body) { flush(); out += this.blocks(body, ctx); }
          break;
        }
        case "draw:frame": case "draw:custom-shape": {
          const segs: Seg[] = [];
          const extra: string[] = [];
          this.frame(el, segs, extra);
          if (segs.length) raw(`<p>${segsToHtml(segs)}</p>`);
          for (const x of extra) raw(x);
          break;
        }
        default: break;
      }
    }
    flush();
    return out;
  }

  private paragraph(el: XEl, ctx: { inCell?: boolean; headerCell?: boolean }, inList = false):
    { html: string; group?: "quote" | "intenseQuote" | "code" | "task"; extra: string[]; breakBefore?: boolean; breakAfter?: boolean } | null {
    const styleName = el.attrs["text:style-name"];
    let kind = this.kindOf(styleName);
    if (el.name === "text:h") {
      const lvl = parseInt(el.attrs["text:outline-level"] ?? "1", 10) || 1;
      kind = `h${Math.min(6, lvl)}` as Kind;
    }
    const own = this.chain(styleName);
    const breakBefore = own.some((s) => s.para.breakBefore && this.isAutomatic(s.name)) || own.slice(-1)[0]?.para.breakBefore;
    const breakAfter = own.slice(-1)[0]?.para.breakAfter;
    const eff = this.resolved(styleName);
    const baseName = this.namedStyleFor(kind === "hr" ? "normal" : kind);
    const base = this.resolved(baseName || undefined);

    const segs: Seg[] = [];
    const extra: string[] = [];
    let bookmark: string | undefined;
    let skip = false;
    this.inlines(el, eff.t, base.t, undefined, segs, extra, (n) => { if (!bookmark) bookmark = n; }, () => { skip = true; }, ctx.headerCell);
    const plain = segsText(segs);
    if (skip && !plain.trim()) return null;
    if (kind === "hr" || (!plain.trim() && eff.p.borderBottom && !segs.some((s) => s.html))) return { html: "<hr>", extra, breakBefore, breakAfter };

    const css: string[] = [];
    const p = eff.p, bp = base.p;
    if ((p.align ?? "left") !== (bp.align ?? "left")) css.push(`text-align: ${p.align ?? "left"}`);
    if (!inList && kind !== "quote" && kind !== "intenseQuote") {
      if (Math.abs((p.indL ?? 0) - (bp.indL ?? 0)) > 0.5) css.push(`margin-left: ${round(p.indL ?? 0, 1)}pt`);
      if (Math.abs((p.indR ?? 0) - (bp.indR ?? 0)) > 0.5) css.push(`margin-right: ${round(p.indR ?? 0, 1)}pt`);
      if (Math.abs((p.first ?? 0) - (bp.first ?? 0)) > 0.5) css.push(`text-indent: ${round(p.first ?? 0, 1)}pt`);
    }
    if (Math.abs((p.before ?? 0) - (bp.before ?? 0)) > 0.3) css.push(`margin-top: ${round(p.before ?? 0, 1)}pt`);
    if (Math.abs((p.after ?? 0) - (bp.after ?? 0)) > 0.3 && !(ctx.inCell && !p.after)) css.push(`margin-bottom: ${round(p.after ?? 0, 1)}pt`);
    if (p.lineMult && p.lineMult !== bp.lineMult) css.push(`line-height: ${round(p.lineMult, 2)}`);
    else if (p.linePt && p.linePt !== bp.linePt) css.push(`line-height: ${round(p.linePt, 1)}pt`);
    if (p.bg) css.push(`background-color: ${p.bg}`);
    const sa = css.length ? ` style="${css.join("; ")}"` : "";
    const inner = segsToHtml(segs);
    switch (kind) {
      case "h1": case "h2": case "h3": case "h4": case "h5": case "h6":
        if (inList) return { html: `<p${sa}>${inner}</p>`, extra };
        return { html: `<${kind}${bookmark ? ` id="${escapeAttr(bookmark)}"` : ""}${sa}>${inner}</${kind}>`, extra, breakBefore, breakAfter };
      case "title": return { html: `<p data-style="Title"${sa}>${inner}</p>`, extra, breakBefore, breakAfter };
      case "subtitle": return { html: `<p data-style="Subtitle"${sa}>${inner}</p>`, extra, breakBefore, breakAfter };
      case "quote": case "intenseQuote": if (!inList) return { html: `<p${sa}>${inner}</p>`, group: kind, extra, breakBefore, breakAfter }; break;
      case "code": if (!inList) return { html: escapeHtml(plain.replace(/￼/g, "")), group: "code", extra, breakBefore, breakAfter }; break;
    }
    if (!inList && !ctx.inCell) {
      const checked = stripTaskBox(segs);
      if (checked !== null) return { html: `<li data-type="taskItem" data-checked="${checked}"><p${sa}>${segsToHtml(segs)}</p></li>`, group: "task", extra, breakBefore, breakAfter };
    }
    return { html: `<p${sa}>${inner}</p>`, extra, breakBefore, breakAfter };
  }

  private diff(eff: TProps, base: TProps, href?: string, headerCell?: boolean): Fmt {
    const f: Fmt = {};
    if (eff.b && !base.b && !headerCell) f.strong = true;
    if (eff.i && !base.i) f.em = true;
    if (eff.u && !base.u && !href) f.u = true;
    if (eff.strike && !base.strike) f.s = true;
    if (eff.va === "sub") f.sub = true;
    if (eff.va === "sup") f.sup = true;
    if (eff.hl && eff.hl !== base.hl && eff.hl !== "#FFFFFF") f.mark = eff.hl;
    const span: string[] = [];
    if (eff.color && eff.color !== base.color && !(href && /^#(0563C1|000080)$/i.test(eff.color))) span.push(`color: ${eff.color}`);
    if (eff.font && eff.font !== base.font) span.push(`font-family: ${eff.font.includes(" ") ? `"${eff.font}"` : eff.font}`);
    if (eff.size && eff.size !== base.size) span.push(`font-size: ${eff.size}pt`);
    if (eff.caps && !base.caps) span.push("text-transform: uppercase");
    if (eff.smallCaps && !base.smallCaps) span.push("font-variant: small-caps");
    if (span.length) f.span = span.join("; ");
    if (href) f.href = href;
    return f;
  }

  private inlines(el: XEl, cur: TProps, base: TProps, href: string | undefined, segs: Seg[], extra: string[],
    onBookmark: (n: string) => void, onSkip: () => void, headerCell?: boolean) {
    for (const c of el.children as XNode[]) {
      if (typeof c === "string") {
        const t = c.replace(/[\t\n\r ]+/g, " ");
        if (t) segs.push({ text: t, fmt: this.diff(cur, base, href, headerCell) });
        continue;
      }
      switch (c.name) {
        case "text:span": {
          const t = { ...cur, ...this.spanProps(c.attrs["text:style-name"], cur) };
          this.inlines(c, t, base, href, segs, extra, onBookmark, onSkip, headerCell);
          break;
        }
        case "text:a": {
          const h = c.attrs["xlink:href"];
          const t = c.attrs["text:style-name"] ? { ...cur, ...this.spanProps(c.attrs["text:style-name"], cur) } : cur;
          this.inlines(c, t, base, h || href, segs, extra, onBookmark, onSkip, headerCell);
          break;
        }
        case "text:s": {
          const n = Math.min(50, parseInt(c.attrs["text:c"] ?? "1", 10) || 1);
          segs.push({ text: " ".repeat(n).replace(/ {2}/g, "  "), fmt: this.diff(cur, base, href, headerCell) });
          break;
        }
        case "text:tab": segs.push({ html: '<span data-type="tab"></span>', fmt: {} }); break;
        case "text:line-break": segs.push({ html: "<br>", fmt: {} }); break;
        case "text:bookmark": case "text:bookmark-start": { const n = c.attrs["text:name"]; if (n) onBookmark(n); break; }
        case "text:note": {
          const body = kid(c, "text:note-body");
          const txt = kids(body).map((p) => textOf(p)).join(" ").replace(/\s+/g, " ").trim();
          if (find(body, "text:a") || find(body, "text:span") || find(body, "draw:frame")) this.warnings.add("format i enllaços de les notes al peu (es conserven com a text)");
          segs.push({ html: `<sup data-type="footnote" data-text="${escapeAttr(txt)}"></sup>`, fmt: {} });
          break;
        }
        case "text:page-number": segs.push({ html: '<span data-type="page-number"></span>', fmt: {} }); break;
        case "text:page-count": segs.push({ html: '<span data-type="page-count"></span>', fmt: {} }); break;
        case "draw:frame": case "draw:custom-shape": case "draw:a": {
          if (c.name === "draw:custom-shape" && /watermark/i.test(c.attrs["draw:name"] ?? "")) {
            this.watermark ??= textOf(c).trim() || undefined;
            onSkip();
            break;
          }
          if (c.name === "draw:a") { for (const f of kids(c)) this.frame(f, segs, extra, c.attrs["xlink:href"]); break; }
          this.frame(c, segs, extra);
          break;
        }
        case "office:annotation": case "office:annotation-end": this.warnings.add("comentaris"); break;
        case "text:change-start": case "text:change-end": case "text:change": this.warnings.add("control de canvis"); break;
        case "text:soft-page-break": break;
        case "text:ruby": this.inlines(kid(c, "text:ruby-base") ?? c, cur, base, href, segs, extra, onBookmark, onSkip, headerCell); break;
        default:
          // text:sequence, text:date, text:meta, text:bookmark-ref, text:title… → el seu text
          this.inlines(c, cur, base, href, segs, extra, onBookmark, onSkip, headerCell);
      }
    }
  }

  private spanProps(name: string | undefined, cur: TProps): TProps {
    const t = this.textStyleProps(name);
    if (t.sizePct && !t.size) return { ...t, size: round(((cur.size ?? 12) * t.sizePct) / 100, 1) };
    return t;
  }

  private frame(f: XEl, segs: Seg[], extra: string[], href?: string) {
    if (f.name === "draw:custom-shape") { this.warnings.add("formes i dibuixos"); return; }
    if (f.name !== "draw:frame") return;
    const tb = kid(f, "draw:text-box");
    if (tb) {
      this.warnings.add("quadres de text (es converteixen en text normal)");
      extra.push(this.blocks(tb, { inCell: true }));
      return;
    }
    if (kid(f, "draw:object") || kid(f, "draw:object-ole")) { this.warnings.add("gràfics o objectes incrustats"); return; }
    const img = kid(f, "draw:image");
    if (!img) return;
    let src: string | undefined;
    const link = img.attrs["xlink:href"];
    if (link && !/^[a-z]+:/i.test(link)) src = this.media.get(link.replace(/^\.\//, ""));
    const bin = kid(img, "office:binary-data");
    if (!src && bin) src = `data:image/png;base64,${textOf(bin).replace(/\s+/g, "")}`;
    if (!src) return;
    if (/x-emf|x-wmf|tiff/.test(src.slice(0, 30))) { this.warnings.add("imatges en format EMF/WMF/TIFF"); return; }
    let w = Math.round((ptLen(f.attrs["svg:width"]) ?? 0) / 0.75);
    let h = Math.round((ptLen(f.attrs["svg:height"]) ?? 0) / 0.75);
    if (Math.max(w, h) > MAX_IMAGE_PX) { const k = MAX_IMAGE_PX / Math.max(w, h); w = Math.round(w * k); h = Math.round(h * k); }
    const g = this.chain(f.attrs["draw:style-name"]).reduce<OStyle["graphic"]>((acc, s) => ({ ...acc, ...(s.graphic ?? {}) }), {});
    let align = "";
    const anchor = f.attrs["text:anchor-type"];
    if (anchor !== "as-char" && g?.wrap && g.wrap !== "none" && g.wrap !== "run-through") {
      align = g.hpos === "right" || g.wrap === "left" ? "float-right" : g.hpos === "center" ? "" : "float-left";
    }
    const alt = textOf(kid(f, "svg:desc")) || textOf(kid(f, "svg:title")) || "";
    const size = w > 0 && h > 0 ? ` width="${w}" height="${h}"` : "";
    let tag = `<img src="${src}"${size} alt="${escapeAttr(alt)}"${align ? ` data-align="${align}"` : ""}>`;
    if (href) tag = `<a href="${escapeAttr(href)}">${tag}</a>`;
    segs.push({ html: tag, fmt: {} });
  }

  private list(el: XEl, styleName: string | undefined, depth: number): string {
    const sName = el.attrs["text:style-name"] ?? styleName;
    const lvl = (sName ? this.lists.get(sName) : undefined)?.[Math.min(9, depth)];
    const ordered = lvl?.type === "number" && lvl.fmt !== "";
    const tag = ordered ? "ol" : "ul";
    let css = "";
    if (ordered) css = NUM_CSS[lvl!.fmt] ?? "decimal";
    else if (lvl) css = /[▪■§]/.test(lvl.char) ? "square" : /[◦○o]/.test(lvl.char) ? "circle" : "disc";
    const defaultCss = ordered ? (["decimal", "lower-alpha", "lower-roman"][depth % 3]) : (["disc", "circle", "square"][depth % 3]);
    void defaultCss;
    // Nivell 0: el format per defecte no cal; nivells niats: sempre explícit (el CSS en cascada el canviaria)
    const style = css && (depth > 0 || (css !== "decimal" && css !== "disc")) ? ` style="list-style-type: ${css}"` : "";
    let start = ordered ? lvl!.start : 1;
    const firstItem = kid(el, "text:list-item");
    const sv = firstItem?.attrs["text:start-value"];
    if (sv) start = parseInt(sv, 10) || start;
    let items = "";
    for (const it of kids(el)) {
      if (it.name !== "text:list-item" && it.name !== "text:list-header") continue;
      let li = "";
      for (const c of kids(it)) {
        if (c.name === "text:p" || c.name === "text:h") {
          const r = this.paragraph(c, {}, true);
          if (r) { li += r.html; for (const x of r.extra) li += x; }
        } else if (c.name === "text:list") li += this.list(c, sName, depth + 1);
        else if (c.name === "table:table") li += this.table(c);
      }
      // Ítems que només contenen una llista niada (nivell buit)
      if (!li.startsWith("<p")) li = "<p></p>" + li;
      items += `<li>${li}</li>`;
    }
    return `<${tag}${ordered && start !== 1 ? ` start="${start}"` : ""}${style}>${items}</${tag}>`;
  }

  private table(t: XEl): string {
    if (++this.tableDepth > MAX_TABLE_DEPTH) throw new DocumentTooComplexError("El document té massa taules niades");
    try {
      return this.tableInner(t);
    } finally {
      this.tableDepth--;
    }
  }

  private tableInner(t: XEl): string {
    const cols: number[] = [];
    const addCols = (parent: XEl) => {
      for (const c of kids(parent)) {
        if (cols.length >= MAX_COLS) return;
        if (c.name === "table:table-column") {
          const n = clampInt(c.attrs["table:number-columns-repeated"], 1, MAX_COLS - cols.length, 1);
          const w = this.styles.get(c.attrs["table:style-name"] ?? "")?.colWidth ?? 0;
          for (let i = 0; i < n; i++) cols.push(w);
        } else if (c.name === "table:table-columns" || c.name === "table:table-header-columns" || c.name === "table:table-column-group") addCols(c);
      }
    };
    addCols(t);
    const rows: { header: boolean; el: XEl }[] = [];
    const addRows = (parent: XEl, header: boolean) => {
      for (const c of kids(parent)) {
        if (c.name === "table:table-row") {
          const n = clampInt(c.attrs["table:number-rows-repeated"], 1, MAX_REPEAT, 1);
          for (let i = 0; i < n; i++) rows.push({ header, el: c });
        } else if (c.name === "table:table-header-rows") addRows(c, true);
        else if (c.name === "table:table-rows" || c.name === "table:table-row-group") addRows(c, header);
      }
    };
    addRows(t, false);
    const nCols = Math.max(cols.length, 1);
    let widths = cols.map((w) => w || this.contentWidthPx / nCols);
    const total = widths.reduce((a, b) => a + b, 0);
    if (total > this.contentWidthPx * 1.02) widths = widths.map((w) => (w * this.contentWidthPx) / total);
    widths = widths.map((w) => Math.max(24, Math.round(w)));
    let anyBorder = false;
    let sawBorderInfo = false;
    // Contingut de cada cel·la i de cada fila convertit un sol cop (les repeticions reutilitzen la cadena)
    const cellCache = new Map<XEl, string>();
    const rowCache = new Map<string, string>();
    const rowHtml = (el: XEl, header: boolean): string => {
      const key = `${header ? 1 : 0}`;
      const cached = rowCache.get(key + ":" + rowIds.get(el));
      if (cached !== undefined) { this.budget.addCells(kids(el).length); this.budget.addChars(cached.length); return cached; }
      let col = 0;
      let cells = "";
      for (const c of kids(el)) {
        if (col >= MAX_COLS) break;
        if (c.name === "table:covered-table-cell") { col += clampInt(c.attrs["table:number-columns-repeated"], 1, MAX_REPEAT, 1); continue; }
        if (c.name !== "table:table-cell") continue;
        const rep = clampInt(c.attrs["table:number-columns-repeated"], 1, MAX_REPEAT, 1);
        const cs = clampInt(c.attrs["table:number-columns-spanned"], 1, MAX_SPAN, 1);
        const rs = clampInt(c.attrs["table:number-rows-spanned"], 1, MAX_SPAN, 1);
        const st = this.styles.get(c.attrs["table:style-name"] ?? "")?.cell;
        if (st?.borders !== undefined) { sawBorderInfo = true; if (st.borders) anyBorder = true; }
        let inner = cellCache.get(c);
        if (inner === undefined) {
          inner = this.blocks(c, { inCell: true, headerCell: header }) || "<p></p>";
          cellCache.set(c, inner);
        }
        for (let r = 0; r < rep && col < MAX_COLS; r++) {
          this.budget.addCells(1);
          this.budget.addChars(inner.length);
          const tag = header ? "th" : "td";
          const w = widths.slice(col, col + cs);
          while (w.length < cs) w.push(Math.round(this.contentWidthPx / nCols));
          const sty: string[] = [];
          if (st?.bg) sty.push(`background-color: ${st.bg}`);
          if (st?.valign) sty.push(`vertical-align: ${st.valign}`);
          cells += `<${tag} colspan="${cs}" rowspan="${rs}" colwidth="${w.join(",")}"${st?.bg ? ` data-background="${st.bg}"` : ""}${st?.valign ? ` data-valign="${st.valign}"` : ""}${sty.length ? ` style="${sty.join("; ")}"` : ""}>${inner}</${tag}>`;
          col += cs;
        }
      }
      const html = `<tr>${cells}</tr>`;
      rowCache.set(key + ":" + rowIds.get(el), html);
      return html;
    };
    const rowIds = new Map<XEl, number>();
    rows.forEach(({ el }) => { if (!rowIds.has(el)) rowIds.set(el, rowIds.size); });
    const body = rows.map(({ header, el }) => rowHtml(el, header)).join("");
    const borders = sawBorderInfo && !anyBorder ? ' data-borders="none"' : "";
    return `<table${borders}><colgroup>${widths.map((w) => `<col style="width: ${w}px">`).join("")}</colgroup><tbody>${body}</tbody></table>`;
  }
}

export async function readOdt(zip: JSZipType): Promise<EditorDoc> {
  return new OdtReader(zip).convert();
}
