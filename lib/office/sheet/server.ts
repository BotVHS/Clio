/**
 * Lectura i escriptura de fulls de càlcul al servidor (Node).
 *
 * - XLSX: ExcelJS (estils complets); si ExcelJS no pot obrir el fitxer, SheetJS.
 * - XLS / ODS: SheetJS.
 * Abans d'analitzar fitxers ZIP (XLSX/ODS) es comprova que no siguin una zip bomb.
 */

import ExcelJS from "exceljs";
import * as XLSX from "xlsx";
import { WorkbookData } from "./data";
import { FormulaEngine, BudgetExceeded, scalarToCell } from "./formula";
import { prepareOds, readSheetJs, writeOds, writeSheetJs } from "./io-sheetjs";
import { readXlsx, writeXlsx, type ReadResult } from "./io-xlsx";
import { addr, newWorkbook, type WorkbookModel } from "./model";
import { prepareXlsx, type XlsxPrep } from "./xlsx-guard";

export type SheetExt = "xlsx" | "xls" | "ods";

export const PREVIEW_MAX_ROWS = 2000;
export const PREVIEW_MAX_COLS = 100;

/**
 * Comprova el ZIP (zip bomb) i prepara l'XLSX per a ExcelJS: retalla els intervals
 * desmesurats (combinacions, validacions, noms) que ExcelJS expandiria cel·la a cel·la.
 */
async function safeXlsx(buffer: Buffer): Promise<{ entries: string[]; data: Uint8Array; prep: XlsxPrep }> {
  const { assertSafeZip } = await import("@/lib/zip-guard");
  const { zip } = await assertSafeZip(buffer);
  const entries = Object.keys((zip as unknown as { files: Record<string, unknown> }).files);
  const prep = await prepareXlsx(zip);
  return { entries, data: prep.buffer ?? toU8(buffer), prep };
}

function u8ToArrayBuffer(b: Uint8Array): ArrayBuffer {
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
}

function toU8(b: Buffer): Uint8Array {
  return new Uint8Array(b.buffer, b.byteOffset, b.byteLength);
}


/** Llegeix un full de càlcul i el converteix en WorkbookModel. */
export async function readWorkbook(
  buffer: Buffer,
  ext: SheetExt,
  opts: { mode: "edit" | "preview"; maxRows?: number; maxCols?: number },
): Promise<ReadResult> {
  const o = {
    mode: opts.mode,
    maxRows: opts.maxRows ?? (opts.mode === "preview" ? PREVIEW_MAX_ROWS : undefined),
    maxCols: opts.maxCols ?? (opts.mode === "preview" ? PREVIEW_MAX_COLS : undefined),
  };
  if (ext === "xlsx") {
    const { entries, data, prep } = await safeXlsx(buffer);
    try {
      const res = await readXlsx(ExcelJS, u8ToArrayBuffer(data), { ...o, definedNames: prep.definedNames, date1904: prep.date1904 }, entries);
      res.warnings.push(...prep.warnings);
      return res;
    } catch (err) {
      // ExcelJS falla amb alguns fitxers (generats per altres aplicacions): SheetJS és més tolerant
      const res = readSheetJs(XLSX, data, "xlsx", o);
      res.warnings.unshift("Aquest fitxer s'ha obert en mode compatible: alguns formats de cel·la no es mostren.");
      res.warnings.push(...prep.warnings);
      void err;
      return res;
    }
  }
  if (ext === "ods") {
    const { assertSafeZip } = await import("@/lib/zip-guard");
    const { zip } = await assertSafeZip(buffer);
    // Fórmules convertides amb el convertidor propi (SheetJS corromp literals i refs a altres fulls)
    const { buffer: prepared, formulas } = await prepareOds(zip);
    return readSheetJs(XLSX, prepared ?? toU8(buffer), "ods", { ...o, odsFormulas: formulas });
  }
  return readSheetJs(XLSX, toU8(buffer), ext, o);
}

/** Omple el resultat de les fórmules que no en tenen (per si el client no l'ha enviat). */
/** Pressupost del càlcul al servidor: el model ve del client (no és de confiança) */
const SERVER_CALC_CELLS = 20_000_000;
const SERVER_CALC_MS = 8_000;

/**
 * Omple el resultat de les fórmules que no en tenen (per si el client no l'ha enviat).
 * Amb pressupost limitat: si s'esgota, la resta de fórmules es desen sense resultat
 * en memòria cau (Excel i Calc les recalculen en obrir el fitxer).
 */
export function fillFormulaResults(model: WorkbookModel): WorkbookModel {
  const needs = model.sheets.some((s) => Object.values(s.cells).some((c) => c.f !== undefined && (c.v === null || c.v === undefined)));
  if (!needs) return model;
  const data = new WorkbookData(model);
  const engine = new FormulaEngine(data);
  engine.setBudget(SERVER_CALC_CELLS, SERVER_CALC_MS);
  let exhausted = false;
  const sheets = model.sheets.map((s, si) => {
    const cells = { ...s.cells };
    data.sheets[si].rows.forEach((row, r) => row.forEach((cell, c) => {
      if (exhausted || cell.f === undefined || (cell.v !== null && cell.v !== undefined)) return;
      try {
        const res = scalarToCell(engine.getValue(si, r, c));
        cells[addr(r, c)] = { ...cell, v: res.v, ...(res.t ? { t: res.t } : {}) };
      } catch (e) {
        if (!(e instanceof BudgetExceeded)) throw e;
        exhausted = true;
      }
    }));
    return { ...s, cells };
  });
  return { ...model, sheets };
}

/** Valida l'estructura mínima d'un model rebut del client. */
export function isWorkbookModel(x: unknown): x is WorkbookModel {
  if (!x || typeof x !== "object") return false;
  const m = x as WorkbookModel;
  return Array.isArray(m.sheets) && m.sheets.length > 0 && m.sheets.every((s) => s && typeof s.name === "string" && s.cells && typeof s.cells === "object");
}

/** Escriu el model en el format indicat. Per a XLSX parteix de l'original si es dona. */
export async function writeWorkbook(workbook: WorkbookModel, ext: SheetExt, original?: Buffer): Promise<Buffer> {
  if (!isWorkbookModel(workbook)) throw new Error("Model de full de càlcul invàlid");
  const model = fillFormulaResults(workbook);
  if (ext === "xlsx") {
    let orig: ArrayBuffer | undefined;
    if (original && original.length) {
      try { orig = u8ToArrayBuffer((await safeXlsx(original)).data); } catch { orig = undefined; }
    }
    const out = await writeXlsx(ExcelJS, model, orig, true);
    return Buffer.from(out);
  }
  if (ext === "ods") return Buffer.from(await writeOds(XLSX, model));
  return Buffer.from(writeSheetJs(XLSX, model, ext));
}

/** Llibre buit per a «Nou full de càlcul». */
export async function blankWorkbook(ext: "xlsx" | "ods"): Promise<Buffer> {
  const model = newWorkbook();
  if (ext === "xlsx") return Buffer.from(await writeXlsx(ExcelJS, model));
  return Buffer.from(await writeOds(XLSX, model));
}
