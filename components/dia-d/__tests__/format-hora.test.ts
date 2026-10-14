import { describe, expect, it } from "vitest";
import { fmtHora, normalitzaHora } from "../format";

describe("normalitzaHora (hores sempre en 24 h)", () => {
  it("accepta formes curtes habituals", () => {
    expect(normalitzaHora("9")).toBe("09:00");
    expect(normalitzaHora("930")).toBe("09:30");
    expect(normalitzaHora("2000")).toBe("20:00");
    expect(normalitzaHora("9.30")).toBe("09:30");
    expect(normalitzaHora("9h")).toBe("09:00");
    expect(normalitzaHora(" 08:15 ")).toBe("08:15");
    expect(normalitzaHora("0")).toBe("00:00");
  });
  it("rebutja hores impossibles o ambigües", () => {
    expect(normalitzaHora("24:00")).toBeNull();
    expect(normalitzaHora("2060")).toBeNull();
    expect(normalitzaHora("20:5")).toBeNull();
    expect(normalitzaHora("8 PM")).toBeNull();
    expect(normalitzaHora("")).toBeNull();
  });
});

describe("fmtHora", () => {
  it("mostra la mitjanit com a 00:xx (mai 24:xx ni AM/PM)", () => {
    expect(fmtHora("2026-10-13T22:05:00Z")).toBe("00:05");
    expect(fmtHora("2026-10-14T18:30:00Z")).toBe("20:30");
  });
});
