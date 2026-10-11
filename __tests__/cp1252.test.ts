import { describe, it, expect } from "vitest";
import { decodeAmbEtiqueta, decodeWindows1252, esEtiquetaWindows1252 } from "@/lib/cp1252";

// Regressió: algunes versions de Node 22 descodifiquen "windows-1252" com a
// ISO-8859-1 pur (0x80 → U+0080). El descodificador propi no en depèn.
describe("decodeWindows1252", () => {
  it("rang 0x80–0x9F segons WHATWG (€, cometes tipogràfiques, Œ...)", () => {
    expect(decodeWindows1252(Uint8Array.from([0x80, 0x91, 0x92, 0x93, 0x94, 0x96, 0x97, 0x85, 0x8c]))).toBe("€‘’“”–—…Œ");
  });
  it("bytes no definits (0x81, 0x8d, 0x8f, 0x90, 0x9d) es mapen a ells mateixos", () => {
    expect(Array.from(decodeWindows1252(Uint8Array.from([0x81, 0x8d, 0x8f, 0x90, 0x9d]))).map((c) => c.codePointAt(0))).toEqual([0x81, 0x8d, 0x8f, 0x90, 0x9d]);
  });
  it("ASCII i Latin-1 alt sense canvis, i textos llargs", () => {
    expect(decodeWindows1252(Buffer.from("cafè l·l", "latin1"))).toBe("cafè l·l");
    const gran = new Uint8Array(100_000).fill(0x61);
    expect(decodeWindows1252(gran)).toHaveLength(100_000);
  });
  it("decodeAmbEtiqueta: iso-8859-1/latin1 són Windows-1252; utf-8 passa per TextDecoder", () => {
    expect(esEtiquetaWindows1252("ISO-8859-1")).toBe(true);
    expect(decodeAmbEtiqueta(Uint8Array.from([0x80]), "iso-8859-1")).toBe("€");
    expect(decodeAmbEtiqueta(Buffer.from("à", "utf-8"), "utf-8")).toBe("à");
    expect(() => decodeAmbEtiqueta(Uint8Array.from([0x61]), "no-existeix")).toThrow(RangeError);
  });
});
