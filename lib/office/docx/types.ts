/**
 * Tipus compartits (client + servidor) de l'editor de documents (DOCX / ODT).
 *
 * Convencions de l'HTML del document (el que produeix l'editor TipTap i els lectors):
 *  - Paràgrafs i títols: `style="text-align; margin-left; margin-right; text-indent;
 *    margin-top; margin-bottom; line-height"` (qualsevol unitat CSS).
 *  - `<p data-style="Title|Subtitle">` per als estils Títol / Subtítol.
 *  - `<blockquote data-variant="intense">` per a la cita destacada.
 *  - Salt de pàgina: `<div data-type="page-break"></div>`.
 *  - Tabulació: `<span data-type="tab"></span>`.
 *  - Número de pàgina / total: `<span data-type="page-number"></span>`, `<span data-type="page-count"></span>`.
 *  - Nota al peu: `<sup data-type="footnote" data-text="…"></sup>`.
 *  - Taula de continguts: `<div data-type="toc">…paràgrafs amb enllaços…</div>`.
 *  - Imatges: `<img src="data:…" width height alt data-align="float-left|float-right">`.
 *  - Taules: cel·les amb `colwidth="px,…"`, `data-background`, `data-valign`; taula `data-borders="none"`.
 *  - Llistes: `<ul|ol style="list-style-type: …" start>`, llistes de tasques de TipTap.
 */

export interface PageSetup {
  widthMm: number;
  heightMm: number;
  marginTopMm: number;
  marginBottomMm: number;
  marginLeftMm: number;
  marginRightMm: number;
  orientation: "portrait" | "landscape";
  /** Distància de la capçalera / peu a la vora del full (per defecte 12,5 mm) */
  headerMm?: number;
  footerMm?: number;
}

export type StyleKey =
  | "normal" | "title" | "subtitle"
  | "h1" | "h2" | "h3" | "h4" | "h5" | "h6"
  | "quote" | "intenseQuote" | "code";

export interface TextStyleDef {
  fontFamily?: string;
  fontSizePt?: number;
  /** #RRGGBB */
  color?: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  allCaps?: boolean;
  spaceBeforePt?: number;
  spaceAfterPt?: number;
  /** Interlineat múltiple (1 = senzill) */
  lineHeight?: number;
  align?: "left" | "center" | "right" | "justify";
  /** Sagnat esquerre (pt), p.ex. per a les cites */
  indentLeftPt?: number;
  /** Vora inferior (títol) o esquerra (cita) de color */
  borderColor?: string;
}

export type DocStyles = Partial<Record<StyleKey, TextStyleDef>>;

export interface EditorDoc {
  html: string;
  page?: PageSetup;
  headerHtml?: string;
  footerHtml?: string;
  /** Estils del document (Normal, Títols, Cita…) */
  styles?: DocStyles;
  /** Color de fons de la pàgina (#RRGGBB) */
  pageColor?: string;
  /** Text de la filigrana */
  watermark?: string;
  /** Vora de pàgina (color #RRGGBB); sense valor = sense vora */
  pageBorder?: string;
  /** Idioma del document (ca, es, en…) */
  lang?: string;
  /** Propietats */
  title?: string;
  author?: string;
  /** Elements del fitxer original que l'editor no pot conservar (només lectura) */
  warnings?: string[];
}

export const DEFAULT_PAGE: PageSetup = {
  widthMm: 210, heightMm: 297,
  marginTopMm: 25, marginBottomMm: 25, marginLeftMm: 25, marginRightMm: 25,
  orientation: "portrait", headerMm: 12.5, footerMm: 12.5,
};

export const PAGE_SIZES: { id: string; label: string; widthMm: number; heightMm: number }[] = [
  { id: "A4", label: "A4", widthMm: 210, heightMm: 297 },
  { id: "A3", label: "A3", widthMm: 297, heightMm: 420 },
  { id: "A5", label: "A5", widthMm: 148, heightMm: 210 },
  { id: "Letter", label: "Carta", widthMm: 215.9, heightMm: 279.4 },
  { id: "Legal", label: "Legal", widthMm: 215.9, heightMm: 355.6 },
  { id: "B5", label: "B5", widthMm: 176, heightMm: 250 },
];

export const MARGIN_PRESETS: { id: string; label: string; top: number; bottom: number; left: number; right: number }[] = [
  { id: "normal", label: "Normal", top: 25, bottom: 25, left: 25, right: 25 },
  { id: "estret", label: "Estret", top: 12.7, bottom: 12.7, left: 12.7, right: 12.7 },
  { id: "moderat", label: "Moderat", top: 25.4, bottom: 25.4, left: 19.1, right: 19.1 },
  { id: "ample", label: "Ample", top: 25.4, bottom: 25.4, left: 50.8, right: 50.8 },
  { id: "word", label: "Office 2003", top: 25.4, bottom: 25.4, left: 31.8, right: 31.8 },
];

/** Normalitza una configuració de pàgina (valors raonables, orientació coherent). */
export function normalizePage(p?: Partial<PageSetup> | null): PageSetup {
  const n = (v: unknown, d: number, min = 0, max = 2000) => {
    const x = typeof v === "number" && Number.isFinite(v) ? v : d;
    return Math.min(max, Math.max(min, x));
  };
  let w = n(p?.widthMm, DEFAULT_PAGE.widthMm, 50, 2000);
  let h = n(p?.heightMm, DEFAULT_PAGE.heightMm, 50, 2000);
  const orientation = p?.orientation === "landscape" ? "landscape" : p?.orientation === "portrait" ? "portrait" : (w > h ? "landscape" : "portrait");
  if (orientation === "landscape" && w < h) [w, h] = [h, w];
  if (orientation === "portrait" && w > h) [w, h] = [h, w];
  return {
    widthMm: w, heightMm: h, orientation,
    marginTopMm: n(p?.marginTopMm, DEFAULT_PAGE.marginTopMm, 0, h / 2.5),
    marginBottomMm: n(p?.marginBottomMm, DEFAULT_PAGE.marginBottomMm, 0, h / 2.5),
    marginLeftMm: n(p?.marginLeftMm, DEFAULT_PAGE.marginLeftMm, 0, w / 2.5),
    marginRightMm: n(p?.marginRightMm, DEFAULT_PAGE.marginRightMm, 0, w / 2.5),
    headerMm: n(p?.headerMm, 12.5, 0, 200),
    footerMm: n(p?.footerMm, 12.5, 0, 200),
  };
}
