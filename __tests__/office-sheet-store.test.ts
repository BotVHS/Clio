import { describe, expect, it } from "vitest";
import { SheetStore } from "@/lib/office/sheet/store";
import { fillSeries, makeSeries } from "@/lib/office/sheet/fill";
import { FErr } from "@/lib/office/sheet/formula";
import { parseAddr, parseRange, type WorkbookModel } from "@/lib/office/sheet/model";
import { dateSerial } from "@/lib/office/sheet/dates";

function mk(cells: Record<string, string | number | null>, extra: Partial<WorkbookModel> = {}, sheets = 1) {
  const model: WorkbookModel = {
    activeSheet: 0, styles: [{}],
    sheets: Array.from({ length: sheets }, (_, i) => ({ name: `Full ${i + 1}`, rowCount: 100, colCount: 26, cells: {} })),
    ...extra,
  };
  const store = new SheetStore(model);
  if (Object.keys(cells).length) {
    store.transact("init", (tx) => {
      for (const [a, v] of Object.entries(cells)) {
        const p = parseAddr(a)!;
        tx.setCell(store.sheet(0), p.r, p.c, typeof v === "string" && v.startsWith("=") ? { v: null, f: v.slice(1) } : { v });
      }
    });
  }
  const val = (a: string, s = 0) => { const p = parseAddr(a)!; const v = store.value(s, p.r, p.c); return v instanceof FErr ? v.code : v; };
  const f = (a: string, s = 0) => { const p = parseAddr(a)!; return store.sheet(s).get(p.r, p.c)?.f; };
  const rg = (a: string) => parseRange(a)!;
  return { store, val, f, rg };
}

describe("edició i desfer", () => {
  it("escriu entrades, fórmules i desfà/refà", () => {
    const { store, val, f, rg } = mk({});
    store.setInput(0, [rg("A1")], "10");
    store.setInput(0, [rg("A2")], "20,5");
    store.setInput(0, [rg("A3")], "=sum(a1:a2");
    expect(f("A3")).toBe("SUM(A1:A2)");
    expect(val("A3")).toBe(30.5);
    store.setInput(0, [rg("A1")], "100");
    expect(val("A3")).toBe(120.5);
    store.undo();
    expect(val("A3")).toBe(30.5);
    store.redo();
    expect(val("A3")).toBe(120.5);
    store.setInput(0, [rg("B1:B3")], "=A1*2");
    expect(f("B3")).toBe("A3*2");
    expect(val("B2")).toBe(41);
    store.setInput(0, [rg("C1")], "15%");
    expect(store.styleAt(0, 0, 2).numFmt).toBe("0%");
    store.setInput(0, [rg("C2")], "=TODAY()");
    expect(store.styleAt(0, 1, 2).numFmt).toBe("dd/mm/yyyy");
    expect(store.display(0, 1, 0)?.text).toBe("20,5");
  });

  it("estils, vores i combinacions", () => {
    const { store, rg } = mk({ A1: "x", B1: "y" });
    store.applyStyle(0, [rg("A1:B2")], { bold: true });
    expect(store.styleAt(0, 0, 0).bold).toBe(true);
    expect(store.styleAt(0, 1, 1).bold).toBe(true);
    store.applyBorders(0, [rg("A1:B2")], "outer", { style: "thin" });
    expect(store.styleAt(0, 0, 0).borderTop?.style).toBe("thin");
    expect(store.styleAt(0, 0, 0).borderRight).toBeUndefined();
    expect(store.styleAt(0, 1, 1).borderRight?.style).toBe("thin");
    store.merge(0, [rg("A1:B1")], "center");
    expect(store.sheet(0).meta.merges).toEqual(["A1:B1"]);
    expect(store.sheet(0).get(0, 1)?.v ?? null).toBeNull();
    expect(store.styleAt(0, 0, 0).h).toBe("center");
    store.undo();
    expect(store.sheet(0).get(0, 1)?.v).toBe("y");
    store.undo();
    store.undo();
    expect(store.styleAt(0, 0, 0).bold).toBeUndefined();
  });
});

describe("estructura", () => {
  it("inserir i eliminar files ajusta les fórmules i es pot desfer", () => {
    const { store, val, f } = mk({ A1: 1, A2: 2, A3: 3, B1: "=SUM(A1:A3)", B5: "=A3*10" }, {}, 2);
    store.transact("x", (tx) => tx.setCell(store.sheet(1), 0, 0, { v: null, f: "'Full 1'!A3+1" }));
    store.insertDelete(0, "row", 1, 2);
    expect(val("A5")).toBe(3);
    expect(f("B1")).toBe("SUM(A1:A5)");
    expect(f("B7")).toBe("A5*10");
    expect(val("B7")).toBe(30);
    expect(f("A1", 1)).toBe("'Full 1'!A5+1");
    store.undo();
    expect(val("A3")).toBe(3);
    expect(f("B1")).toBe("SUM(A1:A3)");
    expect(f("A1", 1)).toBe("'Full 1'!A3+1");
    store.insertDelete(0, "row", 2, -1);
    expect(f("B1")).toBe("SUM(A1:A2)");
    expect(val("B1")).toBe(3);
    expect(f("B4")).toBe("#REF!*10");
    store.undo();
    expect(val("B5")).toBe(30);
    store.insertDelete(0, "col", 0, 1);
    expect(f("C1")).toBe("SUM(B1:B3)");
    expect(val("C1")).toBe(6);
  });

  it("fulls: afegir, canviar nom, duplicar, moure i eliminar", () => {
    const { store, f } = mk({ A1: 5 }, {}, 2);
    store.transact("x", (tx) => tx.setCell(store.sheet(1), 0, 0, { v: null, f: "'Full 1'!A1*2" }));
    expect(store.renameSheet(0, "Dades")).toBeNull();
    expect(f("A1", 1)).toBe("Dades!A1*2");
    expect(store.value(1, 0, 0)).toBe(10);
    expect(store.renameSheet(1, "dades")).toMatch(/Ja hi ha/);
    const i = store.duplicateSheet(0);
    expect(store.sheet(i).name).toBe("Dades (2)");
    store.moveSheet(i, 0);
    expect(store.sheet(0).name).toBe("Dades (2)");
    store.deleteSheet(1);
    expect(store.data.sheets.map((s) => s.name)).toEqual(["Dades (2)", "Full 2"]);
    expect(f("A1", 1)).toBe("#REF!*2");
    store.undo();
    expect(f("A1", 2)).toBe("Dades!A1*2");
    store.undo(); store.undo(); store.undo();
    expect(store.data.sheets.map((s) => s.name)).toEqual(["Full 1", "Full 2"]);
    expect(f("A1", 1)).toBe("'Full 1'!A1*2");
  });
});

describe("dades", () => {
  it("ordena per diverses claus amb capçalera", () => {
    const { store, val, rg } = mk({ A1: "Nom", B1: "Edat", A2: "Pere", B2: 30, A3: "Anna", B3: 25, A4: "Pere", B4: 20, A5: null, B5: 99 });
    store.sort(0, rg("A1:B5"), [{ col: 0, asc: true }, { col: 1, asc: false }], true);
    expect([val("A2"), val("A3"), val("A4"), val("A5")]).toEqual(["Anna", "Pere", "Pere", null]);
    expect([val("B2"), val("B3"), val("B4"), val("B5")]).toEqual([25, 30, 20, 99]);
    expect(val("A1")).toBe("Nom");
  });
  it("treu duplicats i text en columnes", () => {
    const { store, val, rg } = mk({ A1: "a", A2: "b", A3: "A", A4: "c", A5: "b" });
    expect(store.removeDuplicates(0, rg("A1:A5"), [0], false)).toEqual({ removed: 2, kept: 3 });
    expect([val("A1"), val("A2"), val("A3"), val("A4")]).toEqual(["a", "b", "c", null]);
    store.setInput(0, [rg("C1")], "x;1;3,5");
    store.textToColumns(0, rg("C1"), [";"]);
    expect([val("C1"), val("D1"), val("E1")]).toEqual(["x", 1, 3.5]);
  });
  it("filtre automàtic amaga files", () => {
    const { store, rg } = mk({ A1: "Ciutat", A2: "Reus", A3: "Vic", A4: "Reus", B1: "N", B2: 1, B3: 5, B4: 10 });
    store.setAutoFilter(0, rg("A1:B4"));
    expect(store.filterValues(0, 0).map((x) => x.text)).toEqual(["Reus", "Vic"]);
    store.setColumnFilter(0, 0, { kind: "values", values: ["Reus"] });
    expect(store.sheet(0).meta.hiddenRows).toEqual([2]);
    store.setColumnFilter(0, 1, { kind: "condition", op: "gt", value: "5" });
    expect(store.sheet(0).meta.hiddenRows).toEqual([1, 2]);
    store.clearAllFilters(0);
    expect(store.sheet(0).meta.hiddenRows).toEqual([]);
  });
  it("cerca i reemplaça", () => {
    const { store, val } = mk({ A1: "Hola món", A2: "hola", B1: "=A2&\"!\"" });
    expect(store.find("hola", { sheets: [0] }).length).toBe(3);
    expect(store.find("hola", { sheets: [0], matchCase: true }).length).toBe(2);
    expect(store.find("hola", { sheets: [0], wholeCell: true }).length).toBe(1);
    const hits = store.find("hola", { sheets: [0] }).filter((h) => !store.sheet(0).get(h.r, h.c)?.f);
    expect(store.replace(hits, "hola", "adeu", {})).toBe(2);
    expect(val("A1")).toBe("adeu món");
    expect(val("B1")).toBe("adeu!");
  });
  it("estadístiques de la selecció", () => {
    const { store, rg } = mk({ A1: 1, A2: 2, A3: "x", A4: "=A1+A2" });
    expect(store.stats(0, [rg("A1:A10")])).toEqual({ count: 4, numCount: 3, sum: 6, min: 1, max: 3 });
  });
});

describe("emplenar i porta-retalls", () => {
  it("sèries de nombres, dates, dies, mesos i text", () => {
    const n = (v: number | string) => ({ cell: { v } });
    expect(fillSeries([n(1), n(2)], 3, { dr: 1, dc: 0 }).map((c) => c?.v)).toEqual([3, 4, 5]);
    expect(fillSeries([n(2), n(4), n(6)], 2, { dr: 1, dc: 0 }).map((c) => c?.v)).toEqual([8, 10]);
    expect(fillSeries([n(7)], 2, { dr: 1, dc: 0 }).map((c) => c?.v)).toEqual([7, 7]);
    expect(fillSeries([{ cell: { v: dateSerial(2024, 1, 31) }, isDate: true }], 2, { dr: 1, dc: 0 }).map((c) => c?.v)).toEqual([dateSerial(2024, 2, 1), dateSerial(2024, 2, 2)]);
    expect(fillSeries([{ cell: { v: dateSerial(2024, 1, 31) }, isDate: true }, { cell: { v: dateSerial(2024, 2, 29) }, isDate: true }], 1, { dr: 1, dc: 0 }).map((c) => c?.v)).toEqual([dateSerial(2024, 3, 29)]);
    expect(fillSeries([n("dilluns")], 3, { dr: 1, dc: 0 }).map((c) => c?.v)).toEqual(["dimarts", "dimecres", "dijous"]);
    expect(fillSeries([n("Gener")], 2, { dr: 1, dc: 0 }).map((c) => c?.v)).toEqual(["Febrer", "Març"]);
    expect(fillSeries([n("des")], 1, { dr: 1, dc: 0 }).map((c) => c?.v)).toEqual(["gen"]);
    expect(fillSeries([n("Item 1")], 2, { dr: 1, dc: 0 }).map((c) => c?.v)).toEqual(["Item 2", "Item 3"]);
    expect(fillSeries([n("T001")], 1, { dr: 1, dc: 0 }).map((c) => c?.v)).toEqual(["T002"]);
    expect(fillSeries([n("a"), n("b")], 3, { dr: 1, dc: 0 }).map((c) => c?.v)).toEqual(["a", "b", "a"]);
    expect(fillSeries([{ cell: { v: null, f: "A1*2" } }], 2, { dr: 1, dc: 0 }).map((c) => c?.f)).toEqual(["A2*2", "A3*2"]);
    expect(makeSeries(1, 2, 4, "linear")).toEqual([1, 3, 5, 7]);
    expect(makeSeries(1, 2, 4, "growth")).toEqual([1, 2, 4, 8]);
    expect(makeSeries(dateSerial(2024, 1, 31), 1, 3, "date", "month")).toEqual([dateSerial(2024, 1, 31), dateSerial(2024, 2, 29), dateSerial(2024, 3, 29)]);
  });
  it("ansa d'emplenar al magatzem", () => {
    const { store, val, f, rg } = mk({ A1: 1, A2: 2, B1: "=A1*10" });
    store.fill(0, rg("A1:A2"), rg("A1:A5"));
    expect([val("A3"), val("A4"), val("A5")]).toEqual([3, 4, 5]);
    store.fill(0, rg("B1"), rg("B1:B5"));
    expect(f("B5")).toBe("A5*10");
    expect(val("B5")).toBe(50);
  });
  it("copiar/enganxar desplaça fórmules; retallar mou referències", () => {
    const { store, val, f, rg } = mk({ A1: 1, A2: 2, B1: "=A1+1", C1: "=B1*2" });
    const clip = store.copyData(0, rg("B1"), false, "");
    store.pasteInternal(0, clip, rg("B2"));
    expect(f("B2")).toBe("A2+1");
    expect(val("B2")).toBe(3);
    store.pasteInternal(0, store.copyData(0, rg("A1:B1"), false, ""), rg("D1"), "values");
    expect([val("D1"), val("E1")]).toEqual([1, 2]);
    expect(f("E1")).toBeUndefined();
    store.pasteInternal(0, store.copyData(0, rg("A1:A2"), false, ""), rg("F1"), "transpose");
    expect([val("F1"), val("G1")]).toEqual([1, 2]);
    const cut = store.copyData(0, rg("B1"), true, "");
    store.pasteInternal(0, cut, rg("H5"));
    expect(f("H5")).toBe("A1+1");
    expect(f("C1")).toBe("H5*2");
    expect(val("C1")).toBe(4);
    const r = store.pasteText(0, { r: 9, c: 0 }, [["1", "2,5"], ["=A10+B10", "hola"]]);
    expect(r).toEqual({ r1: 9, c1: 0, r2: 10, c2: 1 });
    expect(val("A11")).toBe(3.5);
  });
  it("toModel inclou resultats de fórmules", () => {
    const { store } = mk({ A1: 2, A2: "=A1*3" });
    expect(store.toModel().sheets[0].cells.A2).toMatchObject({ v: 6, f: "A1*3", t: "n" });
  });
  it("validació de dades", () => {
    const { store } = mk({ D1: "x", D2: "y" });
    store.setValidations(0, [{ ref: "A1:A5", type: "list", formulae: ['"Sí,No"'] }, { ref: "B1", type: "whole", operator: "between", formulae: ["1", "10"] }, { ref: "C1", type: "list", formulae: ["=D1:D2"] }]);
    expect(store.validate(0, 0, 0, "Sí")).toBeNull();
    expect(store.validate(0, 0, 0, "Potser")).not.toBeNull();
    expect(store.validate(0, 0, 1, "5")).toBeNull();
    expect(store.validate(0, 0, 1, "5,5")).not.toBeNull();
    expect(store.validate(0, 0, 1, "11")).not.toBeNull();
    expect(store.listOptions(0, store.validationAt(0, 0, 2)!)).toEqual(["x", "y"]);
  });
  it("format condicional", () => {
    const { store } = mk({ A1: 1, A2: 5, A3: 10, A4: 5 });
    store.setConditionalFormats(0, [{ ref: "A1:A4", rules: [{ type: "cellIs", operator: "greaterThan", values: ["4"], style: { fill: "#FF0000" } }, { type: "duplicates", style: { bold: true } }, { type: "colorScale", colors: ["#FFFFFF", "#000000"] }] }]);
    const cf = store.cf(0)!;
    expect(cf.at(0, 0)?.style).toBeUndefined();
    expect(cf.at(1, 0)?.style).toMatchObject({ fill: "#FF0000", bold: true });
    expect(cf.at(2, 0)?.style).toMatchObject({ fill: "#FF0000" });
    expect(cf.at(2, 0)?.scaleFill).toBe("#000000");
    expect(cf.at(0, 0)?.scaleFill).toBe("#ffffff");
  });
});
