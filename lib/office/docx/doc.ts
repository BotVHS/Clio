/**
 * Normalització d'un EditorDoc rebut del client (cos del PUT): valida colors,
 * números, tipus de lletra i idioma perquè no puguin injectar XML ni valors absurds.
 * Accepta `null` als camps opcionals (es tracten com a absents).
 */

import type { DocStyles, EditorDoc, StyleKey, TextStyleDef } from "./types";
import { normalizePage } from "./types";
import { normalizeColor } from "./units";

const KEYS: StyleKey[] = ["normal", "title", "subtitle", "h1", "h2", "h3", "h4", "h5", "h6", "quote", "intenseQuote", "code"];

const str = (v: unknown, max: number): string | undefined =>
  typeof v === "string" && v.trim() ? stripXmlControls(v).slice(0, max) : undefined;
const font = (v: unknown) => { const s = str(v, 80)?.replace(/["'<>&;{}]/g, "").trim(); return s || undefined; };
const num = (v: unknown, min: number, max: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : undefined);
const color = (v: unknown) => (typeof v === "string" ? normalizeColor(v) ?? undefined : undefined);

function styleDef(v: unknown): TextStyleDef | undefined {
  if (!v || typeof v !== "object") return undefined;
  const o = v as Record<string, unknown>;
  const d: TextStyleDef = {
    fontFamily: font(o.fontFamily),
    fontSizePt: num(o.fontSizePt, 1, 400),
    color: color(o.color),
    bold: typeof o.bold === "boolean" ? o.bold : undefined,
    italic: typeof o.italic === "boolean" ? o.italic : undefined,
    underline: typeof o.underline === "boolean" ? o.underline : undefined,
    allCaps: typeof o.allCaps === "boolean" ? o.allCaps : undefined,
    spaceBeforePt: num(o.spaceBeforePt, 0, 400),
    spaceAfterPt: num(o.spaceAfterPt, 0, 400),
    lineHeight: num(o.lineHeight, 0.5, 6),
    align: o.align === "left" || o.align === "center" || o.align === "right" || o.align === "justify" ? o.align : undefined,
    indentLeftPt: num(o.indentLeftPt, 0, 400),
    borderColor: color(o.borderColor),
  };
  const out: TextStyleDef = {};
  for (const [k, val] of Object.entries(d)) if (val !== undefined) (out as Record<string, unknown>)[k] = val;
  return out;
}

/** Caràcters no permesos a XML 1.0 (\v i \f es converteixen en salt de línia). */
export function stripXmlControls(s: string): string {
  return s.replace(/[\u000b\u000c]/g, "\n").replace(/[\u0000-\u0008\u000e-\u001f\ufffe\uffff]/g, "");
}

export function normalizeEditorDoc(input: Partial<Record<keyof EditorDoc, unknown>> & { html?: unknown }): EditorDoc {
  let styles: DocStyles | undefined;
  if (input.styles && typeof input.styles === "object") {
    styles = {};
    for (const k of KEYS) {
      const d = styleDef((input.styles as Record<string, unknown>)[k]);
      if (d && Object.keys(d).length) styles[k] = d;
    }
  }
  const lang = typeof input.lang === "string" && /^[a-z]{2,3}(-[A-Za-z]{2,4})?$/.test(input.lang) ? input.lang.slice(0, 2) : undefined;
  return {
    html: typeof input.html === "string" ? stripXmlControls(input.html) : "",
    page: normalizePage(input.page && typeof input.page === "object" ? (input.page as EditorDoc["page"]) : undefined),
    headerHtml: str(input.headerHtml, 5_000_000),
    footerHtml: str(input.footerHtml, 5_000_000),
    styles,
    pageColor: color(input.pageColor),
    watermark: str(input.watermark, 100),
    pageBorder: color(input.pageBorder),
    lang,
    title: str(input.title, 500),
    author: str(input.author, 200),
  };
}
