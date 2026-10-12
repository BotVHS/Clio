import { describe, it, expect } from "vitest";
import type { Paragraph, SlideModel, TableElement } from "@/lib/office/slides/model";
import {
  applyParaProps, applyRunStyle, changeCase, deleteRange, findInParagraphs, insertText, paraText, replaceParagraphText, splitParagraph,
  styleAt, styleInRange, changeLevel,
} from "@/lib/office/slides/text-ops";
import {
  alignElements, cloneElements, createTable, distributeElements, groupElements, reorder, tableDeleteCols, tableInsertRow, tableMerge, tableSplit,
  ungroupElements, applyHeaderFooter,
} from "@/lib/office/slides/ops";
import { blankDeck } from "@/lib/office/slides/templates";

const P = (runs: [string, Record<string, unknown>?][]): Paragraph => ({ runs: runs.map(([text, st]) => ({ text, ...(st ?? {}) })) });

describe("operacions de text", () => {
  const paras = [P([["Hola ", { bold: true }], ["món", { color: "#FF0000" }]]), P([["Segona línia"]])];

  it("aplica format a un rang dividint fragments", () => {
    const r = applyRunStyle(paras, { start: { p: 0, o: 2 }, end: { p: 1, o: 6 } }, { italic: true });
    expect(r.paras[0].runs.map((x) => [x.text, !!x.italic, !!x.bold])).toEqual([["Ho", false, true], ["la ", true, true], ["món", true, false]]);
    expect(r.paras[1].runs.map((x) => [x.text, !!x.italic])).toEqual([["Segona", true], [" línia", false]]);
  });

  it("amb el cursor dins una paraula, aplica el format a la paraula", () => {
    const r = applyRunStyle(paras, { start: { p: 1, o: 2 }, end: { p: 1, o: 2 } }, { underline: true });
    expect(r.paras[1].runs.map((x) => [x.text, !!x.underline])).toEqual([["Segona", true], [" línia", false]]);
  });

  it("insereix, divideix i esborra conservant l'estil", () => {
    const ins = insertText(paras, { start: { p: 0, o: 5 }, end: { p: 0, o: 5 } }, "gran ");
    expect(paraText(ins.paras[0])).toBe("Hola gran món");
    expect(ins.paras[0].runs[0]).toMatchObject({ text: "Hola gran ", bold: true });
    const multi = insertText(paras, { start: { p: 1, o: 0 }, end: { p: 1, o: 0 } }, "A\nB");
    expect(multi.paras.map(paraText)).toEqual(["Hola món", "A", "BSegona línia"]);
    const sp = splitParagraph(paras, { p: 0, o: 4 });
    expect(sp.paras.map(paraText)).toEqual(["Hola", " món", "Segona línia"]);
    const del = deleteRange(paras, { start: { p: 0, o: 4 }, end: { p: 1, o: 7 } });
    expect(del.paras.map(paraText)).toEqual(["Holalínia"]);
    expect(styleAt(paras, { p: 0, o: 6 }).color).toBe("#FF0000");
    expect(styleInRange(paras, { start: { p: 0, o: 0 }, end: { p: 0, o: 8 } }).bold).toBeUndefined();
  });

  it("canvia majúscules, cerca i reemplaça amb diff mínim", () => {
    expect(paraText(changeCase(paras, { start: { p: 1, o: 0 }, end: { p: 1, o: 12 } }, "upper")[1])).toBe("SEGONA LÍNIA");
    expect(paraText(changeCase([P([["hola món. adéu"]])], { start: { p: 0, o: 0 }, end: { p: 0, o: 14 } }, "sentence")[0])).toBe("Hola món. Adéu");
    expect(findInParagraphs(paras, "LÍNIA")).toHaveLength(1);
    expect(findInParagraphs(paras, "LÍNIA", { matchCase: true })).toHaveLength(0);
    const rep = replaceParagraphText(paras[0], "Hola mons");
    expect(rep.runs.map((r) => r.text)).toEqual(["Hola ", "mons"]);
    expect(rep.runs[1].color).toBe("#FF0000");
  });

  it("propietats i nivells de paràgraf", () => {
    const a = applyParaProps(paras, { start: { p: 0, o: 0 }, end: { p: 1, o: 0 } }, { align: "center" });
    expect(a.map((p) => p.align)).toEqual(["center", "center"]);
    const l = changeLevel([{ ...paras[0], bullet: "bullet" }], { start: { p: 0, o: 0 }, end: { p: 0, o: 0 } }, 1);
    expect(l[0].level).toBe(1);
  });
});

describe("operacions de l'editor", () => {
  const deck = blankDeck();
  const slide: SlideModel = {
    id: "s", elements: [
      { type: "shape", id: "a", x: 10, y: 10, w: 50, h: 50, geometry: "rect" },
      { type: "shape", id: "b", x: 100, y: 40, w: 50, h: 20, geometry: "ellipse" },
      { type: "shape", id: "c", x: 300, y: 80, w: 20, h: 20, geometry: "rect" },
    ],
  };

  it("alinea i distribueix", () => {
    const left = alignElements(slide.elements, "left", { w: 720, h: 405 });
    expect(left.map((e) => e.x)).toEqual([10, 10, 10]);
    const mid = alignElements([slide.elements[0]], "center", { w: 720, h: 405 });
    expect(mid[0].x).toBe(335);
    const dist = distributeElements(slide.elements, "h", { w: 720, h: 405 });
    expect(dist[1].x).toBeCloseTo(155, 1);
    expect(dist[2].x).toBe(300);
  });

  it("ordre Z, agrupar i clonar", () => {
    const front = reorder(slide, new Set(["a"]), "front");
    expect(front.elements.map((e) => e.id)).toEqual(["b", "c", "a"]);
    const back = reorder(slide, new Set(["c"]), "backward");
    expect(back.elements.map((e) => e.id)).toEqual(["a", "c", "b"]);
    const g = groupElements(slide, new Set(["a", "c"]));
    expect(g.slide.elements.map((e) => e.id)).toEqual(["b", "a", "c"]);
    expect(g.slide.elements.filter((e) => e.groupId === g.groupId)).toHaveLength(2);
    expect(ungroupElements(g.slide, new Set(["a"])).elements.every((e) => !e.groupId)).toBe(true);
    const cl = cloneElements(g.slide.elements, 10);
    expect(cl[1].id).not.toBe("a");
    expect(cl[1].groupId).toBe(cl[2].groupId);
    expect(cl[1].groupId).not.toBe(g.groupId);
    expect(cl[0].x).toBe(110);
  });

  it("taules: inserir, combinar, dividir i eliminar", () => {
    let t: TableElement = createTable(deck, 2, 3);
    expect(t.rows).toHaveLength(2);
    expect(t.rows[0].cells[0].fill?.type).toBe("solid");
    t = tableInsertRow(t, 1);
    expect(t.rows).toHaveLength(3);
    t = tableMerge(t, 0, 0, 1, 1);
    expect(t.rows[0].cells[0]).toMatchObject({ gridSpan: 2, rowSpan: 2 });
    expect(t.rows[1].cells[1].merged).toBe(true);
    t = tableSplit(t, 0, 0);
    expect(t.rows[0].cells[0].gridSpan).toBeUndefined();
    expect(t.rows[1].cells[1].merged).toBeUndefined();
    const t2 = tableDeleteCols(t, 0, 1)!;
    expect(t2.cols).toHaveLength(1);
  });

  it("capçalera i peu: número de diapositiva com a camp", () => {
    const d = { ...deck, slides: [...deck.slides, { id: "x", elements: [], layout: "titleContent" }] };
    const out = applyHeaderFooter(d, new Set(d.slides.map((s) => s.id)), { date: false, number: true, footer: true, footerText: "Clio", skipTitle: true });
    expect(out.slides[0].elements.some((e) => e.placeholder === "sldNum")).toBe(false);
    const num = out.slides[1].elements.find((e) => e.placeholder === "sldNum");
    expect(num && num.type === "text" && num.text?.paragraphs[0].runs[0].field).toBe("slidenum");
    expect(out.slides[1].elements.some((e) => e.placeholder === "ftr")).toBe(true);
  });
});
