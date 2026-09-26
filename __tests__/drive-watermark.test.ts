import { describe, it, expect } from "vitest";
import { PDFDocument, StandardFonts } from "pdf-lib";
import sharp from "sharp";
import {
  applyWatermark, extractTraceCandidates, addPngTextChunk, sniffKind, WatermarkUnsupportedError,
} from "@/lib/drive-watermark";
import { newTraceId } from "@/lib/drive-watermark-core";

const who = (traceId: string) => ({
  nom: "Núria Puig·l·là", email: "nuria@exemple.cat", ip: "83.45.12.9", date: new Date(), traceId,
});

async function samplePdf(): Promise<Buffer> {
  const d = await PDFDocument.create();
  const f = await d.embedFont(StandardFonts.Helvetica);
  d.addPage([612, 792]).drawText("Pressupost confidencial", { x: 50, y: 700, font: f });
  d.addPage([842, 595]).drawText("Annex", { x: 50, y: 500, font: f });
  d.setKeywords(["pressupost"]);
  return Buffer.from(await d.save());
}

describe("drive-watermark", () => {
  it("PDF: aplica la marca i en recupera la traça (metadades)", async () => {
    const orig = await samplePdf();
    const id = newTraceId();
    const out = await applyWatermark(orig, "application/pdf", who(id));
    expect(out.mime).toBe("application/pdf");
    const doc = await PDFDocument.load(out.buffer);
    expect(doc.getPageCount()).toBe(2);
    expect(doc.getKeywords()).toContain("pressupost"); // conserva les existents
    expect(doc.getKeywords()).toContain(`CLIO-TRACE:${id}`);
    const ex = await extractTraceCandidates(out.buffer);
    expect(ex.kind).toBe("pdf");
    expect(ex.candidates[0]).toEqual({ traceId: id, source: "metadata" });
    // L'original no porta cap traça
    expect((await extractTraceCandidates(orig)).candidates).toEqual([]);
  }, 60_000);

  it("PDF no vàlid → WatermarkUnsupportedError", async () => {
    await expect(applyWatermark(Buffer.from("%PDF-1.4 brossa"), "application/pdf", who(newTraceId())))
      .rejects.toBeInstanceOf(WatermarkUnsupportedError);
  });

  it.each([
    ["image/png", "png"],
    ["image/jpeg", "jpeg"],
    ["image/webp", "webp"],
  ] as const)("%s: marca visible + traça a les metadades", async (mime, fmt) => {
    const orig = await sharp({ create: { width: 640, height: 480, channels: 3, background: "#3366cc" } })[fmt]().toBuffer();
    const id = newTraceId();
    const out = await applyWatermark(orig, mime, who(id));
    expect(out.mime).toBe(mime);
    const meta = await sharp(out.buffer).metadata();
    expect(meta.width).toBe(640);
    expect(meta.height).toBe(480);
    // Els píxels han canviat (text en mosaic)
    const a = await sharp(orig).raw().toBuffer();
    const b = await sharp(out.buffer).raw().toBuffer();
    expect(a.equals(b)).toBe(false);
    const ex = await extractTraceCandidates(out.buffer);
    expect(ex.kind).toBe("image");
    expect(ex.candidates.map((c) => c.traceId)).toEqual([id]);
  }, 60_000);

  it("tipus no suportat", async () => {
    await expect(applyWatermark(Buffer.from("x"), "video/mp4", who(newTraceId()))).rejects.toBeInstanceOf(WatermarkUnsupportedError);
  });

  it("chunk tEXt PNG vàlid", async () => {
    const png = await sharp({ create: { width: 4, height: 4, channels: 3, background: "#fff" } }).png().toBuffer();
    const withText = addPngTextChunk(png, "Comment", "CLIO-TRACE:AAAAABBBBB");
    const meta = await sharp(withText).metadata();
    expect(meta.width).toBe(4);
    expect(sniffKind(withText)).toBe("image");
    expect(sniffKind(Buffer.from("hola"))).toBeNull();
  });
});
