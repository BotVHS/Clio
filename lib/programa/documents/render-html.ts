/**
 * Programa electoral — renderitzador HTML de la IR de documents.
 *
 * Seguretat: el markdown de l'usuari es renderitza amb markdown-it (html:false,
 * de manera que qualsevol HTML cru queda escapat) i tota la resta de text
 * passa per `esc()`. Mai s'injecta HTML de l'usuari.
 */

import { cometes } from "../constants";
import MarkdownIt from "markdown-it";
type Token = ReturnType<MarkdownIt["parse"]>[number];
import { type Cell, type CellV, type CoverBloc, type DocBloc, type DocModel, type Tone } from "./ir";

const md = new MarkdownIt({ html: false, linkify: true, typographer: false, breaks: false });

// Enllaços externs: nova pestanya i sense referer
const defaultLinkOpen = md.renderer.rules.link_open ?? ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options));
md.renderer.rules.link_open = (tokens, idx, options, env, self) => {
  const href = tokens[idx].attrGet("href") ?? "";
  if (/^https?:\/\//i.test(href)) {
    tokens[idx].attrSet("target", "_blank");
    tokens[idx].attrSet("rel", "noopener noreferrer");
  }
  return defaultLinkOpen(tokens, idx, options, env, self);
};

export function esc(s: string | null | undefined): string {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function mdBloc(src: string, shift = 0): string {
  const tokens = md.parse(src, {});
  if (shift) {
    for (const t of tokens as Token[]) {
      if ((t.type === "heading_open" || t.type === "heading_close") && /^h[1-6]$/.test(t.tag)) {
        t.tag = `h${Math.min(6, Number(t.tag.slice(1)) + shift)}`;
      }
    }
  }
  return md.renderer.render(tokens, md.options, {});
}

function mdInline(src: string): string {
  return md.renderInline(src ?? "");
}

function pill(c: Cell): string {
  return `<span class="pill pill-${c.tone ?? "neutral"}">${esc(c.text)}</span>`;
}

function cell(c: CellV): string {
  if (typeof c === "string") return mdInline(c);
  if (c.tone) return pill(c);
  const inner = mdInline(c.text);
  if (c.bold) return `<strong>${inner}</strong>`;
  if (c.muted) return `<span class="muted">${inner}</span>`;
  return inner;
}

function cover(b: CoverBloc, fragment: boolean): string {
  const meta = b.meta.length
    ? `<dl class="cover-meta">${b.meta.map((m) => `<div><dt>${esc(m.k)}</dt><dd>${mdInline(m.v)}</dd></div>`).join("")}</dl>`
    : "";
  return `<section class="doc-cover${fragment ? " doc-cover-inline" : ""}">
  <div class="cover-top"><span class="cover-partit">${esc(b.partit)}</span>${b.kicker ? `<span class="cover-kicker">${esc(b.kicker)}</span>` : ""}</div>
  <div class="cover-body">
    <h1 class="cover-title">${esc(b.titol)}</h1>
    ${b.subtitol ? `<p class="cover-subtitle">${esc(b.subtitol)}</p>` : ""}
    ${b.lema ? `<p class="cover-lema">${cometes(esc(b.lema))}</p>` : ""}
    ${b.banner ? `<div class="cover-banner tone-${b.banner.tone}">${esc(b.banner.text)}</div>` : ""}
  </div>
  ${meta}
  <div class="cover-foot">Generat per Clio · ${esc(b.generat)}</div>
</section>`;
}

const TONE_ICON: Record<Tone, string> = { neutral: "•", info: "ℹ", success: "✓", warn: "!", danger: "!", brand: "★" };

function bloc(b: DocBloc, fragment: boolean): string {
  switch (b.t) {
    case "cover":
      return cover(b, fragment);
    case "heading": {
      const tag = `h${b.level}`;
      const cls = [b.breakBefore ? "doc-page-break" : "", b.level === 2 ? "doc-h2" : ""].filter(Boolean).join(" ");
      const style = b.color && /^#[0-9a-fA-F]{6}$/.test(b.color) ? ` style="--eix:${b.color}"` : "";
      const kicker = b.kicker ? `<span class="h-kicker">${esc(b.kicker)}</span>` : "";
      const badge = b.badge ? ` ${pill(b.badge)}` : "";
      return `<${tag}${b.anchor ? ` id="${esc(b.anchor)}"` : ""}${cls ? ` class="${cls}"` : ""}${style}>${kicker}<span class="h-text">${esc(b.text)}</span>${badge}</${tag}>`;
    }
    case "paragraph": {
      if (!b.md.trim()) return "";
      return `<div class="md${b.style ? ` md-${b.style}` : ""}">${mdBloc(b.md, b.shift ?? 0)}</div>`;
    }
    case "list": {
      if (!b.items.length) return "";
      const tag = b.ordered ? "ol" : "ul";
      return `<${tag} class="doc-list">${b.items.map((i) => `<li>${mdInline(i)}</li>`).join("")}</${tag}>`;
    }
    case "table": {
      if (!b.rows.length) return "";
      const cols = b.widths ? `<colgroup>${b.widths.map((w) => `<col style="width:${w}%">`).join("")}</colgroup>` : "";
      return `<div class="table-wrap"><table>${cols}<thead><tr>${b.headers.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${b.rows
        .map((r) => `<tr>${r.map((c) => `<td>${cell(c)}</td>`).join("")}</tr>`)
        .join("")}</tbody></table></div>`;
    }
    case "callout":
      return `<aside class="callout tone-${b.tone}"><span class="callout-icon">${TONE_ICON[b.tone]}</span><div>${b.title ? `<p class="callout-title">${esc(b.title)}</p>` : ""}${mdBloc(b.md)}</div></aside>`;
    case "kv":
      if (!b.items.length) return "";
      return `<dl class="kv">${b.items.map((i) => `<div><dt>${esc(i.k)}</dt><dd>${cell(i.v) || "—"}</dd></div>`).join("")}</dl>`;
    case "stats":
      if (!b.items.length) return "";
      return `<div class="stats">${b.items
        .map((i) => `<div class="stat"><span class="stat-value">${esc(i.value)}</span><span class="stat-label">${esc(i.label)}</span>${i.hint ? `<span class="stat-hint">${esc(i.hint)}</span>` : ""}</div>`)
        .join("")}</div>`;
    case "card":
      return `<section class="doc-card"><header>${b.kicker ? `<span class="card-kicker">${esc(b.kicker)}</span>` : ""}<h4>${esc(b.title)}</h4>${b.badge ? pill(b.badge) : ""}</header>${b.blocs
        .map((x) => bloc(x, fragment))
        .join("\n")}</section>`;
    case "pageBreak":
      return `<div class="doc-page-break"></div>`;
    case "toc": {
      if (!b.entries.length) return "";
      return `<nav class="doc-toc"><h2>${esc(b.titol)}</h2><ol>${b.entries
        .map((e) => `<li class="toc-l${e.level}">${e.anchor ? `<a href="#${esc(e.anchor)}">${esc(e.text)}</a>` : esc(e.text)}</li>`)
        .join("")}</ol></nav>`;
    }
  }
}

const CSS = `
.doc-programa{--brand:#0f4c81;--brand-soft:#e8f0f8;--ink:#0f172a;--ink-2:#334155;--muted:#64748b;--line:#e2e8f0;--line-2:#cbd5e1;--bg-soft:#f8fafc;
  font-family:"Geist","Geist Sans",ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;
  color:var(--ink);font-size:13px;line-height:1.65;max-width:820px;margin:0 auto;}
.doc-programa *{box-sizing:border-box}
.doc-programa h1,.doc-programa h2,.doc-programa h3,.doc-programa h4{color:var(--ink);line-height:1.25;margin:1.6em 0 .6em;font-weight:650;letter-spacing:-.01em}
.doc-programa h1{font-size:26px;color:var(--brand)}
.doc-programa h2{font-size:20px;padding-bottom:.35em;border-bottom:2px solid var(--brand)}
.doc-programa h2[style]{border-bottom-color:var(--eix)}
.doc-programa h3{font-size:16px;color:var(--brand)}
.doc-programa h4{font-size:14px}
.doc-programa .h-kicker{display:block;font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:.08em;color:var(--muted);margin-bottom:.25em}
.doc-programa h2[style] .h-kicker{color:var(--eix)}
.doc-programa p{margin:.5em 0 .8em}
.doc-programa a{color:var(--brand);text-decoration:underline;text-underline-offset:2px}
.doc-programa .muted{color:var(--muted)}
.doc-programa .md-lead{font-size:15px;color:var(--ink-2)}
.doc-programa .md-lead p:first-child{font-style:italic}
.doc-programa .md-quote{border-left:3px solid var(--brand);padding:.2em 0 .2em 1em;color:var(--ink-2);font-style:italic}
.doc-programa .md-small,.doc-programa .md-muted{font-size:12px;color:var(--muted)}
.doc-programa .md blockquote{border-left:3px solid var(--line-2);margin:.8em 0;padding:.1em 0 .1em 1em;color:var(--ink-2)}
.doc-programa .md table{border-collapse:collapse;width:100%;margin:.8em 0}
.doc-programa .md th,.doc-programa .md td{border:1px solid var(--line);padding:6px 8px;text-align:left;vertical-align:top}
.doc-programa ul,.doc-programa ol{padding-left:1.4em;margin:.4em 0 .9em}
.doc-programa ul{list-style:disc}.doc-programa ol{list-style:decimal}.doc-programa li::marker{color:#0f4c81}
.doc-programa li{margin:.15em 0}
.doc-programa code{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:.92em;background:var(--bg-soft);padding:.05em .3em;border-radius:4px}
.doc-programa .table-wrap{overflow-x:auto;margin:.6em 0 1.1em}
.doc-programa table{border-collapse:collapse;width:100%;font-size:12px}
.doc-programa thead th{background:var(--brand-soft);color:var(--brand);font-weight:600;text-align:left;padding:7px 9px;border-bottom:1px solid var(--line-2);font-size:11px;text-transform:uppercase;letter-spacing:.04em}
.doc-programa tbody td{padding:7px 9px;border-bottom:1px solid var(--line);vertical-align:top}
.doc-programa tbody tr:nth-child(even) td{background:#fbfcfe}
.doc-programa td p{margin:0}
.doc-programa .pill{display:inline-block;font-size:10.5px;font-weight:600;line-height:1;padding:4px 8px;border-radius:999px;white-space:nowrap;border:1px solid transparent;vertical-align:middle}
.doc-programa .pill-neutral{background:#f1f5f9;color:#475569;border-color:#e2e8f0}
.doc-programa .pill-info{background:#e0f2fe;color:#075985;border-color:#bae6fd}
.doc-programa .pill-success{background:#dcfce7;color:#166534;border-color:#bbf7d0}
.doc-programa .pill-warn{background:#fef3c7;color:#92400e;border-color:#fde68a}
.doc-programa .pill-danger{background:#fee2e2;color:#991b1b;border-color:#fecaca}
.doc-programa .pill-brand{background:var(--brand-soft);color:var(--brand);border-color:#c7d9ec}
.doc-programa .callout{display:flex;gap:10px;border:1px solid var(--line);border-left-width:4px;border-radius:8px;padding:10px 14px;margin:.9em 0;background:var(--bg-soft)}
.doc-programa .callout p{margin:.2em 0}
.doc-programa .callout-icon{font-weight:700;width:18px;flex:none;text-align:center}
.doc-programa .callout-title{font-weight:650}
.doc-programa .tone-info{border-left-color:#0284c7;background:#f0f9ff}
.doc-programa .tone-success{border-left-color:#16a34a;background:#f0fdf4}
.doc-programa .tone-warn{border-left-color:#d97706;background:#fffbeb}
.doc-programa .tone-danger{border-left-color:#dc2626;background:#fef2f2}
.doc-programa .tone-brand{border-left-color:var(--brand);background:var(--brand-soft)}
.doc-programa .kv{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px 18px;margin:.6em 0 1em}
.doc-programa .kv>div{border-bottom:1px dashed var(--line);padding-bottom:5px}
.doc-programa .kv dt{font-size:10.5px;text-transform:uppercase;letter-spacing:.05em;color:var(--muted);font-weight:600}
.doc-programa .kv dd{margin:2px 0 0}
.doc-programa .stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:10px;margin:.8em 0 1.2em}
.doc-programa .stat{border:1px solid var(--line);border-radius:10px;padding:10px 12px;background:#fff}
.doc-programa .stat-value{display:block;font-size:20px;font-weight:700;color:var(--brand);line-height:1.2}
.doc-programa .stat-label{display:block;font-size:11px;color:var(--ink-2)}
.doc-programa .stat-hint{display:block;font-size:10.5px;color:var(--muted)}
.doc-programa .doc-card{border:1px solid var(--line);border-radius:10px;padding:12px 16px;margin:.9em 0;background:#fff}
.doc-programa .doc-card header{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap;margin-bottom:.3em}
.doc-programa .doc-card h4{margin:0;font-size:14px;flex:1 1 auto}
.doc-programa .card-kicker{font-size:11px;font-weight:700;color:var(--brand);background:var(--brand-soft);border-radius:6px;padding:2px 7px}
.doc-programa .doc-card .kv{margin:.4em 0}
.doc-programa .doc-toc ol{list-style:none;padding:0}
.doc-programa .doc-toc li{padding:3px 0;border-bottom:1px dotted var(--line)}
.doc-programa .doc-toc .toc-l1{font-weight:650;margin-top:.6em;color:var(--brand)}
.doc-programa .doc-toc .toc-l2{padding-left:1.2em}
.doc-programa .doc-toc a{color:inherit;text-decoration:none}
.doc-programa .doc-cover{display:flex;flex-direction:column;min-height:250mm;padding:18mm 4mm 6mm;border-top:10px solid var(--brand);break-after:page}
.doc-programa .doc-cover-inline{min-height:0;padding:24px 28px;border:1px solid var(--line);border-top:8px solid var(--brand);border-radius:12px;margin-bottom:28px;break-after:auto}
.doc-programa .cover-top{display:flex;justify-content:space-between;align-items:center;gap:12px}
.doc-programa .cover-partit{font-weight:800;font-size:14px;letter-spacing:.12em;text-transform:uppercase;color:var(--brand)}
.doc-programa .cover-kicker{font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:.08em;color:var(--muted)}
.doc-programa .cover-body{flex:1;display:flex;flex-direction:column;justify-content:center;padding:28px 0}
.doc-programa .cover-title{font-size:34px;line-height:1.15;margin:0 0 .3em;color:var(--ink);border:0}
.doc-programa .doc-cover-inline .cover-title{font-size:26px}
.doc-programa .cover-subtitle{font-size:17px;color:var(--ink-2);margin:0 0 .6em}
.doc-programa .cover-lema{font-size:16px;font-style:italic;color:var(--brand);margin:.2em 0}
.doc-programa .cover-banner{margin-top:18px;display:inline-block;align-self:flex-start;font-weight:700;font-size:12px;letter-spacing:.04em;text-transform:uppercase;border:1px solid var(--line);border-left:4px solid;border-radius:6px;padding:8px 12px}
.doc-programa .cover-meta{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px 24px;border-top:1px solid var(--line);padding-top:16px;margin:0}
.doc-programa .cover-meta dt{font-size:10.5px;text-transform:uppercase;letter-spacing:.06em;color:var(--muted);font-weight:600}
.doc-programa .cover-meta dd{margin:2px 0 0;font-weight:500}
.doc-programa .cover-foot{margin-top:16px;font-size:11px;color:var(--muted)}
.doc-programa .doc-draft-banner{border:1px solid #fecaca;background:#fef2f2;color:#991b1b;font-weight:700;letter-spacing:.06em;text-transform:uppercase;font-size:11px;text-align:center;padding:7px;border-radius:8px;margin-bottom:16px}
.doc-programa .doc-footer{margin-top:36px;padding-top:10px;border-top:1px solid var(--line);font-size:11px;color:var(--muted);display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap}
.doc-programa .doc-footer strong{color:var(--ink-2)}
`;

const CSS_STANDALONE = `
html{background:#eef2f6}
body{margin:0;padding:72px 16px 48px;background:#eef2f6;-webkit-font-smoothing:antialiased}
.doc-sheet{background:#fff;max-width:880px;margin:0 auto;padding:48px 56px;border-radius:6px;box-shadow:0 1px 3px rgba(15,23,42,.08),0 8px 30px rgba(15,23,42,.06)}
.doc-toolbar{position:fixed;top:0;left:0;right:0;z-index:10;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 20px;background:rgba(255,255,255,.92);backdrop-filter:blur(6px);border-bottom:1px solid #e2e8f0;font-family:ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;font-size:13px;color:#334155}
.doc-toolbar strong{color:#0f172a;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.doc-toolbar button{font:inherit;font-weight:600;background:#0f4c81;color:#fff;border:0;border-radius:8px;padding:8px 14px;cursor:pointer}
.doc-toolbar button:hover{background:#0c3d68}
.doc-watermark{position:fixed;inset:0;display:flex;align-items:center;justify-content:center;pointer-events:none;z-index:0}
.doc-watermark span{transform:rotate(-30deg);font:800 96px/1 ui-sans-serif,system-ui,sans-serif;color:rgba(220,38,38,.07);letter-spacing:.1em;white-space:nowrap}
@media (max-width:700px){.doc-sheet{padding:24px 18px}.doc-programa .kv,.doc-programa .cover-meta{grid-template-columns:1fr}}
@page{size:A4;margin:18mm 16mm 20mm;
  @bottom-left{content:"Generat per Clio · __PEU__";font:9px ui-sans-serif,system-ui,sans-serif;color:#64748b}
  @bottom-right{content:counter(page) " / " counter(pages);font:9px ui-sans-serif,system-ui,sans-serif;color:#64748b}}
@page :first{@bottom-left{content:none}@bottom-right{content:none}}
@media print{
  html,body{background:#fff!important;padding:0!important}
  .doc-toolbar{display:none!important}
  .doc-sheet{box-shadow:none;padding:0;max-width:none;border-radius:0}
  .doc-programa{max-width:none;font-size:10.5pt}
  .doc-programa *{-webkit-print-color-adjust:exact;print-color-adjust:exact}
  .doc-section,.doc-programa .doc-card,.doc-programa .callout,.doc-programa .stats,.doc-programa tr,.doc-programa .kv>div{break-inside:avoid}
  .doc-programa h1,.doc-programa h2,.doc-programa h3,.doc-programa h4{break-after:avoid}
  .doc-page-break{break-before:page}
  .doc-programa a[href^="http"]::after{content:" (" attr(href) ")";font-size:8pt;color:#64748b}
  .doc-programa .table-wrap{overflow:visible}
  .doc-programa thead{display:table-header-group}
}
`;

/** Text segur per a una cadena CSS `content: "…"`. */
function cssString(s: string): string {
  return s.replace(/[\\"]/g, "").replace(/[\r\n]+/g, " ").replace(/[<>]/g, "").slice(0, 140);
}

function cos(doc: DocModel, fragment: boolean): string {
  const parts: string[] = [];
  if (doc.esborrany) parts.push(`<div class="doc-draft-banner">${esc(doc.esborrany)}</div>`);
  for (const b of doc.blocs) {
    const h = bloc(b, fragment);
    if (h) parts.push(h);
  }
  parts.push(
    `<footer class="doc-footer"><span>Generat per <strong>Clio</strong> · ${esc(doc.partit)} · ${esc(doc.generat)}</span>${doc.peu ? `<span><strong>${esc(doc.peu)}</strong></span>` : ""}</footer>`
  );
  return `<div class="doc-programa${doc.esborrany ? " is-esborrany" : ""}">\n<style>${CSS}</style>\n${parts.join("\n")}\n</div>`;
}

export function renderHtml(doc: DocModel, opts: { fragment?: boolean } = {}): string {
  if (opts.fragment) return cos(doc, true);
  const peu = cssString(`${doc.partit} · ${doc.titol}`);
  return `<!doctype html>
<html lang="ca">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="generator" content="Clio">
<title>${esc(doc.titol)}</title>
<style>${CSS_STANDALONE.replace("__PEU__", peu)}</style>
</head>
<body>
<div class="doc-toolbar"><strong>${esc(doc.titol)}</strong><button type="button" onclick="window.print()">Imprimeix / Desa com a PDF</button></div>
${doc.esborrany ? `<div class="doc-watermark" aria-hidden="true"><span>ESBORRANY</span></div>` : ""}
<main class="doc-sheet">
${cos(doc, false)}
</main>
</body>
</html>`;
}
