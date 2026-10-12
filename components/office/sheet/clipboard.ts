/**
 * Porta-retalls del sistema: text TSV + taula HTML amb estils en línia (com fan
 * Excel, Google Sheets i Calc), i lectura d'HTML enganxat amb formats bàsics.
 */

import { normColor, type BorderLineStyle, type BorderSide, type CellStyle, type MergeRange, type RangeAddr } from "@/lib/office/sheet/model";
import type { SheetStore } from "@/lib/office/sheet/store";

function esc(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function borderCss(b: BorderSide | undefined): string | undefined {
  if (!b) return undefined;
  const w = b.style === "thick" ? 3 : b.style.startsWith("medium") ? 2 : 1;
  const st = b.style === "double" ? "double" : b.style.includes("dash") ? "dashed" : b.style === "dotted" || b.style === "hair" ? "dotted" : "solid";
  return `${b.style === "double" ? 3 : w}px ${st} ${b.color ?? "#000"}`;
}

export function styleToCss(st: CellStyle): string {
  const css: string[] = [];
  if (st.font) css.push(`font-family:'${st.font}'`);
  if (st.size) css.push(`font-size:${st.size}pt`);
  if (st.bold) css.push("font-weight:700");
  if (st.italic) css.push("font-style:italic");
  const deco = [st.underline ? "underline" : "", st.strike ? "line-through" : ""].filter(Boolean).join(" ");
  if (deco) css.push(`text-decoration:${deco}`);
  if (st.color) css.push(`color:${st.color}`);
  if (st.fill) css.push(`background:${st.fill}`);
  if (st.h && st.h !== "general") css.push(`text-align:${st.h === "centerContinuous" ? "center" : st.h === "distributed" ? "justify" : st.h === "fill" ? "left" : st.h}`);
  if (st.v) css.push(`vertical-align:${st.v === "middle" ? "middle" : st.v === "top" ? "top" : "bottom"}`);
  if (st.wrap) css.push("white-space:normal"); else css.push("white-space:nowrap");
  const bt = borderCss(st.borderTop), br = borderCss(st.borderRight), bb = borderCss(st.borderBottom), bl = borderCss(st.borderLeft);
  if (bt) css.push(`border-top:${bt}`);
  if (br) css.push(`border-right:${br}`);
  if (bb) css.push(`border-bottom:${bb}`);
  if (bl) css.push(`border-left:${bl}`);
  if (st.indent) css.push(`padding-left:${st.indent * 9}px`);
  if (st.numFmt && st.numFmt !== "General") css.push(`mso-number-format:'${st.numFmt.replace(/'/g, "\\'")}'`);
  return css.join(";");
}

/** Text TSV i HTML d'un rang tal com es mostra (valors formatats) */
export function serializeRange(store: SheetStore, s: number, rg: RangeAddr): { text: string; html: string } {
  const sh = store.sheet(s);
  const rows: string[] = [];
  const htmlRows: string[] = [];
  const merges = store.merges(s).filter((m) => m.r1 >= rg.r1 && m.r2 <= rg.r2 && m.c1 >= rg.c1 && m.c2 <= rg.c2);
  const covered = new Set<string>();
  for (const m of merges) for (let r = m.r1; r <= m.r2; r++) for (let c = m.c1; c <= m.c2; c++) if (r !== m.r1 || c !== m.c1) covered.add(r + ":" + c);
  const colW = sh.meta.colWidths ?? {};
  const cols: string[] = [];
  for (let c = rg.c1; c <= rg.c2; c++) cols.push(`<col width="${colW[c] ?? sh.meta.defaultColWidth ?? 64}">`);
  for (let r = rg.r1; r <= rg.r2; r++) {
    const cells: string[] = [];
    const hcells: string[] = [];
    for (let c = rg.c1; c <= rg.c2; c++) {
      const d = store.display(s, r, c);
      let t = d?.text ?? "";
      if (/[\t\n"]/.test(t)) t = `"${t.replace(/"/g, '""')}"`;
      cells.push(t);
      if (covered.has(r + ":" + c)) continue;
      const cell = sh.get(r, c);
      const st = store.data.styleOf(cell);
      const m = merges.find((x) => x.r1 === r && x.c1 === c);
      const span = m ? `${m.r2 > m.r1 ? ` rowspan="${m.r2 - m.r1 + 1}"` : ""}${m.c2 > m.c1 ? ` colspan="${m.c2 - m.c1 + 1}"` : ""}` : "";
      const numAttr = typeof d?.value === "number" ? ` x:num="${d.value}"` : "";
      const fAttr = cell?.f !== undefined ? ` x:fmla="=${esc(cell.f)}"` : "";
      hcells.push(`<td${span}${numAttr}${fAttr} style="${styleToCss(st)}">${esc(d?.text ?? "").replace(/\n/g, "<br>")}</td>`);
    }
    rows.push(cells.join("\t"));
    const h = sh.meta.rowHeights?.[r];
    htmlRows.push(`<tr${h ? ` style="height:${h}px"` : ""}>${hcells.join("")}</tr>`);
  }
  const html = `<html xmlns:x="urn:schemas-microsoft-com:office:excel"><head><meta charset="utf-8"></head><body><table style="border-collapse:collapse;font-family:Calibri,Arial,sans-serif;font-size:11pt">${cols.join("")}${htmlRows.join("")}</table></body></html>`;
  return { text: rows.join("\r\n"), html };
}

/** Analitza TSV (amb cometes) */
export function parseTsv(text: string): string[][] {
  const t = text.replace(/\r\n?/g, "\n").replace(/\n$/, "");
  if (!t) return [[""]];
  const rows: string[][] = [];
  let row: string[] = [], cur = "", q = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) {
      if (ch === '"') { if (t[i + 1] === '"') { cur += '"'; i++; } else q = false; }
      else cur += ch;
      continue;
    }
    if (ch === '"' && cur === "") { q = true; continue; }
    if (ch === "\t") { row.push(cur); cur = ""; continue; }
    if (ch === "\n") { row.push(cur); rows.push(row); row = []; cur = ""; continue; }
    cur += ch;
  }
  row.push(cur);
  rows.push(row);
  return rows;
}

function cssColor(v: string | null | undefined): string | undefined {
  if (!v) return undefined;
  const s = v.trim().toLowerCase();
  if (s === "transparent" || s === "inherit" || s === "initial" || s === "none") return undefined;
  const m = /^rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,\s/]+([\d.]+))?\s*\)$/.exec(s);
  if (m) {
    if (m[4] !== undefined && parseFloat(m[4]) === 0) return undefined;
    return "#" + [m[1], m[2], m[3]].map((x) => Number(x).toString(16).padStart(2, "0")).join("").toUpperCase();
  }
  const named: Record<string, string> = { black: "#000000", white: "#FFFFFF", red: "#FF0000", green: "#008000", blue: "#0000FF", yellow: "#FFFF00", gray: "#808080", grey: "#808080" };
  return named[s] ?? normColor(s);
}

function parseBorder(v: string): BorderSide | undefined {
  if (!v || /none|hidden/.test(v) || /^0(px)?\b/.test(v.trim())) return undefined;
  const w = parseFloat(/([\d.]+)px/.exec(v)?.[1] ?? /([\d.]+)pt/.exec(v)?.[1] ?? "1");
  const style: BorderLineStyle = /double/.test(v) ? "double" : /dashed/.test(v) ? "dashed" : /dotted/.test(v) ? "dotted" : w >= 2.5 ? "thick" : w >= 1.5 ? "medium" : "thin";
  const col = /(#[0-9a-f]{3,6}|rgba?\([^)]+\)|black|white|red|blue|green|gray|grey)/i.exec(v)?.[1];
  return { style, color: cssColor(col) ?? "#000000" };
}

/** Analitza l'HTML enganxat (taula) en textos, estils i combinacions. */
export function parseHtmlTable(html: string): { rows: string[][]; styles: (CellStyle | undefined)[][]; merges: MergeRange[] } | null {
  if (typeof DOMParser === "undefined") return null;
  const doc = new DOMParser().parseFromString(html, "text/html");
  const table = doc.querySelector("table");
  if (!table) return null;
  // Estils de classe (Excel posa CSS en <style>)
  const classCss = new Map<string, string>();
  doc.querySelectorAll("style").forEach((st) => {
    const text = st.textContent ?? "";
    const re = /\.([\w-]+)\s*\{([^}]*)\}/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) classCss.set(m[1], (classCss.get(m[1]) ?? "") + ";" + m[2]);
  });
  const rows: string[][] = [];
  const styles: (CellStyle | undefined)[][] = [];
  const merges: MergeRange[] = [];
  const occupied = new Set<string>();
  const trs = Array.from(table.querySelectorAll("tr"));
  trs.forEach((tr, ri) => {
    rows[ri] = rows[ri] ?? [];
    styles[ri] = styles[ri] ?? [];
    let ci = 0;
    tr.querySelectorAll("td,th").forEach((td) => {
      while (occupied.has(ri + ":" + ci)) ci++;
      const el = td as HTMLElement;
      const rs = Math.max(1, parseInt(el.getAttribute("rowspan") ?? "1", 10) || 1);
      const cs = Math.max(1, parseInt(el.getAttribute("colspan") ?? "1", 10) || 1);
      const fmla = el.getAttribute("x:fmla") ?? el.getAttribute("data-sheets-formula");
      let text = (el.innerText ?? el.textContent ?? "").replace(/ /g, " ");
      if (!el.innerText) text = (el.textContent ?? "").replace(/\s*\n\s*/g, " ").trim();
      const num = el.getAttribute("x:num");
      rows[ri][ci] = fmla && fmla.startsWith("=") ? fmla : num !== null && num !== "" && !isNaN(Number(num)) ? String(num).replace(".", ",") : text;
      // Estil
      const cssText = [...(el.className ? el.className.split(/\s+/).map((c) => classCss.get(c) ?? "") : []), el.getAttribute("style") ?? ""].join(";");
      const decl = new Map<string, string>();
      for (const part of cssText.split(";")) {
        const i = part.indexOf(":");
        if (i < 0) continue;
        decl.set(part.slice(0, i).trim().toLowerCase(), part.slice(i + 1).trim());
      }
      const st: CellStyle = {};
      const fw = decl.get("font-weight");
      if (fw && (/bold/.test(fw) || parseInt(fw, 10) >= 600) || el.tagName === "TH" || el.querySelector("b,strong")) st.bold = true;
      if (/italic/.test(decl.get("font-style") ?? "") || el.querySelector("i,em")) st.italic = true;
      const td2 = (decl.get("text-decoration") ?? "") + (decl.get("text-decoration-line") ?? "");
      if (/underline/.test(td2) || el.querySelector("u")) st.underline = true;
      if (/line-through/.test(td2) || el.querySelector("s,strike")) st.strike = true;
      const color = cssColor(decl.get("color"));
      if (color && color !== "#000000") st.color = color;
      const bg = cssColor(decl.get("background-color") ?? decl.get("background"));
      if (bg && bg !== "#FFFFFF") st.fill = bg;
      const fs = decl.get("font-size");
      if (fs) {
        const pt = /([\d.]+)pt/.exec(fs)?.[1] ?? (/([\d.]+)px/.exec(fs) ? String(Math.round(parseFloat(/([\d.]+)px/.exec(fs)![1]) * 0.75 * 2) / 2) : undefined);
        if (pt && Math.abs(parseFloat(pt) - 11) > 0.1 && Math.abs(parseFloat(pt) - 10) > 0.1) st.size = parseFloat(pt);
      }
      const ff = decl.get("font-family");
      if (ff) { const f = ff.split(",")[0].replace(/["']/g, "").trim(); if (f && !/^(calibri|arial|sans-serif)$/i.test(f)) st.font = f; }
      const ta = decl.get("text-align") ?? el.getAttribute("align");
      if (ta && /^(left|right|center|justify)$/.test(ta)) st.h = ta as CellStyle["h"];
      const va = decl.get("vertical-align") ?? el.getAttribute("valign");
      if (va && /^(top|middle|bottom)$/.test(va)) st.v = va as CellStyle["v"];
      if (/normal|pre-wrap/.test(decl.get("white-space") ?? "") && /\n/.test(text)) st.wrap = true;
      const b = decl.get("border");
      const bt = parseBorder(decl.get("border-top") ?? b ?? ""), br = parseBorder(decl.get("border-right") ?? b ?? ""), bb = parseBorder(decl.get("border-bottom") ?? b ?? ""), bl = parseBorder(decl.get("border-left") ?? b ?? "");
      if (bt) st.borderTop = bt;
      if (br) st.borderRight = br;
      if (bb) st.borderBottom = bb;
      if (bl) st.borderLeft = bl;
      const nf = decl.get("mso-number-format");
      if (nf) st.numFmt = nf.replace(/^["']|["']$/g, "").replace(/\\(.)/g, "$1");
      styles[ri][ci] = Object.keys(st).length ? st : undefined;
      if (rs > 1 || cs > 1) {
        merges.push({ r1: ri, c1: ci, r2: ri + rs - 1, c2: ci + cs - 1 });
        for (let a = 0; a < rs; a++) for (let b2 = 0; b2 < cs; b2++) {
          if (a || b2) { occupied.add(ri + a + ":" + (ci + b2)); rows[ri + a] = rows[ri + a] ?? []; styles[ri + a] = styles[ri + a] ?? []; rows[ri + a][ci + b2] = ""; }
        }
      }
      ci += cs;
    });
  });
  const w = Math.max(0, ...rows.map((r) => r.length));
  for (const r of rows) for (let i = 0; i < w; i++) if (r[i] === undefined) r[i] = "";
  return { rows, styles, merges };
}
