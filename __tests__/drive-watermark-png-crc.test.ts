import sharp from "sharp";
import { describe, it, expect } from "vitest";
import { addPngTextChunk, extractTraceCandidates, pngTextChunks } from "@/lib/drive-watermark";
import { TRACE_MARKER, newTraceId } from "@/lib/drive-watermark-core";

// Regressió (revisió global): el marcador del PNG va seguit del CRC del fragment
// tEXt. Si el primer byte del CRC queia a [A-Z2-7], la cerca en brut no trobava
// l'identificador (test drive-watermark intermitent, ~1 de cada 8).
describe("traça en PNG amb CRC «alfabètic»", () => {
  it("es troba llegint els fragments tEXt per estructura", async () => {
    const png = await sharp({ create: { width: 8, height: 8, channels: 3, background: "#000" } }).png().toBuffer();
    let id = "";
    let marcat: Buffer | null = null;
    for (let i = 0; i < 5000 && !marcat; i++) {
      const cand = newTraceId();
      const out = addPngTextChunk(png, "Comment", `${TRACE_MARKER}${cand}`);
      const pos = out.indexOf(Buffer.from(`${TRACE_MARKER}${cand}`, "latin1")) + TRACE_MARKER.length + cand.length;
      if (/[A-Z2-7]/.test(String.fromCharCode(out[pos]))) {
        id = cand;
        marcat = out;
      }
    }
    expect(marcat).not.toBeNull();
    expect(pngTextChunks(marcat!)).toEqual([`Comment\n${TRACE_MARKER}${id}`]);
    const ex = await extractTraceCandidates(marcat!);
    expect(ex.candidates.map((c) => c.traceId)).toEqual([id]);
  });

  it("pngTextChunks ignora el que no és PNG", () => {
    expect(pngTextChunks(Buffer.from("%PDF-1.4"))).toEqual([]);
  });
});
