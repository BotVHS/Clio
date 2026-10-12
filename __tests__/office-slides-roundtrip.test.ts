import { describe, it, expect } from "vitest";
import JSZip from "jszip";
import { readPresentation, writePresentation, blankPresentation } from "@/lib/office/slides/server";
import type { DeckModel, ImageElement, SlideElement, TableElement, TextElement, ShapeElement } from "@/lib/office/slides/model";
import { elementPlainText, textBodyPlain } from "@/lib/office/slides/model";

// PNG vermell 2×2
const PNG = "image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP4z8DAwMDAxMDAwMDAAAANHQEDasKb6QAAAABJRU5ErkJggg==";

async function samplePptx(): Promise<Buffer> {
  const P = (await import("pptxgenjs")).default;
  const p = new P();
  p.defineLayout({ name: "W", width: 10, height: 5.625 });
  p.layout = "W";
  const s1 = p.addSlide();
  s1.background = { color: "FFEECC" };
  s1.addText(
    [
      { text: "Hola ", options: { bold: true, fontSize: 28, color: "FF0000" } },
      { text: "món", options: { italic: true, underline: { style: "sng" }, fontSize: 28, color: "0000FF", breakLine: true } },
      { text: "Segona línia", options: { fontSize: 18, fontFace: "Georgia", bullet: true } },
    ],
    { x: 1, y: 0.5, w: 6, h: 1.5, align: "center", valign: "middle" },
  );
  s1.addShape("ellipse", { x: 7, y: 1, w: 2, h: 1, fill: { color: "00AA00" }, line: { color: "000000", width: 2 } });
  s1.addShape("rect", { x: 7, y: 3, w: 2, h: 1, fill: { color: "336699" }, rotate: 30 });
  s1.addImage({ data: PNG, x: 1, y: 2.5, w: 1, h: 1 });
  s1.addTable(
    [
      [{ text: "A1", options: { bold: true, fill: { color: "DDDDDD" } } }, { text: "B1" }],
      [{ text: "A2" }, { text: "B2", options: { color: "C00000" } }],
    ],
    { x: 3, y: 2.5, w: 3, colW: [1.5, 1.5], fontSize: 12, border: { type: "solid", pt: 1, color: "000000" } },
  );
  s1.addNotes("Notes del ponent");
  const s2 = p.addSlide();
  s2.addText("Diapositiva dos", { x: 0.5, y: 0.5, w: 5, h: 1, fontSize: 32 });
  s2.hidden = true;
  return (await p.write({ outputType: "nodebuffer" })) as Buffer;
}

const texts = (els: SlideElement[]) => els.filter((e): e is TextElement | ShapeElement => e.type === "text" || e.type === "shape");

describe("lector PPTX", () => {
  it("llegeix text amb format, formes, imatge, taula, notes, fons i diapositives ocultes", async () => {
    const buf = await samplePptx();
    const { deck, truncated, warnings } = await readPresentation(buf, "pptx", { mode: "edit" });
    expect(truncated).toBe(false);
    expect(Array.isArray(warnings)).toBe(true);
    expect(deck.widthPt).toBe(720);
    expect(deck.heightPt).toBe(405);
    expect(deck.slides).toHaveLength(2);
    const s1 = deck.slides[0];
    expect(s1.background).toEqual({ type: "solid", color: "#FFEECC" });
    expect(s1.notes).toBe("Notes del ponent");

    const tb = texts(s1.elements).find((e) => textBodyPlain(e.text).includes("Hola"))!;
    expect(tb).toBeTruthy();
    expect(tb.x).toBe(72);
    expect(tb.text!.vAlign).toBe("middle");
    const p0 = tb.text!.paragraphs[0];
    expect(p0.align).toBe("center");
    const hola = p0.runs.find((r) => r.text.startsWith("Hola"))!;
    expect(hola.bold).toBe(true);
    expect(hola.size).toBe(28);
    expect(hola.color).toBe("#FF0000");
    const mon = p0.runs.find((r) => r.text.includes("món"))!;
    expect(mon.italic).toBe(true);
    expect(mon.underline).toBe(true);
    const p1 = tb.text!.paragraphs[1];
    expect(p1.bullet).toBe("bullet");
    expect(p1.runs[0].font).toBe("Georgia");

    const ell = s1.elements.find((e) => e.type === "shape" && e.geometry === "ellipse") as ShapeElement;
    expect(ell.fill).toEqual({ type: "solid", color: "#00AA00" });
    expect(ell.line?.color).toBe("#000000");
    expect(ell.line?.width).toBe(2);
    const rot = s1.elements.find((e) => e.type === "shape" && e.geometry === "rect" && e.rotation) as ShapeElement;
    expect(rot.rotation).toBe(30);

    const img = s1.elements.find((e) => e.type === "image") as ImageElement;
    expect(img.src.startsWith("data:image/png;base64,")).toBe(true);
    expect(img.mediaRef).toMatch(/^ppt\/media\//);
    expect(img.w).toBe(72);

    const tbl = s1.elements.find((e) => e.type === "table") as TableElement;
    expect(tbl.cols).toEqual([108, 108]);
    expect(tbl.rows).toHaveLength(2);
    expect(textBodyPlain(tbl.rows[0].cells[0].text)).toBe("A1");
    expect(tbl.rows[0].cells[0].text.paragraphs[0].runs[0].bold).toBe(true);
    expect(tbl.rows[0].cells[0].fill).toEqual({ type: "solid", color: "#DDDDDD" });
    expect(tbl.rows[1].cells[1].text.paragraphs[0].runs[0].color).toBe("#C00000");

    expect(deck.slides[1].hidden).toBe(true);
    expect(elementPlainText(deck.slides[1].elements[0])).toBe("Diapositiva dos");
  });

  it("en mode previsualització redueix les imatges grans", async () => {
    const sharp = (await import("sharp")).default;
    const big = await sharp({ create: { width: 3000, height: 2000, channels: 3, background: "#3366AA" } }).jpeg().toBuffer();
    const P = (await import("pptxgenjs")).default;
    const p = new P();
    p.addSlide().addImage({ data: "image/jpeg;base64," + big.toString("base64"), x: 0, y: 0, w: 5, h: 3.3 });
    const buf = (await p.write({ outputType: "nodebuffer" })) as Buffer;
    const { deck } = await readPresentation(buf, "pptx", { mode: "preview" });
    const img = deck.slides[0].elements.find((e) => e.type === "image") as ImageElement;
    const data = Buffer.from(img.src.split(",")[1], "base64");
    const meta = await sharp(data).metadata();
    expect(Math.max(meta.width ?? 0, meta.height ?? 0)).toBeLessThanOrEqual(1600);
    expect(img.naturalW).toBe(3000);
  });
});

describe("escriptor PPTX (anada i tornada)", () => {
  it("conserva el contingut en escriure i tornar a llegir", async () => {
    const original = await samplePptx();
    const { deck } = await readPresentation(original, "pptx", { mode: "edit" });
    // El client envia src "" per a les imatges originals sense canvis
    for (const s of deck.slides) for (const el of s.elements) if (el.type === "image" && el.mediaRef) el.src = "";
    deck.slides[0].transition = { type: "push", dir: "l", durationMs: 900 };
    const firstText = texts(deck.slides[0].elements)[0];
    firstText.animation = { type: "fade", durationMs: 600, order: 0, trigger: "click" };
    deck.slides[0].elements.push({
      type: "shape", id: "g1", x: 10, y: 10, w: 100, h: 50, geometry: "roundRect",
      fill: { type: "gradient", kind: "linear", angle: 45, stops: [{ pos: 0, color: "#FF0000" }, { pos: 1, color: "#0000FF" }] },
      shadow: { color: "#000000", alpha: 0.5, blur: 4, dist: 3, angle: 45 },
      text: { paragraphs: [{ runs: [{ text: "Degradat", bold: true, size: 20, color: "#FFFFFF", font: "Arial" }, { text: "\nsegona", size: 12, strike: true }], align: "right" }, { bullet: "number", bulletScheme: "romanUcPeriod", runs: [{ text: "punt", highlight: "#FFFF00", baseline: 30 }] }], vAlign: "bottom" },
    });

    const out = await writePresentation(deck, original);
    const zip = await JSZip.loadAsync(out);
    expect(zip.file("ppt/presentation.xml")).toBeTruthy();
    const back = (await readPresentation(out, "pptx", { mode: "edit" })).deck;
    expect(back.slides).toHaveLength(2);
    const s1 = back.slides[0];
    expect(s1.background).toEqual({ type: "solid", color: "#FFEECC" });
    expect(s1.notes).toBe("Notes del ponent");
    expect(back.slides[1].hidden).toBe(true);
    expect(s1.transition).toMatchObject({ type: "push", dir: "l", durationMs: 900 });

    const tb = texts(s1.elements).find((e) => textBodyPlain(e.text).includes("Hola"))!;
    expect(tb.animation).toMatchObject({ type: "fade", durationMs: 600 });
    const hola = tb.text!.paragraphs[0].runs.find((r) => r.text.startsWith("Hola"))!;
    expect(hola).toMatchObject({ bold: true, size: 28, color: "#FF0000" });
    expect(tb.text!.paragraphs[1].bullet).toBe("bullet");

    const g = s1.elements.find((e) => e.type === "shape" && e.geometry === "roundRect") as ShapeElement;
    expect(g.fill?.type).toBe("gradient");
    expect(g.shadow?.blur).toBe(4);
    expect(g.text?.vAlign).toBe("bottom");
    const runs = g.text!.paragraphs[0].runs;
    expect(runs.map((r) => r.text).join("")).toBe("Degradat\nsegona");
    expect(runs[runs.length - 1].strike).toBe(true);
    expect(g.text!.paragraphs[1]).toMatchObject({ bullet: "number", bulletScheme: "romanUcPeriod" });
    expect(g.text!.paragraphs[1].runs[0]).toMatchObject({ highlight: "#FFFF00", baseline: 30 });

    const img = s1.elements.find((e) => e.type === "image") as ImageElement;
    expect(img.src.startsWith("data:image/png")).toBe(true);
    const tbl = s1.elements.find((e) => e.type === "table") as TableElement;
    expect(textBodyPlain(tbl.rows[1].cells[1].text)).toBe("B2");
    expect(tbl.rows[0].cells[0].fill).toEqual({ type: "solid", color: "#DDDDDD" });
    const rot = s1.elements.find((e) => e.type === "shape" && e.rotation) as ShapeElement;
    expect(rot.rotation).toBe(30);
  });

  it("escriu taules combinades, grups, imatges noves i SVG", async () => {
    const svg = "data:image/svg+xml;base64," + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="red"/></svg>').toString("base64");
    const deck: DeckModel = {
      widthPt: 720, heightPt: 540,
      slides: [{
        id: "s1",
        elements: [
          { type: "image", id: "i1", x: 10, y: 10, w: 50, h: 50, src: "data:" + PNG, crop: { l: 0.1, t: 0, r: 0, b: 0.2 } },
          { type: "image", id: "i2", x: 100, y: 10, w: 50, h: 50, src: svg, svg: true },
          { type: "shape", id: "a", x: 0, y: 100, w: 50, h: 50, geometry: "star5", groupId: "G", fill: { type: "solid", color: "#FFC000" } },
          { type: "shape", id: "b", x: 60, y: 100, w: 50, h: 50, geometry: "heart", groupId: "G", fill: { type: "solid", color: "#C00000" } },
          {
            type: "table", id: "t", x: 200, y: 200, w: 200, h: 60, cols: [100, 100],
            rows: [
              { h: 30, cells: [{ text: { paragraphs: [{ runs: [{ text: "Combinada" }] }] }, gridSpan: 2 }, { text: { paragraphs: [{ runs: [] }] }, merged: true }] },
              { h: 30, cells: [{ text: { paragraphs: [{ runs: [{ text: "x" }] }] } }, { text: { paragraphs: [{ runs: [{ text: "y" }] }] }, borders: { b: { color: "#FF0000", width: 2 } } }] },
            ],
          },
        ],
      }],
    };
    const out = await writePresentation(deck);
    const back = (await readPresentation(out, "pptx", { mode: "edit" })).deck;
    expect(back.heightPt).toBe(540);
    const els = back.slides[0].elements;
    const imgs = els.filter((e) => e.type === "image") as ImageElement[];
    expect(imgs).toHaveLength(2);
    expect(imgs[0].crop?.l).toBeCloseTo(0.1);
    expect(imgs[1].src.startsWith("data:image/svg+xml")).toBe(true);
    const grouped = els.filter((e) => e.groupId);
    expect(grouped).toHaveLength(2);
    expect(grouped[0].groupId).toBe(grouped[1].groupId);
    expect(grouped[1].x).toBeCloseTo(60);
    const tbl = els.find((e) => e.type === "table") as TableElement;
    expect(tbl.rows[0].cells[0].gridSpan).toBe(2);
    expect(tbl.rows[0].cells[1].merged).toBe(true);
    expect(tbl.rows[1].cells[1].borders?.b).toEqual({ color: "#FF0000", width: 2 });
  });

  it("crea una presentació en blanc 16:9", async () => {
    const buf = await blankPresentation();
    const { deck } = await readPresentation(buf, "pptx", { mode: "edit" });
    expect(deck.widthPt).toBe(720);
    expect(deck.heightPt).toBe(405);
    expect(deck.slides).toHaveLength(1);
    expect(deck.slides[0].elements.some((e) => e.placeholder === "ctrTitle")).toBe(true);
  });
});
