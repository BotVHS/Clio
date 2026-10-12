/**
 * Lector DOCX d'alta fidelitat → EditorDoc (HTML de l'editor + configuració de pàgina,
 * capçalera/peu, estils). Analitza directament word/document.xml, styles.xml,
 * numbering.xml, theme1.xml, les relacions i els mitjans. Pur (rep un JSZip ja validat).
 */

import type JSZipType from "jszip";
import type { DocStyles, EditorDoc, PageSetup, StyleKey, TextStyleDef } from "./types";
import { normalizePage } from "./types";
import { parseXml, kid, kids, attr, find, findAll, textOf, type XEl } from "./xml";
import { escapeHtml, escapeAttr, sanitizeHtml } from "./html";
import { Budget, DocumentTooComplexError, MAX_COLS, MAX_IMAGE_PX, MAX_SPAN, MAX_TABLE_DEPTH, clampInt } from "./limits";
import { HIGHLIGHT_HEX, MIME_BY_EXT, bytesToBase64, emuToPx, mmToPx, round, twipToMm, twipToPx } from "./units";

// ─── Propietats ──────────────────────────────────────────────────────────────

interface RPr {
  b?: boolean; i?: boolean; u?: boolean; strike?: boolean;
  color?: string; hl?: string | null; size?: number; font?: string;
  va?: "sub" | "sup" | null; caps?: boolean; smallCaps?: boolean; vanish?: boolean;
  lang?: string;
}

interface PPr {
  align?: string; indL?: number; indR?: number; first?: number;
  before?: number; after?: number; line?: number; lineRule?: string;
  numId?: string; ilvl?: number; pbb?: boolean; bdrBottom?: boolean; shd?: string;
}

interface StyleDef {
  id: string; type: string; name: string; basedOn?: string;
  pPr: PPr; rPr: RPr; tblBorders?: boolean; isDefault?: boolean;
}

interface Lvl { fmt: string; text: string; start: number }

type Kind = StyleKey;

function onOff(el: XEl | undefined): boolean | undefined {
  if (!el) return undefined;
  const v = el.attrs["w:val"];
  if (v === undefined) return true;
  return !(v === "0" || v === "false" || v === "off" || v === "none");
}

function num(v: string | undefined): number | undefined {
  if (v === undefined) return undefined;
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : undefined;
}

function hex(v: string | undefined): string | undefined {
  if (!v || v === "auto") return undefined;
  return /^[0-9a-f]{6}$/i.test(v) ? "#" + v.toUpperCase() : undefined;
}

function defined<T extends object>(o: T): Partial<T> {
  const out: Partial<T> = {};
  for (const [k, v] of Object.entries(o)) if (v !== undefined) (out as Record<string, unknown>)[k] = v;
  return out;
}

const BULLET_SQUARE = new Set(["", "▪", "■", "", "§", ""]);
const BULLET_CIRCLE = new Set(["o", "◦", "○", ""]);

const ORDERED_CSS: Record<string, string> = {
  decimal: "decimal", lowerLetter: "lower-alpha", upperLetter: "upper-alpha",
  lowerRoman: "lower-roman", upperRoman: "upper-roman", decimalZero: "decimal-leading-zero",
};

const TASK_RE = /^\s*([☐☒☑✓✔□■])\s?/;

// ─── Segments inline ─────────────────────────────────────────────────────────

export interface Fmt {
  strong?: boolean; em?: boolean; u?: boolean; s?: boolean; sub?: boolean; sup?: boolean;
  mark?: string; span?: string; href?: string;
}
export type Seg = { text?: string; html?: string; fmt: Fmt };

function fmtKey(f: Fmt): string {
  return `${f.strong ? 1 : 0}${f.em ? 1 : 0}${f.u ? 1 : 0}${f.s ? 1 : 0}${f.sub ? 1 : 0}${f.sup ? 1 : 0}|${f.mark ?? ""}|${f.span ?? ""}|${f.href ?? ""}`;
}

export function segsToHtml(segs: Seg[]): string {
  // Fusiona trossos de text consecutius amb el mateix format
  const merged: Seg[] = [];
  for (const s of segs) {
    const prev = merged[merged.length - 1];
    if (prev && s.text !== undefined && prev.text !== undefined && fmtKey(prev.fmt) === fmtKey(s.fmt)) prev.text += s.text;
    else merged.push({ ...s });
  }
  // Espais múltiples i inicials/finals: l'HTML (i TipTap) els col·lapsaria → espais no separables alternats
  const texts = merged.filter((m) => m.text !== undefined);
  for (const m of texts) m.text = m.text!.replace(/ {2,}/g, (r) => Array.from(r, (_c, i) => (i % 2 ? "\u00a0" : " ")).join("").replace(/ $/, "\u00a0"));
  if (texts[0] && texts[0] === merged[0] && texts[0].text?.startsWith(" ")) texts[0].text = "\u00a0" + texts[0].text.slice(1);
  const lastT = texts[texts.length - 1];
  if (lastT?.text?.endsWith(" ") && merged[merged.length - 1] === lastT) lastT.text = lastT.text.slice(0, -1) + "\u00a0";
  let out = "";
  for (const s of merged) {
    let h = s.text !== undefined ? escapeHtml(s.text) : (s.html ?? "");
    if (!h) continue;
    const f = s.fmt;
    if (f.mark) h = `<mark data-color="${f.mark}" style="background-color: ${f.mark}; color: inherit">${h}</mark>`;
    if (f.sub) h = `<sub>${h}</sub>`;
    if (f.sup) h = `<sup>${h}</sup>`;
    if (f.s) h = `<s>${h}</s>`;
    if (f.u) h = `<u>${h}</u>`;
    if (f.em) h = `<em>${h}</em>`;
    if (f.strong) h = `<strong>${h}</strong>`;
    if (f.span) h = `<span style="${escapeAttr(f.span)}">${h}</span>`;
    if (f.href) h = `<a href="${escapeAttr(f.href)}">${h}</a>`;
    out += h;
  }
  return out;
}

export function segsText(segs: Seg[]): string {
  return segs.map((s) => s.text ?? (s.html ? "￼" : "")).join("");
}

/** Treu el quadre de tasca (☐ / ☒) del principi; retorna si estava marcat. */
export function stripTaskBox(segs: Seg[]): boolean | null {
  const first = segs.find((s) => s.text !== undefined && s.text.trim() !== "" || s.html);
  if (!first || first.text === undefined) return null;
  const m = TASK_RE.exec(first.text);
  if (!m) return null;
  first.text = first.text.slice(m[0].length);
  return m[1] !== "☐" && m[1] !== "□";
}

// ─── Constructor de blocs (llistes, cites, codi) ────────────────────────────

interface ListItem { content: string[] }
interface ListFrame { tag: "ul" | "ol"; css: string; numId: string; ilvl: number; start: number; items: ListItem[]; task?: boolean }

class BlockBuilder {
  out: string[] = [];
  private stack: ListFrame[] = [];
  private group: { kind: "quote" | "intenseQuote" | "code" | "task"; items: string[] } | null = null;

  private serializeFrame(f: ListFrame): string {
    if (f.task) return `<ul data-type="taskList">${f.items.map((i) => i.content.join("")).join("")}</ul>`;
    const style = f.css ? ` style="list-style-type: ${f.css}"` : "";
    const start = f.tag === "ol" && f.start !== 1 ? ` start="${f.start}"` : "";
    return `<${f.tag}${start}${style}>${f.items.map((i) => `<li>${i.content.join("") || "<p></p>"}</li>`).join("")}</${f.tag}>`;
  }

  private popFrame() {
    const f = this.stack.pop()!;
    const html = this.serializeFrame(f);
    const parent = this.stack[this.stack.length - 1];
    if (parent) {
      if (!parent.items.length) parent.items.push({ content: [] });
      parent.items[parent.items.length - 1].content.push(html);
    } else this.out.push(html);
  }

  closeLists() { while (this.stack.length) this.popFrame(); }

  flushGroup() {
    const g = this.group;
    if (!g) return;
    this.group = null;
    if (g.kind === "code") this.out.push(`<pre><code>${g.items.join("\n")}</code></pre>`);
    else if (g.kind === "task") this.out.push(`<ul data-type="taskList">${g.items.join("")}</ul>`);
    else this.out.push(`<blockquote${g.kind === "intenseQuote" ? ' data-variant="intense"' : ""}>${g.items.join("")}</blockquote>`);
  }

  flush() { this.closeLists(); this.flushGroup(); }

  raw(html: string) { this.flush(); this.out.push(html); }

  grouped(kind: "quote" | "intenseQuote" | "code" | "task", html: string) {
    this.closeLists();
    if (this.group && this.group.kind !== kind) this.flushGroup();
    if (!this.group) this.group = { kind, items: [] };
    this.group.items.push(html);
  }

  listItem(numId: string, ilvl: number, tag: "ul" | "ol", css: string, start: number, html: string, restart = false) {
    this.flushGroup();
    // Una llista diferent (numId) al nivell 0 sempre obre una llista nova (pot reiniciar la numeració)
    if (this.stack.length && ilvl === 0 && (this.stack[0].numId !== numId || restart)) this.closeLists();
    while (this.stack.length > ilvl + 1) this.popFrame();
    // Canvi de tipus al mateix nivell → llista germana nova
    const top = this.stack[this.stack.length - 1];
    if (top && this.stack.length === ilvl + 1 && (top.tag !== tag || top.css !== css)) this.popFrame();
    while (this.stack.length < ilvl + 1) {
      const lvl = this.stack.length;
      const isTarget = lvl === ilvl;
      this.stack.push({ tag: isTarget ? tag : "ul", css: isTarget ? css : "", numId, ilvl: lvl, start: isTarget ? start : 1, items: [] });
      if (!isTarget) this.stack[this.stack.length - 1].items.push({ content: [] });
    }
    this.stack[this.stack.length - 1].items.push({ content: [html] });
  }
}

// ─── Lector ──────────────────────────────────────────────────────────────────

interface Rels { [id: string]: { target: string; external: boolean; type: string } }

interface ParaCtx {
  inCell?: boolean;
  headerCell?: boolean;
  inList?: boolean;
}

export class DocxReader {
  private styles = new Map<string, StyleDef>();
  private defaultParaStyle = "Normal";
  private docDefaultsR: RPr = {};
  private docDefaultsP: PPr = {};
  private abstract = new Map<string, Lvl[]>();
  private nums = new Map<string, { abs: string; overrides: Map<number, number> }>();
  private themeMinor = "Calibri";
  private themeMajor = "Calibri Light";
  private media = new Map<string, string>();
  private footnotes = new Map<string, string>();
  private endnotes = new Map<string, string>();
  private counters = new Map<string, number[]>();
  private tableDepth = 0;
  private budget = new Budget();
  private seenNums = new Set<string>();
  private fields: { instr: string; phase: "code" | "result"; kind: string; href?: string }[] = [];
  warnings = new Set<string>();
  watermark?: string;
  private contentWidthPx = 600;
  private kindCache = new Map<string, Kind>();
  private resolvedP = new Map<string, PPr>();
  private resolvedR = new Map<string, RPr>();

  constructor(private zip: JSZipType) {}

  private async read(path: string): Promise<string | null> {
    const f = this.zip.file(path);
    return f ? f.async("string") : null;
  }

  private async readRels(partPath: string): Promise<Rels> {
    const dir = partPath.slice(0, partPath.lastIndexOf("/") + 1);
    const file = partPath.slice(partPath.lastIndexOf("/") + 1);
    const xml = await this.read(`${dir}_rels/${file}.rels`);
    const rels: Rels = {};
    if (!xml) return rels;
    for (const r of kids(parseXml(xml), "Relationship")) {
      const external = r.attrs.TargetMode === "External";
      let target = r.attrs.Target ?? "";
      if (!external) target = resolvePath(dir, target);
      rels[r.attrs.Id] = { target, external, type: r.attrs.Type ?? "" };
    }
    return rels;
  }

  // ── Estils ──
  private parseRPr(el: XEl | undefined): RPr {
    if (!el) return {};
    const r: RPr = {};
    r.b = onOff(kid(el, "w:b"));
    r.i = onOff(kid(el, "w:i"));
    const u = kid(el, "w:u");
    if (u) r.u = u.attrs["w:val"] !== "none";
    const st = onOff(kid(el, "w:strike")) ?? onOff(kid(el, "w:dstrike"));
    if (st !== undefined) r.strike = st;
    r.color = hex(attr(kid(el, "w:color"), "w:val"));
    const hl = attr(kid(el, "w:highlight"), "w:val");
    if (hl) r.hl = hl === "none" ? null : (HIGHLIGHT_HEX[hl] ?? null);
    const shd = kid(el, "w:shd");
    if (shd && r.hl === undefined) {
      const fill = hex(shd.attrs["w:fill"]);
      if (fill && fill !== "#FFFFFF") r.hl = fill;
    }
    const sz = num(attr(kid(el, "w:sz"), "w:val"));
    if (sz) r.size = sz / 2;
    const f = kid(el, "w:rFonts");
    if (f) {
      const theme = f.attrs["w:asciiTheme"] ?? f.attrs["w:hAnsiTheme"];
      r.font = f.attrs["w:ascii"] ?? f.attrs["w:hAnsi"] ?? (theme ? (theme.startsWith("major") ? this.themeMajor : this.themeMinor) : undefined);
    }
    const va = attr(kid(el, "w:vertAlign"), "w:val");
    if (va) r.va = va === "superscript" ? "sup" : va === "subscript" ? "sub" : null;
    r.caps = onOff(kid(el, "w:caps"));
    r.smallCaps = onOff(kid(el, "w:smallCaps"));
    r.vanish = onOff(kid(el, "w:vanish"));
    const lang = attr(kid(el, "w:lang"), "w:val");
    if (lang) r.lang = lang;
    return defined(r) as RPr;
  }

  private parsePPr(el: XEl | undefined): PPr {
    if (!el) return {};
    const p: PPr = {};
    const jc = attr(kid(el, "w:jc"), "w:val");
    if (jc) p.align = jc === "center" ? "center" : jc === "right" || jc === "end" ? "right" : jc === "both" || jc === "distribute" ? "justify" : "left";
    const ind = kid(el, "w:ind");
    if (ind) {
      p.indL = num(ind.attrs["w:left"] ?? ind.attrs["w:start"]);
      p.indR = num(ind.attrs["w:right"] ?? ind.attrs["w:end"]);
      const fl = num(ind.attrs["w:firstLine"]);
      const hg = num(ind.attrs["w:hanging"]);
      if (hg !== undefined) p.first = -hg;
      else if (fl !== undefined) p.first = fl;
    }
    const sp = kid(el, "w:spacing");
    if (sp) {
      p.before = sp.attrs["w:beforeAutospacing"] === "1" ? 14 * 20 : num(sp.attrs["w:before"]);
      p.after = sp.attrs["w:afterAutospacing"] === "1" ? 14 * 20 : num(sp.attrs["w:after"]);
      p.line = num(sp.attrs["w:line"]);
      p.lineRule = sp.attrs["w:lineRule"];
    }
    const numPr = kid(el, "w:numPr");
    if (numPr) {
      p.numId = attr(kid(numPr, "w:numId"), "w:val");
      p.ilvl = num(attr(kid(numPr, "w:ilvl"), "w:val")) ?? 0;
    }
    p.pbb = onOff(kid(el, "w:pageBreakBefore"));
    const bdr = kid(el, "w:pBdr");
    if (bdr && kid(bdr, "w:bottom") && attr(kid(bdr, "w:bottom"), "w:val") !== "nil" && attr(kid(bdr, "w:bottom"), "w:val") !== "none") p.bdrBottom = true;
    const shd = hex(attr(kid(el, "w:shd"), "w:fill"));
    if (shd && shd !== "#FFFFFF") p.shd = shd;
    return defined(p) as PPr;
  }

  private chain(id: string | undefined): StyleDef[] {
    const out: StyleDef[] = [];
    const seen = new Set<string>();
    let cur = id ? this.styles.get(id) : undefined;
    while (cur && !seen.has(cur.id) && out.length < 20) {
      seen.add(cur.id);
      out.unshift(cur);
      cur = cur.basedOn ? this.styles.get(cur.basedOn) : undefined;
    }
    return out;
  }

  private styleP(id: string | undefined): PPr {
    const key = id ?? "";
    let r = this.resolvedP.get(key);
    if (!r) {
      r = { ...this.docDefaultsP };
      for (const s of this.chain(id)) r = { ...r, ...s.pPr };
      this.resolvedP.set(key, r);
    }
    return r;
  }

  private styleR(id: string | undefined, withDefaults = true): RPr {
    const key = (withDefaults ? "d:" : "n:") + (id ?? "");
    let r = this.resolvedR.get(key);
    if (!r) {
      r = withDefaults ? { ...this.docDefaultsR } : {};
      for (const s of this.chain(id)) r = { ...r, ...s.rPr };
      this.resolvedR.set(key, r);
    }
    return r;
  }

  private kindOf(styleId: string | undefined): Kind {
    const key = styleId ?? "";
    const c = this.kindCache.get(key);
    if (c) return c;
    let kind: Kind = "normal";
    const ch = this.chain(styleId).reverse();
    for (const s of ch) {
      const k = kindFromName(s.name, s.id);
      if (k) { kind = k; break; }
    }
    this.kindCache.set(key, kind);
    return kind;
  }

  private styleIdForKind(kind: Kind): string | undefined {
    if (kind === "normal") return this.defaultParaStyle;
    let best: string | undefined;
    for (const s of this.styles.values()) {
      if (s.type !== "paragraph") continue;
      if (kindFromName(s.name, s.id) === kind) {
        best = s.id;
        if (s.name.toLowerCase() === STYLE_NAME[kind]) break;
      }
    }
    return best;
  }

  private async loadStyles() {
    const xml = await this.read("word/styles.xml");
    if (!xml) return;
    const root = parseXml(xml);
    const dd = kid(root, "w:docDefaults");
    this.docDefaultsR = this.parseRPr(kid(kid(dd, "w:rPrDefault"), "w:rPr"));
    this.docDefaultsP = this.parsePPr(kid(kid(dd, "w:pPrDefault"), "w:pPr"));
    if (!this.docDefaultsR.font) this.docDefaultsR.font = this.themeMinor;
    if (!this.docDefaultsR.size) this.docDefaultsR.size = 10;
    for (const s of kids(root, "w:style")) {
      const id = s.attrs["w:styleId"];
      if (!id) continue;
      const def: StyleDef = {
        id,
        type: s.attrs["w:type"] ?? "paragraph",
        name: attr(kid(s, "w:name"), "w:val") ?? id,
        basedOn: attr(kid(s, "w:basedOn"), "w:val"),
        pPr: this.parsePPr(kid(s, "w:pPr")),
        rPr: this.parseRPr(kid(s, "w:rPr")),
        isDefault: s.attrs["w:default"] === "1",
      };
      if (def.type === "table") {
        const b = find(kid(s, "w:tblPr"), "w:tblBorders");
        if (b) def.tblBorders = bordersVisible(b);
      }
      if (def.type === "paragraph" && def.isDefault) this.defaultParaStyle = id;
      this.styles.set(id, def);
    }
  }

  private async loadTheme() {
    const xml = await this.read("word/theme/theme1.xml");
    if (!xml) return;
    const root = parseXml(xml);
    const minor = attr(kid(find(root, "a:minorFont"), "a:latin"), "typeface");
    const major = attr(kid(find(root, "a:majorFont"), "a:latin"), "typeface");
    if (minor) this.themeMinor = minor;
    if (major) this.themeMajor = major;
  }

  private async loadNumbering() {
    const xml = await this.read("word/numbering.xml");
    if (!xml) return;
    const root = parseXml(xml);
    for (const a of kids(root, "w:abstractNum")) {
      const lvls: Lvl[] = [];
      for (const l of kids(a, "w:lvl")) {
        const i = num(l.attrs["w:ilvl"]) ?? 0;
        lvls[i] = {
          fmt: attr(kid(l, "w:numFmt"), "w:val") ?? "decimal",
          text: attr(kid(l, "w:lvlText"), "w:val") ?? "",
          start: num(attr(kid(l, "w:start"), "w:val")) ?? 1,
        };
      }
      this.abstract.set(a.attrs["w:abstractNumId"], lvls);
    }
    for (const n of kids(root, "w:num")) {
      const overrides = new Map<number, number>();
      for (const o of kids(n, "w:lvlOverride")) {
        const st = num(attr(kid(o, "w:startOverride"), "w:val"));
        if (st !== undefined) overrides.set(num(o.attrs["w:ilvl"]) ?? 0, st);
      }
      this.nums.set(n.attrs["w:numId"], { abs: attr(kid(n, "w:abstractNumId"), "w:val") ?? "", overrides });
    }
  }

  /**
   * Comptador de numeració. Com a Word, les llistes (w:num) que comparteixen la
   * mateixa definició (abstractNum) continuen la numeració, tret que tinguin un
   * startOverride, que la reinicia el primer cop que s'usa.
   */
  private count(numId: string, ilvl: number, lvl: Lvl): { value: number; restarted: boolean } {
    const n = this.nums.get(numId);
    const key = n?.abs ?? numId;
    const cs = this.counters.get(key) ?? [];
    let restarted = false;
    if (n?.overrides.has(ilvl) && !this.seenNums.has(`${numId}:${ilvl}`)) {
      cs[ilvl] = (n.overrides.get(ilvl) ?? 1) - 1;
      restarted = true;
    }
    this.seenNums.add(`${numId}:${ilvl}`);
    const value = (cs[ilvl] ?? lvl.start - 1) + 1;
    cs[ilvl] = value;
    cs.length = ilvl + 1;
    this.counters.set(key, cs);
    return { value, restarted };
  }

  /** Text del número (p.ex. "2.1.") segons lvlText i els comptadors actuals. */
  private numberLabel(numId: string, ilvl: number): string {
    const lvl = this.lvl(numId, ilvl);
    if (!lvl) return "";
    const key = this.nums.get(numId)?.abs ?? numId;
    const cs = this.counters.get(key) ?? [];
    return lvl.text.replace(/%([1-9])/g, (_m, d: string) => {
      const i = parseInt(d, 10) - 1;
      const v = cs[i] ?? 1;
      const f = this.lvl(numId, i)?.fmt ?? "decimal";
      return formatNumber(v, f);
    }).trim();
  }

  private lvl(numId: string, ilvl: number): Lvl | null {
    const n = this.nums.get(numId);
    if (!n) return null;
    const l = this.abstract.get(n.abs)?.[ilvl];
    if (!l) return { fmt: ilvl % 2 ? "bullet" : "decimal", text: "•", start: 1 };
    const ov = n.overrides.get(ilvl);
    return ov !== undefined ? { ...l, start: ov } : l;
  }

  private async loadMedia() {
    const jobs: Promise<void>[] = [];
    this.zip.forEach((path, f) => {
      if (f.dir || !path.startsWith("word/")) return;
      const ext = path.slice(path.lastIndexOf(".") + 1).toLowerCase();
      const mime = MIME_BY_EXT[ext];
      if (!mime) return;
      jobs.push(f.async("uint8array").then((bytes) => {
        this.media.set(path, `data:${mime};base64,${bytesToBase64(bytes)}`);
      }));
    });
    await Promise.all(jobs);
  }

  private async loadNotes(part: string, tag: string, map: Map<string, string>) {
    const xml = await this.read(part);
    if (!xml) return;
    for (const fn of kids(parseXml(xml), tag)) {
      const id = fn.attrs["w:id"];
      if (!id || fn.attrs["w:type"] === "separator" || fn.attrs["w:type"] === "continuationSeparator") continue;
      const text = kids(fn, "w:p").map((p) => paragraphPlainText(p)).join(" ").replace(/\s+/g, " ").trim();
      map.set(id, text);
      // Les notes es conserven com a text pla: avisar si en tenien format o enllaços
      const formatted = findAll(fn, "w:r").some((r) => {
        if (find(r, "w:footnoteRef") || find(r, "w:endnoteRef")) return false;
        const rp = kid(r, "w:rPr");
        return !!(kid(rp, "w:b") || kid(rp, "w:i") || kid(rp, "w:u") || kid(rp, "w:color") || kid(rp, "w:highlight") || kid(rp, "w:strike"));
      });
      if (formatted || find(fn, "w:hyperlink") || find(fn, "w:drawing")) this.warnings.add("format i enllaços de les notes al peu (es conserven com a text)");
    }
  }

  // ── Conversió ──

  async convert(): Promise<EditorDoc> {
    await this.loadTheme();
    await Promise.all([this.loadStyles(), this.loadNumbering(), this.loadMedia(),
      this.loadNotes("word/footnotes.xml", "w:footnote", this.footnotes),
      this.loadNotes("word/endnotes.xml", "w:endnote", this.endnotes)]);
    const docXml = await this.read("word/document.xml");
    if (!docXml) throw new Error("DOCX sense word/document.xml");
    const root = parseXml(docXml);
    const body = kid(root, "w:body");
    if (!body) throw new Error("DOCX sense cos");
    const rels = await this.readRels("word/document.xml");

    const comments = await this.read("word/comments.xml");
    if ((comments && comments.includes("<w:comment ")) || find(body, "w:commentReference")) this.warnings.add("comentaris");

    // Secció (l'última sectPr del cos)
    const sectPr = kid(body, "w:sectPr");
    const page = sectToPage(sectPr);
    this.contentWidthPx = mmToPx(page.widthMm - page.marginLeftMm - page.marginRightMm);
    const cols = num(attr(kid(sectPr, "w:cols"), "w:num"));
    if (cols && cols > 1) this.warnings.add("columnes de text");

    const html = this.convertBlocks(body, rels, {});

    // Capçalera i peu
    let headerHtml: string | undefined;
    let footerHtml: string | undefined;
    const ref = (tag: string) => {
      const refs = kids(sectPr, tag);
      return refs.find((r) => r.attrs["w:type"] === "default") ?? refs.find((r) => r.attrs["w:type"] === "first") ?? refs[0];
    };
    for (const [tag, set] of [["w:headerReference", (h: string) => { headerHtml = h; }], ["w:footerReference", (h: string) => { footerHtml = h; }]] as const) {
      const r = ref(tag);
      const rid = r?.attrs["r:id"];
      const target = rid ? rels[rid]?.target : undefined;
      if (!target) continue;
      const xml = await this.read(target);
      if (!xml) continue;
      const hrels = await this.readRels(target);
      this.fields = [];
      const h = this.convertBlocks(parseXml(xml), hrels, {}).trim();
      if (h && h !== "<p></p>") set(h);
    }

    const styles = this.extractDocStyles();
    const bg = hex(attr(kid(root, "w:background"), "w:color"));
    const pb = kid(sectPr, "w:pgBorders");
    const pageBorder = pb ? (hex(attr(kid(pb, "w:top"), "w:color")) ?? "#000000") : undefined;
    const langRaw = this.docDefaultsR.lang ?? this.styleR(this.defaultParaStyle).lang;
    const core = await this.read("docProps/core.xml");
    let title: string | undefined;
    let author: string | undefined;
    if (core) {
      const c = parseXml(core);
      title = textOf(kid(c, "dc:title")).trim() || undefined;
      author = textOf(kid(c, "dc:creator")).trim() || undefined;
    }

    return {
      html: sanitizeHtml(html) || "<p></p>",
      page,
      headerHtml: headerHtml ? sanitizeHtml(headerHtml) : undefined,
      footerHtml: footerHtml ? sanitizeHtml(footerHtml) : undefined,
      styles,
      pageColor: bg && bg !== "#FFFFFF" ? bg : undefined,
      watermark: this.watermark,
      pageBorder,
      lang: langRaw ? langRaw.slice(0, 2).toLowerCase() : undefined,
      title, author,
      warnings: this.warnings.size ? [...this.warnings] : undefined,
    };
  }

  private extractDocStyles(): DocStyles {
    const out: DocStyles = {};
    const kinds: Kind[] = ["normal", "title", "subtitle", "h1", "h2", "h3", "h4", "h5", "h6", "quote", "intenseQuote", "code"];
    for (const k of kinds) {
      const id = this.styleIdForKind(k);
      if (k !== "normal" && (!id || !this.styles.has(id))) continue;
      const r = this.styleR(id);
      const p = this.styleP(id);
      const d: TextStyleDef = {
        fontFamily: r.font, fontSizePt: r.size, color: r.color,
        bold: k === "normal" ? undefined : !!r.b,
        italic: k === "normal" ? undefined : !!r.i,
        allCaps: r.caps || undefined,
        spaceBeforePt: p.before !== undefined ? round(p.before / 20, 1) : 0,
        spaceAfterPt: p.after !== undefined ? round(p.after / 20, 1) : 0,
        lineHeight: p.line && (!p.lineRule || p.lineRule === "auto") ? round(p.line / 240, 2) : (k === "normal" ? 1 : undefined),
        align: p.align && p.align !== "left" ? (p.align as TextStyleDef["align"]) : undefined,
      };
      if (k === "normal" && !d.color) d.color = "#000000";
      out[k] = defined(d) as TextStyleDef;
    }
    return out;
  }

  /** Converteix els fills de bloc d'un contenidor (body, tc, hdr, txbxContent, sdtContent). */
  convertBlocks(container: XEl, rels: Rels, ctx: ParaCtx): string {
    const b = new BlockBuilder();
    this.walkBlocks(container, rels, ctx, b);
    b.flush();
    return b.out.join("");
  }

  private walkBlocks(container: XEl, rels: Rels, ctx: ParaCtx, b: BlockBuilder) {
    for (const el of kids(container)) {
      switch (el.name) {
        case "w:p": this.paragraph(el, rels, ctx, b); break;
        case "w:tbl": b.raw(this.table(el, rels)); break;
        case "w:sdt": { const c = kid(el, "w:sdtContent"); if (c) this.walkBlocks(c, rels, ctx, b); break; }
        case "w:customXml": case "w:ins": case "w:moveTo": this.walkBlocks(el, rels, ctx, b); break;
        case "w:del": case "w:moveFrom": this.warnings.add("control de canvis"); break;
        case "m:oMathPara": b.raw(`<p>${escapeHtml(textOf(el))}</p>`); this.warnings.add("equacions (es mostren com a text)"); break;
        default: break;
      }
    }
  }

  private paragraph(p: XEl, rels: Rels, ctx: ParaCtx, b: BlockBuilder) {
    const pPrEl = kid(p, "w:pPr");
    const direct = this.parsePPr(pPrEl);
    const styleId = attr(kid(pPrEl, "w:pStyle"), "w:val") ?? this.defaultParaStyle;
    const kind = this.kindOf(styleId);
    const eff: PPr = { ...this.styleP(styleId), ...direct };
    const baseP = this.styleP(this.styleIdForKind(kind) ?? this.defaultParaStyle);
    const paraRun = this.styleR(styleId);
    const baseRun = this.styleR(this.styleIdForKind(kind) ?? this.defaultParaStyle);

    // Contingut inline
    const pieces: Seg[][] = [[]];
    const extra: string[] = [];
    let bookmark: string | undefined;
    const rc: RunCtx = {
      rels, paraRun, baseRun, ctx, pieces, extra,
      onBookmark: (n) => { if (!bookmark && !n.startsWith("_GoBack")) bookmark = n; },
    };
    this.inlines(p, rc, undefined);

    const sect = kid(pPrEl, "w:sectPr");
    const sectBreak = !!sect && attr(kid(sect, "w:type"), "w:val") !== "continuous";
    if (sect) {
      const pg = sectToPage(sect);
      if (pg.orientation !== "portrait" || Math.abs(pg.widthMm - 210) > 1 && Math.abs(pg.widthMm - 216) > 1) this.warnings.add("diverses seccions amb formats de pàgina diferents");
    }

    // Línia horitzontal (paràgraf buit amb vora inferior)
    const allText = pieces.map(segsText).join("");
    if (rc.skipEmpty && !allText.trim() && !extra.length) return;
    if (!allText.trim() && direct.bdrBottom && !extra.length) {
      b.raw("<hr>");
      return;
    }

    // Llista?
    let numId = eff.numId;
    const ilvl = Math.min(8, eff.ilvl ?? 0);
    let lvl: Lvl | null = null;
    if (numId && numId !== "0") {
      lvl = this.lvl(numId, ilvl);
      if (!lvl || lvl.fmt === "none") { numId = undefined; lvl = null; }
    } else numId = undefined;

    // Atributs de paràgraf (diferències respecte a l'estil base)
    const css: string[] = [];
    const align = eff.align ?? "left";
    if (align !== (baseP.align ?? "left") || (kind === "normal" && align !== "left")) {
      if (align !== "left" || baseP.align) css.push(`text-align: ${align}`);
    }
    if (!numId && kind !== "quote" && kind !== "intenseQuote") {
      const dl = (eff.indL ?? 0) - (baseP.indL ?? 0);
      if (Math.abs(dl) > 10) css.push(`margin-left: ${round((eff.indL ?? 0) / 20, 1)}pt`);
      if ((eff.indR ?? 0) !== (baseP.indR ?? 0)) css.push(`margin-right: ${round((eff.indR ?? 0) / 20, 1)}pt`);
      if ((eff.first ?? 0) !== (baseP.first ?? 0)) css.push(`text-indent: ${round((eff.first ?? 0) / 20, 1)}pt`);
    }
    if ((eff.before ?? 0) !== (baseP.before ?? 0)) css.push(`margin-top: ${round((eff.before ?? 0) / 20, 1)}pt`);
    if ((eff.after ?? 0) !== (baseP.after ?? 0) && !(ctx.inCell && !eff.after)) css.push(`margin-bottom: ${round((eff.after ?? 0) / 20, 1)}pt`);
    if (eff.line !== undefined && (eff.line !== baseP.line || eff.lineRule !== baseP.lineRule)) {
      if (!eff.lineRule || eff.lineRule === "auto") css.push(`line-height: ${round(eff.line / 240, 2)}`);
      else css.push(`line-height: ${round(eff.line / 20, 1)}pt`);
    }
    if (eff.shd) css.push(`background-color: ${eff.shd}`);
    const styleAttr = css.length ? ` style="${css.join("; ")}"` : "";

    const pageBreakBefore = !!eff.pbb && !ctx.inCell;
    const emit = (segs: Seg[], first: boolean) => {
      const inner = segsToHtml(segs);
      const idAttr = first && bookmark && /^h/.test(kind) ? ` id="${escapeAttr(bookmark)}"` : "";
      if (numId && lvl) {
        const isBullet = lvl.fmt === "bullet";
        const { value: start, restarted } = this.count(numId, ilvl, lvl);
        // Títols numerats (numeració heretada de l'estil Títol N): continuen sent títols, amb el número com a text
        if (kind !== "normal") {
          const label = isBullet ? "" : this.numberLabel(numId, ilvl);
          const pre = label ? `${escapeHtml(label)} ` : "";
          emitKind(pre + inner, idAttr, segs);
          return;
        }
        const tag = isBullet ? "ul" : "ol";
        const cssType = isBullet ? bulletCss(lvl.text) : (ORDERED_CSS[lvl.fmt] ?? "decimal");
        // Nivell 0: el format per defecte no cal; nivells niats: sempre explícit (el CSS en cascada canviaria el format)
        const css = ilvl === 0 && (cssType === "disc" || cssType === "decimal") ? "" : cssType;
        b.listItem(numId, ilvl, tag, css, start, `<p${styleAttr}>${inner}</p>`, restarted);
        return;
      }
      emitKind(inner, idAttr, segs);
    };
    const emitKind = (inner: string, idAttr: string, segs: Seg[]) => {
      switch (kind) {
        case "h1": case "h2": case "h3": case "h4": case "h5": case "h6":
          b.raw(`<${kind}${idAttr}${styleAttr}>${inner}</${kind}>`); return;
        case "title": b.raw(`<p data-style="Title"${styleAttr}>${inner}</p>`); return;
        case "subtitle": b.raw(`<p data-style="Subtitle"${styleAttr}>${inner}</p>`); return;
        case "quote": case "intenseQuote": b.grouped(kind, `<p${styleAttr}>${inner}</p>`); return;
        case "code": b.grouped("code", escapeHtml(segsText(segs).replace(/￼/g, ""))); return;
      }
      const checked = stripTaskBox(segs);
      if (checked !== null && !ctx.inCell) {
        b.grouped("task", `<li data-type="taskItem" data-checked="${checked}"><p${styleAttr}>${segsToHtml(segs)}</p></li>`);
        return;
      }
      b.raw(`<p${styleAttr}>${inner}</p>`);
    };

    if (pageBreakBefore) b.raw('<div data-type="page-break"></div>');
    const nonEmpty = pieces.map((ps) => ps.some((s) => (s.text && s.text.length) || s.html));
    if (pieces.length === 1 || ctx.inCell) {
      emit(pieces.flat(), true);
    } else {
      pieces.forEach((ps, i) => {
        if (i > 0) b.raw('<div data-type="page-break"></div>');
        if (nonEmpty[i]) emit(ps, i === 0);
      });
    }
    for (const x of extra) b.raw(x);
    if (sectBreak && !ctx.inCell) b.raw('<div data-type="page-break"></div>');
  }

  private inlines(parent: XEl, rc: RunCtx, href: string | undefined) {
    for (const el of kids(parent)) {
      switch (el.name) {
        case "w:r": this.run(el, rc, href); break;
        case "w:hyperlink": {
          const rid = el.attrs["r:id"];
          const anchor = el.attrs["w:anchor"];
          const target = rid ? rc.rels[rid]?.target : undefined;
          const h = target && rc.rels[rid!]?.external ? target : anchor ? `#${anchor}` : href;
          this.inlines(el, { ...rc, inLink: true }, h);
          break;
        }
        case "w:fldSimple": {
          const instr = (el.attrs["w:instr"] ?? "").trim();
          const k = fieldKind(instr);
          if (k.kind === "PAGE") this.push(rc, { html: '<span data-type="page-number"></span>', fmt: {} });
          else if (k.kind === "NUMPAGES") this.push(rc, { html: '<span data-type="page-count"></span>', fmt: {} });
          else this.inlines(el, rc, k.href ?? href);
          break;
        }
        case "w:smartTag": case "w:customXml": case "w:ins": case "w:moveTo": case "w:dir": case "w:bdo":
          if (el.name === "w:ins") this.warnings.add("control de canvis");
          this.inlines(el, rc, href);
          break;
        case "w:sdt": { const c = kid(el, "w:sdtContent"); if (c) this.inlines(c, rc, href); break; }
        case "w:del": case "w:moveFrom": this.warnings.add("control de canvis"); break;
        case "w:bookmarkStart": { const n = el.attrs["w:name"]; if (n) rc.onBookmark(n); break; }
        case "w:commentRangeStart": this.warnings.add("comentaris"); break;
        case "m:oMath": this.push(rc, { text: textOf(el), fmt: { em: true } }); this.warnings.add("equacions (es mostren com a text)"); break;
        default: break;
      }
    }
  }

  private push(rc: RunCtx, s: Seg) {
    rc.pieces[rc.pieces.length - 1].push(s);
  }

  private suppressed(): boolean {
    return this.fields.some((f) => f.phase === "code" || f.kind === "PAGE" || f.kind === "NUMPAGES");
  }

  private fieldHref(): string | undefined {
    for (let i = this.fields.length - 1; i >= 0; i--) if (this.fields[i].href) return this.fields[i].href;
    return undefined;
  }

  private run(r: XEl, rc: RunCtx, href: string | undefined) {
    const rPrEl = kid(r, "w:rPr");
    const direct = this.parseRPr(rPrEl);
    let rStyle = attr(kid(rPrEl, "w:rStyle"), "w:val");
    if (rc.inLink && rStyle && (this.styles.get(rStyle)?.name ?? "").toLowerCase().includes("hyperlink")) rStyle = undefined;
    const eff: RPr = { ...rc.paraRun, ...this.styleR(rStyle, false), ...direct };
    if (eff.vanish) return;
    const fmt = (h: string | undefined): Fmt => this.diffFmt(eff, rc.baseRun, h, rc.ctx.headerCell);

    for (const c of kids(r)) {
      const linkHref = this.fieldHref() ?? href;
      switch (c.name) {
        case "w:t":
          if (!this.suppressed()) this.push(rc, { text: textOf(c), fmt: fmt(linkHref) });
          break;
        case "w:tab": if (!this.suppressed()) this.push(rc, { html: '<span data-type="tab"></span>', fmt: {} }); break;
        case "w:br":
          if (this.suppressed()) break;
          if (c.attrs["w:type"] === "page") {
            if (rc.ctx.inCell || rc.ctx.inList) break;
            rc.pieces.push([]);
          } else if (c.attrs["w:type"] !== "column") this.push(rc, { html: "<br>", fmt: {} });
          break;
        case "w:cr": if (!this.suppressed()) this.push(rc, { html: "<br>", fmt: {} }); break;
        case "w:noBreakHyphen": if (!this.suppressed()) this.push(rc, { text: "‑", fmt: fmt(linkHref) }); break;
        case "w:sym": {
          const ch = parseInt(c.attrs["w:char"] ?? "", 16);
          if (Number.isFinite(ch) && !this.suppressed()) this.push(rc, { text: symbolChar(ch, c.attrs["w:font"]), fmt: fmt(linkHref) });
          break;
        }
        case "w:drawing": if (!this.suppressed()) this.drawing(c, rc); break;
        case "w:pict": if (!this.suppressed()) this.pict(c, rc); break;
        case "w:object": this.warnings.add("objectes incrustats"); break;
        case "mc:AlternateContent": {
          const choice = kid(c, "mc:Choice");
          const fallback = kid(c, "mc:Fallback");
          const src = choice && (find(choice, "w:drawing") || find(choice, "w:pict")) ? choice : fallback;
          if (src) this.run({ name: "w:r", attrs: {}, children: [...(rPrEl ? [rPrEl] : []), ...kids(src)] }, rc, href);
          break;
        }
        case "w:footnoteReference": case "w:endnoteReference": {
          const map = c.name === "w:footnoteReference" ? this.footnotes : this.endnotes;
          const text = map.get(c.attrs["w:id"] ?? "") ?? "";
          this.push(rc, { html: `<sup data-type="footnote" data-text="${escapeAttr(text)}"></sup>`, fmt: {} });
          break;
        }
        case "w:fldChar": {
          const t = c.attrs["w:fldCharType"];
          if (t === "begin") this.fields.push({ instr: "", phase: "code", kind: "" });
          else if (t === "separate" || t === "end") {
            const f = this.fields[this.fields.length - 1];
            if (!f) break;
            if (f.phase === "code") {
              const k = fieldKind(f.instr.trim());
              f.kind = k.kind;
              f.href = k.href;
              f.phase = "result";
              if (k.kind === "PAGE") this.push(rc, { html: '<span data-type="page-number"></span>', fmt: {} });
              if (k.kind === "NUMPAGES") this.push(rc, { html: '<span data-type="page-count"></span>', fmt: {} });
            }
            if (t === "end") this.fields.pop();
          }
          break;
        }
        case "w:instrText": {
          const f = this.fields[this.fields.length - 1];
          if (f && f.phase === "code") f.instr += textOf(c);
          break;
        }
        default: break;
      }
    }
  }

  private diffFmt(eff: RPr, base: RPr, href: string | undefined, headerCell?: boolean): Fmt {
    const f: Fmt = {};
    if (eff.b && !base.b && !headerCell) f.strong = true;
    if (eff.i && !base.i) f.em = true;
    if (eff.u && !base.u) f.u = true;
    if (eff.strike && !base.strike) f.s = true;
    if (eff.va === "sub") f.sub = true;
    if (eff.va === "sup") f.sup = true;
    if (eff.hl && eff.hl !== base.hl) f.mark = eff.hl;
    const span: string[] = [];
    if (eff.color && eff.color !== base.color && !(href && eff.color === "#0563C1")) span.push(`color: ${eff.color}`);
    if (eff.font && eff.font !== base.font) span.push(`font-family: ${eff.font.includes(" ") ? `"${eff.font}"` : eff.font}`);
    if (eff.size && eff.size !== base.size) span.push(`font-size: ${eff.size}pt`);
    if (eff.caps && !base.caps) span.push("text-transform: uppercase");
    if (eff.smallCaps && !base.smallCaps) span.push("font-variant: small-caps");
    if (span.length) f.span = span.join("; ");
    if (href) f.href = href;
    return f;
  }

  private imageSrc(rid: string | undefined, rels: Rels): string | null {
    if (!rid) return null;
    const rel = rels[rid];
    if (!rel || rel.external) return null;
    const src = this.media.get(rel.target);
    if (!src) return null;
    if (/x-emf|x-wmf|tiff/.test(src.slice(0, 30))) { this.warnings.add("imatges en format EMF/WMF/TIFF"); return null; }
    return src;
  }

  private drawing(d: XEl, rc: RunCtx) {
    const cont = kid(d, "wp:inline") ?? kid(d, "wp:anchor");
    if (!cont) return;
    const gd = find(cont, "a:graphicData");
    const uri = gd?.attrs.uri ?? "";
    if (uri.includes("chart")) { this.warnings.add("gràfics"); this.push(rc, { text: "[Gràfic]", fmt: { em: true } }); return; }
    if (uri.includes("diagram")) { this.warnings.add("diagrames SmartArt"); this.push(rc, { text: "[Diagrama]", fmt: { em: true } }); return; }
    const txbx = find(cont, "w:txbxContent");
    if (txbx) {
      this.warnings.add("quadres de text (es converteixen en text normal)");
      rc.extra.push(this.convertBlocks(txbx, rc.rels, { inCell: true }));
      return;
    }
    const blips = findAll(cont, "a:blip");
    if (!blips.length) { if (uri.includes("wordprocessingShape") || uri.includes("Group")) this.warnings.add("formes i dibuixos"); return; }
    if (blips.length > 1) this.warnings.add("formes i dibuixos");
    const ext = kid(cont, "wp:extent");
    const w = Math.round(emuToPx(num(ext?.attrs.cx) ?? 0));
    const h = Math.round(emuToPx(num(ext?.attrs.cy) ?? 0));
    const docPr = kid(cont, "wp:docPr");
    const alt = docPr?.attrs.descr || docPr?.attrs.title || "";
    let align = "";
    if (cont.name === "wp:anchor") {
      const wrapsText = !!(kid(cont, "wp:wrapSquare") || kid(cont, "wp:wrapTight") || kid(cont, "wp:wrapThrough"));
      const posH = kid(cont, "wp:positionH");
      const al = textOf(kid(posH, "wp:align")).trim();
      const off = num(textOf(kid(posH, "wp:posOffset")).trim());
      if (wrapsText) {
        if (al === "right" || al === "outside") align = "float-right";
        else if (al === "center") align = "";
        else if (!al && off !== undefined && emuToPx(off) > this.contentWidthPx / 2) align = "float-right";
        else align = "float-left";
      }
    }
    for (const blip of blips.slice(0, 1)) {
      const src = this.imageSrc(blip.attrs["r:embed"], rc.rels);
      if (!src) continue;
      this.push(rc, { html: imgTag(src, w, h, alt, align), fmt: {} });
    }
  }

  private pict(pc: XEl, rc: RunCtx) {
    const tp = findAll(pc, "v:textpath").find((t) => t.attrs.string);
    if (tp) { if (!this.watermark) this.watermark = tp.attrs.string; rc.skipEmpty = true; return; }
    const rect = find(pc, "v:rect");
    if (rect && rect.attrs["o:hr"] === "t") { rc.extra.push("<hr>"); return; }
    const txbx = find(pc, "w:txbxContent");
    if (txbx) {
      this.warnings.add("quadres de text (es converteixen en text normal)");
      rc.extra.push(this.convertBlocks(txbx, rc.rels, { inCell: true }));
      return;
    }
    const imgData = find(pc, "v:imagedata");
    if (imgData) {
      const src = this.imageSrc(imgData.attrs["r:id"], rc.rels);
      if (!src) return;
      const shape = find(pc, "v:shape");
      const st: Record<string, string> = {};
      for (const part of (shape?.attrs.style ?? "").split(";")) {
        const [k, v] = part.split(":");
        if (k && v) st[k.trim()] = v.trim();
      }
      const toPx = (v?: string) => (v ? (v.endsWith("pt") ? parseFloat(v) * (96 / 72) : v.endsWith("in") ? parseFloat(v) * 96 : parseFloat(v)) : 0);
      this.push(rc, { html: imgTag(src, Math.round(toPx(st.width)), Math.round(toPx(st.height)), imgData.attrs["o:title"] ?? "", ""), fmt: {} });
      return;
    }
    if (findAll(pc, "v:shape").length || find(pc, "v:group")) this.warnings.add("formes i dibuixos");
  }

  private table(tbl: XEl, rels: Rels): string {
    const tblPr = kid(tbl, "w:tblPr");
    const styleId = attr(kid(tblPr, "w:tblStyle"), "w:val");
    const directB = kid(tblPr, "w:tblBorders");
    let visible: boolean | undefined = directB ? bordersVisible(directB) : undefined;
    if (visible === undefined) for (const s of this.chain(styleId)) if (s.tblBorders !== undefined) visible = s.tblBorders;
    const anyCellBorders = !!find(tbl, "w:tcBorders") && findAll(tbl, "w:tcBorders").some((b) => bordersVisible(b));
    const borders = visible || anyCellBorders ? "" : ' data-borders="none"';
    if (++this.tableDepth > MAX_TABLE_DEPTH) throw new DocumentTooComplexError("El document té massa taules niades");
    try {
      return this.tableInner(tbl, rels, borders);
    } finally {
      this.tableDepth--;
    }
  }

  private tableInner(tbl: XEl, rels: Rels, borders: string): string {
    let grid = kids(kid(tbl, "w:tblGrid"), "w:gridCol").slice(0, MAX_COLS).map((g) => twipToPx(Math.min(1e6, Math.abs(num(g.attrs["w:w"]) ?? 0))));

    interface Cell { col: number; span: number; rowspan: number; html: string; bg?: string; valign?: string; th: boolean; wPx?: number }
    const rows: { cells: Cell[] }[] = [];
    const owner: Cell[] = [];
    for (const tr of kids(tbl, "w:tr")) {
      const trPr = kid(tr, "w:trPr");
      const header = !!onOff(kid(trPr, "w:tblHeader"));
      let col = clampInt(attr(kid(trPr, "w:gridBefore"), "w:val"), 0, MAX_SPAN, 0);
      const row: { cells: Cell[] } = { cells: [] };
      const tcs: XEl[] = [];
      for (const c of kids(tr)) {
        if (c.name === "w:tc") tcs.push(c);
        else if (c.name === "w:sdt") tcs.push(...kids(kid(c, "w:sdtContent"), "w:tc"));
        else if (c.name === "w:customXml") tcs.push(...kids(c, "w:tc"));
      }
      for (const tc of tcs) {
        const tcPr = kid(tc, "w:tcPr");
        const span = clampInt(attr(kid(tcPr, "w:gridSpan"), "w:val"), 1, MAX_SPAN, 1);
        if (col + span > MAX_COLS) throw new DocumentTooComplexError("La taula té massa columnes");
        const vm = kid(tcPr, "w:vMerge");
        if (vm && vm.attrs["w:val"] !== "restart" && owner[col]) {
          if (owner[col].rowspan < 1000) owner[col].rowspan++;
          col += span;
          continue;
        }
        const fill = hex(attr(kid(tcPr, "w:shd"), "w:fill"));
        const va = attr(kid(tcPr, "w:vAlign"), "w:val");
        this.budget.addCells(1);
        const inner = this.convertBlocks(tc, rels, { inCell: true, headerCell: header });
        this.budget.addChars(inner.length);
        const cell: Cell = {
          col, span, rowspan: 1, html: inner || "<p></p>",
          bg: fill && fill !== "#FFFFFF" ? fill : undefined,
          valign: va === "center" ? "middle" : va === "bottom" ? "bottom" : undefined,
          th: header,
          wPx: attr(kid(tcPr, "w:tcW"), "w:type") === "dxa" ? twipToPx(num(attr(kid(tcPr, "w:tcW"), "w:w")) ?? 0) || undefined : undefined,
        };
        for (let i = col; i < col + span; i++) owner[i] = cell;
        row.cells.push(cell);
        col += span;
      }
      rows.push(row);
    }
    const nCols = Math.max(grid.length, ...rows.map((r) => r.cells.reduce((m, c) => Math.max(m, c.col + c.span), 0)));
    // Graella absent o simbòlica (alguns generadors escriuen gridCol w=100): es dedueix de les
    // amplades de cel·la (tcW) o es reparteix l'amplada del contingut a parts iguals
    if (grid.reduce((a, b) => a + b, 0) < this.contentWidthPx * 0.25) {
      const fromCells: number[] = [];
      for (const r of rows) for (const c of r.cells) if (c.span === 1 && c.wPx && !fromCells[c.col]) fromCells[c.col] = c.wPx;
      const ok = Array.from({ length: nCols }, (_, i) => fromCells[i]).every((w) => !!w);
      grid = ok
        ? Array.from({ length: nCols }, (_, i) => fromCells[i])
        : Array.from({ length: nCols }, () => this.contentWidthPx / Math.max(1, nCols));
    }
    while (grid.length < nCols) grid.push(Math.round(this.contentWidthPx / Math.max(1, nCols)));
    const total = grid.reduce((a, b) => a + b, 0);
    if (total > this.contentWidthPx * 1.02 && total > 0) grid = grid.map((w) => (w * this.contentWidthPx) / total);
    grid = grid.map((w) => Math.max(24, Math.round(w)));
    const colgroup = `<colgroup>${grid.slice(0, nCols).map((w) => `<col style="width: ${w}px">`).join("")}</colgroup>`;
    const body = rows.map((r) => `<tr>${r.cells.map((c) => {
      const tag = c.th ? "th" : "td";
      const widths = grid.slice(c.col, c.col + c.span).join(",");
      const st: string[] = [];
      if (c.bg) st.push(`background-color: ${c.bg}`);
      if (c.valign) st.push(`vertical-align: ${c.valign}`);
      return `<${tag} colspan="${c.span}" rowspan="${c.rowspan}" colwidth="${widths}"${c.bg ? ` data-background="${c.bg}"` : ""}${c.valign ? ` data-valign="${c.valign}"` : ""}${st.length ? ` style="${st.join("; ")}"` : ""}>${c.html}</${tag}>`;
    }).join("")}</tr>`).join("");
    return `<table${borders}>${colgroup}<tbody>${body}</tbody></table>`;
  }
}

interface RunCtx {
  rels: Rels;
  paraRun: RPr;
  baseRun: RPr;
  ctx: ParaCtx;
  pieces: Seg[][];
  extra: string[];
  inLink?: boolean;
  /** El paràgraf només contenia una filigrana: no s'emet si queda buit */
  skipEmpty?: boolean;
  onBookmark: (name: string) => void;
}

// ─── Utilitats ───────────────────────────────────────────────────────────────

const STYLE_NAME: Record<Kind, string> = {
  normal: "normal", title: "title", subtitle: "subtitle", h1: "heading 1", h2: "heading 2", h3: "heading 3",
  h4: "heading 4", h5: "heading 5", h6: "heading 6", quote: "quote", intenseQuote: "intense quote", code: "code",
};

function kindFromName(name: string, id: string): Kind | null {
  const n = name.toLowerCase().trim();
  let m = /^heading\s*([1-9])$/.exec(n);
  if (m) return `h${Math.min(6, parseInt(m[1], 10))}` as Kind;
  if (n === "title") return "title";
  if (n === "subtitle") return "subtitle";
  if (n === "quote") return "quote";
  if (n === "intense quote") return "intenseQuote";
  if (n === "code" || n === "html preformatted" || n === "source code" || n === "preformatted text" || n === "codi") return "code";
  m = /^(heading|t[ií]tol|t[ií]tulo|ttulo|titre|berschrift|überschrift)\s*([1-9])$/i.exec(id) ?? /^(t[ií]tol|t[ií]tulo|titre|überschrift)\s+([1-9])$/i.exec(n);
  if (m) return `h${Math.min(6, parseInt(m[2], 10))}` as Kind;
  return null;
}

function bordersVisible(b: XEl): boolean {
  const sides = kids(b);
  if (!sides.length) return false;
  return sides.some((s) => { const v = s.attrs["w:val"]; return v && v !== "nil" && v !== "none"; });
}

function formatNumber(n: number, fmt: string): string {
  const roman = (x: number) => {
    const t: [number, string][] = [[1000, "m"], [900, "cm"], [500, "d"], [400, "cd"], [100, "c"], [90, "xc"], [50, "l"], [40, "xl"], [10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"]];
    let out = "";
    for (const [v, s] of t) while (x >= v) { out += s; x -= v; }
    return out;
  };
  const letter = (x: number) => { let s = ""; while (x > 0) { x--; s = String.fromCharCode(97 + (x % 26)) + s; x = Math.floor(x / 26); } return s; };
  switch (fmt) {
    case "lowerRoman": return roman(n);
    case "upperRoman": return roman(n).toUpperCase();
    case "lowerLetter": return letter(n);
    case "upperLetter": return letter(n).toUpperCase();
    case "decimalZero": return n < 10 ? `0${n}` : String(n);
    case "none": return "";
    default: return String(n);
  }
}

function bulletCss(text: string): string {
  const c = text.trim()[0] ?? "";
  if (BULLET_SQUARE.has(c)) return "square";
  if (BULLET_CIRCLE.has(c)) return "circle";
  return "disc";
}

function fieldKind(instr: string): { kind: string; href?: string } {
  const word = instr.split(/\s+/)[0]?.toUpperCase() ?? "";
  if (word === "PAGE") return { kind: "PAGE" };
  if (word === "NUMPAGES" || word === "SECTIONPAGES") return { kind: "NUMPAGES" };
  if (word === "HYPERLINK") {
    const anchor = /\\l\s+"([^"]+)"/.exec(instr);
    const url = /HYPERLINK\s+"([^"]+)"/i.exec(instr);
    return { kind: "HYPERLINK", href: anchor ? `#${anchor[1]}` : url?.[1] };
  }
  return { kind: word };
}

export function symbolChar(code: number, font?: string): string {
  let c = code >= 0xf000 ? code - 0xf000 : code;
  const f = (font ?? "").toLowerCase();
  if (f.includes("symbol")) {
    const map: Record<number, string> = { 0xb7: "•", 0xd8: "¬", 0xae: "→", 0xac: "←", 0xb1: "±", 0xb4: "×", 0xb8: "÷", 0xa3: "≤", 0xb3: "≥", 0xb9: "≠", 0xa5: "∞", 0x70: "π", 0x61: "α", 0x62: "β" };
    if (map[c]) return map[c];
  }
  if (f.includes("wingdings")) {
    const map: Record<number, string> = { 0xfc: "✓", 0xfb: "✗", 0xa8: "☐", 0xfe: "☒", 0x6e: "■", 0x6c: "●", 0xa7: "▪", 0xe0: "→", 0x4a: "☺" };
    if (map[c]) return map[c];
  }
  if (c < 0x20) c = 0x20;
  return String.fromCodePoint(c);
}

function imgTag(src: string, w0: number, h0: number, alt: string, align: string): string {
  const k = Math.max(w0, h0) > MAX_IMAGE_PX ? MAX_IMAGE_PX / Math.max(w0, h0) : 1;
  const w = Math.round(w0 * k), h = Math.round(h0 * k);
  const size = w > 0 && h > 0 ? ` width="${w}" height="${h}"` : "";
  return `<img src="${src}"${size} alt="${escapeAttr(alt)}"${align ? ` data-align="${align}"` : ""}>`;
}

function paragraphPlainText(p: XEl): string {
  let s = "";
  const walk = (el: XEl) => {
    for (const c of kids(el)) {
      if (c.name === "w:t") s += textOf(c);
      else if (c.name === "w:tab") s += " ";
      else if (c.name === "w:footnoteRef" || c.name === "w:endnoteRef" || c.name === "w:del" || c.name === "w:instrText") continue;
      else walk(c);
    }
  };
  walk(p);
  return s;
}

function resolvePath(dir: string, target: string): string {
  if (target.startsWith("/")) return target.slice(1);
  const parts = (dir + target).split("/");
  const out: string[] = [];
  for (const p of parts) {
    if (p === "..") out.pop();
    else if (p !== "." && p !== "") out.push(p);
  }
  return out.join("/");
}

function sectToPage(sectPr: XEl | undefined): PageSetup {
  const pgSz = kid(sectPr, "w:pgSz");
  const mar = kid(sectPr, "w:pgMar");
  const w = num(pgSz?.attrs["w:w"]);
  const h = num(pgSz?.attrs["w:h"]);
  const mm = (v: string | undefined, d: number) => { const n = num(v); return n === undefined ? d : round(twipToMm(Math.abs(n)), 1); };
  return normalizePage({
    widthMm: w ? round(twipToMm(w), 1) : 210,
    heightMm: h ? round(twipToMm(h), 1) : 297,
    orientation: pgSz?.attrs["w:orient"] === "landscape" ? "landscape" : (w && h && w > h ? "landscape" : "portrait"),
    marginTopMm: mm(mar?.attrs["w:top"], 25),
    marginBottomMm: mm(mar?.attrs["w:bottom"], 25),
    marginLeftMm: mm(mar?.attrs["w:left"], 25),
    marginRightMm: mm(mar?.attrs["w:right"], 25),
    headerMm: mm(mar?.attrs["w:header"], 12.5),
    footerMm: mm(mar?.attrs["w:footer"], 12.5),
  });
}

/** Converteix un DOCX (JSZip ja validat contra zip bombs) a EditorDoc. */
export async function readDocx(zip: JSZipType): Promise<EditorDoc> {
  return new DocxReader(zip).convert();
}
