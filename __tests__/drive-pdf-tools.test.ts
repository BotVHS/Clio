import { describe, it, expect } from "vitest";
import { PDFDocument, StandardFonts } from "pdf-lib";
import sharp from "sharp";
import {
  parsePageRanges,
  mergePdfs,
  splitPdf,
  extractPages,
  rotatePdf,
  imagesToPdf,
  outputPdfName,
  pagesLabel,
  PdfToolError,
  A4_PT,
  parsePdfOpInput,
  classifySource,
} from "@/lib/drive-pdf-tools";
import { isScanImageMagic, parseRotations } from "@/lib/drive-scan";

/** PDF de `n` pàgines; cada pàgina té una amplada diferent per identificar-la (100 + i) */
async function makePdf(n: number, tag = 0): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 1; i <= n; i++) {
    const p = doc.addPage([100 + i + tag * 100, 200]);
    p.drawText(`p${i}`, { x: 10, y: 100, size: 12, font });
  }
  return Buffer.from(await doc.save());
}

async function widths(bytes: Uint8Array): Promise<number[]> {
  const doc = await PDFDocument.load(bytes);
  return doc.getPages().map((p) => Math.round(p.getWidth()));
}

describe("parsePageRanges", () => {
  it("interpreta grups, rangs oberts i invertits", () => {
    expect(parsePageRanges("1-3,5", 10)).toEqual([[1, 2, 3], [5]]);
    expect(parsePageRanges(" 8- ", 10)).toEqual([[8, 9, 10]]);
    expect(parsePageRanges("-2", 10)).toEqual([[1, 2]]);
    expect(parsePageRanges("3-1", 10)).toEqual([[3, 2, 1]]);
    expect(parsePageRanges("", 10)).toBeNull();
    expect(parsePageRanges("tot", 10)).toBeNull();
  });
  it("rebutja formats invàlids i pàgines fora de rang", () => {
    expect(() => parsePageRanges("a-b", 5)).toThrow(PdfToolError);
    expect(() => parsePageRanges("0", 5)).toThrow(/no existeix/);
    expect(() => parsePageRanges("2-9", 5)).toThrow(/no existeix/);
    expect(() => parsePageRanges("-", 5)).toThrow(PdfToolError);
  });
});

describe("mergePdfs", () => {
  it("fusiona en l'ordre donat", async () => {
    const a = await makePdf(2, 0); // 101, 102
    const b = await makePdf(3, 1); // 201, 202, 203
    const out = await mergePdfs([{ kind: "pdf", bytes: b }, { kind: "pdf", bytes: a }]);
    expect(await widths(out)).toEqual([201, 202, 203, 101, 102]);
  });
  it("accepta imatges com a pàgines A4", async () => {
    const png = await sharp({ create: { width: 300, height: 400, channels: 3, background: "#ff0000" } }).png().toBuffer();
    const out = await mergePdfs([{ kind: "pdf", bytes: await makePdf(1) }, { kind: "image", bytes: png }]);
    const w = await widths(out);
    expect(w).toEqual([101, Math.round(A4_PT.width)]);
  });
  it("rebutja fitxers que no són PDF", async () => {
    await expect(mergePdfs([{ kind: "pdf", bytes: Buffer.from("hola"), label: "x.pdf" }])).rejects.toThrow(/no és un PDF/);
  });
});

describe("splitPdf / extractPages / rotatePdf", () => {
  it("divideix per grups i per pàgina", async () => {
    const src = await makePdf(5);
    const parts = await splitPdf(src, "1-3,5");
    expect(parts.map((p) => p.pages)).toEqual([[1, 2, 3], [5]]);
    expect(await widths(parts[0].bytes)).toEqual([101, 102, 103]);
    expect(await widths(parts[1].bytes)).toEqual([105]);
    const each = await splitPdf(src, "");
    expect(each).toHaveLength(5);
  });
  it("extreu pàgines en un sol PDF", async () => {
    const { bytes, pages } = await extractPages(await makePdf(5), "4,1-2");
    expect(pages).toEqual([4, 1, 2]);
    expect(await widths(bytes)).toEqual([104, 101, 102]);
  });
  it("gira només les pàgines indicades", async () => {
    const out = await rotatePdf(await makePdf(3), 90, "2");
    const doc = await PDFDocument.load(out);
    expect(doc.getPages().map((p) => p.getRotation().angle)).toEqual([0, 90, 0]);
    const all = await rotatePdf(out, -90);
    const doc2 = await PDFDocument.load(all);
    expect(doc2.getPages().map((p) => p.getRotation().angle)).toEqual([270, 0, 270]);
    await expect(rotatePdf(out, 45)).rejects.toThrow(PdfToolError);
  });
});

describe("imagesToPdf", () => {
  it("una pàgina A4 per imatge, orientació segons la imatge", async () => {
    const portrait = await sharp({ create: { width: 3000, height: 4000, channels: 3, background: "#ffffff" } }).jpeg().toBuffer();
    const landscape = await sharp({ create: { width: 800, height: 400, channels: 4, background: { r: 0, g: 0, b: 255, alpha: 0.5 } } }).png().toBuffer();
    const out = await imagesToPdf([portrait, landscape], { greyscale: true, normalize: true });
    const doc = await PDFDocument.load(out);
    const sizes = doc.getPages().map((p) => [Math.round(p.getWidth()), Math.round(p.getHeight())]);
    expect(sizes).toEqual([
      [Math.round(A4_PT.width), Math.round(A4_PT.height)],
      [Math.round(A4_PT.height), Math.round(A4_PT.width)],
    ]);
  });
  it("aplica el gir manual (vertical → apaïsat)", async () => {
    const portrait = await sharp({ create: { width: 400, height: 800, channels: 3, background: "#00ff00" } }).png().toBuffer();
    const out = await imagesToPdf([portrait], { perImage: [{ rotate: 90 }] });
    const p = (await PDFDocument.load(out)).getPage(0);
    expect(p.getWidth()).toBeGreaterThan(p.getHeight());
  });
  it("error entenedor amb imatges il·legibles", async () => {
    await expect(imagesToPdf([Buffer.from("no-image")])).rejects.toThrow(/no es pot llegir/);
  });
});

describe("parsePdfOpInput / classifySource / escàner", () => {
  it("valida cada operació", () => {
    expect(parsePdfOpInput("fusionar", { nodeIds: ["a", "b"], nom: " X " })).toEqual({ op: "fusionar", nodeIds: ["a", "b"], nom: "X" });
    expect(() => parsePdfOpInput("fusionar", { nodeIds: ["a"] })).toThrow(/dos fitxers/);
    expect(() => parsePdfOpInput("fusionar", { nodeIds: ["../x", "b"] })).toThrow(/invàlid/);
    expect(parsePdfOpInput("dividir", { nodeId: "a", rangs: "1-2" })).toMatchObject({ mode: "separar", rangs: "1-2" });
    expect(() => parsePdfOpInput("dividir", { nodeId: "a", mode: "extreure" })).toThrow(/pàgines/);
    expect(parsePdfOpInput("rotar", { nodeId: "a", angle: -90 })).toMatchObject({ angle: 270 });
    expect(() => parsePdfOpInput("rotar", { nodeId: "a", angle: 45 })).toThrow(/angle/);
    expect(parsePdfOpInput("comprimir", { nodeId: "a", nivell: "xx" })).toMatchObject({ nivell: "mitjana", greyscale: false });
    expect(parsePdfOpInput("imatges-a-pdf", { nodeIds: ["a"], greyscale: true, parentId: "p1" })).toMatchObject({ greyscale: true, parentId: "p1" });
  });
  it("classifica fonts", () => {
    expect(classifySource("application/pdf", "x")).toBe("pdf");
    expect(classifySource(null, "a.PDF")).toBe("pdf");
    expect(classifySource("image/jpeg", "a")).toBe("image");
    expect(classifySource("image/svg+xml", "a.svg")).toBe("other");
    expect(classifySource("text/plain", "a.txt")).toBe("other");
  });
  it("bytes màgics i girs de l'escàner", async () => {
    const png = await sharp({ create: { width: 4, height: 4, channels: 3, background: "#fff" } }).png().toBuffer();
    const jpg = await sharp(png).jpeg().toBuffer();
    const webp = await sharp(png).webp().toBuffer();
    expect([png, jpg, webp].every(isScanImageMagic)).toBe(true);
    expect(isScanImageMagic(Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>"))).toBe(false);
    expect(parseRotations("[90,-90,45,\"x\"]", 5)).toEqual([90, 270, 0, 0, 0]);
    expect(parseRotations("brossa", 2)).toEqual([0, 0]);
  });
});

describe("noms", () => {
  it("genera noms .pdf nets", () => {
    expect(outputPdfName("Informe final.docx", "x")).toBe("Informe final.pdf");
    expect(outputPdfName("", "Escaneig")).toBe("Escaneig.pdf");
    expect(outputPdfName("a/b:c", "x")).toBe("a_b_c.pdf");
    expect(pagesLabel([1, 2, 3])).toBe("p1-3");
    expect(pagesLabel([5])).toBe("p5");
    expect(pagesLabel([1, 3])).toBe("p1,3");
  });
});
