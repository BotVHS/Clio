/**
 * Escriptor DeckModel → PPTX. NOMÉS servidor.
 *
 * pptxgenjs genera l'esquelet del paquet (presentation.xml, patró, disseny, tema,
 * patró de notes, notes, diapositives ocultes, seccions, mida) — una base que
 * PowerPoint obre sense problemes — i després es reescriu el contingut de cada
 * diapositiva amb DrawingML generat aquí, que permet tot el que el model admet:
 * degradats, geometries predefinides i lliures, rotació/volteig, text enriquit
 * complet, taules amb combinacions, ombres, imatges retallades, transicions,
 * animacions d'entrada, grups i objectes originals conservats (gràfics, SmartArt,
 * OLE) copiant-ne les parts del fitxer original.
 */

import { createHash } from "crypto";
import type JSZipType from "jszip";
import {
  DEFAULT_THEME, ptToEmu,
  type Animation, type CustomPath, type DeckModel, type Fill, type ImageElement, type LineStyle, type Paragraph,
  type Shadow, type ShapeProps, type SlideElement, type SlideModel, type TableElement, type TextBody, type TextRun,
  type UnsupportedElement,
} from "./model";
import { escapeXml as esc, parseXml, serializeXml, children, child, type XNode } from "./xml";
import { resolvePath } from "./pptx-reader";
import { isLineGeometry } from "./geometry";

const NS_A = "http://schemas.openxmlformats.org/drawingml/2006/main";
const NS_R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const NS_P = "http://schemas.openxmlformats.org/presentationml/2006/main";
const REL_IMAGE = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/image";
const REL_LINK = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink";

const VALID_PRESETS = new Set([
  "line", "lineInv", "triangle", "rtTriangle", "rect", "diamond", "parallelogram", "trapezoid", "nonIsoscelesTrapezoid", "pentagon", "hexagon",
  "heptagon", "octagon", "decagon", "dodecagon", "star4", "star5", "star6", "star7", "star8", "star10", "star12", "star16", "star24", "star32",
  "roundRect", "round1Rect", "round2SameRect", "round2DiagRect", "snipRoundRect", "snip1Rect", "snip2SameRect", "snip2DiagRect", "plaque",
  "ellipse", "teardrop", "homePlate", "chevron", "pieWedge", "pie", "blockArc", "donut", "noSmoking", "rightArrow", "leftArrow", "upArrow",
  "downArrow", "stripedRightArrow", "notchedRightArrow", "bentUpArrow", "leftRightArrow", "upDownArrow", "leftUpArrow", "leftRightUpArrow",
  "quadArrow", "leftArrowCallout", "rightArrowCallout", "upArrowCallout", "downArrowCallout", "leftRightArrowCallout", "upDownArrowCallout",
  "quadArrowCallout", "bentArrow", "uturnArrow", "circularArrow", "leftCircularArrow", "leftRightCircularArrow", "curvedRightArrow",
  "curvedLeftArrow", "curvedUpArrow", "curvedDownArrow", "swooshArrow", "cube", "can", "lightningBolt", "heart", "sun", "moon", "smileyFace",
  "irregularSeal1", "irregularSeal2", "foldedCorner", "bevel", "frame", "halfFrame", "corner", "diagStripe", "chord", "arc", "leftBracket",
  "rightBracket", "leftBrace", "rightBrace", "bracketPair", "bracePair", "straightConnector1", "bentConnector2", "bentConnector3",
  "bentConnector4", "bentConnector5", "curvedConnector2", "curvedConnector3", "curvedConnector4", "curvedConnector5", "callout1", "callout2",
  "callout3", "accentCallout1", "accentCallout2", "accentCallout3", "borderCallout1", "borderCallout2", "borderCallout3",
  "accentBorderCallout1", "accentBorderCallout2", "accentBorderCallout3", "wedgeRectCallout", "wedgeRoundRectCallout", "wedgeEllipseCallout",
  "cloudCallout", "cloud", "ribbon", "ribbon2", "ellipseRibbon", "ellipseRibbon2", "leftRightRibbon", "verticalScroll", "horizontalScroll",
  "wave", "doubleWave", "plus", "flowChartProcess", "flowChartDecision", "flowChartInputOutput", "flowChartPredefinedProcess",
  "flowChartInternalStorage", "flowChartDocument", "flowChartMultidocument", "flowChartTerminator", "flowChartPreparation",
  "flowChartManualInput", "flowChartManualOperation", "flowChartConnector", "flowChartPunchedCard", "flowChartPunchedTape",
  "flowChartSummingJunction", "flowChartOr", "flowChartCollate", "flowChartSort", "flowChartExtract", "flowChartMerge",
  "flowChartOfflineStorage", "flowChartOnlineStorage", "flowChartMagneticTape", "flowChartMagneticDisk", "flowChartMagneticDrum",
  "flowChartDisplay", "flowChartDelay", "flowChartAlternateProcess", "flowChartOffpageConnector", "actionButtonBlank", "actionButtonHome",
  "actionButtonHelp", "actionButtonInformation", "actionButtonForwardNext", "actionButtonBackPrevious", "actionButtonEnd",
  "actionButtonBeginning", "actionButtonReturn", "actionButtonDocument", "actionButtonSound", "actionButtonMovie", "gear6", "gear9", "funnel",
  "mathPlus", "mathMinus", "mathMultiply", "mathDivide", "mathEqual", "mathNotEqual", "cornerTabs", "squareTabs", "plaqueTabs",
  "chartX", "chartStar", "chartPlus",
]);

const e = (pt: number | undefined) => String(ptToEmu(pt ?? 0));
const hex = (c: string) => c.replace("#", "").toUpperCase().padEnd(6, "0").slice(0, 6);

// ─── Context d'escriptura ────────────────────────────────────────────────────

interface Media { path: string; ext: string }

interface WriteCtx {
  zip: JSZipType;
  orig: JSZipType | null;
  origTypes: XNode | null;
  lang: string;
  media: Map<string, Media>;
  mediaN: number;
  defaults: Set<string>;
  overrides: Map<string, string>;
  copied: Set<string>;
  deck: DeckModel;
}

interface SlideWrite {
  rels: string[];
  relN: number;
  idN: number;
  slideNo: number;
  /** element → spid (per a les animacions) */
  spids: Map<string, number>;
  relCache: Map<string, string>;
}

function addRel(sw: SlideWrite, type: string, target: string, external = false): string {
  const key = `${type}|${target}|${external}`;
  const c = sw.relCache.get(key);
  if (c) return c;
  const id = `rIdC${++sw.relN}`;
  sw.rels.push(`<Relationship Id="${id}" Type="${type}" Target="${esc(target)}"${external ? ' TargetMode="External"' : ""}/>`);
  sw.relCache.set(key, id);
  return id;
}

function relTarget(fromDir: string, to: string): string {
  const a = fromDir.split("/").filter(Boolean), b = to.split("/").filter(Boolean);
  let i = 0;
  while (i < a.length && i < b.length - 1 && a[i] === b[i]) i++;
  return [...Array(a.length - i).fill(".."), ...b.slice(i)].join("/");
}

const EXT_MIME: Record<string, string> = {
  png: "image/png", jpeg: "image/jpeg", jpg: "image/jpeg", gif: "image/gif", svg: "image/svg+xml", emf: "image/x-emf", wmf: "image/x-wmf",
  bmp: "image/bmp", tiff: "image/tiff", tif: "image/tiff", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  bin: "application/vnd.openxmlformats-officedocument.oleObject", mp4: "video/mp4", m4a: "audio/mp4", mp3: "audio/mpeg", wdp: "image/vnd.ms-photo",
};

function ensureDefault(ctx: WriteCtx, ext: string) {
  const e2 = ext.toLowerCase();
  if (ctx.defaults.has(e2)) return;
  let ct = EXT_MIME[e2];
  const od = children(ctx.origTypes, "Default").find((d) => d.attrs.Extension?.toLowerCase() === e2);
  if (od?.attrs.ContentType) ct = od.attrs.ContentType;
  ctx.defaults.add(e2);
  if (ct) ctx.overrides.set(`default:${e2}`, ct);
}

function dataUriBytes(src: string): { bytes: Buffer; mime: string } | null {
  const m = /^data:([^;,]+)?(;base64)?,([\s\S]*)$/.exec(src);
  if (!m) return null;
  const mime = (m[1] || "application/octet-stream").toLowerCase();
  const bytes = m[2] ? Buffer.from(m[3], "base64") : Buffer.from(decodeURIComponent(m[3]), "utf-8");
  return { bytes, mime };
}

/** Registra una imatge i en retorna el camí dins el paquet (+ PNG si és SVG) */
async function registerImage(ctx: WriteCtx, src: string, mediaRef?: string): Promise<{ main: Media; svg?: Media } | null> {
  // Imatge original sense canvis: es copia del fitxer original
  if ((!src || !src.startsWith("data:")) && mediaRef && ctx.orig) {
    const key = "ref:" + mediaRef;
    const cached = ctx.media.get(key);
    if (cached) return { main: cached };
    const f = ctx.orig.file(mediaRef);
    if (f) {
      const bytes = await f.async("nodebuffer");
      const ext = (/\.([a-z0-9]+)$/i.exec(mediaRef)?.[1] ?? "png").toLowerCase();
      const m = await storeMedia(ctx, key, bytes, ext);
      return { main: m };
    }
  }
  if (!src) return null;
  let bytes: Buffer;
  let mime: string;
  if (src.startsWith("data:")) {
    const d = dataUriBytes(src);
    if (!d) return null;
    bytes = d.bytes; mime = d.mime;
  } else return null;
  const key = createHash("sha1").update(bytes).digest("hex");
  if (mime === "image/svg+xml") {
    const cachedSvg = ctx.media.get("svg:" + key), cachedPng = ctx.media.get("png:" + key);
    if (cachedSvg && cachedPng) return { main: cachedPng, svg: cachedSvg };
    let png: Buffer | null = null;
    try {
      const sharp = (await import("sharp")).default;
      png = await sharp(bytes, { density: 192 }).png().toBuffer();
    } catch { png = null; }
    const svgM = await storeMedia(ctx, "svg:" + key, bytes, "svg");
    if (!png) return { main: svgM };
    const pngM = await storeMedia(ctx, "png:" + key, png, "png");
    return { main: pngM, svg: svgM };
  }
  let ext = mime === "image/jpeg" || mime === "image/jpg" ? "jpeg" : mime === "image/png" ? "png" : mime === "image/gif" ? "gif" : "";
  if (!ext) {
    // webp, bmp, tiff, avif… → PNG
    try {
      const sharp = (await import("sharp")).default;
      bytes = await sharp(bytes).png().toBuffer();
      ext = "png";
    } catch { return null; }
  }
  return { main: await storeMedia(ctx, key, bytes, ext) };
}

async function storeMedia(ctx: WriteCtx, key: string, bytes: Buffer, ext: string): Promise<Media> {
  const c = ctx.media.get(key);
  if (c) return c;
  const p = `ppt/media/clio-${++ctx.mediaN}.${ext}`;
  ctx.zip.file(p, bytes);
  ensureDefault(ctx, ext);
  const m = { path: p, ext };
  ctx.media.set(key, m);
  return m;
}

/** Copia una part de l'original (i les seves relacions, recursivament) */
async function copyPart(ctx: WriteCtx, partPath: string, depth = 0) {
  if (!ctx.orig || depth > 6 || ctx.copied.has(partPath)) return;
  ctx.copied.add(partPath);
  if (ctx.zip.file(partPath)) return;
  const f = ctx.orig.file(partPath);
  if (!f) return;
  ctx.zip.file(partPath, await f.async("nodebuffer"));
  const ov = children(ctx.origTypes, "Override").find((o) => o.attrs.PartName === "/" + partPath);
  if (ov?.attrs.ContentType) ctx.overrides.set("/" + partPath, ov.attrs.ContentType);
  else ensureDefault(ctx, (/\.([a-z0-9]+)$/i.exec(partPath)?.[1] ?? "bin"));
  const dir = partPath.includes("/") ? partPath.slice(0, partPath.lastIndexOf("/")) : "";
  const relsPath = (dir ? dir + "/" : "") + "_rels/" + partPath.slice(dir ? dir.length + 1 : 0) + ".rels";
  const rf = ctx.orig.file(relsPath);
  if (!rf) return;
  const relsXml = await rf.async("string");
  ctx.zip.file(relsPath, relsXml);
  for (const r of children(parseXml(relsXml), "Relationship")) {
    if (r.attrs.TargetMode === "External" || !r.attrs.Target) continue;
    await copyPart(ctx, resolvePath(dir, r.attrs.Target), depth + 1);
  }
}

// ─── DrawingML ───────────────────────────────────────────────────────────────

function clr(c: string, alpha?: number): string {
  const a = alpha !== undefined && alpha < 1 ? `<a:alpha val="${Math.round(Math.max(0, alpha) * 100000)}"/>` : "";
  return a ? `<a:srgbClr val="${hex(c)}">${a}</a:srgbClr>` : `<a:srgbClr val="${hex(c)}"/>`;
}

async function fillXml(ctx: WriteCtx, sw: SlideWrite, f: Fill | undefined, opacity = 1): Promise<string> {
  if (!f || f.type === "none") return "<a:noFill/>";
  if (f.type === "solid") return `<a:solidFill>${clr(f.color, (f.alpha ?? 1) * opacity)}</a:solidFill>`;
  if (f.type === "gradient") {
    const stops = (f.stops.length ? f.stops : [{ pos: 0, color: "#FFFFFF" }, { pos: 1, color: "#000000" }])
      .map((s) => `<a:gs pos="${Math.round(Math.max(0, Math.min(1, s.pos)) * 100000)}">${clr(s.color, (s.alpha ?? 1) * opacity)}</a:gs>`).join("");
    const shade = f.kind === "radial"
      ? `<a:path path="circle"><a:fillToRect l="50000" t="50000" r="50000" b="50000"/></a:path>`
      : `<a:lin ang="${Math.round((((f.angle % 360) + 360) % 360) * 60000)}" scaled="0"/>`;
    return `<a:gradFill flip="none" rotWithShape="1"><a:gsLst>${stops}</a:gsLst>${shade}</a:gradFill>`;
  }
  const img = await registerImage(ctx, f.src, f.mediaRef);
  if (!img) return "<a:noFill/>";
  const rid = addRel(sw, REL_IMAGE, "../media/" + img.main.path.split("/").pop());
  const alpha = opacity < 1 ? `<a:alphaModFix amt="${Math.round(opacity * 100000)}"/>` : "";
  const mode = f.mode === "tile" ? `<a:tile tx="0" ty="0" sx="100000" sy="100000" flip="none" algn="tl"/>` : "<a:stretch><a:fillRect/></a:stretch>";
  return `<a:blipFill dpi="0" rotWithShape="1"><a:blip r:embed="${rid}">${alpha}</a:blip><a:srcRect/>${mode}</a:blipFill>`;
}

function lineXml(l: LineStyle | undefined, opacity = 1): string {
  if (!l || !l.color || l.width <= 0) return "<a:ln><a:noFill/></a:ln>";
  const dash = l.dash && l.dash !== "solid" ? `<a:prstDash val="${l.dash}"/>` : "";
  const head = l.head && l.head !== "none" ? `<a:headEnd type="${l.head}"/>` : "";
  const tail = l.tail && l.tail !== "none" ? `<a:tailEnd type="${l.tail}"/>` : "";
  return `<a:ln w="${e(l.width)}"><a:solidFill>${clr(l.color, (l.alpha ?? 1) * opacity)}</a:solidFill>${dash}<a:round/>${head}${tail}</a:ln>`;
}

function shadowXml(s: Shadow | undefined): string {
  if (!s) return "";
  return `<a:effectLst><a:outerShdw blurRad="${e(s.blur)}" dist="${e(s.dist)}" dir="${Math.round((((s.angle % 360) + 360) % 360) * 60000)}" algn="ctr" rotWithShape="0">${clr(s.color, s.alpha)}</a:outerShdw></a:effectLst>`;
}

function xfrmXml(el: SlideElement, tag = "a:xfrm"): string {
  const rot = el.rotation ? ` rot="${Math.round((((el.rotation % 360) + 360) % 360) * 60000)}"` : "";
  const fh = el.flipH ? ' flipH="1"' : "", fv = el.flipV ? ' flipV="1"' : "";
  return `<${tag}${rot}${fh}${fv}><a:off x="${e(el.x)}" y="${e(el.y)}"/><a:ext cx="${e(Math.max(0, el.w))}" cy="${e(Math.max(0, el.h))}"/></${tag}>`;
}

function geomXml(geometry: string, adj?: Record<string, number>, paths?: CustomPath[]): string {
  if (geometry === "custom" && paths?.length) {
    const ps = paths.map((p) => {
      const cmds = p.cmds.map((c) => {
        switch (c[0]) {
          case "M": return `<a:moveTo><a:pt x="${e(c[1])}" y="${e(c[2])}"/></a:moveTo>`;
          case "L": return `<a:lnTo><a:pt x="${e(c[1])}" y="${e(c[2])}"/></a:lnTo>`;
          case "C": return `<a:cubicBezTo><a:pt x="${e(c[1])}" y="${e(c[2])}"/><a:pt x="${e(c[3])}" y="${e(c[4])}"/><a:pt x="${e(c[5])}" y="${e(c[6])}"/></a:cubicBezTo>`;
          case "Q": return `<a:quadBezTo><a:pt x="${e(c[1])}" y="${e(c[2])}"/><a:pt x="${e(c[3])}" y="${e(c[4])}"/></a:quadBezTo>`;
          default: return "<a:close/>";
        }
      }).join("");
      return `<a:path w="${e(p.w)}" h="${e(p.h)}"${p.fill === false ? ' fill="none"' : ""}${p.stroke === false ? ' stroke="0"' : ""}>${cmds}</a:path>`;
    }).join("");
    return `<a:custGeom><a:avLst/><a:gdLst/><a:ahLst/><a:cxnLst/><a:rect l="l" t="t" r="r" b="b"/><a:pathLst>${ps}</a:pathLst></a:custGeom>`;
  }
  const prst = VALID_PRESETS.has(geometry) ? geometry : "rect";
  const gds = adj ? Object.entries(adj).map(([k, v]) => `<a:gd name="${esc(k)}" fmla="val ${Math.round(v)}"/>`).join("") : "";
  return `<a:prstGeom prst="${prst}"><a:avLst>${gds}</a:avLst></a:prstGeom>`;
}

// ─── Text ────────────────────────────────────────────────────────────────────

function rPrXml(ctx: WriteCtx, sw: SlideWrite, r: TextRun | Paragraph["defaults"], tag = "a:rPr", explicit = true): string {
  const s = r ?? {};
  const attrs: string[] = [`lang="${esc(ctx.lang)}"`];
  if (s.size) attrs.push(`sz="${Math.round(s.size * 100)}"`);
  if (s.bold !== undefined || explicit) attrs.push(`b="${s.bold ? 1 : 0}"`);
  if (s.italic !== undefined || explicit) attrs.push(`i="${s.italic ? 1 : 0}"`);
  if (s.underline) attrs.push('u="sng"');
  if (s.strike) attrs.push('strike="sngStrike"');
  if (s.caps === "all") attrs.push('cap="all"');
  else if (s.caps === "small") attrs.push('cap="small"');
  if (s.spacing) attrs.push(`spc="${Math.round(s.spacing * 100)}"`);
  if (s.baseline) attrs.push(`baseline="${Math.round(s.baseline * 1000)}"`);
  attrs.push('dirty="0"');
  let kids = "";
  if (s.outline) kids += `<a:ln w="${e(s.outline.width)}"><a:solidFill>${clr(s.outline.color)}</a:solidFill></a:ln>`;
  if (s.color) kids += `<a:solidFill>${clr(s.color)}</a:solidFill>`;
  if (s.shadow) kids += `<a:effectLst><a:outerShdw blurRad="38100" dist="25400" dir="2700000" algn="tl" rotWithShape="0">${clr("#000000", 0.45)}</a:outerShdw></a:effectLst>`;
  if (s.highlight) kids += `<a:highlight>${clr(s.highlight)}</a:highlight>`;
  if (s.font) kids += `<a:latin typeface="${esc(s.font)}"/><a:ea typeface="${esc(s.font)}"/><a:cs typeface="${esc(s.font)}"/>`;
  if (s.link && tag === "a:rPr") {
    const rid = addRel(sw, REL_LINK, s.link, true);
    kids += `<a:hlinkClick r:id="${rid}"/>`;
  }
  return kids ? `<${tag} ${attrs.join(" ")}>${kids}</${tag}>` : `<${tag} ${attrs.join(" ")}/>`;
}

function pPrXml(p: Paragraph): string {
  const lvl = p.level ?? 0;
  const bullet = p.bullet ?? "none";
  const marL = p.marginLeft ?? (bullet !== "none" ? 20 + lvl * 24 : lvl * 24);
  const indent = p.indent ?? (bullet !== "none" ? -20 : 0);
  const attrs = [`marL="${e(marL)}"`, `indent="${e(indent)}"`];
  if (lvl) attrs.push(`lvl="${lvl}"`);
  const algn = p.align === "center" ? "ctr" : p.align === "right" ? "r" : p.align === "justify" ? "just" : "l";
  attrs.push(`algn="${algn}"`);
  if (p.rtl) attrs.push('rtl="1"');
  let kids = "";
  if (p.lineSpacingPt) kids += `<a:lnSpc><a:spcPts val="${Math.round(p.lineSpacingPt * 100)}"/></a:lnSpc>`;
  else if (p.lineSpacing) kids += `<a:lnSpc><a:spcPct val="${Math.round(p.lineSpacing * 100000)}"/></a:lnSpc>`;
  if (p.spaceBefore !== undefined) kids += `<a:spcBef><a:spcPts val="${Math.round(p.spaceBefore * 100)}"/></a:spcBef>`;
  if (p.spaceAfter !== undefined) kids += `<a:spcAft><a:spcPts val="${Math.round(p.spaceAfter * 100)}"/></a:spcAft>`;
  if (bullet === "none") kids += "<a:buNone/>";
  else {
    if (p.bulletColor) kids += `<a:buClr>${clr(p.bulletColor)}</a:buClr>`;
    if (p.bulletSize) kids += `<a:buSzPct val="${Math.round(p.bulletSize * 100000)}"/>`;
    if (bullet === "number") {
      kids += `<a:buFont typeface="+mj-lt"/><a:buAutoNum type="${p.bulletScheme ?? "arabicPeriod"}"${p.bulletStart && p.bulletStart !== 1 ? ` startAt="${p.bulletStart}"` : ""}/>`;
    } else {
      kids += `<a:buFont typeface="${esc(p.bulletFont ?? "Arial")}"/><a:buChar char="${esc(p.bulletChar ?? "•")}"/>`;
    }
  }
  return `<a:pPr ${attrs.join(" ")}>${kids}</a:pPr>`;
}

let fldCounter = 0;
function guid(): string {
  fldCounter++;
  const h = createHash("md5").update(String(Date.now()) + fldCounter + Math.random()).digest("hex").toUpperCase();
  return `{${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}}`;
}

function paragraphXml(ctx: WriteCtx, sw: SlideWrite, p: Paragraph): string {
  let runs = "";
  for (const r of p.runs) {
    if (r.field) {
      const type = r.field === "slidenum" ? "slidenum" : "datetime1";
      const t = r.field === "slidenum" ? String(sw.slideNo) : r.text || new Date().toLocaleDateString("ca-ES");
      runs += `<a:fld id="${guid()}" type="${type}">${rPrXml(ctx, sw, r)}<a:t>${esc(t)}</a:t></a:fld>`;
      continue;
    }
    const parts = r.text.split("\n");
    parts.forEach((t, i) => {
      if (i > 0) runs += `<a:br>${rPrXml(ctx, sw, { ...r, link: undefined })}</a:br>`;
      if (t) runs += `<a:r>${rPrXml(ctx, sw, r)}<a:t>${esc(t)}</a:t></a:r>`;
    });
  }
  const end = rPrXml(ctx, sw, { ...(p.defaults ?? p.runs[p.runs.length - 1] ?? {}), link: undefined }, "a:endParaRPr");
  return `<a:p>${pPrXml(p)}${runs}${end}</a:p>`;
}

function bodyPrXml(t: TextBody | undefined, extra = ""): string {
  const ins = t?.insets ?? { l: 7.2, t: 3.6, r: 7.2, b: 3.6 };
  const anchor = t?.vAlign === "middle" ? "ctr" : t?.vAlign === "bottom" ? "b" : "t";
  const attrs = [
    `wrap="${t?.wrap === false ? "none" : "square"}"`,
    `lIns="${e(ins.l)}"`, `tIns="${e(ins.t)}"`, `rIns="${e(ins.r)}"`, `bIns="${e(ins.b)}"`,
    `rtlCol="0"`, `anchor="${anchor}"`,
  ];
  if (t?.vert && t.vert !== "horz") attrs.push(`vert="${t.vert}"`);
  if (t?.columns && t.columns > 1) attrs.push(`numCol="${t.columns}"`, `spcCol="${e(18)}"`);
  let fit = "";
  if (t?.autofit === "shrink") {
    const fs = t.fontScale && t.fontScale < 1 ? ` fontScale="${Math.round(t.fontScale * 100000)}"` : "";
    const lr = t.lineSpacingReduction ? ` lnSpcReduction="${Math.round(t.lineSpacingReduction * 100000)}"` : "";
    fit = `<a:normAutofit${fs}${lr}/>`;
  } else if (t?.autofit === "resize") fit = "<a:spAutoFit/>";
  else fit = "<a:noAutofit/>";
  return `<a:bodyPr ${attrs.join(" ")}${extra}>${fit}</a:bodyPr>`;
}

function txBodyXml(ctx: WriteCtx, sw: SlideWrite, t: TextBody | undefined, tag = "p:txBody"): string {
  const paras = (t?.paragraphs.length ? t.paragraphs : [{ runs: [] }]).map((p) => paragraphXml(ctx, sw, p)).join("");
  return `<${tag}>${bodyPrXml(t)}<a:lstStyle/>${paras}</${tag}>`;
}

// ─── Elements ────────────────────────────────────────────────────────────────

function cNvPr(sw: SlideWrite, el: SlideElement, ctxLink: string | undefined, fallbackName: string): string {
  const id = ++sw.idN;
  sw.spids.set(el.id, id);
  const name = esc(el.name || `${fallbackName} ${id - 1}`);
  const descr = el.alt ? ` descr="${esc(el.alt)}"` : "";
  const hidden = el.hidden ? ' hidden="1"' : "";
  const link = ctxLink ? `<a:hlinkClick r:id="${ctxLink}"/>` : "";
  return link ? `<p:cNvPr id="${id}" name="${name}"${descr}${hidden}>${link}</p:cNvPr>` : `<p:cNvPr id="${id}" name="${name}"${descr}${hidden}/>`;
}

function phXml(el: SlideElement): string {
  if (el.placeholder === "title") return '<p:ph type="title"/>';
  if (el.placeholder === "ctrTitle") return '<p:ph type="ctrTitle"/>';
  return "";
}

async function shapeXml(ctx: WriteCtx, sw: SlideWrite, el: ShapeProps & { type: "text" | "shape" }): Promise<string> {
  const op = el.opacity ?? 1;
  const link = el.link ? addRel(sw, REL_LINK, el.link, true) : undefined;
  const txBox = el.type === "text" && !el.placeholder ? ' txBox="1"' : "";
  const lineGeo = isLineGeometry(el.geometry);
  const nv = `<p:nvSpPr>${cNvPr(sw, el, link, el.type === "text" ? "Quadre de text" : "Forma")}<p:cNvSpPr${txBox}/><p:nvPr>${phXml(el)}</p:nvPr></p:nvSpPr>`;
  const fill = lineGeo ? "<a:noFill/>" : await fillXml(ctx, sw, el.fill, op);
  const sp = `<p:spPr>${xfrmXml(el)}${geomXml(el.geometry, el.adj, el.paths)}${fill}${lineXml(el.line, op)}${shadowXml(el.shadow)}</p:spPr>`;
  const tx = el.text || el.type === "text" ? txBodyXml(ctx, sw, el.text) : "";
  return `<p:sp>${nv}${sp}${tx}</p:sp>`;
}

async function picXml(ctx: WriteCtx, sw: SlideWrite, el: ImageElement): Promise<string> {
  const img = await registerImage(ctx, el.src, el.mediaRef);
  if (!img) {
    // Sense dades: es manté un rectangle buit per no perdre la posició
    return shapeXml(ctx, sw, { ...el, type: "shape", geometry: el.geometry ?? "rect", fill: { type: "solid", color: "#E7E6E6" }, line: el.line, text: undefined } as ShapeProps & { type: "shape" });
  }
  const link = el.link ? addRel(sw, REL_LINK, el.link, true) : undefined;
  const rid = addRel(sw, REL_IMAGE, "../media/" + img.main.path.split("/").pop());
  let ext = "";
  if (img.svg) {
    const sid = addRel(sw, REL_IMAGE, "../media/" + img.svg.path.split("/").pop());
    ext = `<a:extLst><a:ext uri="{96DAC541-7B7A-43D3-8B79-37D633B846F1}"><asvg:svgBlip xmlns:asvg="http://schemas.microsoft.com/office/drawing/2016/SVG/main" r:embed="${sid}"/></a:ext></a:extLst>`;
  }
  const alpha = el.opacity !== undefined && el.opacity < 1 ? `<a:alphaModFix amt="${Math.round(el.opacity * 100000)}"/>` : "";
  const c = el.crop;
  const srcRect = c && (c.l || c.t || c.r || c.b)
    ? `<a:srcRect l="${Math.round(c.l * 100000)}" t="${Math.round(c.t * 100000)}" r="${Math.round(c.r * 100000)}" b="${Math.round(c.b * 100000)}"/>`
    : "<a:srcRect/>";
  const nv = `<p:nvPicPr>${cNvPr(sw, el, link, "Imatge")}<p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr>`;
  const bf = `<p:blipFill><a:blip r:embed="${rid}">${alpha}${ext}</a:blip>${srcRect}<a:stretch><a:fillRect/></a:stretch></p:blipFill>`;
  const sp = `<p:spPr>${xfrmXml(el)}${geomXml(el.geometry ?? "rect")}${el.line?.color ? lineXml(el.line) : ""}${shadowXml(el.shadow)}</p:spPr>`;
  return `<p:pic>${nv}${bf}${sp}</p:pic>`;
}

function borderXml(tag: string, b: { color: string; width: number } | null | undefined): string {
  if (b === undefined) return "";
  if (b === null || b.width <= 0) return `<${tag} w="0"><a:noFill/></${tag}>`;
  return `<${tag} w="${e(b.width)}" cap="flat" cmpd="sng" algn="ctr"><a:solidFill>${clr(b.color)}</a:solidFill><a:prstDash val="solid"/><a:round/><a:headEnd type="none" w="med" len="med"/><a:tailEnd type="none" w="med" len="med"/></${tag}>`;
}

async function tableXml(ctx: WriteCtx, sw: SlideWrite, el: TableElement): Promise<string> {
  const nRows = el.rows.length, nCols = el.cols.length;
  // Matriu de cobertura per a combinacions (hMerge/vMerge)
  const cover: ("h" | "v" | null)[][] = Array.from({ length: nRows }, () => Array<"h" | "v" | null>(nCols).fill(null));
  el.rows.forEach((r, ri) => r.cells.forEach((c, ci) => {
    if (cover[ri][ci]) return;
    const gs = Math.max(1, c.gridSpan ?? 1), rs = Math.max(1, c.rowSpan ?? 1);
    for (let y = 0; y < rs; y++) for (let x = 0; x < gs; x++) {
      if (!x && !y) continue;
      if (ri + y < nRows && ci + x < nCols) cover[ri + y][ci + x] = x > 0 ? "h" : "v";
    }
  }));
  const grid = el.cols.map((w) => `<a:gridCol w="${e(w)}"/>`).join("");
  let rows = "";
  for (let ri = 0; ri < nRows; ri++) {
    const r = el.rows[ri];
    let cells = "";
    for (let ci = 0; ci < nCols; ci++) {
      const c = r.cells[ci] ?? { text: { paragraphs: [{ runs: [] }] } };
      const attrs: string[] = [];
      if (!cover[ri][ci]) {
        if ((c.gridSpan ?? 1) > 1) attrs.push(`gridSpan="${c.gridSpan}"`);
        if ((c.rowSpan ?? 1) > 1) attrs.push(`rowSpan="${c.rowSpan}"`);
      } else if (cover[ri][ci] === "h") attrs.push('hMerge="1"');
      else attrs.push('vMerge="1"');
      const t = c.text;
      const ins = t.insets ?? { l: 7.2, t: 3.6, r: 7.2, b: 3.6 };
      const anchor = t.vAlign === "middle" ? "ctr" : t.vAlign === "bottom" ? "b" : "t";
      const b = c.borders ?? {};
      const fill = c.fill ? await fillXml(ctx, sw, c.fill) : "<a:noFill/>";
      const tcPr = `<a:tcPr marL="${e(ins.l)}" marR="${e(ins.r)}" marT="${e(ins.t)}" marB="${e(ins.b)}" anchor="${anchor}">${borderXml("a:lnL", b.l)}${borderXml("a:lnR", b.r)}${borderXml("a:lnT", b.t)}${borderXml("a:lnB", b.b)}${fill}</a:tcPr>`;
      const paras = (t.paragraphs.length ? t.paragraphs : [{ runs: [] }]).map((p) => paragraphXml(ctx, sw, p)).join("");
      cells += `<a:tc${attrs.length ? " " + attrs.join(" ") : ""}><a:txBody><a:bodyPr/><a:lstStyle/>${paras}</a:txBody>${tcPr}</a:tc>`;
    }
    rows += `<a:tr h="${e(r.h)}">${cells}</a:tr>`;
  }
  const tblPr = `<a:tblPr${el.firstRow ? ' firstRow="1"' : ""}${el.bandRow ? ' bandRow="1"' : ""}/>`;
  const nv = `<p:nvGraphicFramePr>${cNvPr(sw, el, undefined, "Taula")}<p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr>`;
  return `<p:graphicFrame>${nv}${xfrmXml({ ...el, rotation: 0, flipH: false, flipV: false }, "p:xfrm")}<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl>${tblPr}<a:tblGrid>${grid}</a:tblGrid>${rows}</a:tbl></a:graphicData></a:graphic></p:graphicFrame>`;
}

async function unsupportedXml(ctx: WriteCtx, sw: SlideWrite, el: UnsupportedElement, slidePart: string): Promise<string> {
  if (el.raw && ctx.orig) {
    try {
      const node = parseXml(el.raw);
      const map = new Map<string, string>();
      for (const r of el.rawRels ?? []) {
        await copyPart(ctx, r.target);
        if (!ctx.zip.file(r.target)) continue;
        map.set(r.id, addRel(sw, r.type, relTarget(slidePart.slice(0, slidePart.lastIndexOf("/")), r.target)));
      }
      const fix = (n: XNode) => {
        for (const [k, v] of Object.entries(n.attrs)) if (k.startsWith("r:") && map.has(v)) n.attrs[k] = map.get(v)!;
        n.children.forEach((c) => c.name !== "#text" && fix(c));
      };
      fix(node);
      // Posició nova i id únic
      const xf = child(node, "p:xfrm");
      if (xf) {
        const fresh = parseXml(`<p:xfrm xmlns:a="${NS_A}" xmlns:p="${NS_P}">${xfrmXml({ ...el, rotation: 0 }, "p:xfrm").replace(/^<p:xfrm[^>]*>|<\/p:xfrm>$/g, "")}</p:xfrm>`);
        xf.children = fresh.children;
      }
      const nv = child(node, "p:nvGraphicFramePr");
      const c = child(nv, "p:cNvPr");
      if (c) { c.attrs.id = String(++sw.idN); sw.spids.set(el.id, sw.idN); }
      return serializeXml(node);
    } catch { /* es substitueix per un marcador */ }
  }
  // Marcador (amb la previsualització com a imatge si n'hi ha)
  if (el.previewSrc) {
    const img: ImageElement = { type: "image", id: el.id, x: el.x, y: el.y, w: el.w, h: el.h, src: el.previewSrc, name: el.name ?? el.label, alt: el.label };
    return picXml(ctx, sw, img);
  }
  return shapeXml(ctx, sw, {
    type: "shape", id: el.id, x: el.x, y: el.y, w: el.w, h: el.h, geometry: "rect", name: el.name ?? el.label,
    fill: { type: "solid", color: "#F2F2F2" }, line: { color: "#BFBFBF", width: 1, dash: "dash" },
    text: { paragraphs: [{ align: "center", runs: [{ text: el.label, color: "#7F7F7F", size: 14 }] }], vAlign: "middle" },
  });
}

async function elementXml(ctx: WriteCtx, sw: SlideWrite, el: SlideElement, slidePart: string): Promise<string> {
  switch (el.type) {
    case "text":
    case "shape": return shapeXml(ctx, sw, el);
    case "image": return picXml(ctx, sw, el);
    case "table": return tableXml(ctx, sw, el);
    case "unsupported": return unsupportedXml(ctx, sw, el, slidePart);
  }
}

// ─── Transicions i animacions ────────────────────────────────────────────────

function transitionXml(slide: SlideModel): string {
  const t = slide.transition;
  if (!t || (t.type === "none" && !t.advanceAfterMs)) return "";
  const dur = Math.max(50, Math.round(t.durationMs || 700));
  const spd = dur <= 500 ? "fast" : dur <= 800 ? "med" : "slow";
  const adv = t.advanceAfterMs ? ` advTm="${Math.round(t.advanceAfterMs)}"` : "";
  const dir = t.dir ?? "l";
  const el = (fallback: boolean) => {
    switch (t.type) {
      case "none": return "";
      case "fade": return "<p:fade/>";
      case "push": return `<p:push dir="${dir === "l" ? "l" : dir === "r" ? "r" : dir}"/>`;
      case "wipe": return `<p:wipe dir="${dir}"/>`;
      case "cover": return `<p:cover dir="${dir}"/>`;
      case "split": return '<p:split orient="vert" dir="out"/>';
      case "zoom": return "<p:zoom/>";
      case "dissolve": return "<p:dissolve/>";
      case "cut": return "<p:cut/>";
      case "flip": return fallback ? "<p:fade/>" : `<p14:flip dir="${dir === "r" ? "r" : "l"}"/>`;
    }
  };
  return `<mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"><mc:Choice xmlns:p14="http://schemas.microsoft.com/office/powerpoint/2010/main" Requires="p14"><p:transition spd="${spd}" p14:dur="${dur}"${adv}>${el(false)}</p:transition></mc:Choice><mc:Fallback><p:transition spd="${spd}"${adv}>${el(true)}</p:transition></mc:Fallback></mc:AlternateContent>`;
}

const DIR_SUB: Record<string, number> = { d: 4, u: 1, l: 8, r: 2 };

function timingXml(slide: SlideModel, sw: SlideWrite): string {
  const anims = slide.elements
    .filter((el) => el.animation && sw.spids.has(el.id) && !el.hidden)
    .map((el) => ({ el, a: el.animation as Animation, spid: sw.spids.get(el.id)! }))
    .sort((x, y) => x.a.order - y.a.order);
  if (!anims.length) return "";
  let id = 2;
  const nid = () => ++id;
  // Grups per clic → passos → efectes
  type Step = { items: typeof anims; delay: number };
  const groups: Step[][] = [];
  for (const it of anims) {
    const trig = it.a.trigger ?? "click";
    if (trig === "click" || !groups.length) groups.push([{ items: [it], delay: 0 }]);
    else if (trig === "with") groups[groups.length - 1][groups[groups.length - 1].length - 1].items.push(it);
    else {
      const g = groups[groups.length - 1];
      const prev = g[g.length - 1];
      const prevEnd = prev.delay + Math.max(...prev.items.map((p) => (p.a.delayMs ?? 0) + p.a.durationMs));
      g.push({ items: [it], delay: prevEnd });
    }
  }
  const effect = (it: (typeof anims)[number], nodeType: string): string => {
    const { a, spid } = it;
    const dur = Math.max(50, Math.round(a.durationMs));
    const tgt = `<p:tgtEl><p:spTgt spid="${spid}"/></p:tgtEl>`;
    const set = `<p:set><p:cBhvr><p:cTn id="${nid()}" dur="1" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst></p:cTn>${tgt}<p:attrNameLst><p:attrName>style.visibility</p:attrName></p:attrNameLst></p:cBhvr><p:to><p:strVal val="visible"/></p:to></p:set>`;
    const animEffect = (filter: string) => `<p:animEffect transition="in" filter="${filter}"><p:cBhvr><p:cTn id="${nid()}" dur="${dur}"/>${tgt}</p:cBhvr></p:animEffect>`;
    const anim = (attr: string, from: string, to: string) => `<p:anim calcmode="lin" valueType="num"><p:cBhvr additive="base"><p:cTn id="${nid()}" dur="${dur}" fill="hold"/>${tgt}<p:attrNameLst><p:attrName>${attr}</p:attrName></p:attrNameLst></p:cBhvr><p:tavLst><p:tav tm="0"><p:val><p:strVal val="${from}"/></p:val></p:tav><p:tav tm="100000"><p:val><p:strVal val="${to}"/></p:val></p:tav></p:tavLst></p:anim>`;
    let preset = 10, sub = 0, body = "";
    switch (a.type) {
      case "appear": preset = 1; body = set; break;
      case "fade": preset = 10; body = set + animEffect("fade"); break;
      case "wipe": {
        preset = 22; sub = DIR_SUB[a.dir ?? "d"];
        const f = a.dir === "u" ? "wipe(down)" : a.dir === "l" ? "wipe(right)" : a.dir === "r" ? "wipe(left)" : "wipe(up)";
        body = set + animEffect(f);
        break;
      }
      case "fly": {
        preset = 2; sub = DIR_SUB[a.dir ?? "d"];
        const fromX = a.dir === "l" ? "0-#ppt_w/2" : a.dir === "r" ? "1+#ppt_w/2" : "#ppt_x";
        const fromY = a.dir === "u" ? "0-#ppt_h/2" : a.dir === "d" || !a.dir ? "1+#ppt_h/2" : "#ppt_y";
        body = set + anim("ppt_x", fromX, "#ppt_x") + anim("ppt_y", fromY, "#ppt_y");
        break;
      }
      case "zoom": preset = 53; sub = 16; body = set + anim("ppt_w", "0", "#ppt_w") + anim("ppt_h", "0", "#ppt_h") + animEffect("fade"); break;
      case "float": preset = 42; body = set + animEffect("fade") + anim("ppt_y", "#ppt_y+.1", "#ppt_y"); break;
    }
    return `<p:par><p:cTn id="${nid()}" presetID="${preset}" presetClass="entr" presetSubtype="${sub}" fill="hold" grpId="0" nodeType="${nodeType}"><p:stCondLst><p:cond delay="${Math.round(a.delayMs ?? 0)}"/></p:stCondLst><p:childTnLst>${body}</p:childTnLst></p:cTn></p:par>`;
  };
  let seqKids = "";
  groups.forEach((g) => {
    let steps = "";
    g.forEach((st, si) => {
      const items = st.items.map((it, ii) => effect(it, si === 0 && ii === 0 && it.a.trigger !== "after" && it.a.trigger !== "with" ? "clickEffect" : ii === 0 && si > 0 ? "afterEffect" : ii === 0 ? (it.a.trigger === "after" ? "afterEffect" : "withEffect") : "withEffect")).join("");
      steps += `<p:par><p:cTn id="${nid()}" fill="hold"><p:stCondLst><p:cond delay="${Math.round(st.delay)}"/></p:stCondLst><p:childTnLst>${items}</p:childTnLst></p:cTn></p:par>`;
    });
    seqKids += `<p:par><p:cTn id="${nid()}" fill="hold"><p:stCondLst><p:cond delay="indefinite"/></p:stCondLst><p:childTnLst>${steps}</p:childTnLst></p:cTn></p:par>`;
  });
  const bld = anims.filter((x) => (x.el.type === "text" || x.el.type === "shape") && x.el.text).map((x) => `<p:bldP spid="${x.spid}" grpId="0" animBg="1"/>`).join("");
  return `<p:timing><p:tnLst><p:par><p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot"><p:childTnLst><p:seq concurrent="1" nextAc="seek"><p:cTn id="2" dur="indefinite" nodeType="mainSeq"><p:childTnLst>${seqKids}</p:childTnLst></p:cTn><p:prevCondLst><p:cond evt="onPrev" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:prevCondLst><p:nextCondLst><p:cond evt="onNext" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:nextCondLst></p:seq></p:childTnLst></p:cTn></p:par></p:tnLst>${bld ? `<p:bldLst>${bld}</p:bldLst>` : ""}</p:timing>`;
}

// ─── Diapositiva ─────────────────────────────────────────────────────────────

async function slideXml(ctx: WriteCtx, sw: SlideWrite, slide: SlideModel, slidePart: string): Promise<string> {
  let tree = "";
  const els = slide.elements;
  for (let i = 0; i < els.length; i++) {
    const el = els[i];
    if (el.groupId) {
      // Grup: elements consecutius amb el mateix groupId
      let j = i;
      while (j + 1 < els.length && els[j + 1].groupId === el.groupId) j++;
      if (j > i) {
        const members = els.slice(i, j + 1);
        const x0 = Math.min(...members.map((m) => m.x)), y0 = Math.min(...members.map((m) => m.y));
        const x1 = Math.max(...members.map((m) => m.x + m.w)), y1 = Math.max(...members.map((m) => m.y + m.h));
        const gid = ++sw.idN;
        let inner = "";
        for (const m of members) inner += await elementXml(ctx, sw, m, slidePart);
        const off = `<a:off x="${e(x0)}" y="${e(y0)}"/><a:ext cx="${e(x1 - x0)}" cy="${e(y1 - y0)}"/>`;
        tree += `<p:grpSp><p:nvGrpSpPr><p:cNvPr id="${gid}" name="Grup ${gid - 1}"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm>${off}<a:chOff x="${e(x0)}" y="${e(y0)}"/><a:chExt cx="${e(x1 - x0)}" cy="${e(y1 - y0)}"/></a:xfrm></p:grpSpPr>${inner}</p:grpSp>`;
        i = j;
        continue;
      }
    }
    tree += await elementXml(ctx, sw, el, slidePart);
  }
  let bg = "";
  if (slide.background && slide.background.type !== "none") {
    bg = `<p:bg><p:bgPr>${await fillXml(ctx, sw, slide.background)}<a:effectLst/></p:bgPr></p:bg>`;
  }
  const name = slide.name ? ` name="${esc(slide.name)}"` : "";
  const show = slide.hidden ? ' show="0"' : "";
  const spTreeHead = `<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>`;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<p:sld xmlns:a="${NS_A}" xmlns:r="${NS_R}" xmlns:p="${NS_P}"${show}><p:cSld${name}>${bg}<p:spTree>${spTreeHead}${tree}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>${transitionXml(slide)}${timingXml(slide, sw)}</p:sld>`;
}

// ─── Entrada principal ───────────────────────────────────────────────────────

export async function writePptx(deck: DeckModel, original?: Buffer): Promise<Buffer> {
  const PptxGen = (await import("pptxgenjs")).default as unknown as new () => PptxLike;
  const JSZip = (await import("jszip")).default;
  const pptx = new PptxGen();
  const wIn = Math.max(1, deck.widthPt) / 72, hIn = Math.max(1, deck.heightPt) / 72;
  pptx.defineLayout({ name: "CLIO", width: wIn, height: hIn });
  pptx.layout = "CLIO";
  const theme = deck.theme ?? DEFAULT_THEME;
  pptx.theme = { headFontFace: theme.fonts.heading, bodyFontFace: theme.fonts.body };
  if (deck.title) pptx.title = deck.title;
  pptx.company = "Clio";
  const slides = deck.slides.length ? deck.slides : [{ id: "s", elements: [] } as SlideModel];
  const hasSections = slides.some((s) => s.section);
  let curSection: string | undefined;
  if (hasSections && !slides[0].section) { curSection = "Secció predeterminada"; pptx.addSection({ title: curSection }); }
  for (const s of slides) {
    if (hasSections && s.section) { curSection = s.section; pptx.addSection({ title: s.section }); }
    const ps = pptx.addSlide(curSection ? { sectionTitle: curSection } : undefined);
    if (s.notes) ps.addNotes(s.notes);
    if (s.hidden) ps.hidden = true;
  }
  const base = await pptx.write({ outputType: "nodebuffer" }) as Buffer;
  const zip = await JSZip.loadAsync(base);

  let orig: JSZipType | null = null;
  if (original && original.length) {
    try {
      const { assertSafeZip } = await import("@/lib/zip-guard");
      orig = (await assertSafeZip(original)).zip as JSZipType;
    } catch { orig = null; }
  }
  const typesXml = await zip.file("[Content_Types].xml")!.async("string");
  const types = parseXml(typesXml);
  const origTypesTxt = orig ? await orig.file("[Content_Types].xml")?.async("string") : undefined;
  const ctx: WriteCtx = {
    zip, orig,
    origTypes: origTypesTxt ? parseXml(origTypesTxt) : null,
    lang: deck.lang || "ca-ES",
    media: new Map(), mediaN: 0,
    defaults: new Set(children(types, "Default").map((d) => (d.attrs.Extension ?? "").toLowerCase())),
    overrides: new Map(),
    copied: new Set(),
    deck,
  };

  for (let i = 0; i < slides.length; i++) {
    const part = `ppt/slides/slide${i + 1}.xml`;
    const relsPath = `ppt/slides/_rels/slide${i + 1}.xml.rels`;
    const existing = await zip.file(relsPath)?.async("string") ?? '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>';
    // Es conserven només les relacions de pptxgenjs amb el disseny i les notes
    const keep = children(parseXml(existing), "Relationship")
      .filter((r) => /\/(slideLayout|notesSlide)$/.test(r.attrs.Type ?? ""))
      .map((r) => `<Relationship Id="${esc(r.attrs.Id)}" Type="${esc(r.attrs.Type)}" Target="${esc(r.attrs.Target)}"/>`);
    const sw: SlideWrite = { rels: keep, relN: 0, idN: 1, slideNo: i + 1, spids: new Map(), relCache: new Map() };
    const xml = await slideXml(ctx, sw, slides[i], part);
    zip.file(part, xml);
    zip.file(relsPath, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sw.rels.join("")}</Relationships>`);
  }

  // Colors del tema
  const themePath = "ppt/theme/theme1.xml";
  const tx = await zip.file(themePath)?.async("string");
  if (tx && deck.theme) {
    let out = tx;
    for (const [k, v] of Object.entries(deck.theme.colors)) {
      const re = new RegExp(`<a:${k}>[\\s\\S]*?</a:${k}>`);
      out = out.replace(re, `<a:${k}><a:srgbClr val="${hex(v)}"/></a:${k}>`);
    }
    if (deck.theme.name) out = out.replace(/<a:clrScheme name="[^"]*"/, `<a:clrScheme name="${esc(deck.theme.name)}"`);
    zip.file(themePath, out);
  }

  // [Content_Types].xml
  let ct = typesXml;
  const addTypes: string[] = [];
  for (const [k, v] of ctx.overrides) {
    if (k.startsWith("default:")) {
      const ext2 = k.slice(8);
      if (!new RegExp(`Extension="${ext2}"`, "i").test(ct)) addTypes.push(`<Default Extension="${esc(ext2)}" ContentType="${esc(v)}"/>`);
    } else if (!ct.includes(`PartName="${k}"`)) addTypes.push(`<Override PartName="${esc(k)}" ContentType="${esc(v)}"/>`);
  }
  if (addTypes.length) ct = ct.replace("</Types>", addTypes.join("") + "</Types>");
  zip.file("[Content_Types].xml", ct);

  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE", compressionOptions: { level: 6 } });
}

interface PptxSlideLike { addNotes(n: string): unknown; hidden: boolean }
interface PptxLike {
  defineLayout(l: { name: string; width: number; height: number }): void;
  layout: string;
  theme: { headFontFace?: string; bodyFontFace?: string };
  title: string;
  company: string;
  addSection(p: { title: string }): void;
  addSlide(p?: { sectionTitle?: string }): PptxSlideLike;
  write(p: { outputType: string }): Promise<unknown>;
}
