import { describe, it, expect } from "vitest";
import { chunkText, normalizeChunkText } from "@/lib/drive-chunks";

function sentences(n: number): string {
  return Array.from({ length: n }, (_, i) => `Aquesta és la frase número ${i} del document de prova.`).join(" ");
}

describe("normalizeChunkText", () => {
  it("col·lapsa espais i línies buides", () => {
    expect(normalizeChunkText("  a\t\tb \r\n\r\n\r\n\nc  ")).toBe("a b\n\nc");
  });
});

describe("chunkText", () => {
  it("text buit → cap fragment", () => {
    expect(chunkText("")).toEqual([]);
    expect(chunkText("   \n\n ")).toEqual([]);
  });

  it("text curt → un sol fragment", () => {
    expect(chunkText("Hola món.")).toEqual(["Hola món."]);
  });

  it("respecta la mida màxima i cobreix tot el text", () => {
    const text = sentences(200);
    const chunks = chunkText(text, { size: 1500, overlap: 200 });
    expect(chunks.length).toBeGreaterThan(1);
    for (const c of chunks) expect(c.length).toBeLessThanOrEqual(1500);
    // Cada frase apareix en algun fragment
    for (let i = 0; i < 200; i += 17) {
      expect(chunks.some((c) => c.includes(`frase número ${i} del`))).toBe(true);
    }
    expect(chunks[chunks.length - 1].endsWith("frase número 199 del document de prova.")).toBe(true);
  });

  it("talla en finals de frase (no a mitja paraula)", () => {
    const chunks = chunkText(sentences(100), { size: 500, overlap: 100 });
    for (const c of chunks.slice(0, -1)) expect(c.endsWith(".")).toBe(true);
    for (const c of chunks) expect(c.startsWith("Aquesta")).toBe(true);
  });

  it("prefereix els salts de paràgraf", () => {
    const p1 = "A".repeat(10) + " " + "primer paràgraf ".repeat(20).trim() + ".";
    const p2 = "Segon paràgraf. " + "text ".repeat(100);
    const chunks = chunkText(`${p1}\n\n${p2}`, { size: 450, overlap: 0 });
    expect(chunks[0]).toBe(p1);
    expect(chunks[1].startsWith("Segon paràgraf.")).toBe(true);
  });

  it("fragments consecutius es solapen", () => {
    const chunks = chunkText(sentences(60), { size: 600, overlap: 200 });
    for (let i = 1; i < chunks.length; i++) {
      const tail = chunks[i - 1].slice(-60);
      const firstSentence = chunks[i].split(". ")[0];
      expect(chunks[i - 1].includes(firstSentence) || chunks[i].includes(tail)).toBe(true);
    }
  });

  it("text sense espais: talla en sec i avança", () => {
    const chunks = chunkText("x".repeat(3200), { size: 1000, overlap: 200 });
    expect(chunks.length).toBeGreaterThanOrEqual(4);
    for (const c of chunks) expect(c.length).toBeLessThanOrEqual(1000);
  });

  it("limita el nombre de fragments", () => {
    const chunks = chunkText(sentences(5000), { size: 200, overlap: 50, maxChunks: 7 });
    expect(chunks).toHaveLength(7);
  });
});
