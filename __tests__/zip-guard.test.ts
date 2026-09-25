/**
 * Tests de la protecció anti zip bomb (lib/zip-guard.ts), de l'extracció de
 * text endurida de lib/drive-ia.ts i del marge d'antiguitat de lib/drive-sync.ts.
 */
import { describe, it, expect, vi } from "vitest";
import JSZip from "jszip";
import * as XLSX from "xlsx";
import { assertSafeZip, checkZipSafety, isZipBuffer, ZipBombError } from "@/lib/zip-guard";

// drive-ia / drive-sync importen mòduls amb efectes (BD, cerca…): es mockegen
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
vi.mock("@/lib/drive-search", () => ({ indexDriveNode: vi.fn(), unindexDriveNode: vi.fn() }));
vi.mock("@/lib/drive-quota", () => ({ incrementUsed: vi.fn() }));
vi.mock("@/lib/embeddings", () => ({ generateEmbedding: vi.fn() }));
vi.mock("@/lib/drive-storage", () => ({
  readFile: vi.fn(), writeFile: vi.fn(), deleteFile: vi.fn(), resolvePhysicalPath: (p: string) => p,
}));
vi.mock("@/lib/logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

const MB = 1024 * 1024;

async function makeZip(files: Record<string, Buffer | string>, compression: "DEFLATE" | "STORE" = "DEFLATE"): Promise<Buffer> {
  const zip = new JSZip();
  for (const [name, data] of Object.entries(files)) zip.file(name, data);
  return zip.generateAsync({ type: "nodebuffer", compression, compressionOptions: { level: 9 } });
}

/** Falseja la mida descomprimida declarada (capçalera local i central directory). */
function lieAboutSizes(buf: Buffer, fakeSize: number): Buffer {
  const out = Buffer.from(buf);
  for (let i = 0; i < out.length - 4; i++) {
    if (out.readUInt32LE(i) === 0x04034b50) out.writeUInt32LE(fakeSize, i + 22); // local header
    if (out.readUInt32LE(i) === 0x02014b50) out.writeUInt32LE(fakeSize, i + 24); // central directory
  }
  return out;
}

describe("zip-guard", () => {
  it("isZipBuffer detecta la capçalera PK", async () => {
    expect(isZipBuffer(await makeZip({ "a.txt": "hola" }))).toBe(true);
    expect(isZipBuffer(Buffer.from("%PDF-1.7"))).toBe(false);
    expect(isZipBuffer(Buffer.alloc(0))).toBe(false);
  });

  it("accepta un zip normal i retorna el JSZip reutilitzable", async () => {
    const buf = await makeZip({ "content.xml": "<a>hola</a>", "b/c.txt": "x".repeat(1000) });
    const { zip, stats } = await assertSafeZip(buf);
    expect(stats.entries).toBe(2);
    expect(stats.uncompressedBytes).toBe(11 + 1000);
    expect(await zip.file("content.xml")!.async("string")).toBe("<a>hola</a>");
  });

  it("accepta entrades STORE", async () => {
    const buf = await makeZip({ "a.bin": Buffer.alloc(5000, 7) }, "STORE");
    const { stats } = await assertSafeZip(buf);
    expect(stats.uncompressedBytes).toBe(5000);
  });

  it("rebutja ràtio de compressió sospitosa (zip bomb)", async () => {
    const buf = await makeZip({ "bomb.xml": Buffer.alloc(30 * MB) });
    expect(buf.length).toBeLessThan(1 * MB);
    await expect(assertSafeZip(buf)).rejects.toBeInstanceOf(ZipBombError);
  });

  it("rebutja si el total descomprimit supera el límit", async () => {
    const buf = await makeZip({ "a.bin": Buffer.alloc(2 * MB, 1), "b.bin": Buffer.alloc(2 * MB, 2) });
    await expect(
      assertSafeZip(buf, { maxTotalUncompressed: 3 * MB, maxRatio: 1e9 })
    ).rejects.toThrow(/massa gran/);
  });

  it("detecta mides declarades falses (descompressió real)", async () => {
    const honest = await makeZip({ "bomb.xml": Buffer.alloc(30 * MB) });
    const liar = lieAboutSizes(honest, 1000);
    // Només amb les mides declarades passaria…
    await expect(assertSafeZip(liar, { verifyInflate: false })).resolves.toBeTruthy();
    // …però la verificació real ho atura
    await expect(assertSafeZip(liar)).rejects.toBeInstanceOf(ZipBombError);
  });

  it("rebutja massa entrades", async () => {
    const files: Record<string, string> = {};
    for (let i = 0; i < 20; i++) files[`f${i}.txt`] = "x";
    await expect(assertSafeZip(await makeZip(files), { maxEntries: 10 })).rejects.toThrow(/entrades/);
  });

  it("checkZipSafety no llança", async () => {
    const bad = await checkZipSafety(Buffer.from("no és un zip"));
    expect(bad.ok).toBe(false);
    const good = await checkZipSafety(await makeZip({ "a.txt": "hola" }));
    expect(good.ok).toBe(true);
  });
});

describe("drive-ia extractText (endurit)", () => {
  it("retorna null per a un docx que és una zip bomb", async () => {
    const { extractText } = await import("@/lib/drive-ia");
    const bomb = await makeZip({ "word/document.xml": Buffer.alloc(30 * MB) });
    const res = await extractText(
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document", bomb, "x.docx"
    );
    expect(res).toBeNull();
  });

  it("docxToHtml llança ZipBombError", async () => {
    const { docxToHtml } = await import("@/lib/drive-ia");
    const bomb = await makeZip({ "word/document.xml": Buffer.alloc(30 * MB) });
    await expect(docxToHtml(bomb)).rejects.toBeInstanceOf(ZipBombError);
  });

  it("limita les files llegides d'un xlsx", async () => {
    const { extractText } = await import("@/lib/drive-ia");
    const rows = Array.from({ length: 6000 }, (_, i) => [`fila${i}`, i]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), "Full1");
    const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
    const text = await extractText(
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buf, "x.xlsx"
    );
    expect(text).toContain("[Full1]");
    expect(text).toContain("fila0,0");
    expect(text).toContain("fila4999,4999");
    expect(text).not.toContain("fila5000");
  });

  it("extreu text d'un odt normal", async () => {
    const { extractText } = await import("@/lib/drive-ia");
    const odt = await makeZip({ "content.xml": "<office:text><text:p>Bon dia</text:p></office:text>" });
    expect(await extractText("application/vnd.oasis.opendocument.text", odt, "x.odt")).toBe("Bon dia");
  });

  it("retalla fitxers de text enormes", async () => {
    const { extractText } = await import("@/lib/drive-ia");
    const text = await extractText("text/plain", Buffer.alloc(3 * MB, "a"), "x.txt");
    expect(text!.length).toBe(1_000_000);
  });
});

describe("drive-sync: marge d'antiguitat", () => {
  it("no importa elements modificats fa menys de 2 minuts", async () => {
    const { isTooRecentForSync, SYNC_MIN_AGE_MS } = await import("@/lib/drive-sync");
    const now = 1_000_000_000;
    expect(SYNC_MIN_AGE_MS).toBe(120_000);
    expect(isTooRecentForSync(now - 1_000, now)).toBe(true);
    expect(isTooRecentForSync(now + 60_000, now)).toBe(true); // mtime futur
    expect(isTooRecentForSync(now - 121_000, now)).toBe(false);
  });
});
