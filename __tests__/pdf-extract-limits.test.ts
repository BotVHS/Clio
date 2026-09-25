/**
 * Tests de les opcions de límit (pàgines / temps) d'extractAllPdfText.
 */
import { describe, it, expect } from "vitest";
import { jsPDF } from "jspdf";
import { extractAllPdfText } from "@/lib/pdf-extract";

function makePdf(pages: number): Buffer {
  const doc = new jsPDF();
  for (let i = 1; i <= pages; i++) {
    if (i > 1) doc.addPage();
    doc.text(`Pagina numero ${i}`, 10, 10);
  }
  return Buffer.from(doc.output("arraybuffer"));
}

describe("extractAllPdfText", () => {
  it("sense opcions llegeix tot el document (compatibilitat)", async () => {
    const text = await extractAllPdfText(makePdf(5));
    expect(text).toContain("Pagina numero 1");
    expect(text).toContain("Pagina numero 5");
  }, 30_000);

  it("maxPages limita les pàgines llegides", async () => {
    const text = await extractAllPdfText(makePdf(5), { maxPages: 2, timeoutMs: 20_000 });
    expect(text).toContain("Pagina numero 2");
    expect(text).not.toContain("Pagina numero 3");
  }, 30_000);

  it("timeoutMs rebutja si l'extracció s'allarga", async () => {
    await expect(extractAllPdfText(makePdf(200), { timeoutMs: 1 })).rejects.toThrow(/timed out/);
  }, 30_000);
});
