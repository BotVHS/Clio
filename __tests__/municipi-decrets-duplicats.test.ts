import { describe, it, expect } from "vitest";
import { createHash } from "crypto";
import { empremtaDecret, normalitzaTextDecret, parseIdsEsborrat, MAX_IDS_ESBORRAT } from "@/lib/municipi-decrets-duplicats";

const sha = (s: string | Buffer) => createHash("sha256").update(s).digest("hex");

describe("normalitzaTextDecret", () => {
  it("col·lapsa espais ASCII i treu els dels extrems", () => {
    expect(normalitzaTextDecret("  Decret\n\n 12/2026\t\r\nde  l'alcaldia  ")).toBe("Decret 12/2026 de l'alcaldia");
    expect(normalitzaTextDecret("\n\t a \r\n b \f")).toBe("a b");
  });
  it("no toca majúscules ni espais no ASCII (com la migració SQL)", () => {
    expect(normalitzaTextDecret("Àrea d'Urbanisme")).toBe("Àrea d'Urbanisme");
  });
});

describe("empremtaDecret", () => {
  const buf = Buffer.from("bytes del pdf");
  it("el mateix text amb salts de línia diferents dona la mateixa empremta", () => {
    expect(empremtaDecret("Decret 1/2026\nAprovo", Buffer.from("a"))).toBe(empremtaDecret("  Decret 1/2026   Aprovo\n", Buffer.from("b")));
  });
  it("text diferent dona empremta diferent", () => {
    expect(empremtaDecret("Decret 1/2026", buf)).not.toBe(empremtaDecret("Decret 2/2026", buf));
  });
  it("és el SHA-256 del text normalitzat (el mateix que calcula la migració)", () => {
    expect(empremtaDecret(" a\n b ", buf)).toBe(sha("a b"));
  });
  it("sense text, usa els bytes del fitxer (els escanejats no col·lideixen)", () => {
    expect(empremtaDecret("  \n ", buf)).toBe(sha(buf));
    expect(empremtaDecret("", Buffer.from("x"))).not.toBe(empremtaDecret("", Buffer.from("y")));
  });
});

describe("parseIdsEsborrat", () => {
  it("accepta ids vàlids i treu repetits", () => {
    expect(parseIdsEsborrat(["abc", "abc", "d_e-1"])).toEqual(["abc", "d_e-1"]);
  });
  it("rebutja entrades buides, massa llargues o amb tipus incorrectes", () => {
    expect(parseIdsEsborrat([])).toBeNull();
    expect(parseIdsEsborrat("abc")).toBeNull();
    expect(parseIdsEsborrat([1])).toBeNull();
    expect(parseIdsEsborrat(["a b"])).toBeNull();
    expect(parseIdsEsborrat(Array.from({ length: MAX_IDS_ESBORRAT + 1 }, (_, i) => `id${i}`))).toBeNull();
  });
});
