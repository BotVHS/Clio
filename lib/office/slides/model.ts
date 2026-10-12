/**
 * Model de presentació (PPTX/ODP) compartit pel servidor (lector/escriptor) i el
 * client (editor i visor). Pur i isomòrfic: cap dependència de Node ni del DOM.
 *
 * Unitats: totes les posicions i mides en punts tipogràfics (1 pt = 1/72 polzada,
 * 1 pt = 12700 EMU). Els colors són hex "#RRGGBB" (majúscules). Els angles en graus.
 */

// ─── Text ────────────────────────────────────────────────────────────────────

export type HAlign = "left" | "center" | "right" | "justify";
export type VAlign = "top" | "middle" | "bottom";
export type BulletKind = "none" | "bullet" | "number";
/** Esquemes de numeració (noms OOXML a:buAutoNum@type) */
export type NumberScheme =
  | "arabicPeriod" | "arabicParenR" | "arabicParenBoth" | "arabicPlain"
  | "alphaLcPeriod" | "alphaUcPeriod" | "alphaLcParenR" | "alphaUcParenR"
  | "romanLcPeriod" | "romanUcPeriod";

export interface RunStyle {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  /** Color del text (#RRGGBB) */
  color?: string;
  /** Color de ressaltat (#RRGGBB) */
  highlight?: string;
  /** Mida en punts */
  size?: number;
  /** Tipus de lletra */
  font?: string;
  /** Hipervincle (URL) */
  link?: string;
  /** Desplaçament vertical en % (30 = superíndex, -25 = subíndex) */
  baseline?: number;
  /** Majúscules */
  caps?: "none" | "all" | "small";
  /** Espaiat entre caràcters (pt) */
  spacing?: number;
  /** Contorn del text (WordArt) */
  outline?: { color: string; width: number };
  /** Ombra del text (WordArt) */
  shadow?: boolean;
}

export interface TextRun extends RunStyle {
  /** Text del fragment. "\n" = salt de línia dins el paràgraf (a:br) */
  text: string;
  /** Camp dinàmic (número de diapositiva, data) */
  field?: "slidenum" | "datetime";
}

export interface Paragraph {
  align?: HAlign;
  /** Nivell de sagnat 0..8 */
  level?: number;
  bullet?: BulletKind;
  /** Caràcter de pic (per defecte "•") */
  bulletChar?: string;
  bulletColor?: string;
  bulletFont?: string;
  /** Mida del pic relativa al text (1 = 100%) */
  bulletSize?: number;
  bulletScheme?: NumberScheme;
  bulletStart?: number;
  /** Interlineat múltiple (1 = senzill) */
  lineSpacing?: number;
  /** Interlineat exacte en pt (té prioritat sobre lineSpacing) */
  lineSpacingPt?: number;
  /** Espai abans/després (pt) */
  spaceBefore?: number;
  spaceAfter?: number;
  /** Marge esquerre (pt) i sagnat de primera línia (pt, negatiu = penjant) */
  marginLeft?: number;
  indent?: number;
  rtl?: boolean;
  runs: TextRun[];
  /** Estil per defecte del paràgraf (paràgrafs buits: mida de la línia, tipus de lletra…) */
  defaults?: RunStyle;
}

export interface Insets { l: number; t: number; r: number; b: number }

export interface TextBody {
  paragraphs: Paragraph[];
  vAlign?: VAlign;
  insets?: Insets;
  /** none: no s'ajusta; shrink: redueix el text si no hi cap; resize: la forma creix */
  autofit?: "none" | "shrink" | "resize";
  /** Escala de lletra aplicada per l'ajust automàtic (1 = 100%) */
  fontScale?: number;
  /** Reducció d'interlineat de l'ajust automàtic (0..1) */
  lineSpacingReduction?: number;
  /** Ajustar el text a l'amplada (per defecte true) */
  wrap?: boolean;
  /** Direcció del text */
  vert?: "horz" | "vert" | "vert270";
  /** Columnes de text */
  columns?: number;
}

// ─── Emplenament, línia, efectes ─────────────────────────────────────────────

export interface GradientStop { pos: number; color: string; alpha?: number }

export type Fill =
  | { type: "none" }
  | { type: "solid"; color: string; alpha?: number }
  | { type: "gradient"; kind?: "linear" | "radial"; angle: number; stops: GradientStop[] }
  | { type: "image"; src: string; mediaRef?: string; mode?: "stretch" | "tile" };

export type DashType = "solid" | "dash" | "dot" | "dashDot" | "lgDash" | "lgDashDot" | "sysDash" | "sysDot";
export type ArrowKind = "none" | "triangle" | "arrow" | "stealth" | "diamond" | "oval";

export interface LineStyle {
  /** null = sense contorn */
  color: string | null;
  /** Gruix en pt */
  width: number;
  dash?: DashType;
  alpha?: number;
  head?: ArrowKind;
  tail?: ArrowKind;
}

export interface Shadow {
  color: string;
  /** 0..1 */
  alpha: number;
  /** Desenfocament (pt) */
  blur: number;
  /** Distància (pt) */
  dist: number;
  /** Direcció (graus, 0 = dreta, 90 = avall) */
  angle: number;
}

export type PlaceholderType =
  | "title" | "ctrTitle" | "subTitle" | "body" | "obj" | "pic" | "tbl" | "chart"
  | "dt" | "ftr" | "sldNum" | "media" | "other";

export type AnimationType = "appear" | "fade" | "fly" | "wipe" | "zoom" | "float";
export interface Animation {
  type: AnimationType;
  /** Direcció (fly/wipe): d'on ve l'element */
  dir?: "l" | "r" | "u" | "d";
  durationMs: number;
  delayMs?: number;
  trigger?: "click" | "with" | "after";
  /** Ordre dins la diapositiva */
  order: number;
}

// ─── Elements ────────────────────────────────────────────────────────────────

export interface ElementBase {
  id: string;
  name?: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Rotació (graus, sentit horari) */
  rotation?: number;
  flipH?: boolean;
  flipV?: boolean;
  /** 0..1 */
  opacity?: number;
  locked?: boolean;
  /** Ocult al panell de selecció (no es mostra ni s'exporta) */
  hidden?: boolean;
  placeholder?: PlaceholderType;
  /** Text d'indicació d'un marcador buit («Feu clic per afegir un títol»), només a l'editor */
  prompt?: string;
  /** Elements amb el mateix groupId es mouen junts (s'escriuen com a p:grpSp) */
  groupId?: string;
  /** Element heretat del patró/disseny de l'original */
  inherited?: boolean;
  animation?: Animation;
  /** Enllaç de l'element sencer */
  link?: string;
  /** Text alternatiu */
  alt?: string;
}

export interface CustomPath {
  /** Espai de coordenades del camí */
  w: number;
  h: number;
  /** Ordres: M x y | L x y | C x1 y1 x2 y2 x y | Q x1 y1 x y | Z */
  cmds: (["M", number, number] | ["L", number, number] | ["C", number, number, number, number, number, number] | ["Q", number, number, number, number] | ["Z"])[];
  fill?: boolean;
  stroke?: boolean;
}

export interface ShapeProps extends ElementBase {
  /** Geometria predefinida (nom OOXML prstGeom: rect, roundRect, ellipse…) o "custom" */
  geometry: string;
  /** Ajustaments de la geometria (OOXML avLst: adj, adj1…; valors en 1/100000) */
  adj?: Record<string, number>;
  paths?: CustomPath[];
  fill?: Fill;
  line?: LineStyle;
  shadow?: Shadow;
  text?: TextBody;
}

export interface TextElement extends ShapeProps { type: "text" }
export interface ShapeElement extends ShapeProps { type: "shape" }

export interface ImageElement extends ElementBase {
  type: "image";
  /** data URI (o "" si és la imatge original sense canvis i hi ha mediaRef) */
  src: string;
  /** Camí dins el ZIP original (ppt/media/image1.png, Pictures/…) */
  mediaRef?: string;
  /** Retall en fraccions 0..1 de cada costat */
  crop?: { l: number; t: number; r: number; b: number };
  /** Forma de retall (prstGeom), per defecte rect */
  geometry?: string;
  line?: LineStyle;
  shadow?: Shadow;
  /** Mida natural (px) per restablir la mida */
  naturalW?: number;
  naturalH?: number;
  /** SVG original (icones): s'escriu amb una còpia PNG per compatibilitat */
  svg?: boolean;
  /** Camí de la versió SVG dins el ZIP original (la imatge de mediaRef n'és la còpia PNG) */
  svgRef?: string;
}

export interface CellBorder { color: string; width: number }

export interface TableCell {
  text: TextBody;
  fill?: Fill;
  borders?: { l?: CellBorder | null; r?: CellBorder | null; t?: CellBorder | null; b?: CellBorder | null };
  gridSpan?: number;
  rowSpan?: number;
  /** Cel·la coberta per una combinació (no es dibuixa) */
  merged?: boolean;
}

export interface TableRow { h: number; cells: TableCell[] }

export interface TableElement extends ElementBase {
  type: "table";
  /** Amplades de columna (pt) */
  cols: number[];
  rows: TableRow[];
  /** Opcions d'estil (només informatives; els colors ja són a les cel·les) */
  firstRow?: boolean;
  bandRow?: boolean;
  styleId?: string;
}

/** Objecte no editable (gràfic, SmartArt, OLE…). Es conserva en desar si ve de l'original. */
export interface UnsupportedElement extends ElementBase {
  type: "unsupported";
  kind: "chart" | "smartart" | "ole" | "video" | "audio" | "math" | "ink" | "other";
  label: string;
  /** Imatge de previsualització (data URI SVG/PNG) */
  previewSrc?: string;
  /** Formes de previsualització (SmartArt), en coordenades relatives a l'element */
  preview?: SlideElement[];
  /** XML original del graphicFrame (per conservar-lo en desar) */
  raw?: string;
  /** Relacions referenciades pel XML original: rId → camí dins el ZIP */
  rawRels?: { id: string; target: string; type: string; external?: boolean }[];
}

export type SlideElement = TextElement | ShapeElement | ImageElement | TableElement | UnsupportedElement;
export type ElementType = SlideElement["type"];

// ─── Diapositiva i presentació ───────────────────────────────────────────────

export type TransitionType = "none" | "fade" | "push" | "wipe" | "cover" | "split" | "zoom" | "dissolve" | "cut" | "flip";
export interface Transition {
  type: TransitionType;
  durationMs: number;
  dir?: "l" | "r" | "u" | "d";
  /** Avançar automàticament després de N ms */
  advanceAfterMs?: number;
}

export interface SlideModel {
  id: string;
  name?: string;
  background?: Fill;
  elements: SlideElement[];
  notes?: string;
  /** Disseny (nom intern de LayoutId o nom del disseny original) */
  layout?: string;
  transition?: Transition;
  hidden?: boolean;
  /** Nom de secció que comença en aquesta diapositiva */
  section?: string;
}

export interface ThemeColors {
  dk1: string; lt1: string; dk2: string; lt2: string;
  accent1: string; accent2: string; accent3: string; accent4: string; accent5: string; accent6: string;
  hlink: string; folHlink: string;
}

export interface DeckTheme {
  id?: string;
  name?: string;
  fonts: { heading: string; body: string };
  colors: ThemeColors;
}

export interface DeckModel {
  widthPt: number;
  heightPt: number;
  slides: SlideModel[];
  theme?: DeckTheme;
  /** Idioma del text (ca-ES, es-ES, en-US) */
  lang?: string;
  title?: string;
}

// ─── Constants i utilitats ───────────────────────────────────────────────────

export const EMU_PER_PT = 12700;
export const SLIDE_16_9 = { widthPt: 720, heightPt: 405 } as const;
export const SLIDE_4_3 = { widthPt: 720, heightPt: 540 } as const;
export const SLIDE_A4 = { widthPt: 780, heightPt: 540 } as const;
export const SLIDE_16_10 = { widthPt: 720, heightPt: 450 } as const;

export const DEFAULT_THEME: DeckTheme = {
  id: "office",
  name: "Office",
  fonts: { heading: "Calibri Light", body: "Calibri" },
  colors: {
    dk1: "#000000", lt1: "#FFFFFF", dk2: "#44546A", lt2: "#E7E6E6",
    accent1: "#4472C4", accent2: "#ED7D31", accent3: "#A5A5A5", accent4: "#FFC000", accent5: "#5B9BD5", accent6: "#70AD47",
    hlink: "#0563C1", folHlink: "#954F72",
  },
};

export const DEFAULT_INSETS: Insets = { l: 7.2, t: 3.6, r: 7.2, b: 3.6 };

let idCounter = 0;
/** Identificador curt únic (no criptogràfic) */
export function newId(prefix = "e"): string {
  idCounter = (idCounter + 1) % 1e6;
  return `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}${idCounter.toString(36)}`;
}

export function emuToPt(emu: number): number {
  return Math.round((emu / EMU_PER_PT) * 100) / 100;
}
export function ptToEmu(pt: number): number {
  return Math.round(pt * EMU_PER_PT);
}

/** Text pla d'un cos de text (paràgrafs separats per \n) */
export function textBodyPlain(t: TextBody | undefined): string {
  if (!t) return "";
  return t.paragraphs.map((p) => p.runs.map((r) => r.text).join("")).join("\n");
}

/** Text pla d'un element (taules: cel·les separades per tabulador) */
export function elementPlainText(el: SlideElement): string {
  if (el.type === "text" || el.type === "shape") return textBodyPlain(el.text);
  if (el.type === "table") return el.rows.map((r) => r.cells.map((c) => textBodyPlain(c.text)).join("\t")).join("\n");
  if (el.type === "unsupported") return el.label;
  return el.alt ?? "";
}

/** Títol d'una diapositiva (primer marcador de títol o primer text) */
export function slideTitle(slide: SlideModel): string {
  const title = slide.elements.find((e) => (e.type === "text" || e.type === "shape") && (e.placeholder === "title" || e.placeholder === "ctrTitle"));
  const t = title ? elementPlainText(title).trim() : "";
  if (t) return t.split("\n")[0];
  for (const e of slide.elements) {
    if (e.inherited) continue;
    const s = elementPlainText(e).trim();
    if (s && e.type !== "unsupported") return s.split("\n")[0].slice(0, 120);
  }
  return "";
}

export function paragraph(text: string, style: RunStyle = {}, props: Omit<Paragraph, "runs"> = {}): Paragraph {
  return { ...props, runs: text ? [{ text, ...style }] : [], defaults: { ...style } };
}

export function textBody(paragraphs: Paragraph[], opts: Partial<Omit<TextBody, "paragraphs">> = {}): TextBody {
  return { paragraphs: paragraphs.length ? paragraphs : [{ runs: [] }], vAlign: "top", insets: { ...DEFAULT_INSETS }, autofit: "none", wrap: true, ...opts };
}

/** Còpia profunda (models JSON) */
export function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

/** Normalitza un color a "#RRGGBB" (accepta "RRGGBB", "#RGB", "#rrggbb") */
export function normHex(c: string | undefined | null): string | undefined {
  if (!c) return undefined;
  let s = c.trim();
  if (s.startsWith("#")) s = s.slice(1);
  if (/^[0-9a-f]{3}$/i.test(s)) s = s.split("").map((ch) => ch + ch).join("");
  if (!/^[0-9a-f]{6}$/i.test(s)) return undefined;
  return "#" + s.toUpperCase();
}

/** Escala tota la geometria d'una presentació a una mida de diapositiva nova */
export function resizeDeck(deck: DeckModel, widthPt: number, heightPt: number, mode: "scale" | "fit" | "none" = "fit"): DeckModel {
  const sx = widthPt / deck.widthPt, sy = heightPt / deck.heightPt;
  if (mode === "none") return { ...deck, widthPt, heightPt };
  const s = mode === "fit" ? Math.min(sx, sy) : 1;
  const ox = mode === "fit" ? (widthPt - deck.widthPt * s) / 2 : 0;
  const oy = mode === "fit" ? (heightPt - deck.heightPt * s) / 2 : 0;
  const kx = mode === "fit" ? s : sx, ky = mode === "fit" ? s : sy;
  const fontK = mode === "fit" ? s : Math.min(sx, sy);
  const scaleText = (t?: TextBody): TextBody | undefined => t && {
    ...t,
    paragraphs: t.paragraphs.map((p) => ({
      ...p,
      runs: p.runs.map((r) => (r.size ? { ...r, size: round2(r.size * fontK) } : r)),
      defaults: p.defaults?.size ? { ...p.defaults, size: round2(p.defaults.size * fontK) } : p.defaults,
    })),
  };
  return {
    ...deck,
    widthPt, heightPt,
    slides: deck.slides.map((sl) => ({
      ...sl,
      elements: sl.elements.map((e) => {
        const base = { ...e, x: round2(ox + e.x * kx), y: round2(oy + e.y * ky), w: round2(e.w * kx), h: round2(e.h * ky) };
        if (base.type === "text" || base.type === "shape") return { ...base, text: scaleText(base.text) };
        if (base.type === "table") {
          return {
            ...base,
            cols: base.cols.map((c) => round2(c * kx)),
            rows: base.rows.map((r) => ({ h: round2(r.h * ky), cells: r.cells.map((c) => ({ ...c, text: scaleText(c.text)! })) })),
          };
        }
        return base;
      }) as SlideElement[],
    })),
  };
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** Recompte de paràgrafs numerats: retorna l'etiqueta de cada paràgraf ("1.", "a)", …) */
export function numberLabel(scheme: NumberScheme | undefined, n: number): string {
  const s = scheme ?? "arabicPeriod";
  const alpha = (k: number) => {
    let out = "";
    let x = k;
    while (x > 0) { const m = (x - 1) % 26; out = String.fromCharCode(97 + m) + out; x = Math.floor((x - 1) / 26); }
    return out;
  };
  const roman = (k: number) => {
    const map: [number, string][] = [[1000, "m"], [900, "cm"], [500, "d"], [400, "cd"], [100, "c"], [90, "xc"], [50, "l"], [40, "xl"], [10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"]];
    let out = ""; let x = k;
    for (const [v, r] of map) while (x >= v) { out += r; x -= v; }
    return out;
  };
  let core: string;
  if (s.startsWith("alphaLc")) core = alpha(n);
  else if (s.startsWith("alphaUc")) core = alpha(n).toUpperCase();
  else if (s.startsWith("romanLc")) core = roman(n);
  else if (s.startsWith("romanUc")) core = roman(n).toUpperCase();
  else core = String(n);
  if (s.endsWith("ParenBoth")) return `(${core})`;
  if (s.endsWith("ParenR")) return `${core})`;
  if (s.endsWith("Plain")) return core;
  return `${core}.`;
}

/** Etiquetes de numeració per a tots els paràgrafs d'un cos de text */
export function computeNumbering(paragraphs: Paragraph[]): (string | null)[] {
  const counters: number[] = [];
  return paragraphs.map((p) => {
    const lvl = p.level ?? 0;
    if (p.bullet !== "number") {
      if (p.runs.length || p.bullet === "bullet") counters.length = Math.min(counters.length, lvl);
      return null;
    }
    counters.length = Math.min(counters.length, lvl + 1);
    const start = p.bulletStart ?? 1;
    counters[lvl] = counters[lvl] === undefined ? start : counters[lvl] + 1;
    return numberLabel(p.bulletScheme, counters[lvl]);
  });
}

export const PLACEHOLDER_LABEL: Record<PlaceholderType, string> = {
  title: "Títol", ctrTitle: "Títol", subTitle: "Subtítol", body: "Contingut", obj: "Contingut", pic: "Imatge",
  tbl: "Taula", chart: "Gràfic", dt: "Data", ftr: "Peu de pàgina", sldNum: "Número de diapositiva", media: "Multimèdia", other: "Marcador",
};

/**
 * Només enllaços segurs (http/https, correu, telèfon). Qualsevol altre esquema
 * (javascript:, data:, vbscript:, file:…) es descarta: els enllaços venen del fitxer.
 */
export function safeUrl(u: string | undefined | null): string | undefined {
  if (!u) return undefined;
  const s = u.trim();
  // Sense caràcters de control/espais que el navegador ignoraria dins l'esquema
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001F\u007F]/.test(s)) return undefined;
  return /^(https?:\/\/|mailto:|tel:)/i.test(s) ? s : undefined;
}

/** Valida un color hex ("#RRGGBB"); si no és vàlid, el valor per defecte */
export function safeHex(c: string | undefined | null, def = "#000000"): string {
  return normHex(c) ?? def;
}

/** Límits de mida de diapositiva (pt): PowerPoint admet fins a 56 polzades */
export const SLIDE_MIN_PT = 72;
export const SLIDE_MAX_PT = 4032;
export function clampSlidePt(v: number, def: number): number {
  return Number.isFinite(v) && v > 0 ? Math.max(SLIDE_MIN_PT, Math.min(SLIDE_MAX_PT, v)) : def;
}

/** Font d'imatge segura per mostrar (data:image/… o http/https sense cometes) */
export function safeImageSrc(u: string | undefined | null): string {
  if (!u) return "";
  if (/^data:image\/[a-z0-9.+-]+[;,]/i.test(u)) return u.replace(/["\\\n\r]/g, "");
  return /^https?:\/\/[^"\\\s]+$/i.test(u) ? u : "";
}
