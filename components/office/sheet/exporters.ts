/**
 * Exportacions des del navegador: XLSX (ExcelJS), ODS/XLS (SheetJS), CSV, PDF
 * (jsPDF + autotable) i impressió (HTML amb estils en una finestra temporal).
 */

import { colName, parseRange, type RangeAddr, type WorkbookModel } from "@/lib/office/sheet/model";
import type { SheetStore } from "@/lib/office/sheet/store";
import { styleToCss } from "./clipboard";

export async function exportXlsx(model: WorkbookModel): Promise<Blob> {
  const ExcelJS = (await import("exceljs")).default ?? (await import("exceljs"));
  const { writeXlsx } = await import("@/lib/office/sheet/io-xlsx");
  const out = await writeXlsx(ExcelJS as never, model);
  return new Blob([out as BlobPart], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}

export async function exportSheetJs(model: WorkbookModel, ext: "ods" | "xls"): Promise<Blob> {
  const XLSX = await import("xlsx");
  const { writeSheetJs } = await import("@/lib/office/sheet/io-sheetjs");
  const out = writeSheetJs(XLSX as never, model, ext);
  return new Blob([out as BlobPart], { type: ext === "ods" ? "application/vnd.oasis.opendocument.spreadsheet" : "application/vnd.ms-excel" });
}

/** Rang a imprimir/exportar: àrea d'impressió, selecció o rang utilitzat */
export function exportRange(store: SheetStore, s: number, selection?: RangeAddr): RangeAddr {
  const sh = store.sheet(s);
  if (selection) return store.clampRange(s, { ...selection, r2: Math.min(selection.r2, Math.max(selection.r1, sh.usedRows - 1)), c2: Math.min(selection.c2, Math.max(selection.c1, sh.usedCols - 1)) });
  const pa = sh.meta.pageSetup?.printArea;
  if (pa) {
    const m = /([A-Z]+\$?\d+)(?::\$?([A-Z]+\$?\d+))?$/i.exec(pa.replace(/\$/g, "").split("!").pop() ?? "");
    if (m) {
      const rg = parseRange(m[0]);
      if (rg) return rg;
    }
  }
  return { r1: 0, c1: 0, r2: Math.max(0, sh.usedRows - 1), c2: Math.max(0, sh.usedCols - 1) };
}

export function exportCsv(store: SheetStore, s: number, sep = ";"): Blob {
  const sh = store.sheet(s);
  const rows: string[] = [];
  for (let r = 0; r < sh.usedRows; r++) {
    const cells: string[] = [];
    for (let c = 0; c < sh.usedCols; c++) {
      let t = store.display(s, r, c)?.text ?? "";
      if (t.includes(sep) || /["\n\r]/.test(t)) t = `"${t.replace(/"/g, '""')}"`;
      cells.push(t);
    }
    rows.push(cells.join(sep).replace(new RegExp(`(${sep.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})+$`), ""));
  }
  return new Blob(["﻿" + rows.join("\r\n")], { type: "text/csv;charset=utf-8" });
}

/** Taula HTML amb estils d'un rang (per imprimir) */
export function rangeHtml(store: SheetStore, s: number, rg: RangeAddr, opts: { gridlines?: boolean; headings?: boolean } = {}): string {
  const sh = store.sheet(s);
  const merges = store.merges(s);
  const covered = new Set<string>();
  for (const m of merges) for (let r = m.r1; r <= m.r2; r++) for (let c = m.c1; c <= m.c2; c++) if (r !== m.r1 || c !== m.c1) covered.add(r + ":" + c);
  const hiddenR = new Set(sh.meta.hiddenRows ?? []), hiddenC = new Set(sh.meta.hiddenCols ?? []);
  const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const cols: string[] = [];
  if (opts.headings) cols.push(`<col style="width:36px">`);
  for (let c = rg.c1; c <= rg.c2; c++) if (!hiddenC.has(c)) cols.push(`<col style="width:${sh.meta.colWidths?.[c] ?? sh.meta.defaultColWidth ?? 64}px">`);
  let html = `<table class="sheet${opts.gridlines ? " grid" : ""}"><colgroup>${cols.join("")}</colgroup>`;
  if (opts.headings) {
    html += `<tr><th></th>`;
    for (let c = rg.c1; c <= rg.c2; c++) if (!hiddenC.has(c)) html += `<th>${colName(c)}</th>`;
    html += `</tr>`;
  }
  for (let r = rg.r1; r <= rg.r2; r++) {
    if (hiddenR.has(r)) continue;
    const h = sh.meta.rowHeights?.[r] ?? sh.meta.defaultRowHeight ?? 20;
    html += `<tr style="height:${h}px">`;
    if (opts.headings) html += `<th>${r + 1}</th>`;
    for (let c = rg.c1; c <= rg.c2; c++) {
      if (hiddenC.has(c) || covered.has(r + ":" + c)) continue;
      const m = merges.find((x) => x.r1 === r && x.c1 === c);
      const span = m ? ` rowspan="${Math.min(m.r2, rg.r2) - m.r1 + 1}" colspan="${Math.min(m.c2, rg.c2) - m.c1 + 1}"` : "";
      const d = store.display(s, r, c);
      const st = store.data.styleOf(sh.get(r, c));
      const align = !st.h || st.h === "general" ? (d?.align === "right" ? "text-align:right;" : d?.align === "center" ? "text-align:center;" : "") : "";
      html += `<td${span} style="${align}${styleToCss(st)}${d?.color ? `;color:${d.color}` : ""}">${esc(d?.text ?? "").replace(/\n/g, "<br>")}</td>`;
    }
    html += `</tr>`;
  }
  return html + `</table>`;
}

export function printRange(store: SheetStore, s: number, rg: RangeAddr, title: string) {
  const sh = store.sheet(s);
  const ps = sh.meta.pageSetup ?? {};
  const mg = ps.margins ?? { top: 0.75, right: 0.7, bottom: 0.75, left: 0.7 };
  const size = `${ps.paperSize ?? "A4"} ${ps.orientation ?? "portrait"}`;
  const html = `<!doctype html><html lang="ca"><head><meta charset="utf-8"><title>${title.replace(/</g, "&lt;")}</title><style>
    @page { size: ${size}; margin: ${mg.top}in ${mg.right}in ${mg.bottom}in ${mg.left}in; }
    body { margin: 0; font-family: Calibri, Carlito, Arial, sans-serif; font-size: 11pt; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    table.sheet { border-collapse: collapse; table-layout: fixed; ${ps.horizontalCentered ? "margin: 0 auto;" : ""} ${ps.scale && ps.scale !== 100 ? `zoom: ${ps.scale / 100};` : ""} }
    table.sheet td { padding: 1px 3px; overflow: hidden; vertical-align: bottom; }
    table.sheet.grid td { outline: 0.5px solid #c8c8c8; }
    table.sheet th { background: #f0f0f0; color: #555; font-weight: 400; font-size: 9pt; border: 0.5px solid #c8c8c8; }
  </style></head><body>${rangeHtml(store, s, rg, { gridlines: ps.printGridlines, headings: ps.printHeadings })}</body></html>`;
  const iframe = document.createElement("iframe");
  iframe.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;";
  document.body.appendChild(iframe);
  const doc = iframe.contentDocument!;
  doc.open(); doc.write(html); doc.close();
  setTimeout(() => {
    iframe.contentWindow?.focus();
    iframe.contentWindow?.print();
    setTimeout(() => iframe.remove(), 2000);
  }, 250);
}

function hexToRgb(hex: string | undefined): [number, number, number] | undefined {
  if (!hex) return undefined;
  const n = parseInt(hex.replace("#", ""), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export async function exportPdf(store: SheetStore, s: number, rg: RangeAddr, title: string): Promise<Blob> {
  const { jsPDF } = await import("jspdf");
  const { default: autoTable, applyPlugin } = await import("jspdf-autotable");
  applyPlugin(jsPDF);
  const sh = store.sheet(s);
  const ps = sh.meta.pageSetup ?? {};
  const mg = ps.margins ?? { top: 0.75, right: 0.7, bottom: 0.75, left: 0.7 };
  const doc = new jsPDF({ orientation: ps.orientation ?? "portrait", unit: "pt", format: (ps.paperSize ?? "A4").toLowerCase() });
  const merges = store.merges(s);
  const covered = new Set<string>();
  for (const m of merges) for (let r = m.r1; r <= m.r2; r++) for (let c = m.c1; c <= m.c2; c++) if (r !== m.r1 || c !== m.c1) covered.add(r + ":" + c);
  const hiddenR = new Set(sh.meta.hiddenRows ?? []), hiddenC = new Set(sh.meta.hiddenCols ?? []);
  const visCols: number[] = [];
  for (let c = rg.c1; c <= rg.c2; c++) if (!hiddenC.has(c)) visCols.push(c);
  type Cell = { content: string; colSpan?: number; rowSpan?: number; styles: Record<string, unknown> };
  const body: Cell[][] = [];
  for (let r = rg.r1; r <= rg.r2; r++) {
    if (hiddenR.has(r)) continue;
    const row: Cell[] = [];
    for (const c of visCols) {
      if (covered.has(r + ":" + c)) continue;
      const d = store.display(s, r, c);
      const st = store.data.styleOf(sh.get(r, c));
      const m = merges.find((x) => x.r1 === r && x.c1 === c);
      const halign = st.h === "center" || st.h === "centerContinuous" ? "center" : st.h === "right" ? "right" : st.h === "left" ? "left" : d?.align === "right" ? "right" : d?.align === "center" ? "center" : "left";
      const styles: Record<string, unknown> = {
        halign,
        valign: st.v === "top" ? "top" : st.v === "middle" ? "middle" : "bottom",
        fontStyle: st.bold && st.italic ? "bolditalic" : st.bold ? "bold" : st.italic ? "italic" : "normal",
        fontSize: Math.max(5, (st.size ?? 11) * 0.82),
        textColor: hexToRgb(d?.color ?? st.color) ?? [0, 0, 0],
        overflow: st.wrap ? "linebreak" : "hidden",
      };
      const fill = hexToRgb(st.fill);
      if (fill) styles.fillColor = fill;
      const cell: Cell = { content: d?.text ?? "", styles };
      if (m) { cell.colSpan = visCols.filter((x) => x >= m.c1 && x <= Math.min(m.c2, rg.c2)).length; cell.rowSpan = Math.min(m.r2, rg.r2) - m.r1 + 1; }
      row.push(cell);
    }
    body.push(row);
  }
  const widths = visCols.map((c) => (sh.meta.colWidths?.[c] ?? sh.meta.defaultColWidth ?? 64) * 0.75);
  const pageW = doc.internal.pageSize.getWidth();
  const avail = pageW - (mg.left + mg.right) * 72;
  const total = widths.reduce((a, b) => a + b, 0);
  const scale = total > avail || ps.fitToWidth ? avail / total : 1;
  const columnStyles: Record<number, { cellWidth: number }> = {};
  widths.forEach((w, i) => { columnStyles[i] = { cellWidth: w * scale }; });
  autoTable(doc, {
    body: body as never,
    startY: mg.top * 72,
    margin: { top: mg.top * 72, right: mg.right * 72, bottom: mg.bottom * 72, left: mg.left * 72 },
    theme: ps.printGridlines ? "grid" : "plain",
    styles: { font: "helvetica", cellPadding: 2.5, lineColor: [200, 200, 200], lineWidth: ps.printGridlines ? 0.4 : 0, minCellHeight: 12 },
    columnStyles,
    tableWidth: "wrap",
    horizontalPageBreak: true,
    didDrawPage: () => {
      doc.setFontSize(8);
      doc.setTextColor(140);
      doc.text(`${title} · ${sh.name}`, mg.left * 72, doc.internal.pageSize.getHeight() - 18);
    },
  });
  return doc.output("blob");
}
