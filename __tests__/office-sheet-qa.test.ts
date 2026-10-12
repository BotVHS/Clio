/**
 * Regressions dels errors trobats per QA al full de càlcul (i la troballa de seguretat S4).
 */
import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import JSZip from "jszip";
import { SheetStore } from "@/lib/office/sheet/store";
import { FErr } from "@/lib/office/sheet/formula";
import { excelToOpenFormula, openFormulaToExcel } from "@/lib/office/sheet/formula/openformula";
import { parseAddr, parseRange, type CellModel, type WorkbookModel } from "@/lib/office/sheet/model";
import { dateSerial, jsDateToSerial, parseDateText, serialToJsDate } from "@/lib/office/sheet/dates";
import { editText, formatValue, parseNumberText } from "@/lib/office/sheet/numfmt";
import { readWorkbook, writeWorkbook } from "@/lib/office/sheet/server";

function mk(cells: Record<string, string | number | null>, opts: { sheets?: string[]; names?: WorkbookModel["definedNames"]; rows?: number } = {}) {
  const sheetNames = opts.sheets ?? ["Full 1"];
  const model: WorkbookModel = {
    activeSheet: 0, styles: [{}], definedNames: opts.names,
    sheets: sheetNames.map((name) => ({ name, rowCount: opts.rows ?? 200, colCount: 26, cells: {} })),
  };
  const store = new SheetStore(model);
  if (Object.keys(cells).length) {
    store.transact("init", (tx) => {
      for (const [k, v] of Object.entries(cells)) {
        const [sn, a] = k.includes("!") ? k.split("!") : [sheetNames[0], k];
        const p = parseAddr(a)!;
        const cell: CellModel = typeof v === "string" && v.startsWith("=") ? { v: null, f: v.slice(1) } : { v };
        tx.setCell(store.sheet(store.data.sheetIndex(sn)), p.r, p.c, cell);
      }
    });
  }
  const val = (a: string, s = 0) => { const p = parseAddr(a)!; const v = store.value(s, p.r, p.c); return v instanceof FErr ? v.code : v; };
  const f = (a: string, s = 0) => { const p = parseAddr(a)!; return store.sheet(s).get(p.r, p.c)?.f; };
  const rg = (a: string) => parseRange(a)!;
  const ev = (formula: string) => { store.setInput(0, [rg("Z199")], "=" + formula); return val("Z199"); };
  return { store, val, f, rg, ev };
}

async function xlsxFrom(sheetXml: string, workbookExtra = "", workbookPr = ""): Promise<Buffer> {
  const z = new JSZip();
  z.file("[Content_Types].xml", `<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`);
  z.file("_rels/.rels", `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
  z.file("xl/workbook.xml", `<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">${workbookPr}<sheets><sheet name="S1" sheetId="1" r:id="rId1"/></sheets>${workbookExtra}</workbook>`);
  z.file("xl/_rels/workbook.xml.rels", `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`);
  z.file("xl/worksheets/sheet1.xml", `<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">${sheetXml}</worksheet>`);
  return z.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}

const ROW1 = `<sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>x</t></is></c></row></sheetData>`;

describe("seguretat: intervals desmesurats en XLSX (S4)", () => {
  it("una combinació A1:XFD1048576 s'obre ràpid i es retalla", async () => {
    const buf = await xlsxFrom(`${ROW1}<mergeCells count="1"><mergeCell ref="A1:XFD1048576"/></mergeCells>`);
    const t = Date.now();
    const res = await readWorkbook(buf, "xlsx", { mode: "preview" });
    expect(Date.now() - t).toBeLessThan(5000);
    const m = parseRange(res.workbook.sheets[0].merges![0])!;
    expect(m.r2).toBeLessThan(1000);
    expect(m.c2).toBeLessThan(100);
    expect(res.warnings.join(" ")).toMatch(/desmesurats/);
  });

  it("validacions i noms definits sobre tot el full no es materialitzen", async () => {
    const buf = await xlsxFrom(
      `${ROW1}<dataValidations count="1"><dataValidation type="whole" sqref="A1:XFD1048576"><formula1>1</formula1></dataValidation></dataValidations>`,
      `<definedNames><definedName name="Tot">S1!$A$1:$XFD$1048576</definedName><definedName name="_xlnm.Print_Area" localSheetId="0">S1!$A$1:$XFD$1048576</definedName></definedNames>`,
    );
    const t = Date.now();
    const res = await readWorkbook(buf, "xlsx", { mode: "edit" });
    expect(Date.now() - t).toBeLessThan(5000);
    expect(res.workbook.definedNames).toEqual([{ name: "Tot", ref: "S1!$A$1:$XFD$1048576" }]);
    // Desar a partir de l'original també és ràpid
    const t2 = Date.now();
    await writeWorkbook(res.workbook, "xlsx", buf);
    expect(Date.now() - t2).toBeLessThan(5000);
  });
});

describe("dates", () => {
  it("jsDateToSerial és lineal i coherent amb serialToJsDate", () => {
    const d = new Date(Date.UTC(2024, 2, 5, 12, 0, 0));
    expect(jsDateToSerial(d)).toBe(45356.5);
    expect(serialToJsDate(45356.5).getTime()).toBe(d.getTime());
    expect(jsDateToSerial(new Date(Date.UTC(1899, 11, 30)))).toBe(0);
  });

  it("29/02/1900 (error de Lotus) = 60", () => {
    expect(dateSerial(1900, 2, 29)).toBe(60);
    expect(dateSerial(1900, 3, 1)).toBe(61);
    expect(parseDateText("29/02/1900")?.serial).toBe(60);
    const { ev } = mk({});
    expect(ev("DATE(1900,2,29)")).toBe(60);
    expect(ev("DATEVALUE(\"29/02/1900\")")).toBe(60);
  });

  it("llibres amb sistema 1904: les dates es llegeixen en sistema 1900 i es desen sense 1904", async () => {
    const sheet = `<sheetData><row r="1"><c r="A1" s="1"><v>0</v></c><c r="B1" s="1"><f>A1+1</f><v>1</v></c></row></sheetData>`;
    const z = await JSZip.loadAsync(await xlsxFrom(sheet, "", `<workbookPr date1904="1"/>`));
    z.file("xl/styles.xml", `<?xml version="1.0"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/></numFmts><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf/><xf numFmtId="164" applyNumberFormat="1"/></cellXfs></styleSheet>`);
    const ct = await z.file("[Content_Types].xml")!.async("string");
    z.file("[Content_Types].xml", ct.replace("</Types>", `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`));
    const rels = await z.file("xl/_rels/workbook.xml.rels")!.async("string");
    z.file("xl/_rels/workbook.xml.rels", rels.replace("</Relationships>", `<Relationship Id="rId9" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`));
    const buf = await z.generateAsync({ type: "nodebuffer" });
    const res = await readWorkbook(buf, "xlsx", { mode: "edit" });
    const cells = res.workbook.sheets[0].cells;
    expect(cells.A1.v).toBe(1462); // 01/01/1904
    expect(cells.B1.v).toBe(1463);
    const out = await writeWorkbook(res.workbook, "xlsx", buf);
    const wbXml = await (await JSZip.loadAsync(out)).file("xl/workbook.xml")!.async("string");
    expect(wbXml).not.toMatch(/date1904="(1|true)"/);
    const back = await readWorkbook(out, "xlsx", { mode: "edit" });
    expect(back.workbook.sheets[0].cells.A1.v).toBe(1462);
  });
});

describe("nombres i text", () => {
  it("editText i la conversió a text conserven 15 xifres", () => {
    expect(editText(8412345678905)).toBe("8412345678905");
    expect(editText(0.1234567890123)).toBe("0,1234567890123");
    expect(editText(1 / 3)).toBe("0,333333333333333");
    const { ev } = mk({ C1: 123456789012, C2: "=1/3" });
    expect(ev("C1&\"\"")).toBe("123456789012");
    expect(ev("LEN(C2)")).toBe(17);
    expect(ev("VALUE(C2&\"\")")).toBeCloseTo(1 / 3, 14);
  });

  it("«93 123 45 67» és text; 0,1+0,2 no mostra xifres espúries", () => {
    expect(parseNumberText("93 123 45 67")).toBeNull();
    const { ev } = mk({});
    expect(ev("0.1+0.2-0.3")).toBe(0);
    expect(formatValue(1e15 + 0.3, "0").text).toBe("1000000000000000");
  });

  it("COUNTA, RATE i TEXT amb dates negatives", () => {
    const { ev } = mk({});
    expect(ev("COUNTA(1,,)")).toBe(3);
    expect(ev("RATE(10,-100,1000)")).toBe(0);
    expect(ev("TEXT(-1,\"dd/mm/yyyy\")")).toBe("#VALUE!");
    expect(ev("HOUR(0.99999999)")).toBe(0);
  });
});

describe("motor de càlcul", () => {
  it("un nom que es refereix a si mateix dona #CIRC! (no desborda la pila)", () => {
    const { store, val } = mk({ A1: 1 }, { names: [{ name: "X", ref: "X+1" }, { name: "Y", ref: "'Full 1'!$A$1*2" }] });
    store.setInput(0, [parseRange("A2")!], "=X");
    store.setInput(0, [parseRange("A3")!], "=Y");
    expect(val("A2")).toBe("#CIRC!");
    expect(val("A3")).toBe(2);
  });

  it("noms amb constants, columnes senceres i àmbit de full", () => {
    const { ev } = mk({ A1: 1, A2: 2, "Full 2!A1": 10 }, {
      sheets: ["Full 1", "Full 2"],
      names: [{ name: "IVA", ref: "0.21" }, { name: "Col", ref: "'Full 1'!$A:$A" }, { name: "Loc", ref: "'Full 2'!$A$1", sheet: "Full 1" }],
    });
    expect(ev("100*IVA")).toBe(21);
    expect(ev("SUM(Col)")).toBe(3);
    expect(ev("Loc")).toBe(10);
  });

  it("fórmules no analitzables (referències estructurades) conserven el valor desat", () => {
    const model: WorkbookModel = { activeSheet: 0, styles: [{}], sheets: [{ name: "Full 1", rowCount: 10, colCount: 5, cells: { A1: { v: 42, f: "SUM(Taula1[Import])" } } }] };
    const store = new SheetStore(model);
    expect(store.value(0, 0, 0)).toBe(42);
    expect(store.toModel().sheets[0].cells.A1.f).toBe("SUM(Taula1[Import])");
  });

  it("columnes senceres: buides implícites i mides iguals entre fulls", () => {
    const { ev } = mk({ A1: "x", A2: "y", A3: "x", B1: 1, B2: 2, B3: 3, "Full 2!A1": "x", "Full 2!A2": "x", "Full 2!A3": "y", "Full 2!A4": "x", "Full 2!A5": "q" }, { sheets: ["Full 1", "Full 2"] });
    expect(ev("COUNTBLANK(C:C)")).toBe(1048576);
    expect(ev("COUNTIF(C:C,\"\")")).toBe(1048576);
    expect(ev("COUNTIF(A:A,\"<>x\")")).toBe(1048574);
    expect(ev("SUMIFS(B:B,'Full 2'!A:A,\"x\")")).toBe(3);
    expect(ev("SUMPRODUCT(('Full 2'!A:A=\"x\")*B:B)")).toBe(3);
  });

  it("cerques amb valor buit: #N/A", () => {
    const { ev } = mk({ A1: "k1", B1: 10, A3: "k3", B3: 30 });
    expect(ev("VLOOKUP(D1,A1:B3,2,FALSE)")).toBe("#N/A");
    expect(ev("MATCH(D1,A1:A3,0)")).toBe("#N/A");
    expect(ev("XLOOKUP(D1,A1:A3,B1:B3)")).toBe("#N/A");
    expect(ev("VLOOKUP(\"k3\",A1:B3,2,FALSE)")).toBe(30);
  });

  it("cerques exactes en rangs grans (índex en memòria cau)", () => {
    const cells: Record<string, string | number> = {};
    for (let i = 1; i <= 3000; i++) { cells[`A${i}`] = `k${i}`; cells[`B${i}`] = i; }
    for (let i = 1; i <= 500; i++) cells[`C${i}`] = `=VLOOKUP("k${i * 5}",A:B,2,FALSE)`;
    const { val } = mk(cells, { rows: 4000 });
    const t = Date.now();
    expect(val("C1")).toBe(5);
    expect(val("C500")).toBe(2500);
    expect(Date.now() - t).toBeLessThan(3000);
  });

  it("SUBTOTAL ignora les files filtrades (9) i les amagades a mà (109)", () => {
    const { store, val } = mk({ A1: "Nom", B1: "Val", A2: "a", B2: 1, A3: "b", B3: 2, A4: "a", B4: 3, D1: "=SUBTOTAL(9,B2:B4)", D2: "=SUBTOTAL(109,B2:B4)", D3: "=SUBTOTAL(9,B5:B6)", B5: 10, B6: 20 });
    store.setAutoFilter(0, parseRange("A1:B4"));
    store.setColumnFilter(0, 0, { kind: "values", values: ["a"] });
    expect(val("D1")).toBe(4);
    expect(val("D2")).toBe(4);
    store.setHidden(0, "row", [5], true);
    expect(val("D3")).toBe(30);
    store.setInput(0, [parseRange("D4")!], "=SUBTOTAL(109,B5:B6)");
    expect(val("D4")).toBe(10);
  });
});

describe("edició", () => {
  it("retallar i enganxar reubica les referències dins i cap al bloc", () => {
    const { store, f, val, rg } = mk({ A1: 5, B1: "=A1*2", C1: "=B1+1" });
    const clip = store.copyData(0, rg("A1:B1"), true, "");
    store.pasteInternal(0, clip, rg("D5"));
    expect(f("E5")).toBe("D5*2");
    expect(val("E5")).toBe(10);
    expect(f("C1")).toBe("E5+1");
    expect(val("C1")).toBe(11);
  });

  it("inserir/eliminar cel·les desplaçant: referències, #REF! i combinacions", () => {
    const { store, f, val, rg } = mk({ A1: 1, A2: 2, A3: "=A1+A2", B1: "=A2", C1: "=SUM(A1:A3)" });
    store.shiftCells(0, rg("A1"), "down");
    expect(f("A4")).toBe("A2+A3");
    expect(f("B1")).toBe("A3");
    expect(f("C1")).toBe("SUM(A2:A4)");
    expect(val("A4")).toBe(3);
    store.undo();
    store.shiftCells(0, rg("A1"), "up");
    expect(f("A2")).toBe("#REF!+A1");
    expect(f("B1")).toBe("A1");
    expect(f("C1")).toBe("SUM(A1:A2)");
    const m2 = mk({ A1: "x" });
    m2.store.merge(0, [m2.rg("A3:A4")], "merge");
    m2.store.shiftCells(0, m2.rg("A1"), "down");
    expect(m2.store.sheet(0).meta.merges).toEqual(["A4:A5"]);
  });

  it("ordenar un rang filtrat només mou les files visibles", () => {
    const { store, val } = mk({ A1: "Nom", B1: "Grup", A2: "d", B2: "x", A3: "a", B3: "y", A4: "c", B4: "x", A5: "b", B5: "y" });
    store.setAutoFilter(0, parseRange("A1:B5"));
    store.setColumnFilter(0, 1, { kind: "values", values: ["x"] });
    store.sort(0, parseRange("A1:B5")!, [{ col: 0, asc: true }], true);
    expect([val("A2"), val("A3"), val("A4"), val("A5")]).toEqual(["c", "a", "d", "b"]);
  });

  it("inserir files i canviar el nom del full actualitza validacions i formats condicionals", () => {
    const { store } = mk({ A1: 1, "Opcions!A1": "x", "Opcions!A2": "y" }, { sheets: ["Full 1", "Opcions"] });
    store.setConditionalFormats(0, [{ ref: "A1:A5", rules: [{ type: "cellIs", operator: "greaterThan", values: ["$A$1"], style: { bold: true } }, { type: "expression", formula: "B1>Opcions!$A$1", style: { bold: true } }] }]);
    store.setValidations(0, [{ ref: "C1:C5", type: "list", formulae: ["=Opcions!$A$1:$A$2"] }]);
    store.insertDelete(0, "row", 0, 1);
    const cf = store.sheet(0).meta.conditionalFormats![0];
    expect(cf.ref).toBe("A2:A6");
    expect(cf.rules[0]).toMatchObject({ values: ["$A$2"] });
    store.renameSheet(1, "Llistes");
    expect(store.sheet(0).meta.conditionalFormats![0].rules[1]).toMatchObject({ formula: "B2>Llistes!$A$1" });
    expect(store.sheet(0).meta.dataValidations![0].formulae[0]).toBe("=Llistes!$A$1:$A$2");
    expect(store.listOptions(0, store.sheet(0).meta.dataValidations![0])).toEqual(["x", "y"]);
  });

  it("validació de llista amb rang sense «=» i fórmula personalitzada relativa", () => {
    const { store } = mk({ A2: "a", A3: "b", B1: 5, B2: -1 });
    store.setValidations(0, [
      { ref: "D1", type: "list", formulae: ["$A$2:$A$3"] },
      { ref: "C1:C2", type: "custom", formulae: ["B1>0"] },
    ]);
    const dvs = store.sheet(0).meta.dataValidations!;
    expect(store.listOptions(0, dvs[0])).toEqual(["a", "b"]);
    expect(store.validate(0, 0, 3, "a")).toBeNull();
    expect(store.validate(0, 0, 2, "x")).toBeNull();
    expect(store.validate(0, 1, 2, "x")).not.toBeNull();
  });

  it("=H2+1 hereta el format de data", () => {
    const { store } = mk({});
    store.setInput(0, [parseRange("H2")!], "15/03/2024");
    store.setInput(0, [parseRange("H3")!], "=H2+1");
    expect(store.display(0, 2, 7)?.text).toBe("16/03/2024");
  });

  it("formats condicionals amb diverses àrees: àncora a la primera", () => {
    const { store } = mk({ A1: 10, C1: 10, B1: 1, D1: 100 });
    store.setConditionalFormats(0, [{ ref: "A1 C1", rules: [{ type: "expression", formula: "A1>B1", style: { bold: true } }] }]);
    // Per a C1 la fórmula es desplaça des d'A1: C1>D1 → fals
    expect(store.cf(0)?.at(0, 0)?.style?.bold).toBe(true);
    expect(store.cf(0)?.at(0, 2)?.style?.bold ?? false).toBe(false);
  });
});

describe("fitxers", () => {
  it("XLSX: validacions de llista amb rang, dates i noms definits sobreviuen al viatge d'anada i tornada", async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Full 1");
    wb.addWorksheet("Full 2");
    ws.getCell("A2").value = "a"; ws.getCell("A3").value = "b";
    ws.getCell("B1").dataValidation = { type: "list", allowBlank: true, formulae: ["$A$2:$A$3"] };
    ws.getCell("C1").dataValidation = { type: "date", operator: "between", allowBlank: true, formulae: [new Date(Date.UTC(2024, 0, 1)), new Date(Date.UTC(2024, 11, 31))] };
    const buf = Buffer.from(await wb.xlsx.writeBuffer());
    const res = await readWorkbook(buf, "xlsx", { mode: "edit" });
    res.workbook.definedNames = [{ name: "IVA", ref: "0.21" }, { name: "Col", ref: "'Full 1'!$A:$A" }, { name: "Loc", ref: "'Full 1'!$A$2", sheet: "Full 2" }];
    const dvs = res.workbook.sheets[0].dataValidations!;
    expect(dvs.find((d) => d.ref === "B1")!.formulae[0]).toBe("=$A$2:$A$3");
    const out = await writeWorkbook(res.workbook, "xlsx", buf);
    const back = await readWorkbook(out, "xlsx", { mode: "edit" });
    const bdv = back.workbook.sheets[0].dataValidations!;
    expect(bdv.find((d) => d.ref === "B1")!.formulae[0]).toBe("=$A$2:$A$3");
    expect(bdv.find((d) => d.ref === "C1")!.formulae.map(Number)).toEqual([45292, 45657]);
    expect(back.workbook.definedNames).toEqual([{ name: "IVA", ref: "0.21" }, { name: "Col", ref: "'Full 1'!$A:$A" }, { name: "Loc", ref: "'Full 1'!$A$2", sheet: "Full 2" }]);
    const ex = new ExcelJS.Workbook();
    await ex.xlsx.load(out as unknown as ArrayBuffer);
    expect(ex.getWorksheet("Full 1")!.getCell("B1").dataValidation.formulae).toEqual(["$A$2:$A$3"]);
  });

  it("XLSX: fulls molt amagats i fórmules matricials es conserven", async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Full 1");
    wb.addWorksheet("Secret", { state: "veryHidden" });
    ws.getCell("A1").value = 1; ws.getCell("A2").value = 2;
    ws.getCell("B1").value = { formula: "A1:A2*2", result: 2, shareType: "array", ref: "B1:B2" } as unknown as ExcelJS.CellFormulaValue;
    const buf = Buffer.from(await wb.xlsx.writeBuffer());
    const res = await readWorkbook(buf, "xlsx", { mode: "edit" });
    expect(res.workbook.sheets[1].veryHidden).toBe(true);
    expect(res.workbook.sheets[0].cells.B1.a).toBe("B1:B2");
    const out = await writeWorkbook(res.workbook, "xlsx", buf);
    const xml = await (await JSZip.loadAsync(out)).file("xl/worksheets/sheet1.xml")!.async("string");
    expect(xml).toMatch(/t="array"[^>]*ref="B1:B2"|ref="B1:B2"[^>]*t="array"/);
    const wbXml = await (await JSZip.loadAsync(out)).file("xl/workbook.xml")!.async("string");
    expect(wbXml).toMatch(/name="Secret"[^>]*state="veryHidden"|state="veryHidden"[^>]*name="Secret"/);
  });

  it("ODS: fórmules amb literals, altres fulls, matrius i errors", async () => {
    const { store } = mk({ A1: 1, A2: 2.5, A3: "=SUM(A1:A2)", B3: "='Full 2'!A1*2", C3: "=A1&\"x;y,z\"", D2: "=1/0", F1: "=SUM({1,2;3,4})", G1: "=IFS(A1>0,\"a\",TRUE,\"b\")", "Full 2!A1": 7 }, { sheets: ["Full 1", "Full 2"] });
    const out = await writeWorkbook(store.toModel(), "ods");
    const xml = await (await JSZip.loadAsync(out)).file("content.xml")!.async("string");
    expect(xml).toContain(`of:=['Full 2'.A1]*2`);
    expect(xml).toContain(`of:=[.A1]&amp;&quot;x;y,z&quot;`);
    expect(xml).toContain(`of:=SUM({1;2|3;4})`);
    expect(xml).toContain(`of:=COM.MICROSOFT.IFS(`);
    const back = await readWorkbook(out, "ods", { mode: "edit" });
    const c = back.workbook.sheets[0].cells;
    expect(c.B3.f).toBe("'Full 2'!A1*2");
    expect(c.C3.f).toBe("A1&\"x;y,z\"");
    expect(c.F1.f).toBe("SUM({1,2;3,4})");
    expect(c.G1.f).toBe("IFS(A1>0,\"a\",TRUE,\"b\")");
    expect(c.D2).toMatchObject({ f: "1/0", v: "#DIV/0!", t: "e" });
  });

  it("conversió OpenFormula en els dos sentits", () => {
    expect(excelToOpenFormula("SUM('Full 2'!$A$1:B2,C:C)")).toBe("of:=SUM(['Full 2'.$A$1:.B2];[.C$1:.C$1048576])");
    expect(openFormulaToExcel("of:=SUM([$'Full 2'.A1:.B2];[.C3])&\"a;b\"")).toBe("SUM('Full 2'!A1:B2,C3)&\"a;b\"");
    expect(openFormulaToExcel("of:=[Dades.A1]")).toBe("Dades!A1");
  });
});
