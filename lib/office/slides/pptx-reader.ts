/**
 * Lector PPTX → DeckModel. NOMÉS servidor (fa servir JSZip i, opcionalment, sharp).
 *
 * Resol l'herència OOXML: placeholders de diapositiva → disseny (layout) → patró
 * (master) per a posició, cos de text i estils de llista; colors del tema
 * (schemeClr amb lumMod/lumOff/tint/shade/alpha), tipus de lletra +mj/+mn,
 * estils de forma (p:style fillRef/lnRef/fontRef) i fons. Tot es "aplana" al
 * model (valors explícits) perquè el client i l'escriptor no depenguin del patró.
 */

import type JSZipType from "jszip";
import {
  DEFAULT_THEME, emuToPt, newId, normHex, safeUrl, clampSlidePt,
  type Animation, type AnimationType, type ArrowKind, type CustomPath, type DashType, type DeckModel, type DeckTheme, type Fill,
  type GradientStop, type ImageElement, type Insets, type LineStyle, type NumberScheme, type Paragraph, type PlaceholderType,
  type RunStyle, type Shadow, type ShapeProps, type SlideElement, type SlideModel, type TableCell, type TableElement, type TextBody,
  type TextRun, type Transition, type TransitionType, type UnsupportedElement, type CellBorder,
} from "./model";
import { attrNum, child, children, find, findAll, local, parseXml, path as xpath, serializeXml, textContent, type XNode } from "./xml";
import { chartToSvg, parseChartXml, svgDataUri } from "./chart-preview";
import { THEMES } from "./templates";

export interface ReadOptions {
  mode: "edit" | "preview";
  /** Màxim de diapositives (preview) */
  maxSlides?: number;
}

export interface ReadResult { deck: DeckModel; truncated: boolean; warnings: string[] }

// ─── Utilitats de paquet ─────────────────────────────────────────────────────

const REL_NS_TYPES = {
  slide: "/slide",
  layout: "/slideLayout",
  master: "/slideMaster",
  theme: "/theme",
  notes: "/notesSlide",
  image: "/image",
  hyperlink: "/hyperlink",
  chart: "/chart",
  diagramDrawing: "/diagramDrawing",
};

interface Rel { id: string; type: string; target: string; external: boolean }

function dirname(p: string): string {
  const i = p.lastIndexOf("/");
  return i < 0 ? "" : p.slice(0, i);
}

export function resolvePath(base: string, target: string): string {
  if (target.startsWith("/")) return target.slice(1);
  const parts = (base ? base.split("/") : []);
  for (const seg of target.split("/")) {
    if (seg === "..") parts.pop();
    else if (seg !== "." && seg !== "") parts.push(seg);
  }
  return parts.join("/");
}

function relsPathFor(part: string): string {
  const d = dirname(part);
  const f = part.slice(d.length ? d.length + 1 : 0);
  return (d ? d + "/" : "") + "_rels/" + f + ".rels";
}

class Pkg {
  private xmlCache = new Map<string, XNode | null>();
  private relCache = new Map<string, Map<string, Rel>>();
  constructor(public zip: JSZipType) {}

  async text(p: string): Promise<string | null> {
    const f = this.zip.file(p);
    if (!f) return null;
    return f.async("string");
  }
  async bytes(p: string): Promise<Uint8Array | null> {
    const f = this.zip.file(p);
    if (!f) return null;
    return f.async("uint8array");
  }
  async xml(p: string): Promise<XNode | null> {
    if (this.xmlCache.has(p)) return this.xmlCache.get(p) ?? null;
    const t = await this.text(p);
    const n = t === null ? null : parseXml(t);
    this.xmlCache.set(p, n);
    return n;
  }
  async rels(part: string): Promise<Map<string, Rel>> {
    const cached = this.relCache.get(part);
    if (cached) return cached;
    const map = new Map<string, Rel>();
    const x = await this.xml(relsPathFor(part));
    for (const r of children(x, "Relationship")) {
      const external = r.attrs.TargetMode === "External";
      map.set(r.attrs.Id, {
        id: r.attrs.Id,
        type: r.attrs.Type ?? "",
        target: external ? r.attrs.Target ?? "" : resolvePath(dirname(part), r.attrs.Target ?? ""),
        external,
      });
    }
    this.relCache.set(part, map);
    return map;
  }
  async relByType(part: string, suffix: string): Promise<Rel | undefined> {
    const rels = await this.rels(part);
    for (const r of rels.values()) if (r.type.endsWith(suffix)) return r;
    return undefined;
  }
}

// ─── Colors ──────────────────────────────────────────────────────────────────

interface Rgba { hex: string; alpha: number }

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function rgbToHex(r: number, g: number, b: number): string {
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0");
  return ("#" + c(r) + c(g) + c(b)).toUpperCase();
}
function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h /= 6;
  }
  return [h, s, l];
}
function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  if (s === 0) return [l * 255, l * 255, l * 255];
  const hue = (p: number, q: number, t: number) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [hue(p, q, h + 1 / 3) * 255, hue(p, q, h) * 255, hue(p, q, h - 1 / 3) * 255];
}

const PRESET_COLORS: Record<string, string> = {
  black: "#000000", white: "#FFFFFF", red: "#FF0000", green: "#008000", blue: "#0000FF", yellow: "#FFFF00", gray: "#808080",
  grey: "#808080", orange: "#FFA500", purple: "#800080", navy: "#000080", silver: "#C0C0C0", lime: "#00FF00", maroon: "#800000",
  teal: "#008080", aqua: "#00FFFF", fuchsia: "#FF00FF", olive: "#808000", darkBlue: "#00008B", darkRed: "#8B0000", ltGray: "#D3D3D3",
  dkGray: "#A9A9A9", darkGray: "#A9A9A9", lightGray: "#D3D3D3",
};

export interface ColorCtx {
  /** Colors del tema per nom (dk1, lt1, accent1…) */
  scheme: Record<string, string>;
  /** Mapatge bg1→lt1, tx1→dk1… */
  map: Record<string, string>;
}

function applyMods(hex: string, alpha: number, node: XNode): Rgba {
  let [r, g, b] = hexToRgb(hex);
  let a = alpha;
  for (const m of children(node)) {
    const v = attrNum(m, "val");
    if (v === undefined) continue;
    const k = v / 100000;
    switch (local(m.name)) {
      case "lumMod": { const [h, s, l] = rgbToHsl(r, g, b); [r, g, b] = hslToRgb(h, s, Math.min(1, l * k)); break; }
      case "lumOff": { const [h, s, l] = rgbToHsl(r, g, b); [r, g, b] = hslToRgb(h, s, Math.max(0, Math.min(1, l + k))); break; }
      case "satMod": { const [h, s, l] = rgbToHsl(r, g, b); [r, g, b] = hslToRgb(h, Math.min(1, s * k), l); break; }
      case "tint": r = 255 - (255 - r) * k; g = 255 - (255 - g) * k; b = 255 - (255 - b) * k; break;
      case "shade": r *= k; g *= k; b *= k; break;
      case "alpha": a = k; break;
      case "alphaMod": a *= k; break;
      case "alphaOff": a = Math.max(0, Math.min(1, a + k)); break;
      case "inv": r = 255 - r; g = 255 - g; b = 255 - b; break;
      default: break;
    }
  }
  return { hex: rgbToHex(r, g, b), alpha: Math.round(a * 1000) / 1000 };
}

/** Resol el primer fill de color d'un node (solidFill, gs, buClr…) */
export function resolveColor(node: XNode | undefined, cc: ColorCtx, phClr?: Rgba): Rgba | undefined {
  if (!node) return undefined;
  for (const c of children(node)) {
    const ln = local(c.name);
    let base: string | undefined;
    switch (ln) {
      case "srgbClr": base = normHex(c.attrs.val); break;
      case "sysClr": base = normHex(c.attrs.lastClr) ?? (c.attrs.val === "window" ? "#FFFFFF" : "#000000"); break;
      case "prstClr": base = PRESET_COLORS[c.attrs.val] ?? "#000000"; break;
      case "scrgbClr": {
        const p = (k: string) => Math.round(((attrNum(c, k) ?? 0) / 100000) * 255);
        base = rgbToHex(p("r"), p("g"), p("b"));
        break;
      }
      case "hslClr": {
        const [r, g, b] = hslToRgb((attrNum(c, "hue") ?? 0) / 21600000, (attrNum(c, "sat") ?? 0) / 100000, (attrNum(c, "lum") ?? 0) / 100000);
        base = rgbToHex(r, g, b);
        break;
      }
      case "schemeClr": {
        const v = c.attrs.val;
        if (v === "phClr") {
          if (phClr) return applyMods(phClr.hex, phClr.alpha, c);
          base = cc.scheme.accent1 ?? "#4472C4";
        } else {
          const mapped = cc.map[v] ?? v;
          base = cc.scheme[mapped] ?? cc.scheme[v] ?? "#000000";
        }
        break;
      }
      default: continue;
    }
    if (base) return applyMods(base, 1, c);
  }
  return undefined;
}

// ─── Tema ────────────────────────────────────────────────────────────────────

interface ThemeData {
  colors: Record<string, string>;
  major: string;
  minor: string;
  fillStyles: XNode[];
  lnStyles: XNode[];
  bgFillStyles: XNode[];
  effectStyles: XNode[];
  name?: string;
}

function parseTheme(x: XNode | null): ThemeData {
  const colors: Record<string, string> = {};
  const te = x ? find(x, "a:themeElements") : undefined;
  const cs = child(te, "a:clrScheme");
  for (const c of children(cs)) {
    const name = local(c.name);
    const rgb = resolveColor(c, { scheme: {}, map: {} });
    if (rgb) colors[name] = rgb.hex;
  }
  const fs = child(te, "a:fontScheme");
  const major = child(child(fs, "a:majorFont"), "a:latin")?.attrs.typeface || "Calibri Light";
  const minor = child(child(fs, "a:minorFont"), "a:latin")?.attrs.typeface || "Calibri";
  const fmt = child(te, "a:fmtScheme");
  return {
    colors: { ...Object.fromEntries(Object.entries(DEFAULT_THEME.colors)), ...colors },
    major, minor,
    fillStyles: children(child(fmt, "a:fillStyleLst")),
    lnStyles: children(child(fmt, "a:lnStyleLst")),
    bgFillStyles: children(child(fmt, "a:bgFillStyleLst")),
    effectStyles: children(child(fmt, "a:effectStyleLst")),
    name: x?.attrs.name,
  };
}

// ─── Estils de text ──────────────────────────────────────────────────────────

type ParaProps = Omit<Paragraph, "runs" | "defaults">;
interface LvlStyle { p: ParaProps; r: RunStyle }
type ListStyle = (LvlStyle | undefined)[];

function mergeLvl(a: LvlStyle | undefined, b: LvlStyle | undefined): LvlStyle {
  return { p: { ...(a?.p ?? {}), ...(b?.p ?? {}) }, r: { ...(a?.r ?? {}), ...(b?.r ?? {}) } };
}

function mergeList(a: ListStyle, b: ListStyle): ListStyle {
  const out: ListStyle = [];
  for (let i = 0; i < 9; i++) out[i] = a[i] || b[i] ? mergeLvl(a[i], b[i]) : undefined;
  return out;
}

const NUM_SCHEMES = new Set<NumberScheme>(["arabicPeriod", "arabicParenR", "arabicParenBoth", "arabicPlain", "alphaLcPeriod", "alphaUcPeriod", "alphaLcParenR", "alphaUcParenR", "romanLcPeriod", "romanUcPeriod"]);

interface TextCtx {
  cc: ColorCtx;
  theme: ThemeData;
  rels?: Map<string, Rel>;
}

function fontName(tf: string | undefined, theme: ThemeData): string | undefined {
  if (!tf) return undefined;
  if (tf.startsWith("+mj")) return theme.major;
  if (tf.startsWith("+mn")) return theme.minor;
  return tf;
}

function parseRPr(rPr: XNode | undefined, tc: TextCtx): RunStyle {
  if (!rPr) return {};
  const r: RunStyle = {};
  const b = rPr.attrs.b, i = rPr.attrs.i;
  if (b !== undefined) r.bold = b === "1" || b === "true";
  if (i !== undefined) r.italic = i === "1" || i === "true";
  if (rPr.attrs.u !== undefined) r.underline = rPr.attrs.u !== "none";
  if (rPr.attrs.strike !== undefined) r.strike = rPr.attrs.strike !== "noStrike";
  const sz = attrNum(rPr, "sz");
  if (sz) r.size = sz / 100;
  const base = attrNum(rPr, "baseline");
  if (base !== undefined) r.baseline = Math.round(base / 1000);
  const spc = attrNum(rPr, "spc");
  if (spc !== undefined) r.spacing = spc / 100;
  if (rPr.attrs.cap) r.caps = rPr.attrs.cap === "all" ? "all" : rPr.attrs.cap === "small" ? "small" : "none";
  const fill = child(rPr, "a:solidFill");
  if (fill) { const c = resolveColor(fill, tc.cc); if (c) r.color = c.hex; }
  else if (child(rPr, "a:gradFill")) {
    const gs = find(child(rPr, "a:gradFill"), "a:gs");
    const c = resolveColor(gs, tc.cc);
    if (c) r.color = c.hex;
  } else if (child(rPr, "a:noFill")) {
    // Text sense emplenament (només contorn): es mostra amb el color del contorn
  }
  const hl = child(rPr, "a:highlight");
  if (hl) { const c = resolveColor(hl, tc.cc); if (c) r.highlight = c.hex; }
  const latin = child(rPr, "a:latin") ?? child(rPr, "a:ea") ?? child(rPr, "a:cs");
  const font = fontName(latin?.attrs.typeface, tc.theme);
  if (font) r.font = font;
  const ln = child(rPr, "a:ln");
  if (ln && child(ln, "a:solidFill")) {
    const c = resolveColor(child(ln, "a:solidFill"), tc.cc);
    if (c) r.outline = { color: c.hex, width: Math.max(0.25, emuToPt(attrNum(ln, "w") ?? 6350)) };
    if (!r.color && child(rPr, "a:noFill") && c) r.color = c.hex;
  }
  if (find(child(rPr, "a:effectLst"), "a:outerShdw")) r.shadow = true;
  const link = child(rPr, "a:hlinkClick");
  const rid = link?.attrs["r:id"];
  if (rid && tc.rels) {
    const rel = tc.rels.get(rid);
    if (rel?.external && safeUrl(rel.target)) r.link = safeUrl(rel.target);
  }
  return r;
}

function spacingVal(n: XNode | undefined): { pct?: number; pts?: number } | undefined {
  if (!n) return undefined;
  const pct = attrNum(child(n, "a:spcPct"), "val");
  if (pct !== undefined) return { pct: pct / 100000 };
  const pts = attrNum(child(n, "a:spcPts"), "val");
  if (pts !== undefined) return { pts: pts / 100 };
  return undefined;
}

function parsePPr(pPr: XNode | undefined, tc: TextCtx): LvlStyle {
  const p: ParaProps = {};
  if (!pPr) return { p, r: {} };
  const algn = pPr.attrs.algn;
  if (algn) p.align = algn === "ctr" ? "center" : algn === "r" ? "right" : algn === "just" || algn === "dist" ? "justify" : "left";
  const marL = attrNum(pPr, "marL");
  if (marL !== undefined) p.marginLeft = emuToPt(marL);
  const indent = attrNum(pPr, "indent");
  if (indent !== undefined) p.indent = emuToPt(indent);
  if (pPr.attrs.rtl === "1") p.rtl = true;
  const ln = spacingVal(child(pPr, "a:lnSpc"));
  if (ln?.pct !== undefined) { p.lineSpacing = Math.round(ln.pct * 100) / 100; delete p.lineSpacingPt; }
  if (ln?.pts !== undefined) p.lineSpacingPt = ln.pts;
  const sb = spacingVal(child(pPr, "a:spcBef"));
  if (sb?.pts !== undefined) p.spaceBefore = sb.pts;
  else if (sb?.pct !== undefined) p.spaceBefore = Math.round(sb.pct * 18 * 10) / 10;
  const sa = spacingVal(child(pPr, "a:spcAft"));
  if (sa?.pts !== undefined) p.spaceAfter = sa.pts;
  else if (sa?.pct !== undefined) p.spaceAfter = Math.round(sa.pct * 18 * 10) / 10;
  if (child(pPr, "a:buNone")) p.bullet = "none";
  const buChar = child(pPr, "a:buChar");
  if (buChar) { p.bullet = "bullet"; p.bulletChar = buChar.attrs.char || "•"; }
  const buNum = child(pPr, "a:buAutoNum");
  if (buNum) {
    p.bullet = "number";
    const t = buNum.attrs.type as NumberScheme;
    p.bulletScheme = NUM_SCHEMES.has(t) ? t : "arabicPeriod";
    const st = attrNum(buNum, "startAt");
    if (st) p.bulletStart = st;
  }
  if (child(pPr, "a:buBlip")) { p.bullet = "bullet"; p.bulletChar = "■"; }
  const buClr = child(pPr, "a:buClr");
  if (buClr) { const c = resolveColor(buClr, tc.cc); if (c) p.bulletColor = c.hex; }
  const buFont = child(pPr, "a:buFont");
  if (buFont?.attrs.typeface) p.bulletFont = fontName(buFont.attrs.typeface, tc.theme);
  const buSz = attrNum(child(pPr, "a:buSzPct"), "val");
  if (buSz) p.bulletSize = buSz / 100000;
  const r = parseRPr(child(pPr, "a:defRPr"), tc);
  return { p, r };
}

function parseListStyle(n: XNode | undefined, tc: TextCtx): ListStyle {
  const out: ListStyle = [];
  if (!n) return out;
  const def = child(n, "a:defPPr");
  const defStyle = def ? parsePPr(def, tc) : undefined;
  for (let i = 0; i < 9; i++) {
    const lvl = child(n, `a:lvl${i + 1}pPr`);
    out[i] = lvl ? mergeLvl(defStyle, parsePPr(lvl, tc)) : defStyle;
  }
  return out;
}

// ─── Placeholders, patrons i dissenys ────────────────────────────────────────

interface PhInfo {
  type: string;
  idx?: string;
  node: XNode;
  spPr?: XNode;
  bodyPr?: XNode;
  lstStyle?: XNode;
  style?: XNode;
}

interface MasterData {
  path: string;
  x: XNode;
  rels: Map<string, Rel>;
  phs: PhInfo[];
  cc: ColorCtx;
  theme: ThemeData;
  titleStyle: ListStyle;
  bodyStyle: ListStyle;
  otherStyle: ListStyle;
  bg?: XNode;
}

interface LayoutData {
  path: string;
  x: XNode;
  rels: Map<string, Rel>;
  phs: PhInfo[];
  master: MasterData;
  bg?: XNode;
  name?: string;
  type?: string;
  showMasterSp: boolean;
}

function collectPhs(tree: XNode | undefined): PhInfo[] {
  const out: PhInfo[] = [];
  const walk = (n: XNode | undefined) => {
    for (const c of children(n)) {
      if (c.name === "p:sp" || c.name === "p:pic" || c.name === "p:graphicFrame") {
        const nv = child(c, "p:nvSpPr") ?? child(c, "p:nvPicPr") ?? child(c, "p:nvGraphicFramePr");
        const ph = xpath(nv, "p:nvPr", "p:ph");
        if (ph) {
          out.push({
            type: ph.attrs.type ?? "obj",
            idx: ph.attrs.idx,
            node: c,
            spPr: child(c, "p:spPr") ?? (c.name === "p:graphicFrame" ? c : undefined),
            bodyPr: xpath(c, "p:txBody", "a:bodyPr"),
            lstStyle: xpath(c, "p:txBody", "a:lstStyle"),
            style: child(c, "p:style"),
          });
        }
      } else if (c.name === "p:grpSp") walk(c);
    }
  };
  walk(tree);
  return out;
}

function normPh(t: string): string {
  if (t === "ctrTitle") return "title";
  if (t === "subTitle" || t === "obj" || t === "body" || t === "tbl" || t === "chart" || t === "pic" || t === "media" || t === "dgm" || t === "clipArt") return "body";
  return t;
}

function findPh(list: PhInfo[], type: string, idx: string | undefined, byIdx: boolean): PhInfo | undefined {
  if (byIdx && idx !== undefined) {
    const m = list.find((p) => p.idx === idx);
    if (m && (normPh(m.type) === normPh(type) || type === "obj" || m.type === "obj" || normPh(type) === "body")) return m;
    if (m && idx !== "0") return m;
  }
  return list.find((p) => p.type === type) ?? list.find((p) => normPh(p.type) === normPh(type));
}

// ─── Context de lectura ──────────────────────────────────────────────────────

interface ImgTarget { set: (src: string, w?: number, h?: number) => void; path: string; svgPath?: string }

interface ReadCtx {
  pkg: Pkg;
  opts: ReadOptions;
  warnings: Set<string>;
  images: ImgTarget[];
  presDefault: ListStyle;
  tableStyles: XNode | null;
  slideNo: number;
}

interface SlideCtx {
  part: string;
  rels: Map<string, Rel>;
  layout: LayoutData;
  master: MasterData;
  cc: ColorCtx;
  theme: ThemeData;
  /** cNvPr id → element (per a les animacions) */
  spids: Map<string, SlideElement>;
  /** Elements que vénen del patró/disseny */
  inherited: boolean;
  /** Declaracions xmlns de l'arrel (per conservar XML original) */
  rootNs: Record<string, string>;
}

// Transformació de grups: rect en coordenades fill → coordenades de diapositiva
interface Rect { x: number; y: number; w: number; h: number; rot: number; flipH: boolean; flipV: boolean }
type Xform = (r: Rect) => Rect;
const IDENT: Xform = (r) => r;

function readXfrm(x: XNode | undefined): Rect | undefined {
  if (!x) return undefined;
  const off = child(x, "a:off"), ext = child(x, "a:ext");
  if (!off || !ext) return undefined;
  return {
    x: emuToPt(attrNum(off, "x") ?? 0),
    y: emuToPt(attrNum(off, "y") ?? 0),
    w: emuToPt(attrNum(ext, "cx") ?? 0),
    h: emuToPt(attrNum(ext, "cy") ?? 0),
    rot: (attrNum(x, "rot") ?? 0) / 60000,
    flipH: x.attrs.flipH === "1",
    flipV: x.attrs.flipV === "1",
  };
}

function groupXform(grpSpPr: XNode | undefined, parent: Xform): Xform {
  const xf = child(grpSpPr, "a:xfrm");
  const g = readXfrm(xf);
  if (!g || !xf) return parent;
  const chOff = child(xf, "a:chOff"), chExt = child(xf, "a:chExt");
  const cx0 = emuToPt(attrNum(chOff, "x") ?? 0), cy0 = emuToPt(attrNum(chOff, "y") ?? 0);
  const cw = emuToPt(attrNum(chExt, "cx") ?? 0), ch = emuToPt(attrNum(chExt, "cy") ?? 0);
  const sx = cw ? g.w / cw : 1, sy = ch ? g.h / ch : 1;
  return (r) => {
    const out: Rect = { ...r, x: g.x + (r.x - cx0) * sx, y: g.y + (r.y - cy0) * sy, w: r.w * sx, h: r.h * sy };
    const gcx = g.x + g.w / 2, gcy = g.y + g.h / 2;
    let ccx = out.x + out.w / 2, ccy = out.y + out.h / 2;
    if (g.flipH) { ccx = 2 * gcx - ccx; out.flipH = !out.flipH; out.rot = -out.rot; }
    if (g.flipV) { ccy = 2 * gcy - ccy; out.flipV = !out.flipV; out.rot = -out.rot; }
    if (g.rot) {
      const t = (g.rot * Math.PI) / 180;
      const dx = ccx - gcx, dy = ccy - gcy;
      ccx = gcx + dx * Math.cos(t) - dy * Math.sin(t);
      ccy = gcy + dx * Math.sin(t) + dy * Math.cos(t);
      out.rot += g.rot;
    }
    out.x = ccx - out.w / 2;
    out.y = ccy - out.h / 2;
    return parent(out);
  };
}

// ─── Emplenaments i línies ───────────────────────────────────────────────────

function parseFillNode(n: XNode | undefined, cc: ColorCtx, ctx: ReadCtx, rels: Map<string, Rel> | undefined, phClr?: Rgba): Fill | undefined {
  if (!n) return undefined;
  switch (n.name) {
    case "a:noFill": return { type: "none" };
    case "a:solidFill": {
      const c = resolveColor(n, cc, phClr);
      return c ? { type: "solid", color: c.hex, ...(c.alpha < 1 ? { alpha: c.alpha } : {}) } : undefined;
    }
    case "a:gradFill": {
      const stops: GradientStop[] = [];
      for (const gs of children(child(n, "a:gsLst"), "a:gs")) {
        const c = resolveColor(gs, cc, phClr);
        if (c) stops.push({ pos: Math.max(0, Math.min(1, (attrNum(gs, "pos") ?? 0) / 100000)), color: c.hex, ...(c.alpha < 1 ? { alpha: c.alpha } : {}) });
      }
      stops.sort((a, b) => a.pos - b.pos);
      if (!stops.length) return undefined;
      const lin = child(n, "a:lin");
      const radial = !!child(n, "a:path");
      return { type: "gradient", kind: radial ? "radial" : "linear", angle: lin ? (attrNum(lin, "ang") ?? 0) / 60000 : 90, stops };
    }
    case "a:pattFill": {
      const fg = resolveColor(child(n, "a:fgClr"), cc, phClr);
      const bg = resolveColor(child(n, "a:bgClr"), cc, phClr);
      const c = fg && bg ? mixHex(fg.hex, bg.hex, 0.5) : (fg ?? bg)?.hex;
      return c ? { type: "solid", color: c } : undefined;
    }
    case "a:blipFill": {
      const rid = child(n, "a:blip")?.attrs["r:embed"];
      const rel = rid ? rels?.get(rid) : undefined;
      if (!rel || rel.external) return undefined;
      const fill: Fill = { type: "image", src: "", mediaRef: rel.target, mode: child(n, "a:tile") ? "tile" : "stretch" };
      ctx.images.push({ path: rel.target, set: (src) => { (fill as { src: string }).src = src; } });
      return fill;
    }
    case "a:grpFill": return undefined;
    default: return undefined;
  }
}

function mixHex(a: string, b: string, t: number): string {
  const [r1, g1, b1] = hexToRgb(a), [r2, g2, b2] = hexToRgb(b);
  return rgbToHex(r1 + (r2 - r1) * t, g1 + (g2 - g1) * t, b1 + (b2 - b1) * t);
}

function fillOf(spPr: XNode | undefined, cc: ColorCtx, ctx: ReadCtx, rels: Map<string, Rel> | undefined, phClr?: Rgba): Fill | undefined {
  for (const c of children(spPr)) {
    if (c.name === "a:noFill" || c.name === "a:solidFill" || c.name === "a:gradFill" || c.name === "a:blipFill" || c.name === "a:pattFill") {
      return parseFillNode(c, cc, ctx, rels, phClr);
    }
  }
  return undefined;
}

const DASHES = new Set<DashType>(["solid", "dash", "dot", "dashDot", "lgDash", "lgDashDot", "sysDash", "sysDot"]);
const ARROWS: Record<string, ArrowKind> = { triangle: "triangle", arrow: "arrow", stealth: "stealth", diamond: "diamond", oval: "oval", none: "none" };

function parseLine(ln: XNode | undefined, cc: ColorCtx, phClr?: Rgba, base?: LineStyle): LineStyle | undefined {
  if (!ln) return base;
  const out: LineStyle = base ? { ...base } : { color: null, width: 0.75 };
  const w = attrNum(ln, "w");
  if (w !== undefined) out.width = Math.round(emuToPt(w) * 100) / 100;
  if (child(ln, "a:noFill")) out.color = null;
  const sf = child(ln, "a:solidFill");
  if (sf) {
    const c = resolveColor(sf, cc, phClr);
    if (c) { out.color = c.hex; if (c.alpha < 1) out.alpha = c.alpha; }
  }
  const gf = child(ln, "a:gradFill");
  if (gf) {
    const c = resolveColor(find(gf, "a:gs"), cc, phClr);
    if (c) out.color = c.hex;
  }
  const dash = child(ln, "a:prstDash")?.attrs.val as DashType | undefined;
  if (dash) out.dash = DASHES.has(dash) ? dash : dash.toLowerCase().includes("dot") ? "sysDot" : "dash";
  const head = child(ln, "a:headEnd")?.attrs.type;
  if (head) out.head = ARROWS[head] ?? "triangle";
  const tail = child(ln, "a:tailEnd")?.attrs.type;
  if (tail) out.tail = ARROWS[tail] ?? "triangle";
  return out;
}

function parseShadow(effectLst: XNode | undefined, cc: ColorCtx, phClr?: Rgba): Shadow | undefined {
  const sh = child(effectLst, "a:outerShdw");
  if (!sh) return undefined;
  const c = resolveColor(sh, cc, phClr) ?? { hex: "#000000", alpha: 0.4 };
  return {
    color: c.hex,
    alpha: c.alpha,
    blur: emuToPt(attrNum(sh, "blurRad") ?? 0),
    dist: emuToPt(attrNum(sh, "dist") ?? 0),
    angle: (attrNum(sh, "dir") ?? 0) / 60000,
  };
}

// ─── Lectura principal ───────────────────────────────────────────────────────

export async function readPptx(zip: JSZipType, opts: ReadOptions): Promise<ReadResult> {
  const pkg = new Pkg(zip);
  const warnings = new Set<string>();
  const rootRels = await pkg.rels("");
  let presPath = "ppt/presentation.xml";
  for (const r of rootRels.values()) if (r.type.endsWith("/officeDocument")) presPath = r.target;
  const pres = await pkg.xml(presPath);
  if (!pres) throw new Error("No és una presentació PPTX vàlida");
  const presRels = await pkg.rels(presPath);
  const sz = child(pres, "p:sldSz");
  const widthPt = clampSlidePt(emuToPt(attrNum(sz, "cx") ?? 9144000), 720);
  const heightPt = clampSlidePt(emuToPt(attrNum(sz, "cy") ?? 6858000), 540);

  const ctx: ReadCtx = {
    pkg, opts, warnings, images: [], presDefault: [], tableStyles: null, slideNo: 0,
  };

  // Ordre de les diapositives i seccions
  const sldIds = children(child(pres, "p:sldIdLst"), "p:sldId");
  const slidePaths: { id: string; path: string }[] = [];
  for (const s of sldIds) {
    const rel = presRels.get(s.attrs["r:id"]);
    if (rel && !rel.external) slidePaths.push({ id: s.attrs.id, path: rel.target });
  }
  const sections = new Map<string, string>();
  for (const sec of findAll(child(pres, "p:extLst"), "p14:section")) {
    const first = find(sec, "p14:sldId");
    // La secció inicial que afegeix l'escriptor quan cal no és una secció de l'usuari
    if (first?.attrs.id && sec.attrs.name && !(sec.attrs.name === "Secció predeterminada" && first.attrs.id === sldIds[0]?.attrs.id)) sections.set(first.attrs.id, sec.attrs.name);
  }

  const tsRel = [...presRels.values()].find((r) => r.type.endsWith("/tableStyles"));
  ctx.tableStyles = tsRel ? await pkg.xml(tsRel.target) : null;

  const masterCache = new Map<string, MasterData>();
  const layoutCache = new Map<string, LayoutData>();
  let deckTheme: ThemeData | undefined;

  const loadMaster = async (p: string): Promise<MasterData> => {
    const c = masterCache.get(p);
    if (c) return c;
    const x = (await pkg.xml(p)) ?? parseXml("<p:sldMaster/>");
    const rels = await pkg.rels(p);
    const themeRel = [...rels.values()].find((r) => r.type.endsWith(REL_NS_TYPES.theme));
    const theme = parseTheme(themeRel ? await pkg.xml(themeRel.target) : null);
    const clrMap = child(x, "p:clrMap")?.attrs ?? { bg1: "lt1", tx1: "dk1", bg2: "lt2", tx2: "dk2" };
    const cc: ColorCtx = { scheme: theme.colors, map: { bg1: "lt1", tx1: "dk1", bg2: "lt2", tx2: "dk2", ...clrMap } };
    const tc: TextCtx = { cc, theme, rels };
    if (!ctx.presDefault.length) ctx.presDefault = parseListStyle(child(pres, "p:defaultTextStyle"), tc);
    const tx = child(x, "p:txStyles");
    const m: MasterData = {
      path: p, x, rels, cc, theme,
      phs: collectPhs(xpath(x, "p:cSld", "p:spTree")),
      titleStyle: parseListStyle(child(tx, "p:titleStyle"), tc),
      bodyStyle: parseListStyle(child(tx, "p:bodyStyle"), tc),
      otherStyle: parseListStyle(child(tx, "p:otherStyle"), tc),
      bg: xpath(x, "p:cSld", "p:bg"),
    };
    masterCache.set(p, m);
    deckTheme ??= theme;
    return m;
  };

  const loadLayout = async (p: string): Promise<LayoutData> => {
    const c = layoutCache.get(p);
    if (c) return c;
    const x = (await pkg.xml(p)) ?? parseXml("<p:sldLayout/>");
    const rels = await pkg.rels(p);
    const mrel = [...rels.values()].find((r) => r.type.endsWith(REL_NS_TYPES.master));
    const masterPath = mrel?.target ?? [...presRels.values()].find((r) => r.type.endsWith(REL_NS_TYPES.master))?.target ?? "ppt/slideMasters/slideMaster1.xml";
    const master = await loadMaster(masterPath);
    const l: LayoutData = {
      path: p, x, rels, master,
      phs: collectPhs(xpath(x, "p:cSld", "p:spTree")),
      bg: xpath(x, "p:cSld", "p:bg"),
      name: child(x, "p:cSld")?.attrs.name,
      type: x.attrs.type,
      showMasterSp: x.attrs.showMasterSp !== "0",
    };
    layoutCache.set(p, l);
    return l;
  };

  const max = opts.mode === "preview" ? opts.maxSlides ?? 300 : opts.maxSlides ?? Infinity;
  const truncated = slidePaths.length > max;
  const slides: SlideModel[] = [];
  for (const sp of slidePaths.slice(0, max)) {
    ctx.slideNo = slides.length + 1;
    try {
      const slide = await readSlide(ctx, sp.path, loadLayout, presRels);
      const sec = sections.get(sp.id);
      if (sec) slide.section = sec;
      slides.push(slide);
    } catch (err) {
      warnings.add(`No s'ha pogut llegir la diapositiva ${ctx.slideNo}`);
      slides.push({ id: newId("s"), elements: [], notes: err instanceof Error ? undefined : undefined });
    }
  }

  // Si no hi ha cap diapositiva, carrega el tema del primer patró
  if (!deckTheme) {
    const mrel = [...presRels.values()].find((r) => r.type.endsWith(REL_NS_TYPES.master));
    if (mrel) await loadMaster(mrel.target);
  }

  await loadImages(ctx);

  const t = deckTheme;
  const theme: DeckTheme | undefined = t ? {
    name: t.name,
    ...(t.name && THEMES.some((b) => b.name === t.name) ? { id: THEMES.find((b) => b.name === t.name)!.id } : {}),
    fonts: { heading: t.major, body: t.minor },
    colors: {
      dk1: t.colors.dk1, lt1: t.colors.lt1, dk2: t.colors.dk2, lt2: t.colors.lt2,
      accent1: t.colors.accent1, accent2: t.colors.accent2, accent3: t.colors.accent3, accent4: t.colors.accent4,
      accent5: t.colors.accent5, accent6: t.colors.accent6, hlink: t.colors.hlink, folHlink: t.colors.folHlink,
    },
  } : undefined;

  const core = await pkg.xml("docProps/core.xml");
  const rawTitle = textContent(child(core, "dc:title")).trim();
  const title = rawTitle && rawTitle !== "PptxGenJS Presentation" ? rawTitle : undefined;

  return { deck: { widthPt, heightPt, slides, theme, title }, truncated, warnings: [...warnings] };
}

async function readSlide(
  ctx: ReadCtx,
  part: string,
  loadLayout: (p: string) => Promise<LayoutData>,
  presRels: Map<string, Rel>,
): Promise<SlideModel> {
  const { pkg } = ctx;
  const x = await pkg.xml(part);
  if (!x) throw new Error("diapositiva absent");
  const rels = await pkg.rels(part);
  const lrel = [...rels.values()].find((r) => r.type.endsWith(REL_NS_TYPES.layout));
  let layout: LayoutData;
  if (lrel) layout = await loadLayout(lrel.target);
  else {
    const anyLayout = [...presRels.values()].find((r) => r.type.endsWith(REL_NS_TYPES.master));
    layout = await loadLayout(anyLayout ? anyLayout.target : "ppt/slideLayouts/slideLayout1.xml");
  }
  const master = layout.master;
  // Mapatge de colors propi de la diapositiva
  let cc = master.cc;
  const ovr = xpath(x, "p:clrMapOvr", "a:overrideClrMapping");
  if (ovr) cc = { scheme: master.cc.scheme, map: { ...master.cc.map, ...ovr.attrs } };
  const lovr = xpath(layout.x, "p:clrMapOvr", "a:overrideClrMapping");
  if (!ovr && lovr) cc = { scheme: master.cc.scheme, map: { ...master.cc.map, ...lovr.attrs } };

  const rootNs: Record<string, string> = {};
  for (const [k, v] of Object.entries(x.attrs)) if (k.startsWith("xmlns:")) rootNs[k] = v;

  const sctx: SlideCtx = { part, rels, layout, master, cc, theme: master.theme, spids: new Map(), inherited: false, rootNs };
  const elements: SlideElement[] = [];

  const showMasterSp = x.attrs.showMasterSp !== "0";
  if (showMasterSp) {
    if (layout.showMasterSp) {
      const mctx: SlideCtx = { ...sctx, part: master.path, rels: master.rels, inherited: true, spids: new Map() };
      await readTree(ctx, mctx, xpath(master.x, "p:cSld", "p:spTree"), IDENT, elements, "master");
    }
    const lctx: SlideCtx = { ...sctx, part: layout.path, rels: layout.rels, inherited: true, spids: new Map() };
    await readTree(ctx, lctx, xpath(layout.x, "p:cSld", "p:spTree"), IDENT, elements, "layout");
  }
  await readTree(ctx, sctx, xpath(x, "p:cSld", "p:spTree"), IDENT, elements, "slide");

  // Fons
  const bgNode = xpath(x, "p:cSld", "p:bg") ?? layout.bg ?? master.bg;
  const bgRels = xpath(x, "p:cSld", "p:bg") ? rels : layout.bg ? layout.rels : master.rels;
  const background = parseBackground(ctx, bgNode, cc, master.theme, bgRels);

  // Notes
  let notes: string | undefined;
  const nrel = [...rels.values()].find((r) => r.type.endsWith(REL_NS_TYPES.notes));
  if (nrel) {
    const nx = await pkg.xml(nrel.target);
    const body = nx ? findAll(nx, "p:sp").find((sp) => {
      const ph = find(sp, "p:ph");
      return ph && (ph.attrs.type === "body" || (!ph.attrs.type && ph.attrs.idx === "1"));
    }) : undefined;
    if (body) {
      notes = children(xpath(body, "p:txBody"), "a:p").map((p) =>
        children(p).map((r) => (r.name === "a:r" || r.name === "a:fld" ? textContent(child(r, "a:t")) : r.name === "a:br" ? "\n" : "")).join(""),
      ).join("\n").replace(/\s+$/, "");
      if (!notes) notes = undefined;
    }
  }

  const slide: SlideModel = {
    id: newId("s"),
    elements,
    ...(background ? { background } : {}),
    ...(notes ? { notes } : {}),
    layout: find(child(x, "p:extLst"), "clio:layout")?.attrs.val ?? layout.type ?? layout.name,
    ...(x.attrs.show === "0" ? { hidden: true } : {}),
  };
  const nm = child(x, "p:cSld")?.attrs.name;
  if (nm) slide.name = nm;
  const tr = readTransition(x);
  if (tr) slide.transition = tr;
  readTiming(x, sctx.spids);
  return slide;
}

function parseBackground(ctx: ReadCtx, bg: XNode | undefined, cc: ColorCtx, theme: ThemeData, rels: Map<string, Rel>): Fill | undefined {
  if (!bg) return undefined;
  const bgPr = child(bg, "p:bgPr");
  if (bgPr) return fillOf(bgPr, cc, ctx, rels);
  const ref = child(bg, "p:bgRef");
  if (ref) {
    const idx = attrNum(ref, "idx") ?? 0;
    const ph = resolveColor(ref, cc);
    if (idx >= 1001) {
      const st = theme.bgFillStyles[idx - 1001];
      if (st) return parseFillNode(st, cc, ctx, rels, ph);
    } else if (idx > 0) {
      const st = theme.fillStyles[idx - 1];
      if (st) return parseFillNode(st, cc, ctx, rels, ph);
    }
    if (ph) return { type: "solid", color: ph.hex };
  }
  return undefined;
}

// ─── Arbre de formes ─────────────────────────────────────────────────────────

async function readTree(ctx: ReadCtx, s: SlideCtx, tree: XNode | undefined, xf: Xform, out: SlideElement[], source: "master" | "layout" | "slide", groupId?: string, depth = 0) {
  // Grups molt niats (fitxer maliciós): es tallen
  if (depth > 32) { ctx.warnings.add("Hi ha grups massa niats que no es mostren"); return; }
  for (const n of children(tree)) {
    await readNode(ctx, s, n, xf, out, source, groupId, depth);
  }
}

async function readNode(ctx: ReadCtx, s: SlideCtx, n: XNode, xf: Xform, out: SlideElement[], source: "master" | "layout" | "slide", groupId?: string, depth = 0) {
  if (depth > 32) return;
  const inherited = source !== "slide";
  switch (n.name) {
    case "p:sp":
    case "p:cxnSp": {
      const ph = xpath(child(n, "p:nvSpPr"), "p:nvPr", "p:ph");
      // Els placeholders del patró/disseny no es mostren a la diapositiva
      if (inherited && ph) return;
      const el = readShape(ctx, s, n, xf);
      if (!el) return;
      if (inherited) { el.inherited = true; el.locked = true; }
      if (groupId) el.groupId = groupId;
      out.push(el);
      return;
    }
    case "p:pic": {
      const ph = xpath(child(n, "p:nvPicPr"), "p:nvPr", "p:ph");
      if (inherited && ph) return;
      const el = readPic(ctx, s, n, xf);
      if (!el) return;
      if (inherited) { el.inherited = true; el.locked = true; }
      if (groupId) el.groupId = groupId;
      out.push(el);
      return;
    }
    case "p:grpSp": {
      const gxf = groupXform(child(n, "p:grpSpPr"), xf);
      const gid = groupId ?? (inherited ? undefined : newId("g"));
      await readTree(ctx, s, n, gxf, out, source, gid, depth + 1);
      return;
    }
    case "p:graphicFrame": {
      const ph = xpath(child(n, "p:nvGraphicFramePr"), "p:nvPr", "p:ph");
      if (inherited && ph) return;
      const el = await readGraphicFrame(ctx, s, n, xf);
      if (!el) return;
      if (inherited) { el.inherited = true; el.locked = true; }
      if (groupId) el.groupId = groupId;
      out.push(el);
      return;
    }
    case "mc:AlternateContent": {
      const fb = child(n, "mc:Fallback");
      const choice = child(n, "mc:Choice");
      const choiceXml = choice ? serializeXml(choice) : "";
      // Contingut que no sabem editar (equacions, tinta, gràfics nous): es conserva sencer
      const special = /<a14:m[\s>]|<m:oMath|<p:contentPart|<p14:contentPart|chartex|\/cx\/|<aink:|<cx:/.test(choiceXml);
      if (special && !inherited) {
        const prev: SlideElement[] = [];
        for (const c of children(fb)) await readNode(ctx, s, c, IDENT, prev, source, undefined, depth + 1);
        const box = prev.length ? { x: Math.min(...prev.map((e) => e.x)), y: Math.min(...prev.map((e) => e.y)), w: 0, h: 0 } : null;
        let rect = box ? { ...box, w: Math.max(...prev.map((e) => e.x + e.w)) - box.x, h: Math.max(...prev.map((e) => e.y + e.h)) - box.y } : null;
        if (!rect) {
          const r0 = readXfrm(anyXfrm(children(choice)[0]));
          rect = r0 ? { x: r0.x, y: r0.y, w: r0.w, h: r0.h } : { x: 0, y: 0, w: 100, h: 50 };
        }
        const placed = xf({ ...rect, rot: 0, flipH: false, flipV: false });
        const isMath = /<a14:m[\s>]|<m:oMath/.test(choiceXml);
        const isInk = /contentPart|<aink:/.test(choiceXml);
        ctx.warnings.add(isMath ? "Les equacions no es poden editar (es conserven en desar)" : isInk ? "La tinta digital no es pot editar (es conserva en desar)" : "Hi ha objectes que no es poden editar (es conserven en desar)");
        const el: UnsupportedElement = {
          type: "unsupported", id: newId(), x: placed.x, y: placed.y, w: placed.w, h: placed.h,
          kind: isMath ? "math" : isInk ? "ink" : "chart",
          label: isMath ? "Equació" : isInk ? "Tinta digital" : "Objecte",
          ...(prev.length ? { preview: prev.map((e) => ({ ...e, x: e.x - rect!.x, y: e.y - rect!.y, groupId: undefined })) } : {}),
          raw: rawXml(s, n),
          rawRels: collectRawRels(s, n),
        };
        if (groupId) el.groupId = groupId;
        out.push(el);
        return;
      }
      const pick = fb && children(fb).length ? fb : choice;
      for (const c of children(pick)) await readNode(ctx, s, c, xf, out, source, groupId, depth + 1);
      return;
    }
    case "p:contentPart": {
      ctx.warnings.add("La tinta digital no es pot editar (es conserva en desar)");
      if (inherited) return;
      const r0 = readXfrm(anyXfrm(n)) ?? { x: 0, y: 0, w: 100, h: 50, rot: 0, flipH: false, flipV: false };
      const placed = xf(r0);
      out.push({
        type: "unsupported", id: newId(), x: placed.x, y: placed.y, w: placed.w, h: placed.h, kind: "ink", label: "Tinta digital",
        raw: rawXml(s, n), rawRels: collectRawRels(s, n), ...(groupId ? { groupId } : {}),
      });
      return;
    }
    default:
      return;
  }
}

function placeRect(spPr: XNode | undefined, ph: { layout?: PhInfo; master?: PhInfo }, xf: Xform, frameXfrm?: XNode): Rect {
  const own = readXfrm(frameXfrm ?? child(spPr, "a:xfrm"));
  const lay = readXfrm(child(ph.layout?.spPr, "a:xfrm") ?? child(ph.layout?.node, "p:xfrm"));
  const mas = readXfrm(child(ph.master?.spPr, "a:xfrm") ?? child(ph.master?.node, "p:xfrm"));
  const r = own ?? lay ?? mas ?? { x: 0, y: 0, w: 0, h: 0, rot: 0, flipH: false, flipV: false };
  return xf(r);
}

function phLookup(s: SlideCtx, phNode: XNode | undefined): { layout?: PhInfo; master?: PhInfo; type?: string } {
  if (!phNode) return {};
  const type = phNode.attrs.type ?? "obj";
  const idx = phNode.attrs.idx;
  let layout: PhInfo | undefined;
  let master: PhInfo | undefined;
  if (s.part === s.layout.path) {
    master = findPh(s.master.phs, type, undefined, false);
  } else if (s.part === s.master.path) {
    // res
  } else {
    layout = findPh(s.layout.phs, type, idx, true);
    const lt = layout?.type ?? type;
    master = findPh(s.master.phs, lt, undefined, false);
  }
  return { layout, master, type };
}

const PH_TYPES = new Set<PlaceholderType>(["title", "ctrTitle", "subTitle", "body", "obj", "pic", "tbl", "chart", "dt", "ftr", "sldNum", "media"]);

function readShape(ctx: ReadCtx, s: SlideCtx, n: XNode, xf: Xform): SlideElement | null {
  const nv = child(n, "p:nvSpPr") ?? child(n, "p:nvCxnSpPr");
  const cNvPr = child(nv, "p:cNvPr");
  const phNode = xpath(nv, "p:nvPr", "p:ph");
  const ph = phLookup(s, phNode);
  const spPr = child(n, "p:spPr");
  const rect = placeRect(spPr, ph, xf);
  const isTxBox = child(nv, "p:cNvSpPr")?.attrs.txBox === "1";
  const style = child(n, "p:style") ?? ph.layout?.style ?? ph.master?.style;

  // Geometria
  const prst = child(spPr, "a:prstGeom") ?? child(ph.layout?.spPr, "a:prstGeom") ?? child(ph.master?.spPr, "a:prstGeom");
  let geometry = prst?.attrs.prst ?? "rect";
  let adj: Record<string, number> | undefined;
  for (const gd of children(child(prst, "a:avLst"), "a:gd")) {
    const m = /val\s+(-?\d+)/.exec(gd.attrs.fmla ?? "");
    if (m && gd.attrs.name) (adj ??= {})[gd.attrs.name] = Number(m[1]);
  }
  let paths: CustomPath[] | undefined;
  const cust = child(spPr, "a:custGeom");
  if (cust) {
    geometry = "custom";
    paths = parseCustGeom(cust);
  }
  if (n.name === "p:cxnSp" && !prst && !cust) geometry = "line";

  // Emplenament i línia (forma → disseny → patró → estil)
  const fillRef = child(style, "a:fillRef");
  const fillRefClr = fillRef ? resolveColor(fillRef, s.cc) : undefined;
  let fill = fillOf(spPr, s.cc, ctx, s.rels) ?? fillOf(ph.layout?.spPr, s.cc, ctx, s.layout.rels) ?? fillOf(ph.master?.spPr, s.cc, ctx, s.master.rels);
  if (!fill && fillRef) {
    const idx = attrNum(fillRef, "idx") ?? 0;
    if (idx === 0) fill = { type: "none" };
    else {
      const st = idx >= 1001 ? s.theme.bgFillStyles[idx - 1001] : s.theme.fillStyles[idx - 1];
      fill = (st ? parseFillNode(st, s.cc, ctx, s.rels, fillRefClr) : undefined) ?? (fillRefClr ? { type: "solid", color: fillRefClr.hex } : undefined);
    }
  }
  const lnRef = child(style, "a:lnRef");
  let baseLine: LineStyle | undefined;
  if (lnRef) {
    const idx = attrNum(lnRef, "idx") ?? 0;
    const clr = resolveColor(lnRef, s.cc);
    if (idx > 0) baseLine = parseLine(s.theme.lnStyles[idx - 1], s.cc, clr, { color: clr?.hex ?? null, width: 0.75 });
  }
  const lnNode = child(spPr, "a:ln") ?? child(ph.layout?.spPr, "a:ln") ?? child(ph.master?.spPr, "a:ln");
  let line = parseLine(lnNode, s.cc, resolveColor(lnRef, s.cc), baseLine);
  if (line && line.color === null) line = undefined;
  const effRef = child(style, "a:effectRef");
  let shadow = parseShadow(child(spPr, "a:effectLst"), s.cc);
  if (!shadow && effRef && !child(spPr, "a:effectLst")) {
    const idx = attrNum(effRef, "idx") ?? 0;
    const st = idx > 0 ? s.theme.effectStyles[idx - 1] : undefined;
    if (st) shadow = parseShadow(child(st, "a:effectLst"), s.cc, resolveColor(effRef, s.cc));
  }

  // Text
  const txBody = child(n, "p:txBody");
  const fontRef = child(style, "a:fontRef");
  const fontRefColor = fontRef ? resolveColor(fontRef, s.cc)?.hex : undefined;
  const fontRefFont = fontRef?.attrs.idx === "major" ? s.theme.major : fontRef?.attrs.idx === "minor" ? s.theme.minor : undefined;
  const phType = (phNode ? (phNode.attrs.type ?? "obj") : undefined) as string | undefined;
  const text = txBody ? readTextBody(ctx, s, txBody, ph, phType, { color: fontRefColor, font: fontRefFont }) : undefined;

  const hasText = !!text && text.paragraphs.some((p) => p.runs.some((r) => r.text.trim()));
  const noFill = !fill || fill.type === "none";
  const type: "text" | "shape" = (isTxBox || (phNode && geometry === "rect" && noFill && !line)) ? "text" : "shape";
  if (!hasText && noFill && !line && geometry !== "line" && !phNode && type === "text") {
    // Quadre de text buit i invisible
  }
  const el: ShapeProps & { type: "text" | "shape" } = {
    type,
    id: newId(),
    x: rect.x, y: rect.y, w: rect.w, h: rect.h,
    geometry,
    ...(adj ? { adj } : {}),
    ...(paths ? { paths } : {}),
    ...(rect.rot ? { rotation: normRot(rect.rot) } : {}),
    ...(rect.flipH ? { flipH: true } : {}),
    ...(rect.flipV ? { flipV: true } : {}),
    fill: fill ?? { type: "none" },
    ...(line ? { line } : {}),
    ...(shadow ? { shadow } : {}),
    ...(text ? { text } : {}),
  };
  if (cNvPr?.attrs.name) el.name = cNvPr.attrs.name;
  if (cNvPr?.attrs.descr) el.alt = cNvPr.attrs.descr;
  if (cNvPr?.attrs.hidden === "1") el.hidden = true;
  if (phType) el.placeholder = PH_TYPES.has(phType as PlaceholderType) ? (phType as PlaceholderType) : "other";
  const hl = child(cNvPr, "a:hlinkClick")?.attrs["r:id"];
  if (hl) { const r = s.rels.get(hl); const u = r?.external ? safeUrl(r.target) : undefined; if (u) el.link = u; }
  if (find(nv, "clio:inherited")) { el.inherited = true; el.locked = true; }
  if (find(nv, "clio:locked")) el.locked = true;
  if (cNvPr?.attrs.id) s.spids.set(cNvPr.attrs.id, el as SlideElement);
  return el as SlideElement;
}

function normRot(r: number): number {
  let v = r % 360;
  if (v < 0) v += 360;
  return Math.round(v * 100) / 100;
}

function parseCustGeom(cust: XNode): CustomPath[] {
  const out: CustomPath[] = [];
  for (const p of children(child(cust, "a:pathLst"), "a:path")) {
    const w = emuToPt(attrNum(p, "w") ?? 0) || 1, h = emuToPt(attrNum(p, "h") ?? 0) || 1;
    const cmds: CustomPath["cmds"] = [];
    let cur: [number, number] = [0, 0];
    let start: [number, number] = [0, 0];
    const pt = (n: XNode | undefined): [number, number] => [emuToPt(attrNum(n, "x") ?? 0), emuToPt(attrNum(n, "y") ?? 0)];
    for (const c of children(p)) {
      const pts = children(c, "a:pt").map(pt);
      switch (c.name) {
        case "a:moveTo": cur = pts[0] ?? cur; start = cur; cmds.push(["M", cur[0], cur[1]]); break;
        case "a:lnTo": cur = pts[0] ?? cur; cmds.push(["L", cur[0], cur[1]]); break;
        case "a:cubicBezTo": if (pts.length === 3) { cmds.push(["C", pts[0][0], pts[0][1], pts[1][0], pts[1][1], pts[2][0], pts[2][1]]); cur = pts[2]; } break;
        case "a:quadBezTo": if (pts.length === 2) { cmds.push(["Q", pts[0][0], pts[0][1], pts[1][0], pts[1][1]]); cur = pts[1]; } break;
        case "a:arcTo": {
          const wR = emuToPt(attrNum(c, "wR") ?? 0), hR = emuToPt(attrNum(c, "hR") ?? 0);
          const st = ((attrNum(c, "stAng") ?? 0) / 60000) * Math.PI / 180;
          const sw = ((attrNum(c, "swAng") ?? 0) / 60000) * Math.PI / 180;
          const cx = cur[0] - wR * Math.cos(st), cy = cur[1] - hR * Math.sin(st);
          const steps = Math.max(2, Math.min(48, Math.ceil(Math.min(Math.abs(sw), 4 * Math.PI) / (Math.PI / 12)) || 2));
          for (let i = 1; i <= steps; i++) {
            const t = st + (sw * i) / steps;
            cur = [cx + wR * Math.cos(t), cy + hR * Math.sin(t)];
            cmds.push(["L", Math.round(cur[0] * 100) / 100, Math.round(cur[1] * 100) / 100]);
          }
          break;
        }
        case "a:close": cmds.push(["Z"]); cur = start; break;
        default: break;
      }
    }
    out.push({ w, h, cmds, ...(p.attrs.fill === "none" ? { fill: false } : {}), ...(p.attrs.stroke === "0" ? { stroke: false } : {}) });
  }
  return out;
}

// ─── Cos de text ─────────────────────────────────────────────────────────────

function readBodyPr(nodes: (XNode | undefined)[], tb: TextBody) {
  const ins: Insets = { l: 7.2, t: 3.6, r: 7.2, b: 3.6 };
  for (const bp of nodes) {
    if (!bp) continue;
    const a = bp.attrs;
    if (a.anchor) tb.vAlign = a.anchor === "ctr" ? "middle" : a.anchor === "b" ? "bottom" : "top";
    if (a.lIns !== undefined) ins.l = emuToPt(Number(a.lIns));
    if (a.tIns !== undefined) ins.t = emuToPt(Number(a.tIns));
    if (a.rIns !== undefined) ins.r = emuToPt(Number(a.rIns));
    if (a.bIns !== undefined) ins.b = emuToPt(Number(a.bIns));
    if (a.wrap) tb.wrap = a.wrap !== "none";
    if (a.vert) tb.vert = a.vert === "vert" || a.vert === "eaVert" || a.vert === "wordArtVert" ? "vert" : a.vert === "vert270" ? "vert270" : "horz";
    const nc = attrNum(bp, "numCol");
    if (nc && nc > 1) tb.columns = nc;
    const na = child(bp, "a:normAutofit");
    if (na) {
      tb.autofit = "shrink";
      const fs = attrNum(na, "fontScale");
      tb.fontScale = fs ? fs / 100000 : undefined;
      const lr = attrNum(na, "lnSpcReduction");
      tb.lineSpacingReduction = lr ? lr / 100000 : undefined;
    } else if (child(bp, "a:spAutoFit")) { tb.autofit = "resize"; delete tb.fontScale; }
    else if (child(bp, "a:noAutofit")) { tb.autofit = "none"; delete tb.fontScale; }
  }
  tb.insets = ins;
  if (tb.fontScale === undefined) delete tb.fontScale;
  if (tb.lineSpacingReduction === undefined) delete tb.lineSpacingReduction;
}

function readTextBody(
  ctx: ReadCtx, s: SlideCtx, txBody: XNode,
  ph: { layout?: PhInfo; master?: PhInfo }, phType: string | undefined,
  fontRef: { color?: string; font?: string },
): TextBody {
  const tc: TextCtx = { cc: s.cc, theme: s.theme, rels: s.rels };
  const tcl: TextCtx = { cc: s.cc, theme: s.theme, rels: s.layout.rels };
  const tcm: TextCtx = { cc: s.cc, theme: s.theme, rels: s.master.rels };
  // Cadena d'estils
  let base: ListStyle;
  if (phType) {
    const nt = normPh(phType);
    base = nt === "title" ? s.master.titleStyle : nt === "body" ? s.master.bodyStyle : s.master.otherStyle;
  } else base = mergeList(ctx.presDefault, []);
  if (fontRef.color || fontRef.font) {
    const fr: RunStyle = { ...(fontRef.color ? { color: fontRef.color } : {}), ...(fontRef.font ? { font: fontRef.font } : {}) };
    base = base.length ? base.map((l) => mergeLvl(l, { p: {}, r: fr })) : Array.from({ length: 9 }, () => ({ p: {}, r: fr }));
  }
  let chain = base;
  if (ph.master?.lstStyle) chain = mergeList(chain, parseListStyle(ph.master.lstStyle, tcm));
  if (ph.layout?.lstStyle) chain = mergeList(chain, parseListStyle(ph.layout.lstStyle, tcl));
  chain = mergeList(chain, parseListStyle(child(txBody, "a:lstStyle"), tc));

  const tb: TextBody = { paragraphs: [], vAlign: "top", autofit: "none", wrap: true };
  readBodyPr([ph.master?.bodyPr, ph.layout?.bodyPr, child(txBody, "a:bodyPr")], tb);
  const isTitle = phType ? normPh(phType) === "title" : false;
  const defaultFont = isTitle ? s.theme.major : s.theme.minor;
  const defaultColor = s.theme.colors[s.cc.map.tx1 ?? "dk1"] ?? "#000000";

  for (const p of children(txBody, "a:p")) {
    // pptxgenjs pot escriure diversos a:pPr dins el mateix a:p: es pren el primer
    const pPrNode = child(p, "a:pPr");
    const lvl = Math.max(0, Math.min(8, attrNum(pPrNode, "lvl") ?? 0));
    const own = parsePPr(pPrNode, tc);
    const merged = mergeLvl(chain[lvl], own);
    const runBase: RunStyle = { font: defaultFont, color: defaultColor, size: 18, ...merged.r };
    const para: Paragraph = { ...merged.p, runs: [] };
    if (lvl) para.level = lvl;
    if (para.bullet === undefined) para.bullet = "none";
    if (para.bullet === "none") { delete para.bulletChar; delete para.bulletScheme; delete para.bulletColor; delete para.bulletFont; delete para.bulletSize; delete para.bulletStart; }
    for (const r of children(p)) {
      if (r.name === "a:r" || r.name === "a:fld") {
        const st = { ...runBase, ...parseRPr(child(r, "a:rPr"), tc) };
        const t = textContent(child(r, "a:t"));
        const run: TextRun = { text: t, ...clean(st) };
        if (r.name === "a:fld") {
          const ft = r.attrs.type ?? "";
          if (ft === "slidenum") run.field = "slidenum";
          else if (ft.startsWith("datetime")) run.field = "datetime";
        }
        if (t || run.field) para.runs.push(run);
      } else if (r.name === "a:br") {
        const st = { ...runBase, ...parseRPr(child(r, "a:rPr"), tc) };
        para.runs.push({ text: "\n", ...clean(st) });
      }
    }
    // Fusiona \n al fragment anterior quan té el mateix estil
    para.runs = mergeRuns(para.runs);
    const end = parseRPr(child(p, "a:endParaRPr"), tc);
    para.defaults = clean({ ...runBase, ...(para.runs.length ? {} : end) });
    tb.paragraphs.push(para);
  }
  if (!tb.paragraphs.length) tb.paragraphs.push({ runs: [], bullet: "none", defaults: { font: defaultFont, color: defaultColor, size: 18 } });
  return tb;
}

function clean<T extends object>(o: T): T {
  const out = {} as T;
  for (const [k, v] of Object.entries(o)) {
    if (v === undefined || v === false) continue;
    if (k === "caps" && v === "none") continue;
    if (k === "baseline" && v === 0) continue;
    (out as Record<string, unknown>)[k] = v;
  }
  return out;
}

function sameStyle(a: TextRun, b: TextRun): boolean {
  const ka = { ...a, text: "" }, kb = { ...b, text: "" };
  return JSON.stringify(ka) === JSON.stringify(kb);
}

export function mergeRuns(runs: TextRun[]): TextRun[] {
  const out: TextRun[] = [];
  for (const r of runs) {
    const prev = out[out.length - 1];
    if (prev && !prev.field && !r.field && sameStyle(prev, r)) prev.text += r.text;
    else out.push({ ...r });
  }
  return out;
}

// ─── Imatges ─────────────────────────────────────────────────────────────────

function readPic(ctx: ReadCtx, s: SlideCtx, n: XNode, xf: Xform): SlideElement | null {
  const nv = child(n, "p:nvPicPr");
  const cNvPr = child(nv, "p:cNvPr");
  const phNode = xpath(nv, "p:nvPr", "p:ph");
  const ph = phLookup(s, phNode);
  const spPr = child(n, "p:spPr");
  const rect = placeRect(spPr, ph, xf);
  const blipFill = child(n, "p:blipFill");
  const blip = child(blipFill, "a:blip");
  const rid = blip?.attrs["r:embed"];
  const rel = rid ? s.rels.get(rid) : undefined;
  const nvPr = child(nv, "p:nvPr");
  const isVideo = !!child(nvPr, "a:videoFile") || !!find(nvPr, "p14:media") || !!child(nvPr, "a:quickTimeFile");
  const isAudio = !!child(nvPr, "a:audioFile") || !!child(nvPr, "a:wavAudioFile");
  if ((isVideo || isAudio) && !s.inherited) {
    // Multimèdia: es conserva l'objecte original (vídeo/àudio i imatge de portada)
    ctx.warnings.add(isVideo ? "Els vídeos no es reprodueixen a l'editor (es conserven en desar)" : "Els àudios no es reprodueixen a l'editor (es conserven en desar)");
    const el: UnsupportedElement = {
      type: "unsupported", id: newId(), x: rect.x, y: rect.y, w: rect.w, h: rect.h,
      ...(rect.rot ? { rotation: normRot(rect.rot) } : {}),
      kind: isVideo ? "video" : "audio",
      label: isVideo ? "Vídeo" : "Àudio",
      ...(cNvPr?.attrs.name ? { name: cNvPr.attrs.name } : {}),
      raw: rawXml(s, n),
      rawRels: collectRawRels(s, n),
    };
    if (rel && !rel.external) ctx.images.push({ path: rel.target, set: (data) => { el.previewSrc = data; } });
    if (cNvPr?.attrs.id) s.spids.set(cNvPr.attrs.id, el);
    return el;
  }
  // Imatge enllaçada (r:link extern)
  const linkRid = blip?.attrs["r:link"];
  const linkRel = !rel && linkRid ? s.rels.get(linkRid) : undefined;
  const src = rel?.target;
  const el: ImageElement = {
    type: "image",
    id: newId(),
    x: rect.x, y: rect.y, w: rect.w, h: rect.h,
    src: "",
    ...(src && !rel?.external ? { mediaRef: src } : {}),
    ...(rect.rot ? { rotation: normRot(rect.rot) } : {}),
    ...(rect.flipH ? { flipH: true } : {}),
    ...(rect.flipV ? { flipV: true } : {}),
  };
  const sr = child(blipFill, "a:srcRect");
  if (sr) {
    const g = (k: string) => (attrNum(sr, k) ?? 0) / 100000;
    const crop = { l: g("l"), t: g("t"), r: g("r"), b: g("b") };
    if (crop.l || crop.t || crop.r || crop.b) el.crop = crop;
  }
  const alpha = attrNum(child(blip, "a:alphaModFix"), "amt");
  if (alpha !== undefined && alpha < 100000) el.opacity = alpha / 100000;
  const prst = child(spPr, "a:prstGeom")?.attrs.prst;
  if (prst && prst !== "rect") el.geometry = prst;
  const line = parseLine(child(spPr, "a:ln"), s.cc);
  if (line && line.color) el.line = line;
  const shadow = parseShadow(child(spPr, "a:effectLst"), s.cc);
  if (shadow) el.shadow = shadow;
  if (cNvPr?.attrs.name) el.name = cNvPr.attrs.name;
  if (cNvPr?.attrs.descr) el.alt = cNvPr.attrs.descr;
  if (cNvPr?.attrs.hidden === "1") el.hidden = true;
  if (phNode) el.placeholder = "pic";
  const hl = child(cNvPr, "a:hlinkClick")?.attrs["r:id"];
  if (hl) { const r = s.rels.get(hl); const u = r?.external ? safeUrl(r.target) : undefined; if (u) el.link = u; }
  if (isVideo || isAudio) el.alt = (el.alt ? el.alt + " · " : "") + (isVideo ? "Vídeo" : "Àudio");
  // SVG (extensió asvg:svgBlip)
  const svgBlip = findAll(blip, "asvg:svgBlip")[0];
  const svgRel = svgBlip?.attrs["r:embed"] ? s.rels.get(svgBlip.attrs["r:embed"]) : undefined;
  if (src && !rel?.external) {
    ctx.images.push({
      path: src,
      svgPath: svgRel && !svgRel.external ? svgRel.target : undefined,
      set: (data, w, h) => { el.src = data; if (w) el.naturalW = w; if (h) el.naturalH = h; },
    });
  } else if (rel?.external) {
    el.src = /^https?:\/\//i.test(rel.target) ? rel.target : "";
  } else if (linkRel?.external && /^https?:\/\//i.test(linkRel.target)) {
    el.src = linkRel.target;
  }
  if (svgRel && !svgRel.external) el.svgRef = svgRel.target;
  if (find(nv, "clio:inherited")) { el.inherited = true; el.locked = true; }
  if (find(nv, "clio:locked")) el.locked = true;
  if (cNvPr?.attrs.id) s.spids.set(cNvPr.attrs.id, el);
  return el;
}

const MIME: Record<string, string> = {
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", bmp: "image/bmp", svg: "image/svg+xml",
  webp: "image/webp", tif: "image/tiff", tiff: "image/tiff", emf: "image/x-emf", wmf: "image/x-wmf", ico: "image/x-icon",
};

function ext(p: string): string {
  const m = /\.([a-z0-9]+)$/i.exec(p);
  return m ? m[1].toLowerCase() : "";
}

/** Píxels màxims d'una imatge que es descodifica (protecció contra bombes de descompressió) */
export const MAX_IMAGE_PIXELS = 40_000_000;

/** Converteix bytes d'imatge a data URI (amb reducció opcional via sharp) */
export async function imageToDataUri(bytes: Uint8Array, extension: string, maxPx: number): Promise<{ src: string; w?: number; h?: number; pixels?: number } | null> {
  const e = extension.toLowerCase();
  if (e === "emf" || e === "wmf" || e === "wdp") return null;
  if (e === "svg") return bytes.length <= 3_000_000 ? { src: "data:image/svg+xml;base64," + Buffer.from(bytes).toString("base64") } : null;
  const needsConvert = e === "tif" || e === "tiff" || e === "bmp";
  let sharpLib: typeof import("sharp") | null = null;
  try { sharpLib = (await import("sharp")).default; } catch { sharpLib = null; }
  if (!sharpLib) {
    const mime = MIME[e];
    if (!mime || needsConvert || bytes.length > 4_000_000) return null;
    return { src: `data:${mime};base64,` + Buffer.from(bytes).toString("base64") };
  }
  try {
    const img = sharpLib(Buffer.from(bytes), { animated: false, limitInputPixels: MAX_IMAGE_PIXELS });
    const meta = await img.metadata();
    const w = meta.width ?? 0, h = meta.height ?? 0;
    const pixels = w * h;
    if (!w || !h || pixels > MAX_IMAGE_PIXELS) return null;
    const big = Math.max(w, h) > maxPx || bytes.length > 900_000;
    if (!big && !needsConvert && (e === "png" || e === "jpg" || e === "jpeg" || e === "gif" || e === "webp")) {
      return { src: `data:${MIME[e]};base64,` + Buffer.from(bytes).toString("base64"), w, h, pixels };
    }
    let pipe = img.rotate();
    if (Math.max(w, h) > maxPx) pipe = pipe.resize({ width: w >= h ? maxPx : undefined, height: h > w ? maxPx : undefined, withoutEnlargement: true });
    const alpha = !!meta.hasAlpha;
    const out = alpha ? await pipe.png({ compressionLevel: 8, palette: bytes.length > 400_000 }).toBuffer() : await pipe.jpeg({ quality: 84, mozjpeg: true }).toBuffer();
    return { src: `data:${alpha ? "image/png" : "image/jpeg"};base64,` + out.toString("base64"), w, h, pixels };
  } catch {
    // Format desconegut o imatge massa gran: no es mostra (no s'envia sense validar al navegador)
    return null;
  }
}

async function loadImages(ctx: ReadCtx) {
  const maxPx = ctx.opts.mode === "preview" ? 1600 : 2000;
  const budget = ctx.opts.mode === "preview" ? 30_000_000 : 60_000_000;
  // Píxels descodificats en total (cada imatge passa per memòria sense comprimir)
  const pixelBudget = ctx.opts.mode === "preview" ? 300_000_000 : 600_000_000;
  let used = 0;
  let pixelsUsed = 0;
  const cache = new Map<string, { src: string; w?: number; h?: number; pixels?: number } | null>();
  for (const t of ctx.images) {
    const key = t.svgPath ?? t.path;
    let r = cache.get(key);
    if (r === undefined) {
      r = null;
      if (used < budget && pixelsUsed < pixelBudget) {
        if (t.svgPath) {
          const b = await ctx.pkg.bytes(t.svgPath);
          if (b) r = await imageToDataUri(b, "svg", maxPx);
        }
        if (!r) {
          const b = await ctx.pkg.bytes(t.path);
          if (b) r = await imageToDataUri(b, ext(t.path), maxPx);
          if (!r && b) ctx.warnings.add("Algunes imatges (EMF/WMF) no es poden mostrar al navegador");
        }
      } else {
        ctx.warnings.add("La presentació té massa imatges: algunes no es mostren a la previsualització");
      }
      if (r) { used += r.src.length; pixelsUsed += r.pixels ?? 0; }
      cache.set(key, r);
    }
    if (r) t.set(r.src, r.w, r.h);
  }
}

// ─── Taules i marcs gràfics ──────────────────────────────────────────────────

/** Relacions referenciades per un fragment XML (atributs r:*) */
function collectRawRels(s: SlideCtx, n: XNode, seen = new Set<string>(), out: NonNullable<UnsupportedElement["rawRels"]> = []) {
  const walk = (x: XNode) => {
    for (const [k, v] of Object.entries(x.attrs)) {
      if (!k.startsWith("r:") || seen.has(v)) continue;
      const rel = s.rels.get(v);
      if (!rel) continue;
      seen.add(v);
      out.push({ id: v, target: rel.target, type: rel.type, ...(rel.external ? { external: true } : {}) });
    }
    x.children.forEach((c) => c.name !== "#text" && walk(c));
  };
  walk(n);
  return out;
}

/** XML original d'un objecte (amb les declaracions d'espais de noms de l'arrel) */
function rawXml(s: SlideCtx, n: XNode): string | undefined {
  if (s.inherited) return undefined;
  const copy: XNode = { ...n, attrs: { ...n.attrs } };
  for (const [k, v] of Object.entries(s.rootNs)) if (!(k in copy.attrs)) copy.attrs[k] = v;
  return serializeXml(copy);
}

/** Primer xfrm (a:xfrm, p:xfrm, p14:xfrm…) d'un objecte */
function anyXfrm(n: XNode | undefined): XNode | undefined {
  if (!n) return undefined;
  for (const c of children(n)) {
    if (local(c.name) === "xfrm" && child(c, "a:off")) return c;
  }
  for (const c of children(n)) {
    if (c.name === "p:spPr" || c.name === "p:grpSpPr") { const x = child(c, "a:xfrm"); if (x) return x; }
  }
  return undefined;
}

async function readGraphicFrame(ctx: ReadCtx, s: SlideCtx, n: XNode, xf: Xform): Promise<SlideElement | null> {
  const nv = child(n, "p:nvGraphicFramePr");
  const cNvPr = child(nv, "p:cNvPr");
  const phNode = xpath(nv, "p:nvPr", "p:ph");
  const ph = phLookup(s, phNode);
  const rect = placeRect(undefined, ph, xf, child(n, "p:xfrm"));
  const gd = xpath(n, "a:graphic", "a:graphicData");
  const uri = gd?.attrs.uri ?? "";
  const base = {
    id: newId(),
    x: rect.x, y: rect.y, w: rect.w, h: rect.h,
    ...(cNvPr?.attrs.name ? { name: cNvPr.attrs.name } : {}),
  };
  if (uri.endsWith("/table")) {
    const tbl = child(gd, "a:tbl");
    if (tbl) {
      const el = readTable(ctx, s, tbl, base);
      if (cNvPr?.attrs.id) s.spids.set(cNvPr.attrs.id, el);
      return el;
    }
  }
  // No editable: es conserva l'XML original
  let kind: UnsupportedElement["kind"] = "other";
  let label = "Objecte incrustat";
  let previewSrc: string | undefined;
  let preview: SlideElement[] | undefined;
  if (uri.includes("/chart")) {
    kind = "chart"; label = "Gràfic";
    const rid = find(gd, "c:chart")?.attrs["r:id"];
    const rel = rid ? s.rels.get(rid) : undefined;
    if (rel) {
      const cx = await ctx.pkg.xml(rel.target);
      if (cx) {
        const accents = ["accent1", "accent2", "accent3", "accent4", "accent5", "accent6"].map((k) => s.theme.colors[k]);
        const data = parseChartXml(cx, accents, (node) => resolveColor(node, s.cc)?.hex);
        if (data) {
          const pw = Math.max(200, Math.round(rect.w * 1.5)), phh = Math.max(140, Math.round(rect.h * 1.5));
          previewSrc = svgDataUri(chartToSvg(data, pw, phh, { font: s.theme.minor }));
          if (data.title) label = `Gràfic: ${data.title}`;
        }
      }
    }
  } else if (uri.includes("/diagram")) {
    kind = "smartart"; label = "SmartArt";
    const drel = [...s.rels.values()].find((r) => r.type.endsWith(REL_NS_TYPES.diagramDrawing));
    // Si hi ha diversos SmartArt, el dibuix associat és el de dsp referenciat per les dades
    const dm = find(gd, "dgm:relIds")?.attrs["r:dm"];
    let drawingPath = drel?.target;
    if (dm) {
      const dataRel = s.rels.get(dm);
      if (dataRel) {
        const dataX = await ctx.pkg.xml(dataRel.target);
        const relId = find(dataX, "dsp:dataModelExt")?.attrs.relId;
        if (relId && s.rels.get(relId)) drawingPath = s.rels.get(relId)!.target;
      }
    }
    if (drawingPath) {
      const txt = await ctx.pkg.text(drawingPath);
      if (txt) {
        const dx = parseXml(txt.replace(/<(\/?)dsp:/g, "<$1p:"));
        const drawRels = await ctx.pkg.rels(drawingPath);
        const sub: SlideElement[] = [];
        const dctx: SlideCtx = { ...s, part: drawingPath, rels: drawRels, spids: new Map() };
        await readTree(ctx, dctx, child(dx, "p:spTree"), IDENT, sub, "slide");
        preview = sub.map((e) => ({ ...e, groupId: undefined }));
      }
    }
  } else if (uri.includes("/ole")) {
    kind = "ole"; label = "Objecte OLE";
    const pic = find(gd, "p:pic");
    const rid = find(pic, "a:blip")?.attrs["r:embed"];
    const rel = rid ? s.rels.get(rid) : undefined;
    const progId = find(gd, "p:oleObj")?.attrs.progId;
    if (progId) label = progId.startsWith("Excel") ? "Full de càlcul incrustat" : progId.startsWith("Word") ? "Document incrustat" : `Objecte: ${progId}`;
    if (rel) {
      const b = await ctx.pkg.bytes(rel.target);
      const r = b ? await imageToDataUri(b, ext(rel.target), 1200) : null;
      if (r) previewSrc = r.src;
    }
  } else if (uri.includes("math")) {
    kind = "math"; label = "Equació";
  }
  ctx.warnings.add(kind === "chart" ? "Els gràfics es mostren com a imatge i no es poden editar (es conserven en desar)"
    : kind === "smartart" ? "Els SmartArt no es poden editar (es conserven en desar)"
    : "Hi ha objectes incrustats que no es poden editar (es conserven en desar)");
  // Relacions referenciades
  const seen = new Set<string>();
  const rawRels = collectRawRels(s, n, seen);
  // SmartArt: el dibuix (diagramDrawing) també s'ha de conservar
  if (kind === "smartart") {
    for (const r of s.rels.values()) {
      if (r.type.endsWith(REL_NS_TYPES.diagramDrawing) && !seen.has(r.id)) { seen.add(r.id); rawRels.push({ id: r.id, target: r.target, type: r.type }); }
    }
  }
  const raw = rawXml(s, n);
  const el: UnsupportedElement = {
    type: "unsupported",
    ...base,
    kind,
    label,
    ...(previewSrc ? { previewSrc } : {}),
    // Les formes del dibuix de SmartArt (dsp) ja són relatives al marc
    ...(preview?.length ? { preview } : {}),
    ...(raw ? { raw, rawRels } : {}),
  };
  if (cNvPr?.attrs.id) s.spids.set(cNvPr.attrs.id, el);
  return el;
}

interface TStyleParts { [k: string]: XNode | undefined }

function tableStyleFor(ctx: ReadCtx, id: string | undefined): TStyleParts | null {
  if (!id || !ctx.tableStyles) return null;
  const st = children(ctx.tableStyles, "a:tblStyle").find((t) => t.attrs.styleId === id);
  if (!st) return null;
  const parts: TStyleParts = {};
  for (const c of children(st)) parts[local(c.name)] = c;
  return parts;
}

function readTable(ctx: ReadCtx, s: SlideCtx, tbl: XNode, base: { id: string; x: number; y: number; w: number; h: number; name?: string }): TableElement {
  const tblPr = child(tbl, "a:tblPr");
  const firstRow = tblPr?.attrs.firstRow === "1";
  const bandRow = tblPr?.attrs.bandRow === "1";
  const firstCol = tblPr?.attrs.firstCol === "1";
  const lastRow = tblPr?.attrs.lastRow === "1";
  const lastCol = tblPr?.attrs.lastCol === "1";
  const styleId = textContent(child(tblPr, "a:tableStyleId")).trim() || undefined;
  const cols = children(child(tbl, "a:tblGrid"), "a:gridCol").map((g) => emuToPt(attrNum(g, "w") ?? 0));
  const trs = children(tbl, "a:tr");
  const parts = tableStyleFor(ctx, styleId);
  const accent = s.theme.colors.accent1 ?? "#4472C4";
  const tblFill = fillOf(tblPr, s.cc, ctx, s.rels);

  // Estil per part (cel·la): fill, borders, text
  type PartStyle = { fill?: Fill; color?: string; bold?: boolean; borders?: TableCell["borders"] };
  const partStyle = (name: string): PartStyle | undefined => {
    if (parts) {
      const p = parts[name];
      if (!p) return undefined;
      const out: PartStyle = {};
      const tcStyle = child(p, "a:tcStyle");
      const fillNode = child(tcStyle, "a:fill");
      if (fillNode) out.fill = fillOf(fillNode, s.cc, ctx, s.rels);
      const fref = child(tcStyle, "a:fillRef");
      if (!out.fill && fref) { const c = resolveColor(fref, s.cc); if (c) out.fill = { type: "solid", color: c.hex }; }
      const bdr = child(tcStyle, "a:tcBdr");
      if (bdr) {
        const b = (k: string): CellBorder | null | undefined => {
          const ln = child(child(bdr, `a:${k}`), "a:ln");
          if (!ln) return undefined;
          const l = parseLine(ln, s.cc);
          return l && l.color ? { color: l.color, width: l.width } : null;
        };
        out.borders = { l: b("left"), r: b("right"), t: b("top"), b: b("bottom") };
        const ih = b("insideH"), iv = b("insideV");
        if (ih !== undefined) { out.borders.t ??= ih; out.borders.b ??= ih; }
        if (iv !== undefined) { out.borders.l ??= iv; out.borders.r ??= iv; }
      }
      const tx = child(p, "a:tcTxStyle");
      if (tx) {
        if (tx.attrs.b === "on") out.bold = true;
        const c = resolveColor(tx, s.cc) ?? resolveColor(child(tx, "a:fontRef"), s.cc);
        if (c) out.color = c.hex;
      }
      return out;
    }
    // Aproximació de l'estil mitjà 2 (per defecte de PowerPoint)
    if (!styleId) return undefined;
    const tint = (t: number) => mixHex(accent, "#FFFFFF", t);
    const white: CellBorder = { color: "#FFFFFF", width: 1 };
    switch (name) {
      case "wholeTbl": return { fill: { type: "solid", color: tint(0.8) }, borders: { l: white, r: white, t: white, b: white }, color: "#000000" };
      case "band1H": return { fill: { type: "solid", color: tint(0.6) } };
      case "firstRow": return { fill: { type: "solid", color: accent }, color: "#FFFFFF", bold: true };
      case "lastRow": return { fill: { type: "solid", color: accent }, color: "#FFFFFF", bold: true };
      case "firstCol": case "lastCol": return { fill: { type: "solid", color: accent }, color: "#FFFFFF", bold: true };
      default: return undefined;
    }
  };

  const rows = trs.map((tr, ri) => {
    const tcs = children(tr, "a:tc");
    const cells: TableCell[] = tcs.map((tcN, ci) => {
      // Estil de taula aplicat per ordre de prioritat
      const applied: PartStyle[] = [];
      const ws = partStyle("wholeTbl"); if (ws) applied.push(ws);
      const bodyRow = firstRow ? ri - 1 : ri;
      if (bandRow && !(firstRow && ri === 0) && !(lastRow && ri === trs.length - 1)) {
        const bs = partStyle(bodyRow % 2 === 0 ? "band1H" : "band2H"); if (bs) applied.push(bs);
      }
      if (firstCol && ci === 0) { const p = partStyle("firstCol"); if (p) applied.push(p); }
      if (lastCol && ci === tcs.length - 1) { const p = partStyle("lastCol"); if (p) applied.push(p); }
      if (lastRow && ri === trs.length - 1) { const p = partStyle("lastRow"); if (p) applied.push(p); }
      if (firstRow && ri === 0) { const p = partStyle("firstRow"); if (p) applied.push(p); }
      const st: PartStyle = {};
      for (const a of applied) {
        if (a.fill) st.fill = a.fill;
        if (a.color) st.color = a.color;
        if (a.bold) st.bold = true;
        if (a.borders) st.borders = { ...st.borders, ...Object.fromEntries(Object.entries(a.borders).filter(([, v]) => v !== undefined)) };
      }
      const tcPr = child(tcN, "a:tcPr");
      const txBody = child(tcN, "a:txBody");
      const textBodyNode = txBody ?? parseXml("<a:txBody><a:bodyPr/><a:p/></a:txBody>");
      const text = readTextBody(ctx, s, textBodyNode, {}, undefined, { color: st.color });
      if (st.bold) text.paragraphs.forEach((p) => p.runs.forEach((r) => { if (!child(tcN, "a:txBody") || r.bold === undefined) r.bold = true; }));
      // Marges i ancoratge de cel·la
      const g = (k: string, d: number) => { const v = attrNum(tcPr, k); return v === undefined ? d : emuToPt(v); };
      text.insets = { l: g("marL", 7.2), r: g("marR", 7.2), t: g("marT", 3.6), b: g("marB", 3.6) };
      const anchor = tcPr?.attrs.anchor;
      text.vAlign = anchor === "ctr" ? "middle" : anchor === "b" ? "bottom" : "top";
      const ownFill = fillOf(tcPr, s.cc, ctx, s.rels);
      const fill = ownFill ?? st.fill ?? tblFill;
      const borders: TableCell["borders"] = { ...(st.borders ?? {}) };
      for (const [k, tag] of [["l", "a:lnL"], ["r", "a:lnR"], ["t", "a:lnT"], ["b", "a:lnB"]] as const) {
        const ln = child(tcPr, tag);
        if (ln) {
          const l = parseLine(ln, s.cc);
          borders[k] = l && l.color && l.width > 0 ? { color: l.color, width: l.width } : null;
        }
      }
      const cell: TableCell = { text };
      if (fill && fill.type !== "none") cell.fill = fill;
      if (Object.keys(borders).length) cell.borders = borders;
      const gs = attrNum(tcN, "gridSpan"); if (gs && gs > 1) cell.gridSpan = Math.min(Math.floor(gs), Math.max(1, tcs.length - ci));
      const rs = attrNum(tcN, "rowSpan"); if (rs && rs > 1) cell.rowSpan = Math.min(Math.floor(rs), Math.max(1, trs.length - ri));
      if (tcN.attrs.hMerge === "1" || tcN.attrs.vMerge === "1") cell.merged = true;
      return cell;
    });
    return { h: emuToPt(attrNum(tr, "h") ?? 0) || 20, cells };
  });
  return {
    type: "table",
    ...base,
    cols,
    rows,
    ...(firstRow ? { firstRow } : {}),
    ...(bandRow ? { bandRow } : {}),
    ...(styleId ? { styleId } : {}),
  };
}

// ─── Transicions i animacions ────────────────────────────────────────────────

const TRANSITION_MAP: Record<string, TransitionType> = {
  fade: "fade", push: "push", wipe: "wipe", cover: "cover", pull: "cover", split: "split", zoom: "zoom", dissolve: "dissolve",
  cut: "cut", flip: "flip", prism: "flip", conveyor: "push", pan: "push", reveal: "fade", morph: "fade", randomBar: "dissolve",
  blinds: "wipe", checker: "dissolve", circle: "zoom", diamond: "zoom", plus: "zoom", wedge: "wipe", wheel: "wipe", strips: "wipe",
  newsflash: "zoom", random: "fade", vortex: "zoom", ripple: "zoom", glitter: "dissolve", honeycomb: "dissolve", flash: "fade",
  shred: "dissolve", switch: "flip", gallery: "push", cube: "push", doors: "split", box: "zoom", ferris: "push", flythrough: "zoom",
  warp: "zoom", curtains: "split", wind: "push", prestige: "fade", fracture: "dissolve", crush: "zoom", peelOff: "cover", pageCurlDouble: "cover",
  pageCurlSingle: "cover", airplane: "push", origami: "flip", vortex2: "zoom",
};

function readTransition(x: XNode): Transition | undefined {
  let tr = child(x, "p:transition");
  if (!tr) {
    for (const ac of children(x, "mc:AlternateContent")) {
      tr = find(child(ac, "mc:Choice"), "p:transition") ?? find(child(ac, "mc:Fallback"), "p:transition");
      if (tr) break;
    }
  }
  if (!tr) return undefined;
  const kid = children(tr).find((c) => local(c.name) !== "sndAc" && local(c.name) !== "extLst");
  const type: TransitionType = kid ? TRANSITION_MAP[local(kid.name)] ?? "fade" : "none";
  const durAttr = Object.entries(tr.attrs).find(([k]) => k.endsWith(":dur"))?.[1];
  const spd = tr.attrs.spd;
  const durationMs = durAttr ? Number(durAttr) : spd === "fast" ? 500 : spd === "slow" ? 1000 : 750;
  const out: Transition = { type, durationMs: Number.isFinite(durationMs) ? durationMs : 700 };
  const dir = kid?.attrs.dir;
  if (dir === "l" || dir === "r" || dir === "u" || dir === "d") out.dir = dir;
  const adv = attrNum(tr, "advTm");
  if (adv !== undefined && tr.attrs.advClick !== undefined) out.advanceAfterMs = adv;
  else if (adv !== undefined) out.advanceAfterMs = adv;
  if (type === "none" && !out.advanceAfterMs) return undefined;
  return out;
}

const PRESET_ANIM: Record<string, AnimationType> = { "1": "appear", "10": "fade", "2": "fly", "22": "wipe", "53": "zoom", "23": "zoom", "21": "zoom", "42": "float", "47": "float" };

function readTiming(x: XNode, spids: Map<string, SlideElement>) {
  const timing = child(x, "p:timing");
  if (!timing) return;
  let order = 0;
  for (const ctn of findAll(timing, "p:cTn")) {
    if (ctn.attrs.presetClass !== "entr") continue;
    const tgt = find(ctn, "p:spTgt")?.attrs.spid;
    const el = tgt ? spids.get(tgt) : undefined;
    if (!el || el.animation) continue;
    const type = PRESET_ANIM[ctn.attrs.presetID ?? ""] ?? "fade";
    let dur = 500;
    for (const c of findAll(ctn, "p:cTn")) {
      const d = Number(c.attrs.dur);
      if (Number.isFinite(d) && d > 1) { dur = d; break; }
    }
    const node = ctn.attrs.nodeType;
    const sub = Number(ctn.attrs.presetSubtype ?? 0);
    const anim: Animation = {
      type,
      durationMs: dur,
      trigger: node === "withEffect" ? "with" : node === "afterEffect" ? "after" : "click",
      order: order++,
    };
    if (type === "fly") anim.dir = sub === 8 ? "l" : sub === 2 ? "r" : sub === 1 ? "u" : "d";
    if (type === "wipe") anim.dir = sub === 8 ? "l" : sub === 2 ? "r" : sub === 1 ? "u" : "d";
    const delay = Number(find(ctn, "p:cond")?.attrs.delay);
    if (Number.isFinite(delay) && delay > 0) anim.delayMs = delay;
    el.animation = anim;
  }
}
