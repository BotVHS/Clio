/**
 * Lectura i escriptura de XLS (BIFF) i ODS amb SheetJS (edició comunitària):
 * valors, fórmules, formats numèrics, combinacions, amplades i alçades.
 * SheetJS CE no escriu estils; en XLS tampoc fórmules (es desen els valors).
 */

import type JSZipType from "jszip";
import type * as XLSXNS from "xlsx";
import { isErrorValue, parseAddr, parseRange, rangeToA1, styleKey, type CellModel, type CellStyle, type SheetModel, type WorkbookModel } from "./model";
import { fromFileFormula } from "./formula/refs";
import { excelToOpenFormula, odsPlaceholder, odsPlaceholderIndex, openFormulaToExcel } from "./formula/openformula";
import type { ReadOptions, ReadResult } from "./io-xlsx";

type XLSXModule = typeof XLSXNS;

const ERR_CODES: Record<number, string> = { 0: "#NULL!", 7: "#DIV/0!", 15: "#VALUE!", 23: "#REF!", 29: "#NAME?", 36: "#NUM!", 42: "#N/A" };

export function readSheetJs(XLSX: XLSXModule, data: Uint8Array, ext: "xls" | "ods" | "xlsx", opts: ReadOptions): ReadResult {
  const preview = opts.mode === "preview";
  const maxRows = opts.maxRows ?? (preview ? 2000 : Infinity);
  const maxCols = opts.maxCols ?? (preview ? 100 : Infinity);
  const wb = XLSX.read(data, { type: "array", cellFormula: true, cellNF: true, cellStyles: true, cellDates: false, cellHTML: false });
  let truncated = false;
  const warnings: string[] = [];
  const styles: CellStyle[] = [{}];
  const styleIdx = new Map<string, number>([["{}", 0]]);
  const intern = (s: CellStyle): number | undefined => {
    const k = styleKey(s);
    if (k === "{}") return undefined;
    let i = styleIdx.get(k);
    if (i === undefined) { i = styles.length; styles.push(JSON.parse(k)); styleIdx.set(k, i); }
    return i;
  };
  const sheets: SheetModel[] = [];
  const wbSheets = (wb.Workbook?.Sheets ?? []) as { Hidden?: number }[];
  wb.SheetNames.forEach((name, si) => {
    const ws = wb.Sheets[name] as XLSXNS.WorkSheet;
    const cells: Record<string, CellModel> = {};
    let usedR = 0, usedC = 0;
    for (const key of Object.keys(ws)) {
      if (key.startsWith("!")) continue;
      const p = parseAddr(key);
      if (!p) continue;
      if (p.r >= maxRows || p.c >= maxCols) { truncated = true; continue; }
      const c = ws[key] as XLSXNS.CellObject & { l?: { Target?: string }; c?: { t?: string }[] };
      const cm: CellModel = { v: null };
      switch (c.t) {
        case "n": cm.v = typeof c.v === "number" ? c.v : Number(c.v); break;
        case "b": cm.v = !!c.v; break;
        case "e": cm.v = c.w && c.w.startsWith("#") ? c.w : ERR_CODES[Number(c.v)] ?? "#VALUE!"; cm.t = "e"; break;
        case "d": cm.v = c.v instanceof Date ? (c.v.getTime() / 86400000) + 25569 : null; break;
        case "s": cm.v = c.v === undefined || c.v === "" ? null : String(c.v); break;
        default: cm.v = null;
      }
      if (c.f) {
        let raw = String(c.f);
        const idx = odsPlaceholderIndex(raw);
        if (idx !== null && opts.odsFormulas?.[idx] !== undefined) raw = opts.odsFormulas[idx];
        cm.f = fromFileFormula(raw.replace(/^=/, ""));
        if (typeof cm.v === "string" && isErrorValue(cm.v)) cm.t = "e";
        if (!cm.t && cm.v !== null) cm.t = typeof cm.v === "number" ? "n" : typeof cm.v === "boolean" ? "b" : "s";
      }
      const st: CellStyle = {};
      if (c.z && c.z !== "General" && typeof c.z === "string") st.numFmt = c.z;
      const s = (c as { s?: { patternType?: string; fgColor?: { rgb?: string } } }).s;
      if (s?.patternType === "solid" && s.fgColor?.rgb && s.fgColor.rgb.length >= 6) {
        const hex = s.fgColor.rgb.slice(-6).toUpperCase();
        if (hex !== "FFFFFF") st.fill = "#" + hex;
      }
      const sid = intern(st);
      if (sid !== undefined) cm.s = sid;
      if (c.l?.Target) cm.link = c.l.Target;
      if (c.c?.length) cm.note = c.c.map((x) => x.t ?? "").join("\n");
      if (cm.v === null && cm.f === undefined && cm.s === undefined && !cm.note) continue;
      cells[key.toUpperCase()] = cm;
      if (p.r + 1 > usedR) usedR = p.r + 1;
      if (p.c + 1 > usedC) usedC = p.c + 1;
    }
    const merges = ((ws["!merges"] ?? []) as XLSXNS.Range[])
      .filter((m) => m.s.r < maxRows && m.s.c < maxCols)
      // Intervals desmesurats (A1:XFD1048576): retallats a la zona amb dades
      .map((m) => ({ r1: m.s.r, c1: m.s.c, r2: Math.min(m.e.r, Math.max(usedR, m.s.r + 1) + 100), c2: Math.min(m.e.c, Math.max(usedC, m.s.c + 1) + 10) }))
      .filter((m) => m.r2 > m.r1 || m.c2 > m.c1)
      .map((m) => rangeToA1(m));
    const colWidths: Record<number, number> = {};
    const hiddenCols: number[] = [];
    ((ws["!cols"] ?? []) as XLSXNS.ColInfo[]).forEach((ci, i) => {
      if (!ci || i >= maxCols) return;
      const px = ci.wpx ?? (ci.wch !== undefined ? Math.round(ci.wch * 7 + 5) : ci.width !== undefined ? Math.round(ci.width * 7 + 5) : undefined);
      if (px && px !== 64) colWidths[i] = px;
      if (ci.hidden) hiddenCols.push(i);
    });
    const rowHeights: Record<number, number> = {};
    const hiddenRows: number[] = [];
    ((ws["!rows"] ?? []) as XLSXNS.RowInfo[]).forEach((ri, i) => {
      if (!ri || i >= maxRows) return;
      const px = ri.hpx ?? (ri.hpt !== undefined ? Math.round(ri.hpt * 4 / 3) : undefined);
      if (px && px !== 20) rowHeights[i] = px;
      if (ri.hidden) hiddenRows.push(i);
    });
    const sheet: SheetModel = {
      id: String(si + 1),
      name,
      cells,
      rowCount: preview ? Math.max(usedR, 30) : Math.max(1000, usedR + 100),
      colCount: preview ? Math.max(usedC, 8) : Math.max(26, usedC + 5),
      showGridlines: true,
    };
    if (merges.length) sheet.merges = merges;
    if (Object.keys(colWidths).length) sheet.colWidths = colWidths;
    if (hiddenCols.length) sheet.hiddenCols = hiddenCols;
    if (Object.keys(rowHeights).length) sheet.rowHeights = rowHeights;
    if (hiddenRows.length) sheet.hiddenRows = hiddenRows;
    if (wbSheets[si]?.Hidden) sheet.hidden = true;
    const af = (ws["!autofilter"] as { ref?: string } | undefined)?.ref;
    if (af) sheet.autoFilter = af;
    sheets.push(sheet);
  });
  if (!sheets.length) sheets.push({ name: "Full 1", cells: {}, rowCount: 1000, colCount: 26, showGridlines: true });
  const names = ((wb.Workbook?.Names ?? []) as { Name: string; Ref: string; Sheet?: number }[])
    .filter((n) => !n.Name.startsWith("_xlnm") && n.Ref)
    .map((n) => ({ name: n.Name, ref: n.Ref.replace(/^=/, ""), sheet: n.Sheet !== undefined ? wb.SheetNames[n.Sheet] : undefined }));
  if (ext !== "xlsx") {
    warnings.push(ext === "xls"
      ? "Format XLS antic: en desar es conserven els valors, les combinacions i les amplades, però no els formats de cel·la, els gràfics ni les fórmules (es desen els resultats). Desa una còpia en XLSX per conservar-ho tot."
      : "Format ODS: en desar es conserven els valors, les fórmules i les combinacions, però no els formats de cel·la (colors, vores, tipus de lletra) ni els gràfics. Desa una còpia en XLSX per conservar-ho tot.");
  }
  return { workbook: { sheets, activeSheet: 0, styles, definedNames: names.length ? names : undefined }, truncated, warnings };
}

/**
 * Escriu XLS/ODS/CSV. Per a ODS, si es dona `odsFormulas`, les fórmules s'escriuen com a
 * marcadors i es reemplacen després a content.xml (finishOds) amb la conversió pròpia a
 * OpenFormula (SheetJS corromp literals i referències a altres fulls).
 */
export function writeSheetJs(XLSX: XLSXModule, model: WorkbookModel, ext: "xls" | "ods" | "csv", odsFormulas?: string[]): Uint8Array {
  const wb = XLSX.utils.book_new();
  const used = new Set<string>();
  const styles = model.styles ?? [{}];
  model.sheets.forEach((sheet) => {
    const ws: XLSXNS.WorkSheet = {};
    let maxR = 0, maxC = 0;
    for (const [a, cell] of Object.entries(sheet.cells)) {
      const p = parseAddr(a);
      if (!p) continue;
      const st = cell.s !== undefined ? styles[cell.s] : undefined;
      const o: XLSXNS.CellObject = { t: "z" };
      const v = cell.v;
      // ODS: SheetJS no escriu valors d'error (es perdria la cel·la i la fórmula): com a text
      if (cell.t === "e" && typeof v === "string" && ext === "ods") { o.t = "s"; o.v = v; }
      else if (cell.t === "e" && typeof v === "string") { o.t = "e"; o.v = ({ "#NULL!": 0, "#DIV/0!": 7, "#VALUE!": 15, "#REF!": 23, "#NAME?": 29, "#NUM!": 36, "#N/A": 42 } as Record<string, number>)[v] ?? 15; o.w = v; }
      else if (typeof v === "number") { o.t = "n"; o.v = v; }
      else if (typeof v === "boolean") { o.t = "b"; o.v = v; }
      else if (typeof v === "string") { o.t = "s"; o.v = v; }
      if (cell.f && ext === "ods" && odsFormulas) { o.f = odsPlaceholder(odsFormulas.length); odsFormulas.push(excelToOpenFormula(cell.f)); }
      else if (cell.f && ext !== "csv") o.f = cell.f;
      if (st?.numFmt) o.z = st.numFmt;
      if (cell.link) o.l = { Target: cell.link };
      if (cell.note) (o as { c?: unknown }).c = [{ a: "Clio", t: cell.note }];
      if (o.t === "z" && !o.f && !cell.note) continue;
      ws[a] = o;
      if (p.r > maxR) maxR = p.r;
      if (p.c > maxC) maxC = p.c;
    }
    if (sheet.merges?.length) {
      const ms = sheet.merges.map((m) => parseRange(m)).filter((r): r is NonNullable<typeof r> => !!r);
      ws["!merges"] = ms.map((r) => ({ s: { r: r.r1, c: r.c1 }, e: { r: r.r2, c: r.c2 } }));
      for (const r of ms) {
        maxR = Math.max(maxR, r.r2); maxC = Math.max(maxC, r.c2);
        const a = XLSX.utils.encode_cell({ r: r.r1, c: r.c1 });
        // SheetJS no escriu combinacions d'ODS si la cel·la principal no existeix
        if (!ws[a] || ws[a].t === "z") ws[a] = { ...(ws[a] ?? {}), t: "s", v: "" };
      }
    }
    ws["!ref"] = `A1:${XLSX.utils.encode_cell({ r: maxR, c: maxC })}`;
    const nCols = Math.max(maxC + 1, ...Object.keys(sheet.colWidths ?? {}).map((k) => Number(k) + 1), ...(sheet.hiddenCols ?? []).map((c) => c + 1));
    if (sheet.colWidths || sheet.hiddenCols) {
      ws["!cols"] = Array.from({ length: nCols }, (_, i) => ({ wpx: sheet.colWidths?.[i] ?? sheet.defaultColWidth ?? 64, hidden: sheet.hiddenCols?.includes(i) || undefined }));
    }
    if (sheet.rowHeights || sheet.hiddenRows) {
      const nRows = Math.max(maxR + 1, ...Object.keys(sheet.rowHeights ?? {}).map((k) => Number(k) + 1), ...(sheet.hiddenRows ?? []).map((r) => r + 1));
      ws["!rows"] = Array.from({ length: nRows }, (_, i) => ({ hpx: sheet.rowHeights?.[i] ?? sheet.defaultRowHeight ?? 20, hidden: sheet.hiddenRows?.includes(i) || undefined }));
    }
    if (sheet.autoFilter) ws["!autofilter"] = { ref: sheet.autoFilter };
    let name = sheet.name.replace(/[\\/?*[\]:]/g, "_").slice(0, 31) || "Full";
    let k = 2;
    while (used.has(name.toLowerCase())) name = `${sheet.name.slice(0, 27)} (${k++})`;
    used.add(name.toLowerCase());
    XLSX.utils.book_append_sheet(wb, ws, name);
  });
  wb.Workbook = {
    Sheets: model.sheets.map((s) => ({ Hidden: s.hidden ? 1 : 0 })) as XLSXNS.SheetProps[],
    Names: (model.definedNames ?? []).map((n) => ({ Name: n.name, Ref: n.ref, Sheet: n.sheet ? model.sheets.findIndex((s) => s.name === n.sheet) : undefined })) as XLSXNS.DefinedName[],
  };
  const out = XLSX.write(wb, { bookType: ext === "csv" ? "csv" : ext, type: "array", compression: true }) as ArrayBuffer;
  return new Uint8Array(out);
}


function xmlEsc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function xmlUnesc(s: string): string {
  return s.replace(/&(lt|gt|amp|quot|apos|#\d+|#x[0-9a-f]+);/gi, (m, e: string) => {
    const l = e.toLowerCase();
    if (l === "lt") return "<";
    if (l === "gt") return ">";
    if (l === "amp") return "&";
    if (l === "quot") return '"';
    if (l === "apos") return "'";
    const code = l.startsWith("#x") ? parseInt(l.slice(2), 16) : parseInt(l.slice(1), 10);
    return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : m;
  });
}

/** Escriu un ODS amb les fórmules convertides correctament a OpenFormula */
export async function writeOds(XLSX: XLSXModule, model: WorkbookModel): Promise<Uint8Array> {
  const formulas: string[] = [];
  const raw = writeSheetJs(XLSX, model, "ods", formulas);
  if (!formulas.length) return raw;
  const JSZip = (await import("jszip")).default;
  const zip = await JSZip.loadAsync(raw);
  const entry = zip.file("content.xml");
  if (!entry) return raw;
  const xml = (await entry.async("string")).replace(/table:formula="([^"]*)"/g, (m, val: string) => {
    const idx = odsPlaceholderIndex(xmlUnesc(val));
    return idx !== null && formulas[idx] !== undefined ? `table:formula="${xmlEsc(formulas[idx])}"` : m;
  });
  zip.file("content.xml", xml);
  // mimetype ha de ser la primera entrada i sense comprimir
  const mime = await zip.file("mimetype")?.async("string");
  if (mime !== undefined) { zip.remove("mimetype"); }
  const out = new JSZip();
  if (mime !== undefined) out.file("mimetype", mime, { compression: "STORE" });
  for (const [name, f] of Object.entries((zip as unknown as { files: Record<string, { dir: boolean }> }).files)) {
    if (f.dir || name === "mimetype") continue;
    out.file(name, await zip.file(name)!.async("uint8array"));
  }
  return out.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}

/**
 * Prepara un ODS per a SheetJS: substitueix cada table:formula per un marcador i retorna
 * les fórmules ja convertides a sintaxi d'Excel (opció `odsFormulas` de readSheetJs).
 */
export async function prepareOds(zip: JSZipType): Promise<{ buffer: Uint8Array | null; formulas: string[] }> {
  const entry = zip.file("content.xml");
  if (!entry) return { buffer: null, formulas: [] };
  const formulas: string[] = [];
  const xml = await entry.async("string");
  const next = xml.replace(/table:formula="([^"]*)"/g, (_m, val: string) => {
    formulas.push(openFormulaToExcel(xmlUnesc(val)));
    return `table:formula="of:=${odsPlaceholder(formulas.length - 1)}"`;
  });
  if (!formulas.length) return { buffer: null, formulas };
  zip.file("content.xml", next);
  return { buffer: await zip.generateAsync({ type: "uint8array", compression: "DEFLATE" }), formulas };
}
