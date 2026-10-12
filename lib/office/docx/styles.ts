/**
 * Estils de document (Normal, Títols, Cita…), temes i CSS del contingut, compartit
 * per l'editor (client), la previsualització i la impressió.
 */

import type { DocStyles, StyleKey, TextStyleDef } from "./types";
import { cssFontFamily } from "./units";

export const STYLE_KEYS: StyleKey[] = ["normal", "title", "subtitle", "h1", "h2", "h3", "h4", "h5", "h6", "quote", "intenseQuote", "code"];

export const STYLE_LABELS: Record<StyleKey, string> = {
  normal: "Normal", title: "Títol", subtitle: "Subtítol",
  h1: "Títol 1", h2: "Títol 2", h3: "Títol 3", h4: "Títol 4", h5: "Títol 5", h6: "Títol 6",
  quote: "Cita", intenseQuote: "Cita destacada", code: "Codi",
};

/** Estils per defecte (semblants als de Word 2016+). */
export const DEFAULT_STYLES: Record<StyleKey, TextStyleDef> = {
  normal: { fontFamily: "Calibri", fontSizePt: 11, color: "#000000", spaceBeforePt: 0, spaceAfterPt: 8, lineHeight: 1.15 },
  title: { fontFamily: "Calibri Light", fontSizePt: 28, color: "#000000", spaceAfterPt: 4, lineHeight: 1 },
  subtitle: { fontFamily: "Calibri", fontSizePt: 14, color: "#5A5A5A", spaceAfterPt: 10 },
  h1: { fontFamily: "Calibri Light", fontSizePt: 16, color: "#2F5496", spaceBeforePt: 12, spaceAfterPt: 4 },
  h2: { fontFamily: "Calibri Light", fontSizePt: 13, color: "#2F5496", spaceBeforePt: 8, spaceAfterPt: 4 },
  h3: { fontFamily: "Calibri Light", fontSizePt: 12, color: "#1F3763", spaceBeforePt: 8, spaceAfterPt: 2 },
  h4: { fontFamily: "Calibri Light", fontSizePt: 11, color: "#2F5496", italic: true, spaceBeforePt: 6, spaceAfterPt: 2 },
  h5: { fontFamily: "Calibri Light", fontSizePt: 11, color: "#2F5496", spaceBeforePt: 6, spaceAfterPt: 2 },
  h6: { fontFamily: "Calibri Light", fontSizePt: 11, color: "#1F3763", spaceBeforePt: 6, spaceAfterPt: 2 },
  quote: { italic: true, color: "#404040", spaceBeforePt: 10, spaceAfterPt: 8, align: "center", indentLeftPt: 43 },
  intenseQuote: { italic: true, color: "#2F5496", spaceBeforePt: 18, spaceAfterPt: 18, align: "center", indentLeftPt: 43, borderColor: "#2F5496" },
  code: { fontFamily: "Consolas", fontSizePt: 10, spaceAfterPt: 0, lineHeight: 1 },
};

/** Estils efectius: valors per defecte + els del document. */
export function resolveStyles(s?: DocStyles | null): Record<StyleKey, TextStyleDef> {
  const out = {} as Record<StyleKey, TextStyleDef>;
  for (const k of STYLE_KEYS) {
    const extra = s?.[k] ?? {};
    const clean: TextStyleDef = {};
    for (const [kk, v] of Object.entries(extra)) if (v !== undefined && v !== null) (clean as Record<string, unknown>)[kk] = v;
    out[k] = { ...DEFAULT_STYLES[k], ...clean };
  }
  // Els títols que no defineixen lletra hereten la del Normal
  return out;
}

export interface DocTheme {
  id: string;
  label: string;
  headingFont: string;
  bodyFont: string;
  headingColor: string;
  accent2: string;
  titleColor?: string;
}

export const THEMES: DocTheme[] = [
  { id: "office", label: "Office", headingFont: "Calibri Light", bodyFont: "Calibri", headingColor: "#2F5496", accent2: "#1F3763" },
  { id: "classic", label: "Clàssic", headingFont: "Cambria", bodyFont: "Cambria", headingColor: "#17365D", accent2: "#365F91" },
  { id: "elegant", label: "Elegant", headingFont: "Garamond", bodyFont: "Garamond", headingColor: "#5B3A29", accent2: "#7F6000" },
  { id: "modern", label: "Modern", headingFont: "Montserrat", bodyFont: "Open Sans", headingColor: "#0F4C81", accent2: "#00A3A1" },
  { id: "minimal", label: "Minimalista", headingFont: "Helvetica", bodyFont: "Helvetica", headingColor: "#111111", accent2: "#555555" },
  { id: "verd", label: "Natura", headingFont: "Georgia", bodyFont: "Verdana", headingColor: "#38761D", accent2: "#6AA84F" },
  { id: "vermell", label: "Institucional", headingFont: "Arial", bodyFont: "Arial", headingColor: "#A61C3C", accent2: "#5B5B5B" },
  { id: "tecnic", label: "Tècnic", headingFont: "Segoe UI", bodyFont: "Segoe UI", headingColor: "#2B579A", accent2: "#404040" },
];

/** Aplica un tema als estils (lletres i colors dels títols). */
export function applyTheme(styles: DocStyles | undefined, theme: DocTheme): DocStyles {
  const s: DocStyles = { ...(styles ?? {}) };
  const set = (k: StyleKey, v: TextStyleDef) => { s[k] = { ...(s[k] ?? {}), ...v }; };
  set("normal", { fontFamily: theme.bodyFont });
  set("title", { fontFamily: theme.headingFont, color: theme.titleColor ?? "#000000" });
  set("subtitle", { fontFamily: theme.bodyFont });
  set("h1", { fontFamily: theme.headingFont, color: theme.headingColor });
  set("h2", { fontFamily: theme.headingFont, color: theme.headingColor });
  set("h3", { fontFamily: theme.headingFont, color: theme.accent2 });
  set("h4", { fontFamily: theme.headingFont, color: theme.headingColor });
  set("h5", { fontFamily: theme.headingFont, color: theme.headingColor });
  set("h6", { fontFamily: theme.headingFont, color: theme.accent2 });
  set("intenseQuote", { color: theme.headingColor, borderColor: theme.headingColor });
  return s;
}

function declFor(d: TextStyleDef, base?: TextStyleDef): string {
  const p: string[] = [];
  if (d.fontFamily && d.fontFamily !== base?.fontFamily) p.push(`font-family:${cssFontFamily(d.fontFamily)}`);
  if (d.fontSizePt && d.fontSizePt !== base?.fontSizePt) p.push(`font-size:${d.fontSizePt}pt`);
  if (d.color && d.color !== base?.color) p.push(`color:${d.color}`);
  if (d.bold !== undefined) p.push(`font-weight:${d.bold ? 700 : 400}`);
  if (d.italic !== undefined) p.push(`font-style:${d.italic ? "italic" : "normal"}`);
  if (d.underline) p.push("text-decoration:underline");
  if (d.allCaps) p.push("text-transform:uppercase");
  if (d.spaceBeforePt !== undefined) p.push(`margin-top:${d.spaceBeforePt}pt`);
  if (d.spaceAfterPt !== undefined) p.push(`margin-bottom:${d.spaceAfterPt}pt`);
  if (d.lineHeight !== undefined) p.push(`line-height:${d.lineHeight}`);
  if (d.align) p.push(`text-align:${d.align}`);
  return p.join(";");
}

/**
 * CSS del contingut d'un document dins `scope` (p.ex. ".word-page .ProseMirror").
 * Les regles són específiques del contenidor perquè no afectin la resta de l'app.
 */
export function buildContentCss(scope: string, styles?: DocStyles | null): string {
  const s = resolveStyles(styles);
  const n = s.normal;
  const S = (sel: string) => sel.split(",").map((x) => `${scope} ${x.trim()}`).join(",");
  const hBase = (k: StyleKey, extra = "") => {
    const d = s[k];
    const bold = d.bold === undefined ? ";font-weight:700" : "";
    return `${S(k)}{${declFor({ lineHeight: 1.15, spaceBeforePt: 0, spaceAfterPt: 0, ...d }, undefined)}${bold}${extra}}`;
  };
  return [
    `${scope}{font-family:${cssFontFamily(n.fontFamily ?? "Calibri")};font-size:${n.fontSizePt ?? 11}pt;color:${n.color ?? "#000"};line-height:${n.lineHeight ?? 1.15};overflow-wrap:break-word;word-wrap:break-word;counter-reset:clio-fn;tab-size:4}`,
    `${S("p")}{margin:${n.spaceBeforePt ?? 0}pt 0 ${n.spaceAfterPt ?? 8}pt;min-height:1em}`,
    hBase("h1"), hBase("h2"), hBase("h3"), hBase("h4"), hBase("h5"), hBase("h6"),
    `${S('p[data-style="Title"]')}{${declFor(s.title)};${s.title.bold === undefined ? "" : ""}letter-spacing:-.01em}`,
    `${S('p[data-style="Subtitle"]')}{${declFor(s.subtitle)}}`,
    `${S("blockquote")}{margin:${s.quote.spaceBeforePt ?? 10}pt ${s.quote.indentLeftPt ?? 43}pt ${s.quote.spaceAfterPt ?? 8}pt;padding:0;border:0}`,
    `${S("blockquote p")}{${declFor({ ...s.quote, spaceBeforePt: undefined, spaceAfterPt: undefined })};margin-top:0;margin-bottom:4pt}`,
    `${S('blockquote[data-variant="intense"]')}{border-top:1px solid ${s.intenseQuote.borderColor ?? "#2F5496"};border-bottom:1px solid ${s.intenseQuote.borderColor ?? "#2F5496"};padding:10pt 0;margin-top:${s.intenseQuote.spaceBeforePt ?? 18}pt;margin-bottom:${s.intenseQuote.spaceAfterPt ?? 18}pt}`,
    `${S('blockquote[data-variant="intense"] p')}{${declFor({ ...s.intenseQuote, spaceBeforePt: undefined, spaceAfterPt: undefined })}}`,
    `${S("pre")}{${declFor({ ...s.code, spaceBeforePt: 4, spaceAfterPt: 8 })};background:#F4F5F7;border:1px solid #E3E5E8;border-radius:3px;padding:6pt 8pt;white-space:pre-wrap;overflow-x:auto}`,
    `${S("pre code")}{font:inherit;background:none;padding:0;color:inherit}`,
    `${S("code")}{font-family:Consolas,'Courier New',monospace;font-size:.92em;background:#F1F3F5;padding:0 3px;border-radius:2px}`,
    `${S("ul,ol")}{margin:0 0 ${n.spaceAfterPt ?? 8}pt;padding-left:24pt}`,
    `${S("ul")}{list-style-type:disc}`, `${S("ol")}{list-style-type:decimal}`,
    `${S("ul ul")}{list-style-type:circle}`, `${S("ul ul ul")}{list-style-type:square}`,
    `${S("ol ol")}{list-style-type:lower-alpha}`, `${S("ol ol ol")}{list-style-type:lower-roman}`,
    `${S("li > p")}{margin:0 0 2pt}`,
    `${S("li > ul, li > ol")}{margin-bottom:0}`,
    `${S('ul[data-type="taskList"]')}{list-style:none;padding-left:4pt}`,
    `${S('ul[data-type="taskList"] li')}{display:flex;align-items:flex-start;gap:6pt}`,
    `${S('ul[data-type="taskList"] li > label')}{flex:0 0 auto;user-select:none;margin-top:.15em}`,
    `${S('ul[data-type="taskList"] li > div')}{flex:1 1 auto;min-width:0}`,
    `${S('ul[data-type="taskList"] li[data-checked="true"] > div')}{text-decoration:line-through;color:#7a7a7a}`,
    `${S("a")}{color:#0563C1;text-decoration:underline}`,
    `${S("mark")}{padding:0;color:inherit;border-radius:0}`,
    `${S("hr")}{border:0;border-top:1px solid #A6A6A6;margin:8pt 0}`,
    `${S("table")}{border-collapse:collapse;margin:0 0 ${n.spaceAfterPt ?? 8}pt;table-layout:fixed;max-width:100%}`,
    `${S("td,th")}{border:1px solid #8C8C8C;padding:2pt 5.4pt;vertical-align:top;text-align:left;position:relative;min-width:24px;box-sizing:border-box}`,
    `${S("th")}{font-weight:700}`,
    `${S("td p,th p")}{margin:0}`,
    `${S('table[data-borders="none"] td, table[data-borders="none"] th')}{border-color:transparent}`,
    `${S('table[data-borders="horizontal"] td, table[data-borders="horizontal"] th')}{border-left-color:transparent;border-right-color:transparent}`,
    `${S("img")}{max-width:100%;height:auto;vertical-align:bottom}`,
    `${S('img[data-align="float-left"], [data-align="float-left"]')}{float:left;margin:2pt 10pt 6pt 0}`,
    `${S('img[data-align="float-right"], [data-align="float-right"]')}{float:right;margin:2pt 0 6pt 10pt}`,
    `${S('span[data-type="tab"]')}{display:inline-block;width:36pt;white-space:pre}`,
    `${S('sup[data-type="footnote"]')}{counter-increment:clio-fn;font-size:.7em;vertical-align:super;line-height:0;color:#2b579a;cursor:help}`,
    `${S('sup[data-type="footnote"]::after')}{content:counter(clio-fn)}`,
    `${S('div[data-type="toc"]')}{margin:0 0 ${n.spaceAfterPt ?? 8}pt}`,
    `${S('div[data-type="toc"] p')}{margin:0 0 3pt}`,
    `${S('div[data-type="toc"] a')}{color:inherit;text-decoration:none}`,
    `${S("sub")}{vertical-align:sub;font-size:.75em}`,
    `${S("sup")}{vertical-align:super;font-size:.75em}`,
    `${S("s")}{text-decoration:line-through}`,
    `${S("u")}{text-decoration:underline}`,
  ].join("\n");
}
