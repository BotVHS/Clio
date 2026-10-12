import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { blankWorkbook, readWorkbook, writeWorkbook } from "@/lib/office/sheet/server";
import type { CellStyle, WorkbookModel } from "@/lib/office/sheet/model";

async function buildXlsx(): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Test";
  wb.title = "Pressupost";
  const ws = wb.addWorksheet("Dades", { properties: { tabColor: { argb: "FFFF0000" } }, views: [{ state: "frozen", xSplit: 1, ySplit: 1 }] });
  ws.getCell("A1").value = "Concepte";
  ws.getCell("B1").value = "Import";
  ws.getCell("A1").font = { bold: true, size: 14, name: "Arial", color: { argb: "FF0000FF" } };
  ws.getCell("A1").fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFFF00" } };
  ws.getCell("A1").border = { bottom: { style: "thick", color: { argb: "FF00FF00" } }, left: { style: "thin" } };
  ws.getCell("A1").alignment = { horizontal: "center", vertical: "middle", wrapText: true };
  ws.getCell("A2").value = "Lloguer";
  ws.getCell("B2").value = 1234.5;
  ws.getCell("B2").numFmt = "#,##0.00 €";
  ws.getCell("A3").value = "Llum";
  ws.getCell("B3").value = 80;
  ws.getCell("B4").value = { formula: "SUM(B2:B3)", result: 1314.5 };
  ws.getCell("C2").value = { formula: "B2*2", result: 2469 };
  ws.getCell("C3").value = { sharedFormula: "C2", result: 160 } as ExcelJS.CellSharedFormulaValue;
  ws.getCell("D1").value = new Date(Date.UTC(2024, 2, 5));
  ws.getCell("D1").numFmt = "dd/mm/yyyy";
  ws.getCell("E1").value = true;
  ws.getCell("E2").value = { formula: "1/0", result: { error: "#DIV/0!" } } as ExcelJS.CellFormulaValue;
  ws.getCell("A2").note = "Nota de prova";
  ws.getCell("F1").value = { text: "Web", hyperlink: "https://example.com" };
  ws.mergeCells("A6:C7");
  ws.getCell("A6").value = "Combinada";
  ws.getColumn(1).width = 20;
  ws.getRow(2).height = 30;
  ws.getCell("A5").value = "amagada";
  ws.getRow(5).hidden = true;
  ws.getColumn(7).hidden = true;
  ws.autoFilter = "A1:B4";
  ws.addConditionalFormatting({ ref: "B2:B4", rules: [
    { type: "cellIs", operator: "greaterThan", formulae: [100], priority: 1, style: { fill: { type: "pattern", pattern: "solid", bgColor: { argb: "FFFFC7CE" } }, font: { color: { argb: "FF9C0006" } } } },
    { type: "colorScale", priority: 2, cfvo: [{ type: "min" }, { type: "max" }], color: [{ argb: "FFFFFFFF" }, { argb: "FF63BE7B" }] } as ExcelJS.ConditionalFormattingRule,
  ] });
  (ws as unknown as { dataValidations: { add: (a: string, v: unknown) => void } }).dataValidations.add("H1:H5", { type: "list", allowBlank: true, formulae: ['"Sí,No"'] });
  const ws2 = wb.addWorksheet("Resum");
  ws2.getCell("A1").value = { formula: "Dades!B4*2", result: 2629 };
  ws2.state = "hidden";
  wb.definedNames.add("Dades!$B$2:$B$3", "Imports");
  return Buffer.from(await wb.xlsx.writeBuffer());
}

function style(wb: WorkbookModel, sheet: number, a: string): CellStyle {
  const c = wb.sheets[sheet].cells[a];
  return c?.s !== undefined ? wb.styles[c.s] : {};
}

describe("XLSX", () => {
  it("llegeix valors, fórmules, estils i estructura", async () => {
    const { workbook: wb, warnings, truncated } = await readWorkbook(await buildXlsx(), "xlsx", { mode: "edit" });
    expect(truncated).toBe(false);
    expect(Array.isArray(warnings)).toBe(true);
    const s = wb.sheets[0];
    expect(s.name).toBe("Dades");
    expect(s.cells.A1.v).toBe("Concepte");
    expect(s.cells.B2.v).toBe(1234.5);
    expect(s.cells.B4).toMatchObject({ f: "SUM(B2:B3)", v: 1314.5 });
    expect(s.cells.C3.f).toBe("B3*2");
    expect(s.cells.D1.v).toBe(45356);
    expect(s.cells.E1.v).toBe(true);
    expect(s.cells.E2).toMatchObject({ f: "1/0", v: "#DIV/0!", t: "e" });
    expect(s.cells.A2.note).toBe("Nota de prova");
    expect(s.cells.F1).toMatchObject({ v: "Web", link: "https://example.com" });
    expect(style(wb, 0, "A1")).toMatchObject({ bold: true, size: 14, font: "Arial", color: "#0000FF", fill: "#FFFF00", h: "center", v: "middle", wrap: true });
    expect(style(wb, 0, "A1").borderBottom).toEqual({ style: "thick", color: "#00FF00" });
    expect(style(wb, 0, "B2").numFmt).toBe("#,##0.00 €");
    expect(style(wb, 0, "D1").numFmt).toBe("dd/mm/yyyy");
    expect(s.merges).toEqual(["A6:C7"]);
    expect(s.colWidths?.[0]).toBe(145);
    expect(s.rowHeights?.[1]).toBe(40);
    expect(s.hiddenRows).toContain(4);
    expect(s.hiddenCols).toContain(6);
    expect(s.freeze).toEqual({ rows: 1, cols: 1 });
    expect(s.tabColor).toBe("#FF0000");
    expect(s.autoFilter).toBe("A1:B4");
    expect(s.conditionalFormats?.[0].rules[0]).toMatchObject({ type: "cellIs", operator: "greaterThan", values: ["100"], style: { fill: "#FFC7CE", color: "#9C0006" } });
    expect(s.conditionalFormats?.[0].rules[1]).toMatchObject({ type: "colorScale", colors: ["#FFFFFF", "#63BE7B"] });
    expect(s.dataValidations?.[0]).toMatchObject({ ref: "H1:H5", type: "list" });
    expect(wb.sheets[1]).toMatchObject({ name: "Resum", hidden: true });
    expect(wb.sheets[1].cells.A1.f).toBe("Dades!B4*2");
    expect(wb.definedNames?.[0]).toMatchObject({ name: "Imports" });
    expect(wb.props?.title).toBe("Pressupost");
  });

  it("anada i tornada (read → write → read) conserva el contingut", async () => {
    const orig = await buildXlsx();
    const first = await readWorkbook(orig, "xlsx", { mode: "edit" });
    // Edició: canviar un valor, afegir un full i un gràfic
    const wb = first.workbook;
    wb.sheets[0].cells.B3 = { v: 100 };
    wb.sheets[0].cells.B4 = { v: null, f: "SUM(B2:B3)" };
    wb.sheets[0].charts = [{ id: "g1", type: "column", range: "A1:B3", x: 10, y: 10, w: 300, h: 200, title: "Gràfic" }];
    wb.sheets.push({ name: "Nou full", cells: { A1: { v: "hola" } }, rowCount: 100, colCount: 10 });
    const out = await writeWorkbook(wb, "xlsx", orig);
    const again = await readWorkbook(out, "xlsx", { mode: "edit" });
    const s = again.workbook.sheets[0];
    expect(again.workbook.sheets.map((x) => x.name)).toEqual(["Dades", "Resum", "Nou full"]);
    expect(s.cells.B3.v).toBe(100);
    expect(s.cells.B4).toMatchObject({ f: "SUM(B2:B3)", v: 1334.5 });
    expect(s.cells.C3.f).toBe("B3*2");
    expect(style(again.workbook, 0, "A1")).toMatchObject({ bold: true, size: 14, font: "Arial", color: "#0000FF", fill: "#FFFF00", h: "center" });
    expect(style(again.workbook, 0, "A1").borderBottom).toEqual({ style: "thick", color: "#00FF00" });
    expect(style(again.workbook, 0, "B2").numFmt).toBe("#,##0.00 €");
    expect(s.merges).toEqual(["A6:C7"]);
    expect(s.colWidths?.[0]).toBe(145);
    expect(s.rowHeights?.[1]).toBe(40);
    expect(s.hiddenRows).toContain(4);
    expect(s.hiddenCols).toContain(6);
    expect(s.freeze).toEqual({ rows: 1, cols: 1 });
    expect(s.tabColor).toBe("#FF0000");
    expect(s.autoFilter).toBe("A1:B4");
    expect(s.cells.A2.note).toBe("Nota de prova");
    expect(s.cells.F1.link).toBe("https://example.com");
    expect(s.cells.E2).toMatchObject({ f: "1/0", t: "e" });
    expect(s.conditionalFormats?.[0].rules.map((r) => r.type)).toEqual(["cellIs", "colorScale"]);
    expect(s.dataValidations?.[0]).toMatchObject({ ref: "H1:H5", type: "list" });
    expect(s.charts?.[0]).toMatchObject({ id: "g1", type: "column", title: "Gràfic" });
    expect(again.workbook.sheets[1].hidden).toBe(true);
    expect(again.workbook.sheets[2].cells.A1.v).toBe("hola");
    expect(again.workbook.definedNames?.[0]).toMatchObject({ name: "Imports" });
    // El full de metadades no apareix com a full
    expect(again.workbook.sheets.some((x) => x.name.startsWith("__"))).toBe(false);
  });

  it("escriu formats condicionals de tots els tipus i fulls reanomenats", async () => {
    const wb: WorkbookModel = {
      activeSheet: 0,
      styles: [{}, { bold: true, borderTop: { style: "thin", color: "#000000" } }],
      sheets: [{
        id: "1", name: "A", rowCount: 100, colCount: 10,
        cells: { A1: { v: 1, s: 1 }, A2: { v: 2 }, A3: { v: 2 }, B1: { v: "hola" } },
        conditionalFormats: [
          { ref: "A1:A3", rules: [{ type: "duplicates", style: { fill: "#FFC7CE" } }, { type: "top10", rank: 2, style: { bold: true } }, { type: "aboveAverage", below: true, style: { color: "#FF0000" } }, { type: "dataBar", color: "#638EC6" }] },
          { ref: "B1:B5", rules: [{ type: "containsText", operator: "contains", text: "ol", style: { italic: true } }, { type: "containsText", operator: "beginsWith", text: "h", style: { fill: "#00FF00" } }, { type: "blanks", style: { fill: "#EEEEEE" } }] },
        ],
      }],
    };
    const out = await writeWorkbook(wb, "xlsx");
    const back = (await readWorkbook(out, "xlsx", { mode: "edit" })).workbook;
    const cf = back.sheets[0].conditionalFormats!;
    expect(cf[0].rules.map((r) => r.type)).toEqual(["duplicates", "top10", "aboveAverage", "dataBar"]);
    expect(cf[1].rules).toMatchObject([{ type: "containsText", operator: "contains", text: "ol" }, { type: "containsText", operator: "beginsWith", text: "h" }, { type: "blanks" }]);
    expect(style(back, 0, "A1")).toMatchObject({ bold: true, borderTop: { style: "thin" } });
  });

  it("mode previsualització limita files i columnes", async () => {
    const wb: WorkbookModel = { activeSheet: 0, styles: [{}], sheets: [{ name: "S", rowCount: 100, colCount: 10, cells: {} }] };
    for (let r = 1; r <= 50; r++) wb.sheets[0].cells[`A${r}`] = { v: r };
    wb.sheets[0].cells.Z1 = { v: "lluny" };
    const buf = await writeWorkbook(wb, "xlsx");
    const res = await readWorkbook(buf, "xlsx", { mode: "preview", maxRows: 10, maxCols: 5 });
    expect(res.truncated).toBe(true);
    expect(Object.keys(res.workbook.sheets[0].cells).length).toBe(10);
  });

  it("crea llibres buits", async () => {
    const x = await readWorkbook(await blankWorkbook("xlsx"), "xlsx", { mode: "edit" });
    expect(x.workbook.sheets[0].name).toBe("Full 1");
    const o = await readWorkbook(await blankWorkbook("ods"), "ods", { mode: "edit" });
    expect(o.workbook.sheets.length).toBe(1);
  });
});

describe("ODS i XLS", () => {
  const model: WorkbookModel = {
    activeSheet: 0,
    styles: [{}, { numFmt: "0.00" }],
    sheets: [{
      name: "Full 1", rowCount: 100, colCount: 10,
      cells: { A1: { v: 2 }, A2: { v: 3, s: 1 }, A3: { v: 5, f: "A1+A2" }, B1: { v: "text" }, C1: { v: true } },
      merges: ["D1:E2"],
      colWidths: { 0: 120 },
    }, { name: "Segon", rowCount: 10, colCount: 5, cells: { A1: { v: "x" } } }],
  };
  it("ODS conserva valors, fórmules i combinacions", async () => {
    const buf = await writeWorkbook(model, "ods");
    const { workbook, warnings } = await readWorkbook(buf, "ods", { mode: "edit" });
    const s = workbook.sheets[0];
    expect(s.cells.A1.v).toBe(2);
    expect(s.cells.A3).toMatchObject({ v: 5, f: "A1+A2" });
    expect(s.cells.B1.v).toBe("text");
    expect(s.cells.C1.v).toBe(true);
    expect(s.merges).toEqual(["D1:E2"]);
    expect(workbook.sheets[1].name).toBe("Segon");
    expect(warnings.length).toBeGreaterThan(0);
  });
  it("XLS conserva valors, combinacions i amplades", async () => {
    const buf = await writeWorkbook(model, "xls");
    const { workbook } = await readWorkbook(buf, "xls", { mode: "edit" });
    const s = workbook.sheets[0];
    expect(s.cells.A3.v).toBe(5);
    expect(s.cells.B1.v).toBe("text");
    expect(s.merges).toEqual(["D1:E2"]);
    expect(s.colWidths?.[0]).toBe(120);
    expect(workbook.styles[s.cells.A2.s!]?.numFmt).toBe("0.00");
  });
  it("calcula els resultats que falten en desar", async () => {
    const m: WorkbookModel = { activeSheet: 0, styles: [{}], sheets: [{ name: "S", rowCount: 10, colCount: 5, cells: { A1: { v: 4 }, A2: { v: null, f: "A1*A1" } } }] };
    const back = await readWorkbook(await writeWorkbook(m, "xlsx"), "xlsx", { mode: "edit" });
    expect(back.workbook.sheets[0].cells.A2.v).toBe(16);
  });
});
