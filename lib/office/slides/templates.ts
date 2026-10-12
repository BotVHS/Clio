/**
 * Dissenys de diapositiva (layouts) i temes integrats de l'editor de presentacions.
 * Isomòrfic (el fa servir blankPresentation al servidor i l'editor al client).
 */

import {
  DEFAULT_THEME, newId, round2, textBody,
  type DeckModel, type DeckTheme, type Fill, type Paragraph, type PlaceholderType, type RunStyle, type ShapeElement,
  type SlideElement, type SlideModel, type TextElement, type ThemeColors,
} from "./model";
import { darken, lighten } from "./ops";

// ─── Dissenys ────────────────────────────────────────────────────────────────

export type LayoutId =
  | "title" | "titleContent" | "section" | "twoContent" | "comparison" | "titleOnly" | "blank"
  | "contentCaption" | "pictureCaption" | "quote" | "bigNumber";

export const LAYOUTS: { id: LayoutId; label: string }[] = [
  { id: "title", label: "Diapositiva de títol" },
  { id: "titleContent", label: "Títol i contingut" },
  { id: "section", label: "Capçalera de secció" },
  { id: "twoContent", label: "Dos continguts" },
  { id: "comparison", label: "Comparació" },
  { id: "titleOnly", label: "Només títol" },
  { id: "blank", label: "En blanc" },
  { id: "contentCaption", label: "Contingut amb llegenda" },
  { id: "pictureCaption", label: "Imatge amb llegenda" },
  { id: "quote", label: "Cita" },
  { id: "bigNumber", label: "Xifra destacada" },
];

export const PROMPTS = {
  title: "Feu clic per afegir un títol",
  subtitle: "Feu clic per afegir un subtítol",
  text: "Feu clic per afegir text",
  picture: "Feu clic a la icona per afegir una imatge",
};

/** Mapatge de noms de disseny OOXML (p:sldLayout@type) als nostres */
export function layoutFromOoxml(name: string | undefined): LayoutId | undefined {
  switch (name) {
    case "title": return "title";
    case "obj": case "tx": return "titleContent";
    case "secHead": return "section";
    case "twoObj": case "twoTxTwoObj": return "twoContent";
    case "twoTxTwoObj2": return "comparison";
    case "titleOnly": return "titleOnly";
    case "blank": return "blank";
    case "objTx": return "contentCaption";
    case "picTx": return "pictureCaption";
    default: return undefined;
  }
}

interface ThemeLike { fonts: { heading: string; body: string }; colors: ThemeColors; style?: ThemeStyle }

function themeOf(deck: Pick<DeckModel, "theme">): ThemeLike {
  const t = deck.theme ?? DEFAULT_THEME;
  const builtin = THEMES.find((x) => x.id === t.id);
  return { fonts: t.fonts, colors: t.colors, style: builtin?.style };
}

function phBox(
  ph: PlaceholderType, x: number, y: number, w: number, h: number,
  prompt: string, style: RunStyle, opts: { align?: Paragraph["align"]; vAlign?: "top" | "middle" | "bottom"; bullets?: boolean; name?: string } = {},
): TextElement {
  const para: Paragraph = {
    runs: [],
    align: opts.align ?? "left",
    bullet: opts.bullets ? "bullet" : "none",
    ...(opts.bullets ? { bulletChar: "•", marginLeft: 20, indent: -20 } : {}),
    lineSpacing: opts.bullets ? 1.1 : 0.95,
    ...(opts.bullets ? { spaceBefore: 6 } : {}),
    defaults: style,
  };
  return {
    type: "text",
    id: newId(),
    name: opts.name ?? PH_NAMES[ph] ?? "Marcador",
    x: round2(x), y: round2(y), w: round2(w), h: round2(h),
    geometry: "rect",
    fill: { type: "none" },
    placeholder: ph,
    prompt,
    text: textBody([para], { vAlign: opts.vAlign ?? "top", autofit: "shrink" }),
  };
}

const PH_NAMES: Partial<Record<PlaceholderType, string>> = {
  title: "Títol", ctrTitle: "Títol", subTitle: "Subtítol", body: "Contingut", pic: "Imatge",
};

/** Elements d'un disseny per a una presentació (mides relatives a la diapositiva) */
export function layoutElements(id: LayoutId, deck: Pick<DeckModel, "widthPt" | "heightPt" | "theme">): SlideElement[] {
  const W = deck.widthPt, H = deck.heightPt;
  const k = H / 405;
  const th = themeOf(deck);
  const titleColor = th.style?.titleColor ?? th.colors.dk1;
  const textColor = th.style?.textColor ?? th.colors.dk1;
  const head: RunStyle = { font: th.fonts.heading, size: round2(36 * k), color: titleColor, ...(th.style?.titleBold ? { bold: true } : {}) };
  const body: RunStyle = { font: th.fonts.body, size: round2(20 * k), color: textColor };
  const mx = W * 0.0667, top = H * 0.06, titleH = H * 0.2;
  const contentY = top + titleH + H * 0.03, contentH = H - contentY - H * 0.08;
  const fullW = W - mx * 2;
  const title = (opts: Partial<{ x: number; y: number; w: number; h: number }> = {}) =>
    phBox("title", opts.x ?? mx, opts.y ?? top, opts.w ?? fullW, opts.h ?? titleH, PROMPTS.title, head, { vAlign: "middle" });
  switch (id) {
    case "title":
      return [
        phBox("ctrTitle", W * 0.1, H * 0.2, W * 0.8, H * 0.36, PROMPTS.title, { ...head, size: round2(48 * k) }, { align: "center", vAlign: "bottom" }),
        phBox("subTitle", W * 0.15, H * 0.6, W * 0.7, H * 0.2, PROMPTS.subtitle, { ...body, size: round2(22 * k), color: th.style?.subtleColor ?? textColor }, { align: "center" }),
      ];
    case "titleContent":
      return [title(), phBox("body", mx, contentY, fullW, contentH, PROMPTS.text, body, { bullets: true })];
    case "section":
      return [
        phBox("title", mx, H * 0.3, fullW, H * 0.3, PROMPTS.title, { ...head, size: round2(44 * k) }, { vAlign: "bottom" }),
        phBox("body", mx, H * 0.62, fullW, H * 0.16, PROMPTS.text, { ...body, color: th.style?.subtleColor ?? textColor }),
      ];
    case "twoContent": {
      const gw = (fullW - W * 0.03) / 2;
      return [
        title(),
        phBox("body", mx, contentY, gw, contentH, PROMPTS.text, body, { bullets: true, name: "Contingut 1" }),
        phBox("body", mx + gw + W * 0.03, contentY, gw, contentH, PROMPTS.text, body, { bullets: true, name: "Contingut 2" }),
      ];
    }
    case "comparison": {
      const gw = (fullW - W * 0.03) / 2, hh = H * 0.1;
      const sub: RunStyle = { ...body, bold: true, size: round2(22 * k) };
      return [
        title(),
        phBox("body", mx, contentY, gw, hh, PROMPTS.text, sub, { vAlign: "bottom", name: "Capçalera 1" }),
        phBox("body", mx, contentY + hh + 4, gw, contentH - hh - 4, PROMPTS.text, body, { bullets: true, name: "Contingut 1" }),
        phBox("body", mx + gw + W * 0.03, contentY, gw, hh, PROMPTS.text, sub, { vAlign: "bottom", name: "Capçalera 2" }),
        phBox("body", mx + gw + W * 0.03, contentY + hh + 4, gw, contentH - hh - 4, PROMPTS.text, body, { bullets: true, name: "Contingut 2" }),
      ];
    }
    case "titleOnly":
      return [title()];
    case "blank":
      return [];
    case "contentCaption": {
      const lw = W * 0.32;
      return [
        phBox("title", mx, H * 0.08, lw, H * 0.24, PROMPTS.title, { ...head, size: round2(28 * k) }, { vAlign: "bottom" }),
        phBox("body", mx + lw + W * 0.04, H * 0.08, W - mx * 2 - lw - W * 0.04, H * 0.82, PROMPTS.text, body, { bullets: true }),
        phBox("body", mx, H * 0.34, lw, H * 0.56, PROMPTS.text, { ...body, size: round2(14 * k) }, { name: "Llegenda" }),
      ];
    }
    case "pictureCaption": {
      const lw = W * 0.32;
      const pic: ShapeElement = {
        type: "shape", id: newId(), name: "Marcador d'imatge", placeholder: "pic", prompt: PROMPTS.picture,
        x: round2(mx + lw + W * 0.04), y: round2(H * 0.08), w: round2(W - mx * 2 - lw - W * 0.04), h: round2(H * 0.82),
        geometry: "rect", fill: { type: "solid", color: th.colors.lt2 }, line: { color: null, width: 0 },
      };
      return [
        phBox("title", mx, H * 0.08, lw, H * 0.24, PROMPTS.title, { ...head, size: round2(28 * k) }, { vAlign: "bottom" }),
        pic,
        phBox("body", mx, H * 0.34, lw, H * 0.56, PROMPTS.text, { ...body, size: round2(14 * k) }, { name: "Llegenda" }),
      ];
    }
    case "quote":
      return [
        phBox("body", W * 0.12, H * 0.18, W * 0.76, H * 0.46, "Feu clic per afegir una cita", { ...head, size: round2(30 * k), italic: true }, { align: "center", vAlign: "middle", name: "Cita" }),
        phBox("body", W * 0.12, H * 0.68, W * 0.76, H * 0.12, "Autor", { ...body, color: th.style?.subtleColor ?? textColor }, { align: "center", name: "Autor" }),
      ];
    case "bigNumber":
      return [
        phBox("body", W * 0.1, H * 0.12, W * 0.8, H * 0.46, "100%", { ...head, size: round2(110 * k), bold: true, color: th.colors.accent1 }, { align: "center", vAlign: "bottom", name: "Xifra" }),
        phBox("body", W * 0.15, H * 0.62, W * 0.7, H * 0.18, PROMPTS.text, { ...body, size: round2(22 * k) }, { align: "center", name: "Descripció" }),
      ];
  }
}

export function themeBackground(deck: Pick<DeckModel, "theme">): Fill | undefined {
  const t = deck.theme;
  const b = THEMES.find((x) => x.id === t?.id);
  return b?.background ? JSON.parse(JSON.stringify(b.background)) as Fill : undefined;
}

export function newSlide(deck: Pick<DeckModel, "widthPt" | "heightPt" | "theme">, layout: LayoutId = "titleContent"): SlideModel {
  const els = layoutElements(layout, deck);
  const decor = themeDecor(deck, layout, els);
  const bg = themeBackground(deck);
  return { id: newId("s"), layout, elements: [...decor, ...els], ...(bg ? { background: bg } : {}) };
}

/** Presentació nova (16:9) amb una diapositiva de títol */
export function blankDeck(themeId = "office"): DeckModel {
  const t = THEMES.find((x) => x.id === themeId) ?? THEMES[0];
  const deck: DeckModel = { widthPt: 720, heightPt: 405, slides: [], theme: toDeckTheme(t), lang: "ca-ES" };
  deck.slides.push(newSlide(deck, "title"));
  return deck;
}

// ─── Temes ───────────────────────────────────────────────────────────────────

export interface ThemeStyle {
  titleColor?: string;
  textColor?: string;
  subtleColor?: string;
  titleBold?: boolean;
}

export interface BuiltinTheme {
  id: string;
  name: string;
  fonts: { heading: string; body: string };
  colors: ThemeColors;
  background?: Fill;
  style?: ThemeStyle;
  /** Formes decoratives (es col·loquen al fons, bloquejades) */
  decor?: (W: number, H: number, layout: LayoutId | undefined, c: ThemeColors, title?: TitleBox) => (Omit<ShapeElement, "id"> | null)[];
}

const DECOR_PREFIX = "Decoració del tema";

/** Rectangle del títol de la diapositiva (les decoracions que en depenen s'hi col·loquen a sota) */
export interface TitleBox { x: number; y: number; w: number; h: number; center: boolean }

function rect(name: string, x: number, y: number, w: number, h: number, fill: Fill, geometry = "rect", extra: Partial<ShapeElement> = {}): Omit<ShapeElement, "id"> {
  return { type: "shape", name: `${DECOR_PREFIX} · ${name}`, x: round2(x), y: round2(y), w: round2(w), h: round2(h), geometry, fill, line: { color: null, width: 0 }, locked: true, ...extra };
}

const pal = (dk1: string, lt1: string, dk2: string, lt2: string, a: string[], hlink = "#0563C1", folHlink = "#954F72"): ThemeColors => ({
  dk1, lt1, dk2, lt2, accent1: a[0], accent2: a[1], accent3: a[2], accent4: a[3], accent5: a[4], accent6: a[5], hlink, folHlink,
});

export const THEMES: BuiltinTheme[] = [
  {
    id: "office", name: "Office",
    fonts: { heading: "Calibri Light", body: "Calibri" },
    colors: DEFAULT_THEME.colors,
    background: { type: "solid", color: "#FFFFFF" },
  },
  {
    id: "clio", name: "Institucional",
    fonts: { heading: "Montserrat", body: "Open Sans" },
    colors: pal("#0D1B2A", "#FFFFFF", "#0F4C81", "#E8F0F9", ["#0F4C81", "#E0B450", "#2E86AB", "#6B7A8D", "#4C8BD9", "#2A9D8F"]),
    background: { type: "solid", color: "#FFFFFF" },
    style: { titleColor: "#0F4C81", textColor: "#0D1B2A", subtleColor: "#6B7A8D", titleBold: true },
    decor: (W, H, layout, c, t) => layout === "title" || layout === "section"
      ? [rect("Banda", 0, 0, W * 0.035, H, { type: "solid", color: c.accent1 }), t ? rect("Línia", t.center ? t.x + t.w / 2 - W * 0.06 : t.x + 7, t.y + t.h + 6, W * 0.12, 3, { type: "solid", color: c.accent2 }) : null]
      : [rect("Banda superior", 0, 0, W, H * 0.018, { type: "solid", color: c.accent1 }), rect("Peu", W * 0.0667, H * 0.93, W * 0.08, 2, { type: "solid", color: c.accent2 })],
  },
  {
    id: "mari", name: "Marí",
    fonts: { heading: "Georgia", body: "Lato" },
    colors: pal("#F4F7FB", "#0F2741", "#9FB3C8", "#16324F", ["#2EC4B6", "#FF9F1C", "#E71D36", "#CBF3F0", "#5FA8D3", "#FFBF69"], "#7FDBDA", "#B8C5D6"),
    background: { type: "gradient", kind: "linear", angle: 45, stops: [{ pos: 0, color: "#0F2741" }, { pos: 1, color: "#1B4965" }] },
    style: { titleColor: "#FFFFFF", textColor: "#E6EEF5", subtleColor: "#9FB3C8" },
    decor: (W, H, layout, c, t) => layout === "title"
      ? [rect("Onada", -W * 0.1, H * 0.82, W * 1.2, H * 0.4, { type: "solid", color: c.accent1, alpha: 0.18 }, "ellipse")]
      : [t ? rect("Accent", t.center ? t.x + t.w / 2 - W * 0.03 : t.x + 7, t.y + t.h + 2, W * 0.06, 3, { type: "solid", color: c.accent1 }) : null],
  },
  {
    id: "terracota", name: "Terracota",
    fonts: { heading: "Georgia", body: "Lato" },
    colors: pal("#3A2A20", "#FBF5EE", "#7A4E3A", "#F1E4D6", ["#B7472A", "#D9A441", "#6E8B74", "#8C5A3C", "#C97B63", "#4F6D7A"]),
    background: { type: "solid", color: "#FBF5EE" },
    style: { titleColor: "#B7472A", textColor: "#3A2A20", subtleColor: "#7A4E3A" },
    decor: (W, H, layout, c) => layout === "title" || layout === "section"
      ? [rect("Cercle", W * 0.72, -H * 0.25, H * 0.9, H * 0.9, { type: "solid", color: c.accent1, alpha: 0.12 }, "ellipse"), rect("Cercle petit", W * 0.86, H * 0.62, H * 0.3, H * 0.3, { type: "solid", color: c.accent2, alpha: 0.25 }, "ellipse")]
      : [rect("Franja", 0, H * 0.965, W, H * 0.035, { type: "solid", color: c.accent1 })],
  },
  {
    id: "bosc", name: "Bosc",
    fonts: { heading: "Trebuchet MS", body: "Verdana" },
    colors: pal("#F2F5EE", "#1F3A2E", "#C9D8C5", "#2D5240", ["#A7C957", "#F2E8CF", "#6A994E", "#BC4749", "#DDA15E", "#90BE6D"]),
    background: { type: "gradient", kind: "linear", angle: 90, stops: [{ pos: 0, color: "#1F3A2E" }, { pos: 1, color: "#2D5240" }] },
    style: { titleColor: "#F2E8CF", textColor: "#F2F5EE", subtleColor: "#C9D8C5" },
    decor: (W, H, _l, c) => [rect("Fulla", W * 0.82, H * 0.7, W * 0.25, H * 0.45, { type: "solid", color: c.accent1, alpha: 0.16 }, "teardrop", { rotation: 200 })],
  },
  {
    id: "nit", name: "Nit",
    fonts: { heading: "Montserrat", body: "Roboto" },
    colors: pal("#F9FAFB", "#111827", "#9CA3AF", "#1F2937", ["#8B5CF6", "#22D3EE", "#F472B6", "#FBBF24", "#34D399", "#60A5FA"], "#A78BFA", "#C4B5FD"),
    background: { type: "gradient", kind: "linear", angle: 45, stops: [{ pos: 0, color: "#0B1020" }, { pos: 0.6, color: "#151B33" }, { pos: 1, color: "#2A1E4D" }] },
    style: { titleColor: "#FFFFFF", textColor: "#E5E7EB", subtleColor: "#9CA3AF", titleBold: true },
    decor: (W, H, layout, c, t) => layout === "title"
      ? [rect("Halo", W * 0.55, -H * 0.4, W * 0.7, W * 0.7, { type: "gradient", kind: "radial", angle: 0, stops: [{ pos: 0, color: c.accent1, alpha: 0.45 }, { pos: 1, color: c.accent1, alpha: 0 }] }, "ellipse")]
      : [t ? rect("Accent", t.center ? t.x + t.w / 2 - W * 0.025 : t.x + 7, t.y + t.h + 2, W * 0.05, 3, { type: "gradient", kind: "linear", angle: 0, stops: [{ pos: 0, color: c.accent1 }, { pos: 1, color: c.accent2 }] }) : null],
  },
  {
    id: "aurora", name: "Aurora",
    fonts: { heading: "Segoe UI", body: "Segoe UI" },
    colors: pal("#1E293B", "#FFFFFF", "#475569", "#F1F5F9", ["#6366F1", "#EC4899", "#14B8A6", "#F59E0B", "#3B82F6", "#84CC16"]),
    background: { type: "gradient", kind: "linear", angle: 30, stops: [{ pos: 0, color: "#FDFBFF" }, { pos: 1, color: "#EEF2FF" }] },
    style: { titleColor: "#312E81", textColor: "#1E293B", subtleColor: "#64748B", titleBold: true },
    decor: (W, H, layout, c) => layout === "title" || layout === "section"
      ? [rect("Degradat", 0, H * 0.86, W, H * 0.14, { type: "gradient", kind: "linear", angle: 0, stops: [{ pos: 0, color: c.accent1 }, { pos: 0.5, color: c.accent2 }, { pos: 1, color: c.accent3 }] })]
      : [rect("Línia", 0, 0, W, 4, { type: "gradient", kind: "linear", angle: 0, stops: [{ pos: 0, color: c.accent1 }, { pos: 0.5, color: c.accent2 }, { pos: 1, color: c.accent3 }] })],
  },
  {
    id: "corporatiu", name: "Corporatiu",
    fonts: { heading: "Arial", body: "Arial" },
    colors: pal("#222222", "#FFFFFF", "#1F4E79", "#DEEBF7", ["#1F4E79", "#2E75B6", "#9DC3E6", "#F4B183", "#A9D18E", "#FFD966"]),
    background: { type: "solid", color: "#FFFFFF" },
    style: { titleColor: "#FFFFFF", textColor: "#222222", subtleColor: "#595959", titleBold: true },
    decor: (W, H, layout, c, t) => layout === "title"
      ? [rect("Fons", 0, 0, W, H, { type: "solid", color: c.accent1 }), rect("Línia", W * 0.1, H * 0.58, W * 0.8, 1.5, { type: "solid", color: "#FFFFFF" })]
      : layout === "blank" || !t || t.y > H * 0.4 ? [] : [rect("Capçalera", 0, 0, W, t.y + t.h + 4, { type: "solid", color: c.accent1 })],
  },
  {
    id: "pastel", name: "Pastel",
    fonts: { heading: "Century Gothic", body: "Century Gothic" },
    colors: pal("#4A4453", "#FFF8F6", "#7D6E83", "#F7E8E8", ["#E8A0BF", "#BA90C6", "#C0DBEA", "#FDCEDF", "#A0C49D", "#F8C4B4"]),
    background: { type: "solid", color: "#FFF8F6" },
    style: { titleColor: "#7D5A9B", textColor: "#4A4453", subtleColor: "#7D6E83" },
    decor: (W, H, _l, c) => [
      rect("Bombolla 1", -H * 0.18, -H * 0.18, H * 0.5, H * 0.5, { type: "solid", color: c.accent1, alpha: 0.35 }, "ellipse"),
      rect("Bombolla 2", W - H * 0.28, H - H * 0.32, H * 0.45, H * 0.45, { type: "solid", color: c.accent3, alpha: 0.5 }, "ellipse"),
    ],
  },
  {
    id: "contrast", name: "Contrast",
    fonts: { heading: "Impact", body: "Arial" },
    colors: pal("#FFFFFF", "#000000", "#FFD400", "#1A1A1A", ["#FFD400", "#FF3B30", "#FFFFFF", "#8E8E93", "#30D158", "#0A84FF"], "#FFD400", "#FFE766"),
    background: { type: "solid", color: "#000000" },
    style: { titleColor: "#FFD400", textColor: "#FFFFFF", subtleColor: "#BDBDBD" },
    decor: (W, H, layout, c) => layout === "title"
      ? [rect("Bloc", 0, H * 0.62, W * 0.42, H * 0.06, { type: "solid", color: c.accent1 })]
      : [rect("Marca", W - W * 0.06, H * 0.06, W * 0.02, H * 0.2, { type: "solid", color: c.accent1 })],
  },
  {
    id: "paper", name: "Paper",
    fonts: { heading: "Garamond", body: "Georgia" },
    colors: pal("#2B2B2B", "#FAF7F0", "#5C5346", "#EFE9DC", ["#8C6A4F", "#4F7C8C", "#A64B2A", "#7A8C4F", "#C9A227", "#6B5B95"]),
    background: { type: "solid", color: "#FAF7F0" },
    style: { titleColor: "#2B2B2B", textColor: "#3A3530", subtleColor: "#7A7166" },
    decor: (W, H) => [rect("Marc", W * 0.025, H * 0.04, W * 0.95, H * 0.92, { type: "none" }, "rect", { line: { color: "#C9BFA9", width: 0.75 } })],
  },
];

export function toDeckTheme(t: BuiltinTheme): DeckTheme {
  return { id: t.id, name: t.name, fonts: { ...t.fonts }, colors: { ...t.colors } };
}

export function themeDecor(deck: Pick<DeckModel, "widthPt" | "heightPt" | "theme">, layout: LayoutId | string | undefined, elements: SlideElement[] = []): SlideElement[] {
  const t = THEMES.find((x) => x.id === deck.theme?.id);
  if (!t?.decor) return [];
  const colors = deck.theme?.colors ?? t.colors;
  const title = elements.find((e) => !isDecor(e) && (e.placeholder === "title" || e.placeholder === "ctrTitle"));
  const tb: TitleBox | undefined = title ? {
    x: title.x, y: title.y, w: title.w, h: title.h,
    center: (title.type === "text" || title.type === "shape") && title.text?.paragraphs[0]?.align === "center",
  } : undefined;
  const lay = (layout === "title" || title?.placeholder === "ctrTitle") ? "title" : layout;
  return t.decor(deck.widthPt, deck.heightPt, lay as LayoutId, colors, tb)
    .filter((d): d is Omit<ShapeElement, "id"> => !!d)
    .map((d) => ({ ...d, id: newId() }) as ShapeElement);
}

export function isDecor(el: SlideElement): boolean {
  return !!el.name?.startsWith(DECOR_PREFIX);
}

/** Variants de color (només canvien els accents) */
export const COLOR_VARIANTS: { id: string; name: string; accents: string[] }[] = [
  { id: "office", name: "Office", accents: ["#4472C4", "#ED7D31", "#A5A5A5", "#FFC000", "#5B9BD5", "#70AD47"] },
  { id: "blau", name: "Blau", accents: ["#0F6FC6", "#009DD9", "#0BD0D9", "#10CF9B", "#7CCA62", "#A5C249"] },
  { id: "verd", name: "Verd", accents: ["#549E39", "#8AB833", "#C0CF3A", "#029676", "#4AB5C4", "#0989B1"] },
  { id: "calid", name: "Càlid", accents: ["#B7472A", "#E48312", "#BD582C", "#865640", "#9B8357", "#C2BC80"] },
  { id: "vermell", name: "Vermell", accents: ["#A5300F", "#D55816", "#E19825", "#B19C7D", "#7F5F52", "#B27D49"] },
  { id: "violeta", name: "Violeta", accents: ["#7030A0", "#AD84C6", "#8784C7", "#5D739A", "#6997AF", "#84ACB6"] },
  { id: "groc", name: "Groc", accents: ["#FFCA08", "#F8931D", "#CE8D3E", "#EC7016", "#E64823", "#9C6A6A"] },
  { id: "gris", name: "Escala de grisos", accents: ["#DDDDDD", "#B2B2B2", "#969696", "#808080", "#5F5F5F", "#4D4D4D"] },
  { id: "mar", name: "Mar", accents: ["#2EC4B6", "#3D5A80", "#98C1D9", "#EE6C4D", "#293241", "#E0FBFC"] },
  { id: "neo", name: "Neó", accents: ["#8B5CF6", "#22D3EE", "#F472B6", "#FBBF24", "#34D399", "#60A5FA"] },
];

// ─── Aplicar tema ────────────────────────────────────────────────────────────

const COLOR_KEYS: (keyof ThemeColors)[] = ["dk1", "lt1", "dk2", "lt2", "accent1", "accent2", "accent3", "accent4", "accent5", "accent6", "hlink", "folHlink"];

function mapColorsFn(from: ThemeColors | undefined, to: ThemeColors, extra: [string, string][] = []): (c: string | undefined) => string | undefined {
  const m = new Map<string, string>();
  if (from) for (const k of COLOR_KEYS) if (from[k] && to[k] && !m.has(from[k].toUpperCase())) m.set(from[k].toUpperCase(), to[k]);
  // Tons clars/foscos dels accents (estils de taula, estils ràpids…)
  if (from) for (const k of COLOR_KEYS) {
    if (!k.startsWith("accent") || !from[k] || !to[k]) continue;
    for (const t of [0.2, 0.35, 0.4, 0.5, 0.6, 0.8, 0.85]) { const a = lighten(from[k], t); if (!m.has(a)) m.set(a, lighten(to[k], t)); }
    for (const t of [0.15, 0.25, 0.45, 0.5]) { const a = darken(from[k], t); if (!m.has(a)) m.set(a, darken(to[k], t)); }
  }
  for (const [a, b] of extra) m.set(a.toUpperCase(), b);
  return (c) => (c ? m.get(c.toUpperCase()) ?? c : c);
}

function mapFill(f: Fill | undefined, mc: (c: string | undefined) => string | undefined): Fill | undefined {
  if (!f) return f;
  if (f.type === "solid") return { ...f, color: mc(f.color) ?? f.color };
  if (f.type === "gradient") return { ...f, stops: f.stops.map((s) => ({ ...s, color: mc(s.color) ?? s.color })) };
  return f;
}

function mapElementColors(el: SlideElement, mc: (c: string | undefined) => string | undefined, fonts?: { from?: { heading: string; body: string }; to: { heading: string; body: string } }, style?: ThemeStyle): SlideElement {
  const mapRun = <T extends RunStyle>(r: T, isTitle: boolean): T => {
    const out: T = { ...r };
    if (r.color) out.color = mc(r.color);
    if (fonts && (!r.font || r.font === fonts.from?.heading || r.font === fonts.from?.body)) out.font = isTitle ? fonts.to.heading : fonts.to.body;
    if (style && isTitle && style.titleColor) out.color = style.titleColor;
    return out;
  };
  const mapText = <T extends { paragraphs: Paragraph[] } | undefined>(t: T, isTitle: boolean): T => t && ({
    ...t,
    paragraphs: t.paragraphs.map((p) => ({
      ...p,
      bulletColor: mc(p.bulletColor),
      runs: p.runs.map((r) => mapRun(r, isTitle)),
      defaults: p.defaults ? mapRun(p.defaults, isTitle) : p.defaults,
    })),
  });
  const isTitle = el.placeholder === "title" || el.placeholder === "ctrTitle";
  if (el.type === "text" || el.type === "shape") {
    return {
      ...el,
      fill: mapFill(el.fill, mc),
      line: el.line ? { ...el.line, color: el.line.color ? mc(el.line.color) ?? el.line.color : null } : el.line,
      text: mapText(el.text, isTitle),
    };
  }
  if (el.type === "table") {
    return { ...el, rows: el.rows.map((r) => ({ ...r, cells: r.cells.map((c) => ({ ...c, fill: mapFill(c.fill, mc), text: mapText(c.text, false)! })) })) };
  }
  return el;
}

function luminance(hex: string): number {
  const n = parseInt(hex.replace("#", ""), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

export function contrastRatio(a: string, b: string): number {
  const la = luminance(a), lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Color dominant d'un fons (per comprovar el contrast del text) */
function fillColor(f: Fill | undefined): string | undefined {
  if (!f) return undefined;
  if (f.type === "solid") return f.color;
  if (f.type === "gradient" && f.stops.length) return f.stops[Math.floor(f.stops.length / 2)].color;
  return undefined;
}

/** Text sense prou contrast amb el fons nou (formes sense emplenament) → color de text del tema */
function fixContrast(el: SlideElement, bg: string | undefined, text: string): SlideElement {
  if (!bg || (el.type !== "text" && el.type !== "shape") || !el.text) return el;
  const own = fillColor(el.fill);
  const base = own ?? bg;
  const fix = <T extends RunStyle>(r: T): T => (r.color && !r.outline && contrastRatio(r.color, base) < 2 && !own ? { ...r, color: text } : r);
  return {
    ...el,
    text: { ...el.text, paragraphs: el.text.paragraphs.map((p) => ({ ...p, runs: p.runs.map(fix), defaults: p.defaults ? fix(p.defaults) : p.defaults })) },
  };
}

/** Aplica un tema integrat a tota la presentació (o només a unes diapositives) */
export function applyTheme(deck: DeckModel, theme: BuiltinTheme, onlySlides?: Set<string>): DeckModel {
  const old = deck.theme ?? DEFAULT_THEME;
  const oldBuiltin = THEMES.find((x) => x.id === old.id);
  const extra: [string, string][] = [];
  // Colors de text "semàntics" del tema anterior
  const ts = theme.style ?? {};
  const os = oldBuiltin?.style ?? {};
  if (os.textColor) extra.push([os.textColor, ts.textColor ?? theme.colors.dk1]);
  if (os.subtleColor) extra.push([os.subtleColor, ts.subtleColor ?? theme.colors.dk2]);
  if (os.titleColor) extra.push([os.titleColor, ts.titleColor ?? theme.colors.dk1]);
  extra.push([old.colors.dk1, ts.textColor ?? theme.colors.dk1]);
  const mc = mapColorsFn(old.colors, theme.colors, extra);
  const next: DeckModel = { ...deck, theme: toDeckTheme(theme) };
  next.slides = deck.slides.map((s) => {
    if (onlySlides && !onlySlides.has(s.id)) return s;
    const bg = fillColor(theme.background) ?? fillColor(s.background);
    const textColor = ts.textColor ?? theme.colors.dk1;
    const elements = s.elements.filter((e) => !isDecor(e)).map((e) => fixContrast(mapElementColors(e, mc, { from: old.fonts, to: theme.fonts }, ts), bg, textColor));
    const decor = themeDecor(next, s.layout, elements);
    return { ...s, background: theme.background ? JSON.parse(JSON.stringify(theme.background)) as Fill : s.background, elements: [...decor, ...elements] };
  });
  return next;
}

/** Aplica una variant de colors (canvia els accents a tota la presentació) */
export function applyColorVariant(deck: DeckModel, accents: string[]): DeckModel {
  const old = deck.theme ?? DEFAULT_THEME;
  const colors: ThemeColors = { ...old.colors, accent1: accents[0], accent2: accents[1], accent3: accents[2], accent4: accents[3], accent5: accents[4], accent6: accents[5] };
  const mc = mapColorsFn(
    { ...old.colors, dk1: "", lt1: "", dk2: "", lt2: "", hlink: "", folHlink: "" },
    colors,
  );
  return {
    ...deck,
    theme: { ...old, colors },
    slides: deck.slides.map((s) => ({
      ...s,
      background: mapFill(s.background, mc),
      elements: s.elements.map((e) => mapElementColors(e, mc)),
    })),
  };
}
