/**
 * Lector ODP (OpenDocument Presentation) → DeckModel. NOMÉS servidor.
 * Lectura de bon esforç: pàgines, marcs de text (amb estils de paràgraf i de
 * caràcter, llistes), imatges, formes bàsiques, línies, taules, grups, notes,
 * fons de pàgina (sòlid/degradat/imatge) i transicions senzilles.
 */

import type JSZipType from "jszip";
import {
  newId, normHex, round2, safeUrl, clampSlidePt,
  type Fill, type ImageElement, type LineStyle, type Paragraph, type RunStyle, type ShapeElement, type SlideElement,
  type SlideModel, type TableCell, type UnsupportedElement, type TableElement, type TextBody, type TextElement, type TextRun, type TransitionType, type HAlign,
} from "./model";
import { child, children, local, parseXml, textContent, type XNode } from "./xml";
import { imageToDataUri, mergeRuns, type ReadOptions, type ReadResult } from "./pptx-reader";

/** Converteix una longitud ODF a punts */
export function odfLen(v: string | undefined): number | undefined {
  if (!v) return undefined;
  const m = /^\s*(-?[\d.]+)\s*(cm|mm|in|pt|pc|px|%)?\s*$/.exec(v);
  if (!m) return undefined;
  const n = Number(m[1]);
  switch (m[2]) {
    case "cm": return n * 72 / 2.54;
    case "mm": return n * 72 / 25.4;
    case "in": return n * 72;
    case "pc": return n * 12;
    case "px": return n * 0.75;
    default: return n;
  }
}

type StyleMap = Map<string, XNode>;

class OdfStyles {
  styles: StyleMap = new Map();
  defaults: StyleMap = new Map();
  gradients = new Map<string, XNode>();
  images = new Map<string, XNode>();
  pageLayouts = new Map<string, XNode>();
  masters = new Map<string, XNode>();

  add(container: XNode | undefined) {
    for (const s of children(container)) {
      if (s.name === "style:style") this.styles.set(`${s.attrs["style:family"]}:${s.attrs["style:name"]}`, s);
      else if (s.name === "style:default-style") this.defaults.set(s.attrs["style:family"] ?? "", s);
      else if (s.name === "draw:gradient") this.gradients.set(s.attrs["draw:name"] ?? "", s);
      else if (s.name === "draw:fill-image") this.images.set(s.attrs["draw:name"] ?? "", s);
      else if (s.name === "style:page-layout") this.pageLayouts.set(s.attrs["style:name"] ?? "", s);
      else if (s.name === "style:presentation-page-layout") { /* res */ }
    }
  }

  /** Propietats combinades (default → pares → estil) d'un tipus de propietat */
  props(family: string, name: string | undefined, propTag: string): Record<string, string> {
    const chain: XNode[] = [];
    let cur = name ? this.styles.get(`${family}:${name}`) : undefined;
    let guard = 0;
    while (cur && guard++ < 20) {
      chain.unshift(cur);
      const parent = cur.attrs["style:parent-style-name"];
      cur = parent ? this.styles.get(`${family}:${parent}`) : undefined;
    }
    const out: Record<string, string> = {};
    const def = this.defaults.get(family);
    if (def) Object.assign(out, child(def, propTag)?.attrs ?? {});
    for (const s of chain) Object.assign(out, child(s, propTag)?.attrs ?? {});
    return out;
  }
}

interface OdpCtx {
  zip: JSZipType;
  st: OdfStyles;
  opts: ReadOptions;
  warnings: Set<string>;
  images: { path: string; set: (s: string, w?: number, h?: number) => void }[];
}

function color(v: string | undefined): string | undefined {
  return normHex(v);
}

function parseFillProps(ctx: OdpCtx, p: Record<string, string>, prefix = "draw:"): Fill | undefined {
  const kind = p[prefix + "fill"];
  if (kind === "none") return { type: "none" };
  if (kind === "solid" || (!kind && p[prefix + "fill-color"])) {
    const c = color(p[prefix + "fill-color"]);
    if (!c) return undefined;
    const op = p["draw:opacity"] ? parseFloat(p["draw:opacity"]) / 100 : undefined;
    return { type: "solid", color: c, ...(op !== undefined && op < 1 ? { alpha: op } : {}) };
  }
  if (kind === "gradient") {
    const g = ctx.st.gradients.get(p[prefix + "fill-gradient-name"] ?? "");
    if (!g) return undefined;
    const a = color(g.attrs["draw:start-color"]) ?? "#FFFFFF", b = color(g.attrs["draw:end-color"]) ?? "#000000";
    const ang = parseFloat(g.attrs["draw:angle"] ?? "0");
    const deg = /deg|rad/.test(g.attrs["draw:angle"] ?? "") ? ang : ang / 10;
    const style = g.attrs["draw:style"];
    const stops = style === "axial" ? [{ pos: 0, color: b }, { pos: 0.5, color: a }, { pos: 1, color: b }] : [{ pos: 0, color: a }, { pos: 1, color: b }];
    return { type: "gradient", kind: style === "radial" || style === "ellipsoid" ? "radial" : "linear", angle: (90 - deg + 360) % 360, stops };
  }
  if (kind === "bitmap") {
    const im = ctx.st.images.get(p[prefix + "fill-image-name"] ?? "");
    const href = im?.attrs["xlink:href"];
    if (!href) return undefined;
    const fill: Fill = { type: "image", src: "", mediaRef: href, mode: p["style:repeat"] === "repeat" ? "tile" : "stretch" };
    ctx.images.push({ path: href, set: (s) => { (fill as { src: string }).src = s; } });
    return fill;
  }
  return undefined;
}

function parseStroke(p: Record<string, string>): LineStyle | undefined {
  const s = p["draw:stroke"];
  if (s === "none") return undefined;
  if (!s && !p["svg:stroke-color"]) return undefined;
  const c = color(p["svg:stroke-color"]) ?? "#000000";
  const w = odfLen(p["svg:stroke-width"]) ?? 0.75;
  return { color: c, width: Math.max(0.5, round2(w)), ...(s === "dash" ? { dash: "dash" as const } : {}), ...(p["draw:marker-end"] ? { tail: "triangle" as const } : {}), ...(p["draw:marker-start"] ? { head: "triangle" as const } : {}) };
}

function textStyle(ctx: OdpCtx, name: string | undefined, family = "text"): RunStyle {
  const p = ctx.st.props(family, name, "style:text-properties");
  return textPropsToRun(p);
}

function textPropsToRun(p: Record<string, string>): RunStyle {
  const r: RunStyle = {};
  const sz = odfLen(p["fo:font-size"]);
  if (sz && !p["fo:font-size"]?.endsWith("%")) r.size = round2(sz);
  if (p["fo:font-weight"]) r.bold = p["fo:font-weight"] === "bold" || Number(p["fo:font-weight"]) >= 600;
  if (p["fo:font-style"]) r.italic = p["fo:font-style"] === "italic" || p["fo:font-style"] === "oblique";
  const u = p["style:text-underline-style"];
  if (u) r.underline = u !== "none";
  const lt = p["style:text-line-through-style"];
  if (lt) r.strike = lt !== "none";
  const c = color(p["fo:color"]);
  if (c) r.color = c;
  const bg = color(p["fo:background-color"]);
  if (bg) r.highlight = bg;
  const font = p["style:font-name"] ?? p["fo:font-family"];
  if (font) r.font = font.replace(/^['"]|['"]$/g, "");
  const pos = p["style:text-position"];
  if (pos) {
    if (pos.startsWith("super")) r.baseline = 30;
    else if (pos.startsWith("sub")) r.baseline = -25;
    else { const n = parseFloat(pos); if (n) r.baseline = n; }
  }
  if (p["fo:text-transform"] === "uppercase") r.caps = "all";
  if (p["fo:font-variant"] === "small-caps") r.caps = "small";
  if (p["fo:text-shadow"] && p["fo:text-shadow"] !== "none") r.shadow = true;
  return r;
}

function paraProps(ctx: OdpCtx, name: string | undefined): Omit<Paragraph, "runs"> {
  const p = ctx.st.props("paragraph", name, "style:paragraph-properties");
  const out: Omit<Paragraph, "runs"> = {};
  const a = p["fo:text-align"];
  if (a) out.align = (a === "center" ? "center" : a === "end" || a === "right" ? "right" : a === "justify" ? "justify" : "left") as HAlign;
  const mt = odfLen(p["fo:margin-top"]); if (mt) out.spaceBefore = round2(mt);
  const mb = odfLen(p["fo:margin-bottom"]); if (mb) out.spaceAfter = round2(mb);
  const lh = p["fo:line-height"];
  if (lh?.endsWith("%")) out.lineSpacing = parseFloat(lh) / 100;
  const ml = odfLen(p["fo:margin-left"]); if (ml) out.marginLeft = round2(ml);
  const ti = odfLen(p["fo:text-indent"]); if (ti) out.indent = round2(ti);
  return out;
}

/** Text d'un node de paràgraf ODF (text:p / text:h) amb els seus fragments */
function readRuns(ctx: OdpCtx, n: XNode, base: RunStyle, out: TextRun[], link?: string) {
  for (const c of n.children) {
    if (c.name === "#text") {
      const t = (c.value ?? "").replace(/\s+/g, " ");
      if (t) out.push({ text: t, ...base, ...(link ? { link } : {}) });
      continue;
    }
    switch (c.name) {
      case "text:span": readRuns(ctx, c, { ...base, ...textStyle(ctx, c.attrs["text:style-name"]) }, out, link); break;
      case "text:a": readRuns(ctx, c, base, out, safeUrl(c.attrs["xlink:href"])); break;
      case "text:s": out.push({ text: " ".repeat(Math.max(1, Math.min(200, Number(c.attrs["text:c"] ?? 1) || 1))), ...base }); break;
      case "text:tab": out.push({ text: "\t", ...base }); break;
      case "text:line-break": out.push({ text: "\n", ...base }); break;
      case "text:page-number": out.push({ text: textContent(c) || "1", field: "slidenum", ...base }); break;
      case "text:date": case "presentation:date-time": out.push({ text: textContent(c), field: "datetime", ...base }); break;
      default: readRuns(ctx, c, base, out, link);
    }
  }
}

function readTextContainer(ctx: OdpCtx, container: XNode | undefined, base: RunStyle, paras: Paragraph[], level = -1, listStyle?: string) {
  if (level > 16 || paras.length > 5000) return;
  for (const c of children(container)) {
    if (c.name === "text:p" || c.name === "text:h") {
      const pp = paraProps(ctx, c.attrs["text:style-name"]);
      const pst = { ...base, ...textStyle(ctx, c.attrs["text:style-name"], "paragraph") };
      const runs: TextRun[] = [];
      readRuns(ctx, c, pst, runs);
      // Retalla espais inicials/finals col·lapsats
      if (runs.length) { runs[0].text = runs[0].text.replace(/^ +/, ""); runs[runs.length - 1].text = runs[runs.length - 1].text.replace(/ +$/, ""); }
      const para: Paragraph = { ...pp, runs: mergeRuns(runs.filter((r) => r.text || r.field)), defaults: pst };
      if (level >= 0) {
        para.level = Math.min(8, level);
        const numbered = listStyle ? isNumberedList(ctx, listStyle, level) : false;
        para.bullet = numbered ? "number" : "bullet";
        if (!numbered) para.bulletChar = "•";
        para.marginLeft ??= 20 + level * 24;
        para.indent ??= -20;
      } else para.bullet = "none";
      paras.push(para);
    } else if (c.name === "text:list") {
      readTextContainer(ctx, c, base, paras, level + 1, c.attrs["text:style-name"] ?? listStyle);
    } else if (c.name === "text:list-item" || c.name === "text:list-header") {
      readTextContainer(ctx, c, base, paras, level, listStyle);
    }
  }
}

function isNumberedList(ctx: OdpCtx, name: string, level: number): boolean {
  void ctx; void level;
  return /num/i.test(name);
}

function frameRect(n: XNode): { x: number; y: number; w: number; h: number; rotation?: number } {
  const w = odfLen(n.attrs["svg:width"]) ?? 0, h = odfLen(n.attrs["svg:height"]) ?? 0;
  let x = odfLen(n.attrs["svg:x"]) ?? 0, y = odfLen(n.attrs["svg:y"]) ?? 0;
  let rotation: number | undefined;
  const tf = n.attrs["draw:transform"];
  if (tf) {
    let theta = 0, tx = x, ty = y;
    const rm = /rotate\s*\(\s*(-?[\d.eE+-]+)\s*\)/.exec(tf);
    if (rm) theta = Number(rm[1]);
    const tm = /translate\s*\(\s*([^\s,)]+)[\s,]+([^\s)]+)\s*\)/.exec(tf);
    if (tm) { tx = odfLen(tm[1]) ?? tx; ty = odfLen(tm[2]) ?? ty; }
    const cx = tx + (w / 2) * Math.cos(theta) + (h / 2) * Math.sin(theta);
    const cy = ty - (w / 2) * Math.sin(theta) + (h / 2) * Math.cos(theta);
    x = cx - w / 2; y = cy - h / 2;
    const deg = ((-theta * 180) / Math.PI) % 360;
    rotation = deg < 0 ? deg + 360 : deg;
    if (Math.abs(rotation) < 0.01) rotation = undefined;
  }
  return { x: round2(x), y: round2(y), w: round2(w), h: round2(h), ...(rotation ? { rotation: round2(rotation) } : {}) };
}

const CUSTOM_MAP: Record<string, string> = {
  rectangle: "rect", "round-rectangle": "roundRect", ellipse: "ellipse", circle: "ellipse", "isosceles-triangle": "triangle",
  "right-triangle": "rtTriangle", diamond: "diamond", parallelogram: "parallelogram", trapezoid: "trapezoid", pentagon: "pentagon",
  hexagon: "hexagon", octagon: "octagon", "star5": "star5", "star4": "star4", "star6": "star6", "star8": "star8", heart: "heart",
  "right-arrow": "rightArrow", "left-arrow": "leftArrow", "up-arrow": "upArrow", "down-arrow": "downArrow",
  "left-right-arrow": "leftRightArrow", "up-down-arrow": "upDownArrow", chevron: "chevron", "pentagon-right": "homePlate",
  cloud: "cloud", "lightning": "lightningBolt", sun: "sun", moon: "moon", smiley: "smileyFace", "flowchart-process": "flowChartProcess",
  "flowchart-decision": "flowChartDecision", "flowchart-terminator": "flowChartTerminator", "rectangular-callout": "wedgeRectCallout",
  "round-rectangular-callout": "wedgeRoundRectCallout", "round-callout": "wedgeEllipseCallout", cross: "plus", ring: "donut", "cube": "cube", can: "can",
  "mso-spt100": "rect", "ooxml-rect": "rect",
};

async function readShapes(ctx: OdpCtx, container: XNode | undefined, out: SlideElement[], inherited: boolean, groupId?: string, depth = 0) {
  if (depth > 32) return;
  for (const n of children(container)) {
    const el = await readShape(ctx, n, out, inherited, groupId, depth);
    if (el) {
      if (inherited) { el.inherited = true; el.locked = true; }
      if (groupId) el.groupId = groupId;
      out.push(el);
    }
  }
}

async function readShape(ctx: OdpCtx, n: XNode, out: SlideElement[], inherited: boolean, groupId?: string, depth = 0): Promise<SlideElement | null> {
  const styleName = n.attrs["draw:style-name"] ?? n.attrs["presentation:style-name"];
  const family = n.attrs["presentation:style-name"] && !n.attrs["draw:style-name"] ? "presentation" : "graphic";
  const gp = ctx.st.props(family, styleName, "style:graphic-properties");
  const baseRun: RunStyle = { size: 18, color: "#000000", font: "Liberation Sans", ...textPropsToRun(ctx.st.props(family, styleName, "style:text-properties")) };
  const pcls = n.attrs["presentation:class"];
  if (inherited && pcls) return null;
  if (n.attrs["presentation:placeholder"] === "true") return null;
  const name = n.attrs["draw:name"];

  const textOf = (box: XNode | undefined, pres?: boolean): TextBody => {
    const paras: Paragraph[] = [];
    readTextContainer(ctx, box, baseRun, paras);
    const va = gp["draw:textarea-vertical-align"];
    const pad = (k: string, d: number) => { const v = odfLen(gp[`fo:padding-${k}`]); return v === undefined ? d : round2(v); };
    const tb: TextBody = {
      paragraphs: paras.length ? paras : [{ runs: [], bullet: "none", defaults: baseRun }],
      vAlign: va === "middle" ? "middle" : va === "bottom" ? "bottom" : "top",
      insets: { l: pad("left", 7.2), t: pad("top", 3.6), r: pad("right", 7.2), b: pad("bottom", 3.6) },
      autofit: gp["draw:fit-to-size"] === "shrink-to-fit" || gp["style:shrink-to-fit"] === "true" ? "shrink" : gp["draw:auto-grow-height"] === "true" && !pres ? "resize" : "none",
      wrap: gp["fo:wrap-option"] !== "no-wrap",
    };
    const ha = ctx.st.props(family, styleName, "style:paragraph-properties")["fo:text-align"];
    if (ha) tb.paragraphs.forEach((p) => { p.align ??= ha === "center" ? "center" : ha === "end" ? "right" : ha === "justify" ? "justify" : "left"; });
    return tb;
  };

  switch (n.name) {
    case "draw:frame": {
      const r = frameRect(n);
      const img = child(n, "draw:image");
      const box = child(n, "draw:text-box");
      const table = child(n, "table:table");
      const obj = child(n, "draw:object") ?? child(n, "draw:object-ole");
      if (table) return readOdfTable(ctx, table, r, name);
      if (obj) {
        // Gràfics/fórmules incrustats: la imatge de substitució (ObjectReplacements, sovint SVM) només com a previsualització
        ctx.warnings.add("Els objectes incrustats (gràfics, fórmules…) de l'ODP no es poden editar");
        const el: UnsupportedElement = { type: "unsupported", id: newId(), ...r, kind: "chart", label: "Objecte incrustat", ...(name ? { name } : {}) };
        const href = img?.attrs["xlink:href"];
        if (href && !/^https?:/i.test(href)) ctx.images.push({ path: href, set: (src) => { el.previewSrc = src; } });
        return el;
      }
      if (img) {
        const href = img.attrs["xlink:href"];
        // Una imatge pot tenir alternatives (SVG + PNG): es prefereix la primera compatible
        const alts = children(n, "draw:image").map((i) => i.attrs["xlink:href"]).filter(Boolean) as string[];
        const pick = alts.find((a) => /\.(png|jpe?g|gif|svg|webp|bmp|tiff?)$/i.test(a)) ?? href;
        const el: ImageElement = { type: "image", id: newId(), ...r, src: "", ...(pick && !/^https?:/i.test(pick) ? { mediaRef: pick } : {}) };
        if (name) el.name = name;
        const title = textContent(child(n, "svg:title")) || textContent(child(n, "svg:desc"));
        if (title) el.alt = title;
        if (pick && !/^https?:/i.test(pick)) ctx.images.push({ path: pick, set: (s, w, h) => { el.src = s; if (w) el.naturalW = w; if (h) el.naturalH = h; } });
        return el;
      }
      if (box) {
        const text = textOf(box, !!pcls);
        const fill = parseFillProps(ctx, gp) ?? { type: "none" };
        const line = parseStroke(gp);
        const el: TextElement = { type: "text", id: newId(), ...r, geometry: "rect", fill, ...(line ? { line } : {}), text };
        if (pcls === "title") el.placeholder = "title";
        else if (pcls === "subtitle") el.placeholder = "subTitle";
        else if (pcls === "outline") el.placeholder = "body";
        if (name) el.name = name;
        return el;
      }
      return null;
    }
    case "draw:custom-shape":
    case "draw:rect":
    case "draw:ellipse":
    case "draw:circle":
    case "draw:polygon":
    case "draw:path":
    case "draw:regular-polygon": {
      const r = frameRect(n);
      let geometry = "rect";
      if (n.name === "draw:ellipse" || n.name === "draw:circle") geometry = "ellipse";
      else if (n.name === "draw:rect" && n.attrs["draw:corner-radius"]) geometry = "roundRect";
      else if (n.name === "draw:custom-shape") {
        const t = child(n, "draw:enhanced-geometry")?.attrs["draw:type"] ?? "rectangle";
        geometry = CUSTOM_MAP[t] ?? (t.startsWith("ooxml-") ? t.slice(6) : "rect");
      }
      const fill = parseFillProps(ctx, gp) ?? { type: "solid", color: "#729FCF" };
      const line = parseStroke(gp) ?? (gp["draw:stroke"] === "none" ? undefined : { color: "#3465A4", width: 0.75 });
      const hasText = children(n).some((c) => c.name === "text:p" || c.name === "text:list");
      const el: ShapeElement = { type: "shape", id: newId(), ...r, geometry, fill, ...(line ? { line } : {}), ...(hasText ? { text: textOf(n) } : {}) };
      if (el.text) el.text.vAlign = gp["draw:textarea-vertical-align"] === "top" ? "top" : gp["draw:textarea-vertical-align"] === "bottom" ? "bottom" : "middle";
      if (el.text) el.text.paragraphs.forEach((p) => { p.align ??= "center"; });
      if (name) el.name = name;
      return el;
    }
    case "draw:line":
    case "draw:connector": {
      const x1 = odfLen(n.attrs["svg:x1"]) ?? 0, y1 = odfLen(n.attrs["svg:y1"]) ?? 0;
      const x2 = odfLen(n.attrs["svg:x2"]) ?? 0, y2 = odfLen(n.attrs["svg:y2"]) ?? 0;
      const line = parseStroke(gp) ?? { color: "#000000", width: 0.75 };
      const el: ShapeElement = {
        type: "shape", id: newId(), x: round2(Math.min(x1, x2)), y: round2(Math.min(y1, y2)), w: round2(Math.abs(x2 - x1)), h: round2(Math.abs(y2 - y1)),
        geometry: "line", fill: { type: "none" }, line, ...(x2 < x1 ? { flipH: true } : {}), ...(y2 < y1 ? { flipV: true } : {}),
      };
      return el;
    }
    case "draw:g": {
      const gid = groupId ?? (inherited ? undefined : newId("g"));
      await readShapes(ctx, n, out, inherited, gid, depth + 1);
      return null;
    }
    default:
      return null;
  }
}

function readOdfTable(ctx: OdpCtx, table: XNode, r: { x: number; y: number; w: number; h: number }, name?: string): TableElement {
  const colDefs: number[] = [];
  for (const c of children(table, "table:table-column")) {
    const rep = Number(c.attrs["table:number-columns-repeated"] ?? 1);
    const w = odfLen(ctx.st.props("table-column", c.attrs["table:style-name"], "style:table-column-properties")["style:column-width"]);
    for (let i = 0; i < Math.min(rep, 64); i++) colDefs.push(w ?? 0);
  }
  const rowsN: XNode[] = [];
  const collect = (n: XNode) => {
    for (const c of children(n)) {
      if (c.name === "table:table-row") rowsN.push(c);
      else if (c.name === "table:table-rows" || c.name === "table:table-header-rows") collect(c);
    }
  };
  collect(table);
  const rows = rowsN.map((tr) => {
    const h = odfLen(ctx.st.props("table-row", tr.attrs["table:style-name"], "style:table-row-properties")["style:row-height"]) ?? 0;
    const cells: TableCell[] = [];
    for (const tc of children(tr)) {
      if (tc.name !== "table:table-cell" && tc.name !== "table:covered-table-cell") continue;
      const cp = ctx.st.props("table-cell", tc.attrs["table:style-name"], "style:graphic-properties");
      const cp2 = ctx.st.props("table-cell", tc.attrs["table:style-name"], "style:table-cell-properties");
      const paras: Paragraph[] = [];
      readTextContainer(ctx, tc, { size: 14, color: "#000000" }, paras);
      const cell: TableCell = { text: { paragraphs: paras.length ? paras : [{ runs: [] }], vAlign: "top", insets: { l: 5, t: 3, r: 5, b: 3 } } };
      const fill = parseFillProps(ctx, cp) ?? (color(cp2["fo:background-color"]) ? { type: "solid" as const, color: color(cp2["fo:background-color"])! } : undefined);
      if (fill && fill.type !== "none") cell.fill = fill;
      const span = Number(tc.attrs["table:number-columns-spanned"] ?? 1); if (span > 1) cell.gridSpan = span;
      const rspan = Number(tc.attrs["table:number-rows-spanned"] ?? 1); if (rspan > 1) cell.rowSpan = rspan;
      if (tc.name === "table:covered-table-cell") cell.merged = true;
      const bd = cp2["fo:border"];
      if (bd && bd !== "none") {
        const m = /([\d.]+\w+)\s+\w+\s+(#[0-9a-f]{6})/i.exec(bd);
        const b = m ? { color: color(m[2]) ?? "#000000", width: odfLen(m[1]) ?? 0.75 } : { color: "#000000", width: 0.75 };
        cell.borders = { l: b, r: b, t: b, b };
      }
      const rep = Math.min(64, Number(tc.attrs["table:number-columns-repeated"] ?? 1));
      for (let i = 0; i < rep; i++) cells.push(i ? JSON.parse(JSON.stringify(cell)) as TableCell : cell);
    }
    return { h, cells };
  });
  const nCols = Math.max(colDefs.length, ...rows.map((x) => x.cells.length), 1);
  const known = colDefs.slice(0, nCols).reduce((a, b) => a + b, 0);
  const cols = Array.from({ length: nCols }, (_, i) => colDefs[i] || (r.w - known) / Math.max(1, nCols - colDefs.filter(Boolean).length) || r.w / nCols);
  const totalH = rows.reduce((a, b) => a + b.h, 0);
  rows.forEach((row) => {
    if (!row.h) row.h = Math.max(18, (r.h - totalH) / Math.max(1, rows.filter((x) => !x.h).length));
    while (row.cells.length < nCols) row.cells.push({ text: { paragraphs: [{ runs: [] }] } });
  });
  return { type: "table", id: newId(), ...r, cols: cols.map(round2), rows, ...(name ? { name } : {}) };
}

const ODP_TRANSITIONS: Record<string, TransitionType> = {
  fade: "fade", fadeColor: "fade", barWipe: "wipe", pushWipe: "push", slideWipe: "cover", irisWipe: "zoom", zoom: "zoom",
  dissolve: "dissolve", barnDoorWipe: "split", clockWipe: "wipe", fourBoxWipe: "zoom", ellipseWipe: "zoom", waterfallWipe: "wipe",
  random: "fade", none: "none",
};

function pageBackground(ctx: OdpCtx, styleName: string | undefined): { fill?: Fill; hidden?: boolean; transition?: SlideModel["transition"] } {
  if (!styleName) return {};
  const p = ctx.st.props("drawing-page", styleName, "style:drawing-page-properties");
  const fill = parseFillProps(ctx, p);
  const out: { fill?: Fill; hidden?: boolean; transition?: SlideModel["transition"] } = {};
  if (fill && fill.type !== "none") out.fill = fill;
  if (p["presentation:visibility"] === "hidden") out.hidden = true;
  const t = p["smil:type"] ?? p["presentation:transition-type"];
  if (t) {
    const type = ODP_TRANSITIONS[t] ?? "fade";
    const dur = p["presentation:transition-speed"] === "fast" ? 500 : p["presentation:transition-speed"] === "slow" ? 1000 : 750;
    const smilDur = /^([\d.]+)s$/.exec(p["smil:dur"] ?? "");
    if (type !== "none") out.transition = { type, durationMs: smilDur ? Math.round(Number(smilDur[1]) * 1000) : dur };
  }
  return out;
}

export async function readOdp(zip: JSZipType, opts: ReadOptions): Promise<ReadResult> {
  const contentTxt = await zip.file("content.xml")?.async("string");
  if (!contentTxt) throw new Error("No és una presentació ODP vàlida");
  const content = parseXml(contentTxt);
  const stylesTxt = await zip.file("styles.xml")?.async("string");
  const styles = stylesTxt ? parseXml(stylesTxt) : null;
  const st = new OdfStyles();
  st.add(child(styles, "office:styles"));
  st.add(child(styles, "office:automatic-styles"));
  st.add(child(content, "office:automatic-styles"));
  st.add(child(content, "office:styles"));
  for (const m of children(child(styles, "office:master-styles"), "style:master-page")) st.masters.set(m.attrs["style:name"] ?? "", m);

  const ctx: OdpCtx = { zip, st, opts, warnings: new Set(), images: [] };
  const pres = child(child(content, "office:body"), "office:presentation");
  const pages = children(pres, "draw:page");

  // Mida de la diapositiva (page-layout del primer patró)
  let widthPt = 720, heightPt = 405;
  const firstMaster = st.masters.get(pages[0]?.attrs["draw:master-page-name"] ?? "") ?? [...st.masters.values()][0];
  const pl = firstMaster ? st.pageLayouts.get(firstMaster.attrs["style:page-layout-name"] ?? "") : [...st.pageLayouts.values()][0];
  const plp = child(pl, "style:page-layout-properties")?.attrs ?? {};
  const pw = odfLen(plp["fo:page-width"]), ph = odfLen(plp["fo:page-height"]);
  if (pw && ph) { widthPt = round2(clampSlidePt(pw, 720)); heightPt = round2(clampSlidePt(ph, 405)); }

  const max = opts.mode === "preview" ? opts.maxSlides ?? 300 : opts.maxSlides ?? Infinity;
  const truncated = pages.length > max;
  const slides: SlideModel[] = [];
  const masterCache = new Map<string, { elements: SlideElement[]; bg?: Fill }>();
  const pageMasters: string[] = [];

  for (const page of pages.slice(0, max)) {
    const mname = page.attrs["draw:master-page-name"] ?? "";
    let master = masterCache.get(mname);
    if (!master) {
      const mp = st.masters.get(mname);
      const els: SlideElement[] = [];
      if (mp) await readShapes(ctx, mp, els, true);
      master = { elements: els, bg: pageBackground(ctx, mp?.attrs["draw:style-name"]).fill };
      masterCache.set(mname, master);
    }
    const elements: SlideElement[] = [];
    await readShapes(ctx, page, elements, false);
    const bg = pageBackground(ctx, page.attrs["draw:style-name"]);
    const notesNode = child(page, "presentation:notes");
    let notes: string | undefined;
    if (notesNode) {
      const frame = children(notesNode, "draw:frame").find((f) => f.attrs["presentation:class"] === "notes");
      const paras: Paragraph[] = [];
      readTextContainer(ctx, child(frame, "draw:text-box"), {}, paras);
      notes = paras.map((p) => p.runs.map((r) => r.text).join("")).join("\n").trim() || undefined;
    }
    const slide: SlideModel = {
      id: newId("s"),
      elements,
      ...(bg.fill ?? master.bg ? { background: bg.fill ?? master.bg } : {}),
      ...(notes ? { notes } : {}),
      ...(bg.hidden ? { hidden: true } : {}),
      ...(bg.transition ? { transition: bg.transition } : {}),
      ...(page.attrs["draw:name"] && !/^(page|diapositiva|slide)\s*\d+$/i.test(page.attrs["draw:name"]) ? { name: page.attrs["draw:name"] } : {}),
    };
    slides.push(slide);
    pageMasters.push(mname);
  }

  // Imatges
  const maxPx = opts.mode === "preview" ? 1600 : 2000;
  const cache = new Map<string, { src: string; w?: number; h?: number; pixels?: number } | null>();
  let pixelsUsed = 0;
  for (const im of ctx.images) {
    let r = cache.get(im.path);
    if (r === undefined) {
      const f = zip.file(im.path.replace(/^\.\//, ""));
      const bytes = f ? await f.async("uint8array") : null;
      const ext = (/\.([a-z0-9]+)$/i.exec(im.path)?.[1] ?? "").toLowerCase();
      r = bytes && pixelsUsed < 400_000_000 ? await imageToDataUri(bytes, ext, maxPx) : null;
      if (r) pixelsUsed += r.pixels ?? 0;
      if (!r && bytes) ctx.warnings.add("Algunes imatges (EMF/WMF/SVM) no es poden mostrar al navegador");
      cache.set(im.path, r);
    }
    if (r) im.set(r.src, r.w, r.h);
  }
  // Elements del patró: es cloneu un cop carregades les imatges (si no, les còpies quedarien sense dades)
  slides.forEach((s, i) => {
    const m = masterCache.get(pageMasters[i]);
    if (m?.elements.length) s.elements = [...m.elements.map((e) => ({ ...(JSON.parse(JSON.stringify(e)) as SlideElement), id: newId() })), ...s.elements];
  });
  // Els mediaRef d'ODP poden començar per "./"
  for (const s of slides) for (const el of s.elements) if (el.type === "image" && el.mediaRef) el.mediaRef = el.mediaRef.replace(/^\.\//, "");

  const meta = await zip.file("meta.xml")?.async("string");
  const title = meta ? textContent(findFirst(parseXml(meta), "dc:title")).trim() || undefined : undefined;
  ctx.warnings.add("Les presentacions ODP es llegeixen amb una fidelitat aproximada");
  return { deck: { widthPt, heightPt, slides, title }, truncated, warnings: [...ctx.warnings] };
}

function findFirst(n: XNode, name: string): XNode | undefined {
  for (const c of children(n)) {
    if (c.name === name || local(c.name) === local(name)) return c;
    const f = findFirst(c, name);
    if (f) return f;
  }
  return undefined;
}
