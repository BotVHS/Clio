/**
 * HTML estàtic d'un EditorDoc: fulls de pàgina (previsualització en iframe aïllat,
 * sense scripts) i document per imprimir / desar com a PDF. Pur (client + servidor).
 */

import type { EditorDoc } from "./types";
import { normalizePage } from "./types";
import { buildContentCss, resolveStyles } from "./styles";
import { parseHtml, serializeNode, escapeHtml, decodeEntities, type HNode } from "./html";
import { mmToPx } from "./units";

const safeLang = (l?: string) => (l && /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$/.test(l) ? l : undefined);

/** Marca que DocumentFrame (FilePreview) reconeix per usar el CSS del document. */
export const PREVIEW_MARKER = "<!--clio-doc-->";

function splitPages(html: string): string[] {
  const root = parseHtml(html || "<p></p>");
  const pages: string[] = [];
  let cur = "";
  for (const n of root.children as HNode[]) {
    if (n.type === "el" && n.tag === "div" && n.attrs["data-type"] === "page-break") { pages.push(cur); cur = ""; continue; }
    cur += serializeNode(n);
  }
  pages.push(cur);
  return pages;
}

function fillFields(html: string, page: number, total: number): string {
  return html
    .replace(/<span data-type="page-number"[^>]*>[^<]*<\/span>/g, `<span data-type="page-number">${page}</span>`)
    .replace(/<span data-type="page-count"[^>]*>[^<]*<\/span>/g, `<span data-type="page-count">${total}</span>`);
}

function footnotesOf(html: string): string[] {
  const out: string[] = [];
  const re = /<sup[^>]*data-type="footnote"[^>]*>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    const t = /data-text="([^"]*)"/.exec(m[0]);
    out.push(t ? decodeEntities(t[1]) : "");
  }
  return out;
}

function sheetCss(doc: EditorDoc): string {
  const pg = normalizePage(doc.page);
  const W = pg.widthMm;
  const bp = Math.round(mmToPx(W) + 40);
  return [
    `html{background:#e9ebee}`,
    `body{margin:0;padding:24px 12px;-webkit-text-size-adjust:100%}`,
    `.clio-sheet{position:relative;box-sizing:border-box;background:${doc.pageColor ?? "#fff"};width:${W}mm;min-height:${pg.heightMm}mm;margin:0 auto 24px;padding:${pg.marginTopMm}mm ${pg.marginRightMm}mm ${pg.marginBottomMm}mm ${pg.marginLeftMm}mm;box-shadow:0 1px 3px rgba(0,0,0,.12),0 4px 18px rgba(0,0,0,.10);overflow:hidden}`,
    doc.pageBorder ? `.clio-sheet::before{content:"";position:absolute;inset:8mm;border:1.5pt solid ${doc.pageBorder};pointer-events:none}` : "",
    `.clio-hdr,.clio-ftr{position:absolute;left:${pg.marginLeftMm}mm;right:${pg.marginRightMm}mm;color:#444}`,
    `.clio-hdr{top:${pg.headerMm ?? 12.5}mm}`,
    `.clio-ftr{bottom:${pg.footerMm ?? 12.5}mm}`,
    `.clio-hdr p,.clio-ftr p{margin:0}`,
    `.clio-wm{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;pointer-events:none;overflow:hidden}`,
    `.clio-wm span{transform:rotate(-45deg);font:700 ${Math.round(W / 3.2)}px Calibri,Arial,sans-serif;color:rgba(0,0,0,.08);white-space:nowrap;letter-spacing:.02em}`,
    `.clio-notes{margin-top:18pt;padding-top:6pt;border-top:1px solid #bbb;font-size:9pt;line-height:1.3;color:#333}`,
    `.clio-notes ol{margin:0;padding-left:16pt}`,
    `.clio-body::after{content:"";display:block;clear:both}`,
    `@media (max-width:${bp}px){body{padding:0}.clio-sheet{width:auto;min-height:0;padding:20px 16px;margin:0 0 6px;box-shadow:none}.clio-hdr,.clio-ftr{position:static;margin:0 0 12px}.clio-ftr{margin:16px 0 0}.clio-wm span{font-size:22vw}}`,
  ].filter(Boolean).join("\n");
}

/**
 * HTML per a la previsualització (DocumentFrame): un full per cada salt de pàgina
 * explícit, amb capçalera, peu, filigrana i notes al peu.
 */
export function renderPreviewHtml(doc: EditorDoc): string {
  const pages = splitPages(doc.html);
  const total = pages.length;
  const css = sheetCss(doc) + "\n" + buildContentCss(".clio-body", doc.styles);
  let n = 0;
  const sheets = pages.map((html, i) => {
    const notes = footnotesOf(html);
    const notesHtml = notes.length
      ? `<div class="clio-notes"><ol start="${n + 1}">${notes.map((t) => `<li>${escapeHtml(t)}</li>`).join("")}</ol></div>`
      : "";
    n += notes.length;
    return `<section class="clio-sheet" aria-label="Pàgina ${i + 1}">` +
      (doc.watermark ? `<div class="clio-wm" aria-hidden="true"><span>${escapeHtml(doc.watermark)}</span></div>` : "") +
      (doc.headerHtml ? `<div class="clio-hdr clio-body">${fillFields(doc.headerHtml, i + 1, total)}</div>` : "") +
      `<div class="clio-body"${i > 0 ? ` style="counter-reset: clio-fn ${n - notes.length}"` : ""}>${fillFields(html, i + 1, total) || "<p></p>"}</div>` +
      notesHtml +
      (doc.footerHtml ? `<div class="clio-ftr clio-body">${fillFields(doc.footerHtml, i + 1, total)}</div>` : "") +
      `</section>`;
  }).join("");
  return `${PREVIEW_MARKER}<style data-clio-doc>${css}</style><div class="clio-doc"${safeLang(doc.lang) ? ` lang="${safeLang(doc.lang)}"` : ""}>${sheets}</div>`;
}

function hasFields(html?: string): boolean {
  return !!html && /data-type="page-(number|count)"/.test(html);
}

/** Text d'una capçalera/peu per a les caixes de marge de @page (amb comptadors). */
function marginBoxContent(html: string): { content: string; align: "left" | "center" | "right" } {
  const root = parseHtml(html);
  let align: "left" | "center" | "right" = "left";
  const lines: string[] = [];
  const walk = (nodes: HNode[], acc: string[]) => {
    for (const n of nodes) {
      if (n.type === "text") { acc.push(JSON.stringify(n.text)); continue; }
      const t = n.attrs["data-type"];
      if (t === "page-number") acc.push("counter(page)");
      else if (t === "page-count") acc.push("counter(pages)");
      else if (t === "tab") acc.push('"    "');
      else if (n.tag === "br") acc.push('"\\A"');
      else walk(n.children, acc);
    }
  };
  let first = true;
  for (const n of root.children) {
    if (n.type !== "el") continue;
    const m = /text-align:\s*(center|right)/.exec(n.attrs.style ?? "");
    if (first && m) align = m[1] as "center" | "right";
    first = false;
    const acc: string[] = [];
    walk(n.children, acc);
    if (acc.length) lines.push(acc.join(" "));
  }
  return { content: lines.join(' "\\A" ') || '""', align };
}

/**
 * Document HTML complet per imprimir (o desar com a PDF des del diàleg del navegador):
 * flux continu amb @page de la mida i marges reals, salts de pàgina, capçalera i peu
 * repetits a cada pàgina i filigrana.
 */
export function buildPrintHtml(doc: EditorDoc, title = "Document"): string {
  const pg = normalizePage(doc.page);
  const s = resolveStyles(doc.styles);
  const content = buildContentCss(".clio-body", doc.styles);
  const pageRules: string[] = [];
  const hdrText = hasFields(doc.headerHtml) ? marginBoxContent(doc.headerHtml!) : null;
  const ftrText = hasFields(doc.footerHtml) ? marginBoxContent(doc.footerHtml!) : null;
  const box = (pos: "top" | "bottom", t: { content: string; align: string }) =>
    `@${pos}-${t.align === "center" ? "center" : t.align === "right" ? "right" : "left"}{content:${t.content};white-space:pre;font-family:${JSON.stringify(s.normal.fontFamily ?? "Calibri")};font-size:${(s.normal.fontSizePt ?? 11) - 1}pt;color:#444;vertical-align:${pos === "top" ? "bottom" : "top"};padding-${pos === "top" ? "bottom" : "top"}:4mm}`;
  if (hdrText) pageRules.push(box("top", hdrText));
  if (ftrText) pageRules.push(box("bottom", ftrText));
  const useTableHdr = !!doc.headerHtml && !hdrText;
  const useTableFtr = !!doc.footerHtml && !ftrText;
  // Amb capçalera repetida (thead), el marge superior de @page és la distància de la capçalera
  const mt = useTableHdr ? pg.headerMm ?? 12.5 : pg.marginTopMm;
  const mb = useTableFtr ? pg.footerMm ?? 12.5 : pg.marginBottomMm;
  const css = [
    `@page{size:${pg.widthMm}mm ${pg.heightMm}mm;margin:${mt}mm ${pg.marginRightMm}mm ${mb}mm ${pg.marginLeftMm}mm;${pageRules.join("")}}`,
    `html,body{margin:0;padding:0;background:${doc.pageColor ?? "#fff"};-webkit-print-color-adjust:exact;print-color-adjust:exact}`,
    `div[data-type="page-break"]{break-after:page;page-break-after:always;height:0}`,
    `table.clio-frame{width:100%;border-collapse:collapse;border:0}`,
    `table.clio-frame > thead > tr > td, table.clio-frame > tfoot > tr > td, table.clio-frame > tbody > tr > td{padding:0;border:0}`,
    `.clio-hdr{height:${Math.max(4, pg.marginTopMm - (pg.headerMm ?? 12.5))}mm;overflow:hidden;color:#444}`,
    `.clio-ftr{height:${Math.max(4, pg.marginBottomMm - (pg.footerMm ?? 12.5))}mm;display:flex;flex-direction:column;justify-content:flex-end;overflow:hidden;color:#444}`,
    `.clio-hdr p,.clio-ftr p{margin:0}`,
    `.clio-wm{position:fixed;inset:0;display:flex;align-items:center;justify-content:center;pointer-events:none;z-index:-1}`,
    `.clio-wm span{transform:rotate(-45deg);font:700 ${Math.round(pg.widthMm / 2.2)}pt Calibri,Arial,sans-serif;color:rgba(0,0,0,.08);white-space:nowrap}`,
    `.clio-notes{margin-top:18pt;padding-top:6pt;border-top:1px solid #bbb;font-size:9pt}`,
    `.clio-body table{page-break-inside:auto}.clio-body tr{page-break-inside:avoid}.clio-body h1,.clio-body h2,.clio-body h3{page-break-after:avoid}`,
    content,
  ].join("\n");
  const notes = footnotesOf(doc.html);
  const body = `<div class="clio-body">${doc.html || "<p></p>"}</div>` +
    (notes.length ? `<div class="clio-notes clio-body"><ol>${notes.map((t) => `<li>${escapeHtml(t)}</li>`).join("")}</ol></div>` : "");
  const strip = (h: string) => h.replace(/<span data-type="page-(number|count)"[^>]*>[^<]*<\/span>/g, "");
  const framed = useTableHdr || useTableFtr
    ? `<table class="clio-frame">` +
      (useTableHdr ? `<thead><tr><td><div class="clio-hdr clio-body">${strip(doc.headerHtml!)}</div></td></tr></thead>` : "") +
      (useTableFtr ? `<tfoot><tr><td><div class="clio-ftr clio-body">${strip(doc.footerHtml!)}</div></td></tr></tfoot>` : "") +
      `<tbody><tr><td>${body}</td></tr></tbody></table>`
    : body;
  return `<!doctype html><html${safeLang(doc.lang) ? ` lang="${safeLang(doc.lang)}"` : ""}><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>${css}</style></head><body>` +
    (doc.watermark ? `<div class="clio-wm" aria-hidden="true"><span>${escapeHtml(doc.watermark)}</span></div>` : "") +
    framed + `</body></html>`;
}
