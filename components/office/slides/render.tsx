"use client";

/**
 * Renderitzador de diapositives (DOM + SVG) compartit pel visor, les miniatures,
 * l'editor i el mode presentació. Les coordenades internes són punts (1 pt = 1 px
 * dins el contenidor natiu), que s'escala amb transform.
 */

import { memo, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { BarChart3, Network, Box, Image as ImageIcon, Sigma, Film } from "lucide-react";
import {
  computeNumbering, safeImageSrc, safeUrl,
  type DeckModel, type Fill, type ImageElement, type LineStyle, type Paragraph, type RunStyle, type ShapeProps, type SlideElement,
  type SlideModel, type TableElement, type TextBody, type TextRun, type UnsupportedElement,
} from "@/lib/office/slides/model";
import { customPathsToSvg, isLineGeometry, presetPaths, textRect } from "@/lib/office/slides/geometry";

// ─── Tipus de lletra ─────────────────────────────────────────────────────────

const FALLBACKS: Record<string, string> = {
  calibri: "Carlito, 'Segoe UI', 'Helvetica Neue', Arial, sans-serif",
  "calibri light": "'Calibri', Carlito, 'Segoe UI Light', 'Helvetica Neue', Arial, sans-serif",
  cambria: "Caladea, Georgia, 'Times New Roman', serif",
  arial: "'Liberation Sans', Helvetica, sans-serif",
  helvetica: "Arial, 'Liberation Sans', sans-serif",
  "times new roman": "'Liberation Serif', Times, serif",
  georgia: "'Times New Roman', serif",
  garamond: "'EB Garamond', 'Times New Roman', serif",
  "courier new": "'Liberation Mono', Courier, monospace",
  consolas: "Menlo, Monaco, 'Courier New', monospace",
  verdana: "'DejaVu Sans', Arial, sans-serif",
  tahoma: "Verdana, Arial, sans-serif",
  "trebuchet ms": "'Lucida Grande', Arial, sans-serif",
  "segoe ui": "-apple-system, BlinkMacSystemFont, Roboto, 'Helvetica Neue', Arial, sans-serif",
  "century gothic": "'Avant Garde', 'URW Gothic', Futura, sans-serif",
  impact: "'Haettenschweiler', 'Arial Narrow Bold', 'Anton', sans-serif",
  "comic sans ms": "'Comic Neue', cursive",
  "liberation sans": "Arial, Helvetica, sans-serif",
};

export function cssFont(font: string | undefined): string {
  if (!font) return "Calibri, Carlito, Arial, sans-serif";
  const fb = FALLBACKS[font.toLowerCase()] ?? "Arial, sans-serif";
  return `'${font.replace(/'/g, "")}', ${fb}`;
}

// ─── Utilitats de color i emplenament ────────────────────────────────────────

export function rgba(hex: string, alpha = 1): string {
  if (alpha >= 1) return hex;
  const n = parseInt(hex.replace("#", ""), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${Math.max(0, alpha)})`;
}

/** Emplenament com a CSS background */
export function fillCss(f: Fill | undefined): string | undefined {
  if (!f || f.type === "none") return undefined;
  if (f.type === "solid") return rgba(f.color, f.alpha ?? 1);
  if (f.type === "gradient") {
    const stops = f.stops.map((s) => `${rgba(s.color, s.alpha ?? 1)} ${Math.round(s.pos * 1000) / 10}%`).join(", ");
    if (f.kind === "radial") return `radial-gradient(circle at center, ${stops})`;
    return `linear-gradient(${(f.angle + 90) % 360}deg, ${stops})`;
  }
  const src = safeImageSrc(f.src);
  if (!src) return undefined;
  return f.mode === "tile" ? `url("${src}") repeat` : `url("${src}") center / 100% 100% no-repeat`;
}

/** Color "representatiu" d'un emplenament (per a contrastos, miniatures…) */
export function fillMainColor(f: Fill | undefined): string | undefined {
  if (!f) return undefined;
  if (f.type === "solid") return f.color;
  if (f.type === "gradient") return f.stops[0]?.color;
  return undefined;
}

function dashArray(l: LineStyle): string | undefined {
  const w = Math.max(1, l.width);
  switch (l.dash) {
    case "dash": return `${w * 4} ${w * 3}`;
    case "lgDash": return `${w * 8} ${w * 3}`;
    case "dot": case "sysDot": return `${w} ${w * 2}`;
    case "sysDash": return `${w * 3} ${w}`;
    case "dashDot": return `${w * 4} ${w * 3} ${w} ${w * 3}`;
    case "lgDashDot": return `${w * 8} ${w * 3} ${w} ${w * 3}`;
    default: return undefined;
  }
}

// ─── Text ────────────────────────────────────────────────────────────────────

export interface TextCtx {
  slideNo: number;
  /** Mostrar el text d'indicació dels marcadors buits */
  prompts?: boolean;
  /** Enllaços clicables (mode presentació) */
  links?: boolean;
}

/** Estil CSS d'un fragment (mides com a calc amb l'escala d'ajust automàtic) */
export function runCss(r: RunStyle, opts: { inheritSize?: number } = {}): CSSProperties {
  const size = r.size ?? opts.inheritSize ?? 18;
  const css: CSSProperties = {
    fontFamily: cssFont(r.font),
    fontSize: `calc(var(--fs, 1) * ${size}px)`,
    color: r.color ?? "inherit",
  };
  if (r.bold) css.fontWeight = 700;
  if (r.italic) css.fontStyle = "italic";
  const deco = [r.underline ? "underline" : "", r.strike ? "line-through" : ""].filter(Boolean).join(" ");
  if (deco) css.textDecoration = deco;
  if (r.highlight) css.backgroundColor = r.highlight;
  if (r.baseline) {
    css.verticalAlign = r.baseline > 0 ? "super" : "sub";
    css.fontSize = `calc(var(--fs, 1) * ${Math.round(size * 0.66 * 10) / 10}px)`;
  }
  if (r.caps === "all") css.textTransform = "uppercase";
  if (r.caps === "small") css.fontVariant = "small-caps";
  if (r.spacing) css.letterSpacing = `${r.spacing}px`;
  if (r.outline) {
    css.WebkitTextStroke = `${Math.max(0.3, r.outline.width)}px ${r.outline.color}`;
    css.paintOrder = "stroke fill";
  }
  if (r.shadow) css.textShadow = "1.5px 1.5px 2.5px rgba(0,0,0,0.45)";
  return css;
}

export function paraCss(p: Paragraph, firstRunSize: number, body: TextBody): CSSProperties {
  const lvl = p.level ?? 0;
  const bullet = p.bullet && p.bullet !== "none";
  const marL = p.marginLeft ?? (bullet ? 20 + lvl * 24 : lvl * 24);
  const indent = p.indent ?? (bullet ? -20 : 0);
  const reduce = 1 - (body.lineSpacingReduction ?? 0);
  const css: CSSProperties = {
    margin: 0,
    paddingLeft: `${marL}px`,
    textIndent: `${indent}px`,
    textAlign: p.align ?? "left",
    whiteSpace: "pre-wrap",
    overflowWrap: body.wrap === false ? "normal" : "break-word",
    lineHeight: p.lineSpacingPt ? `calc(var(--fs, 1) * ${p.lineSpacingPt}px)` : String(Math.max(0.5, (p.lineSpacing ?? 1) * 1.2 * reduce)),
    fontSize: `calc(var(--fs, 1) * ${firstRunSize}px)`,
    direction: p.rtl ? "rtl" : undefined,
  };
  if (p.spaceBefore) css.paddingTop = `calc(var(--fs, 1) * ${p.spaceBefore}px)`;
  if (p.spaceAfter) css.paddingBottom = `calc(var(--fs, 1) * ${p.spaceAfter}px)`;
  return css;
}

/** Atributs de pic (es dibuixa amb ::before, vegeu SLIDE_CSS) */
export function bulletVars(p: Paragraph, label: string | null, firstRun: RunStyle | undefined): { attr?: string; style: CSSProperties } {
  if (!p.bullet || p.bullet === "none") return { style: {} };
  const indent = p.indent ?? -20;
  const size = (firstRun?.size ?? p.defaults?.size ?? 18) * (p.bulletSize ?? 1);
  const style = {
    ["--bw" as string]: `${Math.max(0, -indent)}px`,
    ["--bc" as string]: p.bulletColor ?? firstRun?.color ?? "inherit",
    ["--bf" as string]: p.bullet === "number" ? cssFont(firstRun?.font) : cssFont(p.bulletFont ?? "Arial"),
    ["--bs" as string]: `calc(var(--fs, 1) * ${size}px)`,
  } as CSSProperties;
  const ch = p.bullet === "number" ? (label ?? "1.") : (p.bulletChar ?? "•");
  // Caràcters de Wingdings/Symbol habituals → equivalents Unicode
  const mapped = WINGDINGS[ch] && /wingdings|symbol/i.test(p.bulletFont ?? "") ? WINGDINGS[ch] : ch;
  return { attr: mapped, style };
}

const WINGDINGS: Record<string, string> = { "§": "■", "Ø": "➢", "ü": "✓", "q": "❑", "v": "❖", "n": "■", "l": "●", "Ÿ": "•", "ª": "▪", "": "•", "o": "○" };

export const SLIDE_CSS = `
.clio-sl-p[data-bullet]::before{content:attr(data-bullet);display:inline-block;min-width:var(--bw,0);text-indent:0;color:var(--bc);font-family:var(--bf);font-size:var(--bs);font-weight:normal;font-style:normal;text-decoration:none;white-space:nowrap;}
.clio-sl-p:empty::after{content:"\\200b";}
.clio-sl-text a{color:inherit;text-decoration:underline;}
.clio-sl-editor:focus{outline:none;}
.clio-sl-editor ::selection{background:rgba(183,71,42,0.28);}
`;

export function SlideStyles() {
  return <style>{SLIDE_CSS}</style>;
}

function fieldText(r: TextRun, ctx: TextCtx): string {
  if (r.field === "slidenum") return String(ctx.slideNo);
  if (r.field === "datetime") return new Date().toLocaleDateString("ca-ES");
  return r.text;
}

function RunView({ r, ctx, inheritSize }: { r: TextRun; ctx: TextCtx; inheritSize: number }) {
  const text = fieldText(r, ctx);
  const parts = text.split("\n");
  const content: ReactNode[] = [];
  parts.forEach((t, i) => {
    if (i) content.push(<br key={"b" + i} />);
    if (t) content.push(t);
  });
  const style = runCss(r, { inheritSize });
  const href = safeUrl(r.link);
  if (href && ctx.links) {
    return <a href={href} target="_blank" rel="noopener noreferrer" style={style} onClick={(e) => e.stopPropagation()}>{content}</a>;
  }
  return <span style={style}>{content}</span>;
}

/** Cos de text (paràgrafs) dins un rectangle; gestiona l'ajust automàtic "shrink" */
export function TextBodyView({ body, ctx, prompt, onFitScale }: {
  body: TextBody;
  ctx: TextCtx;
  prompt?: string;
  onFitScale?: (scale: number) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const empty = body.paragraphs.every((p) => !p.runs.some((r) => r.text || r.field));
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (body.autofit !== "shrink") { el.style.setProperty("--fs", "1"); return; }
    const scale = fitScale(el, body.fontScale);
    if (onFitScale && Math.abs(scale - (body.fontScale ?? 1)) > 0.02) onFitScale(scale);
  });
  const ins = body.insets ?? { l: 7.2, t: 3.6, r: 7.2, b: 3.6 };
  const showPrompt = empty && !!prompt && ctx.prompts;
  const numbering = computeNumbering(body.paragraphs);
  const style: CSSProperties = {
    position: "absolute",
    inset: 0,
    padding: `${ins.t}px ${ins.r}px ${ins.b}px ${ins.l}px`,
    display: "flex",
    flexDirection: "column",
    justifyContent: body.vAlign === "middle" ? "center" : body.vAlign === "bottom" ? "flex-end" : "flex-start",
    overflow: "hidden",
    ...(body.vert === "vert" ? { writingMode: "vertical-rl" } : body.vert === "vert270" ? { writingMode: "vertical-rl", transform: "rotate(180deg)" } : {}),
    ...(body.columns && body.columns > 1 ? { display: "block", columnCount: body.columns, columnGap: 18 } : {}),
    ["--fs" as string]: String(body.autofit === "shrink" ? body.fontScale ?? 1 : 1),
  } as CSSProperties;
  return (
    <div ref={ref} className="clio-sl-text" style={style}>
      <div style={{ minWidth: 0 }}>
        {showPrompt
          ? body.paragraphs.slice(0, 1).map((p, i) => {
            const d = p.defaults ?? {};
            return (
              <div key={i} className="clio-sl-p" style={{ ...paraCss({ ...p, bullet: p.bullet }, d.size ?? 18, body), ...bulletVars(p, numbering[i], d).style }} data-bullet={bulletVars(p, numbering[i], d).attr}>
                <span style={{ ...runCss(d), color: "#8C8C8C" }}>{prompt}</span>
              </div>
            );
          })
          : body.paragraphs.map((p, i) => {
            const first = p.runs[0] ?? p.defaults;
            const size = first?.size ?? p.defaults?.size ?? 18;
            const bv = bulletVars(p, numbering[i], first);
            const hasText = p.runs.some((r) => r.text || r.field);
            return (
              <div key={i} className="clio-sl-p" style={{ ...paraCss(p, size, body), ...bv.style }} data-bullet={hasText ? bv.attr : undefined}>
                {hasText ? p.runs.map((r, j) => <RunView key={j} r={r} ctx={ctx} inheritSize={size} />) : <br />}
                {hasText && p.runs[p.runs.length - 1]?.text.endsWith("\n") && <br />}
              </div>
            );
          })}
      </div>
    </div>
  );
}

/** Troba l'escala de lletra perquè el text càpiga (cerca binària sobre --fs) */
export function fitScale(el: HTMLElement, hint?: number): number {
  const fits = () => el.scrollHeight <= el.clientHeight + 1;
  el.style.setProperty("--fs", "1");
  if (fits()) return 1;
  let lo = 0.25, hi = 1;
  if (hint && hint < 1) {
    el.style.setProperty("--fs", String(hint));
    if (fits()) lo = hint; else hi = hint;
  }
  for (let i = 0; i < 7; i++) {
    const mid = (lo + hi) / 2;
    el.style.setProperty("--fs", String(mid));
    if (fits()) lo = mid; else hi = mid;
  }
  const s = Math.floor(lo * 40) / 40;
  el.style.setProperty("--fs", String(s));
  return s;
}

// ─── Formes ──────────────────────────────────────────────────────────────────

function markerPath(kind: string): ReactNode {
  switch (kind) {
    case "arrow": return <path d="M0,0 L10,5 L0,10" fill="none" stroke="context-stroke" strokeWidth="1.5" />;
    case "diamond": return <path d="M0,5 L5,0 L10,5 L5,10 Z" fill="context-stroke" />;
    case "oval": return <circle cx="5" cy="5" r="4.5" fill="context-stroke" />;
    case "stealth": return <path d="M0,0 L10,5 L0,10 L3,5 Z" fill="context-stroke" />;
    default: return <path d="M0,0 L10,5 L0,10 Z" fill="context-stroke" />;
  }
}

function FillDefs({ id, fill, w, h }: { id: string; fill: Fill | undefined; w: number; h: number }) {
  if (!fill) return null;
  if (fill.type === "gradient") {
    const stops = fill.stops.map((s, i) => <stop key={i} offset={s.pos} stopColor={s.color} stopOpacity={s.alpha ?? 1} />);
    if (fill.kind === "radial") return <radialGradient id={id} cx="50%" cy="50%" r="70%">{stops}</radialGradient>;
    // Angle OOXML: 0 = esquerra→dreta, 90 = dalt→baix (en l'espai de la forma)
    const t = (fill.angle * Math.PI) / 180;
    const dx = Math.cos(t), dy = Math.sin(t);
    const half = (Math.abs(dx * w) + Math.abs(dy * h)) / 2;
    const cx = w / 2, cy = h / 2;
    return (
      <linearGradient id={id} gradientUnits="userSpaceOnUse" x1={cx - dx * half} y1={cy - dy * half} x2={cx + dx * half} y2={cy + dy * half}>
        {stops}
      </linearGradient>
    );
  }
  if (fill.type === "image" && fill.src) {
    return (
      <pattern id={id} patternUnits="userSpaceOnUse" width={w} height={h}>
        <image href={safeImageSrc(fill.src)} x="0" y="0" width={w} height={h} preserveAspectRatio="none" />
      </pattern>
    );
  }
  return null;
}

function svgFill(fill: Fill | undefined, id: string): { fill: string; opacity?: number } {
  if (!fill || fill.type === "none") return { fill: "none" };
  if (fill.type === "solid") return { fill: fill.color, opacity: fill.alpha };
  if (fill.type === "image" && !fill.src) return { fill: "#E7E6E6" };
  return { fill: `url(#${id})` };
}

function shadowFilter(s: ShapeProps["shadow"]): string | undefined {
  if (!s) return undefined;
  const t = (s.angle * Math.PI) / 180;
  return `drop-shadow(${(Math.cos(t) * s.dist).toFixed(2)}px ${(Math.sin(t) * s.dist).toFixed(2)}px ${(s.blur / 2).toFixed(2)}px ${rgba(s.color, s.alpha)})`;
}

const ShapeSvg = memo(function ShapeSvg({ el }: { el: ShapeProps }) {
  const uid = useId().replace(/:/g, "");
  const w = Math.max(el.w, 0.01), h = Math.max(el.h, 0.01);
  const paths = el.geometry === "custom" && el.paths?.length ? customPathsToSvg(el.paths, w, h) : presetPaths(el.geometry, w, h, el.adj);
  const lineGeo = isLineGeometry(el.geometry);
  const f = lineGeo ? { fill: "none" } : svgFill(el.fill, "f" + uid);
  const ln = el.line;
  const stroke = ln && ln.color && ln.width > 0 ? ln : undefined;
  const flip = el.flipH || el.flipV ? `translate(${el.flipH ? w : 0} ${el.flipV ? h : 0}) scale(${el.flipH ? -1 : 1} ${el.flipV ? -1 : 1})` : undefined;
  const hasMarker = stroke && ((stroke.head && stroke.head !== "none") || (stroke.tail && stroke.tail !== "none"));
  if (!stroke && f.fill === "none") return null;
  return (
    <svg
      width={w}
      height={h}
      viewBox={`0 0 ${w} ${h}`}
      overflow="visible"
      style={{ position: "absolute", left: 0, top: 0, overflow: "visible", filter: shadowFilter(el.shadow) }}
      aria-hidden
    >
      <defs>
        <FillDefs id={"f" + uid} fill={el.fill} w={w} h={h} />
        {hasMarker && stroke.head && stroke.head !== "none" && (
          <marker id={"mh" + uid} viewBox="0 0 10 10" refX="5" refY="5" markerWidth={Math.max(3, 9 / Math.sqrt(stroke.width))} markerHeight={Math.max(3, 9 / Math.sqrt(stroke.width))} orient="auto-start-reverse" markerUnits="strokeWidth" style={{ color: stroke.color ?? undefined }}>
            <g fill={stroke.color ?? undefined} stroke={stroke.color ?? undefined}>{markerPath(stroke.head)}</g>
          </marker>
        )}
        {hasMarker && stroke.tail && stroke.tail !== "none" && (
          <marker id={"mt" + uid} viewBox="0 0 10 10" refX="5" refY="5" markerWidth={Math.max(3, 9 / Math.sqrt(stroke.width))} markerHeight={Math.max(3, 9 / Math.sqrt(stroke.width))} orient="auto" markerUnits="strokeWidth">
            <g fill={stroke.color ?? undefined} stroke={stroke.color ?? undefined}>{markerPath(stroke.tail)}</g>
          </marker>
        )}
      </defs>
      <g transform={flip}>
        {paths.map((p, i) => {
          const noFill = p.fill === "none";
          const pf = noFill ? "none" : f.fill;
          return (
            <g key={i}>
              <path
                d={p.d}
                fill={pf}
                fillOpacity={noFill ? undefined : f.opacity}
                fillRule="evenodd"
                stroke={stroke && p.stroke !== false ? stroke.color ?? "none" : "none"}
                strokeOpacity={stroke?.alpha}
                strokeWidth={stroke?.width}
                strokeDasharray={stroke ? dashArray(stroke) : undefined}
                strokeLinejoin="round"
                strokeLinecap={lineGeo ? "round" : undefined}
                markerStart={stroke?.head && stroke.head !== "none" ? `url(#mh${uid})` : undefined}
                markerEnd={stroke?.tail && stroke.tail !== "none" ? `url(#mt${uid})` : undefined}
              />
              {(p.fill === "darken" || p.fill === "lighten") && f.fill !== "none" && (
                <path d={p.d} fill={p.fill === "darken" ? "rgba(0,0,0,0.22)" : "rgba(255,255,255,0.3)"} stroke="none" />
              )}
            </g>
          );
        })}
      </g>
    </svg>
  );
});

// ─── Elements ────────────────────────────────────────────────────────────────

export interface ElementRenderOpts {
  ctx: TextCtx;
  /** Element que s'està editant (el text el dibuixa l'editor) */
  editing?: boolean;
  onFitScale?: (id: string, scale: number) => void;
  /** Contingut addicional dins el marc de text (editor in situ) */
  textOverlay?: ReactNode;
  /** Taules: cel·la en edició i rang de cel·les seleccionat */
  cellEditing?: CellEditing;
  cellSel?: { r0: number; c0: number; r1: number; c1: number };
}

export function elementFrameStyle(el: SlideElement): CSSProperties {
  return {
    position: "absolute",
    left: el.x,
    top: el.y,
    width: Math.max(el.w, 0.01),
    height: Math.max(el.h, 0.01),
    transform: el.rotation ? `rotate(${el.rotation}deg)` : undefined,
    opacity: el.opacity !== undefined && el.opacity < 1 ? el.opacity : undefined,
  };
}

export const ElementView = memo(function ElementView({ el, opts }: { el: SlideElement; opts: ElementRenderOpts }) {
  if (el.hidden) return null;
  const frame = elementFrameStyle(el);
  const common = { "data-el-id": el.id } as Record<string, string>;
  switch (el.type) {
    case "text":
    case "shape": {
      const tr = textRect(el.geometry, el.w, el.h);
      const showPromptBox = opts.ctx.prompts && el.placeholder && el.prompt && !el.text?.paragraphs.some((p) => p.runs.some((r) => r.text));
      return (
        <div {...common} style={frame}>
          <ShapeSvg el={el} />
          {showPromptBox && !opts.editing && (
            <div style={{ position: "absolute", inset: 0, border: "1px dashed rgba(120,120,120,0.55)", pointerEvents: "none" }} />
          )}
          {(el.text || opts.textOverlay) && (
            <div style={{ position: "absolute", left: tr.x, top: tr.y, width: tr.w, height: tr.h, transform: el.flipV ? "rotate(180deg)" : undefined }}>
              {opts.editing ? opts.textOverlay : el.text && (
                <TextBodyView body={el.text} ctx={opts.ctx} prompt={el.prompt} onFitScale={opts.onFitScale ? (s) => opts.onFitScale!(el.id, s) : undefined} />
              )}
            </div>
          )}
          {safeUrl(el.link) && opts.ctx.links && (
            <a href={safeUrl(el.link)} target="_blank" rel="noopener noreferrer" style={{ position: "absolute", inset: 0 }} aria-label={el.alt ?? el.name ?? "Enllaç"} />
          )}
        </div>
      );
    }
    case "image":
      return <ImageView el={el} frame={frame} common={common} opts={opts} />;
    case "table":
      return <TableView el={el} frame={frame} common={common} opts={opts} />;
    case "unsupported":
      return <UnsupportedView el={el} frame={frame} common={common} opts={opts} />;
  }
});

function ImageView({ el, frame, common, opts }: { el: ImageElement; frame: CSSProperties; common: Record<string, string>; opts: ElementRenderOpts }) {
  const uid = useId().replace(/:/g, "");
  const c = el.crop ?? { l: 0, t: 0, r: 0, b: 0 };
  const fw = el.w / Math.max(0.01, 1 - c.l - c.r), fh = el.h / Math.max(0.01, 1 - c.t - c.b);
  const flip = el.flipH || el.flipV ? `scale(${el.flipH ? -1 : 1}, ${el.flipV ? -1 : 1})` : undefined;
  const stroke = el.line?.color && el.line.width > 0 ? el.line : undefined;
  const geo = el.geometry && el.geometry !== "rect" ? el.geometry : null;
  if (!el.src) {
    return (
      <div {...common} style={{ ...frame, background: "#EDEDED", display: "flex", alignItems: "center", justifyContent: "center", color: "#9A9A9A" }}>
        <ImageIcon size={Math.max(12, Math.min(48, Math.min(el.w, el.h) / 3))} />
      </div>
    );
  }
  if (geo) {
    const paths = presetPaths(geo, el.w, el.h);
    return (
      <div {...common} style={frame}>
        <svg width={el.w} height={el.h} viewBox={`0 0 ${el.w} ${el.h}`} style={{ position: "absolute", inset: 0, overflow: "visible", filter: shadowFilter(el.shadow) }}>
          <defs><clipPath id={"c" + uid}>{paths.map((p, i) => <path key={i} d={p.d} />)}</clipPath></defs>
          <g clipPath={`url(#c${uid})`}>
            <image href={safeImageSrc(el.src)} x={-c.l * fw} y={-c.t * fh} width={fw} height={fh} preserveAspectRatio="none" transform={flip ? `translate(${el.flipH ? el.w : 0} ${el.flipV ? el.h : 0}) ${flip.replace(",", "")}` : undefined} />
          </g>
          {stroke && paths.map((p, i) => <path key={i} d={p.d} fill="none" stroke={stroke.color!} strokeWidth={stroke.width} strokeDasharray={dashArray(stroke)} />)}
        </svg>
        {safeUrl(el.link) && opts.ctx.links && <a href={safeUrl(el.link)} target="_blank" rel="noopener noreferrer" style={{ position: "absolute", inset: 0 }} aria-label={el.alt ?? "Enllaç"} />}
      </div>
    );
  }
  return (
    <div {...common} style={{ ...frame, filter: shadowFilter(el.shadow) }}>
      <div style={{ position: "absolute", inset: 0, overflow: "hidden", boxShadow: stroke ? `inset 0 0 0 ${stroke.width}px ${stroke.color}` : undefined }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={safeImageSrc(el.src)}
          alt={el.alt ?? ""}
          draggable={false}
          style={{ position: "absolute", left: -c.l * fw, top: -c.t * fh, width: fw, height: fh, maxWidth: "none", transform: flip, userSelect: "none" }}
        />
      </div>
      {stroke && <div style={{ position: "absolute", inset: -stroke.width / 2, border: `${stroke.width}px ${stroke.dash && stroke.dash !== "solid" ? "dashed" : "solid"} ${stroke.color}`, pointerEvents: "none" }} />}
      {safeUrl(el.link) && opts.ctx.links && <a href={safeUrl(el.link)} target="_blank" rel="noopener noreferrer" style={{ position: "absolute", inset: 0 }} aria-label={el.alt ?? "Enllaç"} />}
    </div>
  );
}

function borderCss(b: { color: string; width: number } | null | undefined): string | undefined {
  if (!b) return undefined;
  return `${Math.max(0.5, b.width)}px solid ${b.color}`;
}

export interface CellEditing { r: number; c: number; overlay: ReactNode }

function TableView({ el, frame, common, opts }: {
  el: TableElement; frame: CSSProperties; common: Record<string, string>; opts: ElementRenderOpts;
}) {
  const total = el.cols.reduce((a, b) => a + b, 0) || el.w;
  const sx = el.w / total;
  const editing = opts.cellEditing;
  const sel = opts.cellSel;
  return (
    <div {...common} style={{ ...frame, height: "auto", minHeight: frame.height }}>
      <table style={{ borderCollapse: "collapse", tableLayout: "fixed", width: el.w }} data-table-id={el.id}>
        <colgroup>{el.cols.map((w, i) => <col key={i} style={{ width: w * sx }} />)}</colgroup>
        <tbody>
          {el.rows.map((row, ri) => (
            <tr key={ri} style={{ height: row.h }}>
              {row.cells.map((cell, ci) => {
                if (cell.merged) return null;
                const b = cell.borders ?? {};
                const isEditing = editing && editing.r === ri && editing.c === ci;
                const inSel = sel && ri >= Math.min(sel.r0, sel.r1) && ri <= Math.max(sel.r0, sel.r1) && ci >= Math.min(sel.c0, sel.c1) && ci <= Math.max(sel.c0, sel.c1);
                return (
                  <td
                    key={ci}
                    data-cell={`${ri}:${ci}`}
                    colSpan={cell.gridSpan && cell.gridSpan > 1 ? cell.gridSpan : undefined}
                    rowSpan={cell.rowSpan && cell.rowSpan > 1 ? cell.rowSpan : undefined}
                    style={{
                      position: "relative",
                      padding: 0,
                      background: fillCss(cell.fill),
                      borderLeft: borderCss(b.l), borderRight: borderCss(b.r), borderTop: borderCss(b.t), borderBottom: borderCss(b.b),
                      verticalAlign: cell.text.vAlign === "middle" ? "middle" : cell.text.vAlign === "bottom" ? "bottom" : "top",
                      boxShadow: inSel ? "inset 0 0 0 9999px rgba(183,71,42,0.14)" : undefined,
                    }}
                  >
                    <div style={{ position: "relative", minHeight: Math.max(8, row.h - 1) }}>
                      {isEditing ? editing!.overlay : <CellText body={cell.text} ctx={opts.ctx} />}
                    </div>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Text de cel·la (flux normal, l'alçada de la fila creix amb el text) */
export function CellText({ body, ctx }: { body: TextBody; ctx: TextCtx }) {
  const ins = body.insets ?? { l: 7.2, t: 3.6, r: 7.2, b: 3.6 };
  const numbering = computeNumbering(body.paragraphs);
  return (
    <div className="clio-sl-text" style={{ padding: `${ins.t}px ${ins.r}px ${ins.b}px ${ins.l}px` }}>
      {body.paragraphs.map((p, i) => {
        const first = p.runs[0] ?? p.defaults;
        const size = first?.size ?? p.defaults?.size ?? 18;
        const bv = bulletVars(p, numbering[i], first);
        const hasText = p.runs.some((r) => r.text || r.field);
        return (
          <div key={i} className="clio-sl-p" style={{ ...paraCss(p, size, body), ...bv.style }} data-bullet={hasText ? bv.attr : undefined}>
            {hasText ? p.runs.map((r, j) => <RunView key={j} r={r} ctx={ctx} inheritSize={size} />) : <br />}
          </div>
        );
      })}
    </div>
  );
}

const UNSUPPORTED_ICON: Record<UnsupportedElement["kind"], typeof BarChart3> = {
  chart: BarChart3, smartart: Network, ole: Box, video: Film, audio: Film, math: Sigma, ink: Box, other: Box,
};

function UnsupportedView({ el, frame, common, opts }: { el: UnsupportedElement; frame: CSSProperties; common: Record<string, string>; opts: ElementRenderOpts }) {
  const Icon = UNSUPPORTED_ICON[el.kind] ?? Box;
  if (el.preview?.length) {
    return (
      <div {...common} style={frame}>
        {el.preview.map((p) => <ElementView key={p.id} el={p} opts={{ ctx: opts.ctx }} />)}
      </div>
    );
  }
  if (el.previewSrc) {
    return (
      <div {...common} style={frame}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={safeImageSrc(el.previewSrc)} alt={el.label} draggable={false} style={{ width: "100%", height: "100%", objectFit: "contain", userSelect: "none" }} />
      </div>
    );
  }
  const s = Math.max(10, Math.min(40, Math.min(el.w, el.h) / 4));
  return (
    <div {...common} style={{ ...frame, border: "1px dashed #B0B0B0", background: "rgba(240,240,240,0.7)", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 4, color: "#8A8A8A", fontFamily: "Arial, sans-serif", fontSize: Math.max(8, s / 2.4), textAlign: "center", overflow: "hidden" }}>
      <Icon size={s} />
      <span>{el.label}</span>
    </div>
  );
}

export { TableView };

// ─── Diapositiva ─────────────────────────────────────────────────────────────

export interface SlideContentProps {
  deck: DeckModel;
  slide: SlideModel;
  index: number;
  /** Mode editor: mostra textos d'indicació dels marcadors */
  prompts?: boolean;
  links?: boolean;
  /** Elements amb renderització especial (editor de text in situ, animacions…) */
  renderElement?: (el: SlideElement, defaultNode: ReactNode) => ReactNode;
  onFitScale?: (id: string, scale: number) => void;
  /** Ids que s'han d'amagar (animacions d'entrada pendents) */
  hiddenIds?: Set<string>;
  children?: ReactNode;
}

/** Contingut de la diapositiva a mida natural (pt = px) */
export function SlideContent({ deck, slide, index, prompts, links, renderElement, onFitScale, hiddenIds, children }: SlideContentProps) {
  const ctx: TextCtx = { slideNo: index + 1, prompts, links };
  return (
    <div
      className="clio-slide"
      style={{
        position: "relative",
        width: deck.widthPt,
        height: deck.heightPt,
        background: fillCss(slide.background) ?? "#FFFFFF",
        overflow: "hidden",
        color: "#000",
        fontFamily: cssFont(deck.theme?.fonts.body),
        WebkitFontSmoothing: "antialiased",
      }}
    >
      {slide.elements.map((el) => {
        if (hiddenIds?.has(el.id)) return null;
        const node = <ElementView key={el.id} el={el} opts={{ ctx, onFitScale }} />;
        return renderElement ? <FragmentKey key={el.id}>{renderElement(el, node)}</FragmentKey> : node;
      })}
      {children}
    </div>
  );
}

function FragmentKey({ children }: { children: ReactNode }) {
  return <>{children}</>;
}

/** Diapositiva escalada a una amplada en píxels */
export const SlideView = memo(function SlideView({ deck, slide, index, width, className = "", style, prompts, links, hiddenIds }: {
  deck: DeckModel;
  slide: SlideModel;
  index: number;
  width: number;
  className?: string;
  style?: CSSProperties;
  prompts?: boolean;
  links?: boolean;
  hiddenIds?: Set<string>;
}) {
  const scale = width / deck.widthPt;
  return (
    <div className={className} style={{ width, height: deck.heightPt * scale, position: "relative", overflow: "hidden", ...style }}>
      <div style={{ position: "absolute", left: 0, top: 0, transform: `scale(${scale})`, transformOrigin: "0 0" }}>
        <SlideContent deck={deck} slide={slide} index={index} prompts={prompts} links={links} hiddenIds={hiddenIds} />
      </div>
    </div>
  );
});

/** Miniatura que només es renderitza quan és (o ha estat) visible: presentacions llargues */
export function LazySlideView(props: Parameters<typeof SlideView>[0]) {
  const ref = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || seen) return;
    if (typeof IntersectionObserver === "undefined") { setSeen(true); return; }
    const io = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) { setSeen(true); io.disconnect(); } }, { rootMargin: "400px" });
    io.observe(el);
    return () => io.disconnect();
  }, [seen]);
  const h = props.deck.heightPt * (props.width / props.deck.widthPt);
  if (!seen) return <div ref={ref} style={{ width: props.width, height: h, background: fillCss(props.slide.background) ?? "#fff" }} />;
  return <SlideView {...props} />;
}
