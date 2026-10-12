"use client";

/** Exportacions de l'editor de documents: DOCX/ODT (al navegador), PDF/impressió, HTML, Markdown i text. */

import type { EditorDoc } from "@/lib/office/docx/types";
import { parseHtml, textContent, elChildren, type HEl, type HNode } from "@/lib/office/docx/html";
import { buildPrintHtml } from "@/lib/office/docx/preview";

export async function exportDocx(doc: EditorDoc): Promise<Blob> {
  const { buildDocx } = await import("@/lib/office/docx/docx-write");
  const bytes = await buildDocx(doc);
  return new Blob([bytes as BlobPart], { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
}

export async function exportOdt(doc: EditorDoc): Promise<Blob> {
  const { buildOdt } = await import("@/lib/office/docx/odt-write");
  const bytes = await buildOdt(doc);
  return new Blob([bytes as BlobPart], { type: "application/vnd.oasis.opendocument.text" });
}

export function exportHtml(doc: EditorDoc, title: string): Blob {
  return new Blob([buildPrintHtml(doc, title)], { type: "text/html;charset=utf-8" });
}

/** Imprimeix (o desa com a PDF) amb un iframe ocult i el full d'estils d'impressió. */
export function printDocument(doc: EditorDoc, title: string): Promise<void> {
  return new Promise((resolve) => {
    const iframe = document.createElement("iframe");
    iframe.setAttribute("aria-hidden", "true");
    // Sense allow-scripts: el contingut del document no pot executar codi
    iframe.setAttribute("sandbox", "allow-modals allow-same-origin");
    iframe.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
    document.body.appendChild(iframe);
    const done = () => { setTimeout(() => iframe.remove(), 1000); resolve(); };
    iframe.onload = () => {
      const w = iframe.contentWindow;
      if (!w) { done(); return; }
      const imgs = Array.from(w.document.images);
      Promise.all(imgs.map((im) => (im.complete ? Promise.resolve() : new Promise((r) => { im.onload = im.onerror = () => r(null); }))))
        .then(() => {
          w.focus();
          w.addEventListener("afterprint", done, { once: true });
          try { w.print(); } catch { /* bloquejat */ }
          setTimeout(done, 60_000);
        });
    };
    iframe.srcdoc = buildPrintHtml(doc, title);
  });
}

// ─── Markdown ────────────────────────────────────────────────────────────────

function mdInline(nodes: HNode[]): string {
  let out = "";
  for (const n of nodes) {
    if (n.type === "text") { out += n.text.replace(/([*_`[\]\\])/g, "\\$1"); continue; }
    const inner = () => mdInline(n.children);
    switch (n.tag) {
      case "strong": case "b": { const t = inner(); out += t.trim() ? `**${t}**` : t; break; }
      case "em": case "i": { const t = inner(); out += t.trim() ? `*${t}*` : t; break; }
      case "s": case "del": out += `~~${inner()}~~`; break;
      case "code": out += "`" + textContent(n) + "`"; break;
      case "a": out += `[${inner()}](${n.attrs.href ?? ""})`; break;
      case "br": out += "  \n"; break;
      case "img": out += n.attrs.src?.startsWith("data:") ? `![${n.attrs.alt ?? ""}](imatge)` : `![${n.attrs.alt ?? ""}](${n.attrs.src ?? ""})`; break;
      case "sup":
        if (n.attrs["data-type"] === "footnote") out += `[^${n.attrs["data-text"] ?? ""}]`;
        else out += `^${inner()}^`;
        break;
      case "span":
        if (n.attrs["data-type"] === "tab") out += "\t";
        else if (n.attrs["data-type"] === "page-number" || n.attrs["data-type"] === "page-count") out += "#";
        else out += inner();
        break;
      default: out += inner();
    }
  }
  return out;
}

function mdBlocks(nodes: HNode[], indent = ""): string[] {
  const out: string[] = [];
  for (const n of nodes) {
    if (n.type === "text") { if (n.text.trim()) out.push(indent + n.text.trim()); continue; }
    const el = n;
    switch (el.tag) {
      case "h1": case "h2": case "h3": case "h4": case "h5": case "h6":
        out.push(`${"#".repeat(parseInt(el.tag[1], 10))} ${mdInline(el.children).trim()}`); break;
      case "p":
        out.push(el.attrs["data-style"] === "Title" ? `# ${mdInline(el.children).trim()}` : indent + mdInline(el.children)); break;
      case "blockquote": out.push(mdBlocks(el.children).map((l) => `> ${l}`).join("\n>\n")); break;
      case "pre": out.push("```\n" + textContent(el).replace(/\n$/, "") + "\n```"); break;
      case "hr": out.push("---"); break;
      case "ul": case "ol": out.push(mdList(el, indent)); break;
      case "table": out.push(mdTable(el)); break;
      case "div":
        if (el.attrs["data-type"] === "page-break") out.push("\n---\n");
        else out.push(...mdBlocks(el.children, indent));
        break;
      default: out.push(...mdBlocks(el.children, indent));
    }
  }
  return out;
}

function mdList(el: HEl, indent: string): string {
  const lines: string[] = [];
  const task = el.attrs["data-type"] === "taskList";
  let i = parseInt(el.attrs.start ?? "1", 10) || 1;
  for (const li of elChildren(el)) {
    if (li.tag !== "li") continue;
    const marker = task ? `- [${li.attrs["data-checked"] === "true" ? "x" : " "}] ` : el.tag === "ol" ? `${i++}. ` : "- ";
    const kids = li.children.flatMap((c) => (c.type === "el" && (c.tag === "div" || c.tag === "label") ? (c.tag === "div" ? c.children : []) : [c]));
    let first = true;
    for (const c of kids) {
      if (c.type === "el" && (c.tag === "ul" || c.tag === "ol")) { lines.push(mdList(c, indent + "   ")); continue; }
      const text = c.type === "el" ? mdInline(c.children) : mdInline([c]);
      if (!text.trim() && !first) continue;
      lines.push((first ? indent + marker : indent + "   ") + text.trim());
      first = false;
    }
  }
  return lines.join("\n");
}

function mdTable(el: HEl): string {
  const rows: HEl[] = [];
  const walk = (e: HEl) => elChildren(e).forEach((c) => (c.tag === "tr" ? rows.push(c) : ["tbody", "thead", "tfoot"].includes(c.tag) && walk(c)));
  walk(el);
  if (!rows.length) return "";
  const cells = rows.map((r) => elChildren(r).filter((c) => c.tag === "td" || c.tag === "th").map((c) => mdInline(c.children.flatMap((x) => (x.type === "el" && x.tag === "p" ? [...x.children, { type: "text" as const, text: " " }] : [x]))).trim().replace(/\|/g, "\\|").replace(/\n/g, " ")));
  const n = Math.max(...cells.map((r) => r.length));
  const line = (r: string[]) => `| ${Array.from({ length: n }, (_, i) => r[i] ?? "").join(" | ")} |`;
  return [line(cells[0]), `| ${Array(n).fill("---").join(" | ")} |`, ...cells.slice(1).map(line)].join("\n");
}

export function htmlToMarkdown(html: string): string {
  return mdBlocks(parseHtml(html).children).join("\n\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
}

export function htmlToPlainText(html: string): string {
  const out: string[] = [];
  const walk = (nodes: HNode[]) => {
    for (const n of nodes) {
      if (n.type === "text") continue;
      if (["p", "h1", "h2", "h3", "h4", "h5", "h6", "pre"].includes(n.tag)) out.push(textContent(n).replace(/ /g, " "));
      else if (n.tag === "li" && !elChildren(n).some((c) => ["p", "div"].includes(c.tag))) out.push("• " + textContent(n));
      else if (n.tag === "tr") out.push(elChildren(n).map((c) => textContent(c).trim()).join("\t"));
      else walk(n.children);
    }
  };
  walk(parseHtml(html).children);
  return out.join("\n\n").trim() + "\n";
}
