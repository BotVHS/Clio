import { describe, it, expect } from "vitest";
import { decodeText } from "@/lib/drive-preview";
import { encodeEditedText, hasUtf8Bom, isEditableTextEncoding } from "@/lib/drive-preview-content";

describe("encodeEditedText (desar text/CSV conservant l'encoding)", () => {
  it("UTF-8 sense info: sense BOM (comportament anterior)", () => {
    const buf = encodeEditedText("aà");
    expect(hasUtf8Bom(buf)).toBe(false);
    expect(buf.toString("utf-8")).toBe("aà");
  });

  it("UTF-8 amb BOM: el torna a afegir i fa round-trip", () => {
    const buf = encodeEditedText("col;preu\ncafè;1,5", "utf-8", true);
    expect(hasUtf8Bom(buf)).toBe(true);
    expect(decodeText(buf).text).toBe("col;preu\ncafè;1,5");
  });

  it("Windows-1252: conserva els bytes originals (inclòs €)", () => {
    const buf = encodeEditedText("català €", "windows-1252");
    expect(Array.from(buf)).toEqual([0x63, 0x61, 0x74, 0x61, 0x6c, 0xe0, 0x20, 0x80]);
    expect(decodeText(buf)).toEqual({ text: "català €", encoding: "windows-1252" });
  });

  it("Windows-1252 amb caràcters no representables: UTF-8 amb BOM", () => {
    const buf = encodeEditedText("hola 😀", "windows-1252");
    expect(hasUtf8Bom(buf)).toBe(true);
    expect(decodeText(buf).text).toBe("hola 😀");
  });

  it("UTF-16 LE/BE: BOM i round-trip", () => {
    for (const enc of ["utf-16le", "utf-16be"] as const) {
      const buf = encodeEditedText("Això", enc);
      expect(decodeText(buf)).toEqual({ text: "Això", encoding: enc });
    }
  });

  it("valida els encodings acceptats", () => {
    expect(isEditableTextEncoding("utf-8")).toBe(true);
    expect(isEditableTextEncoding("ebcdic")).toBe(false);
    expect(isEditableTextEncoding(3)).toBe(false);
  });
});
