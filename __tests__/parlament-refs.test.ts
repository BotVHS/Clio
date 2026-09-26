import { describe, it, expect } from "vitest";
import { extractParlamentRefs, normalizeTram, normalizeRegistre, formatBopc, formatDspc, hasRefs } from "@/lib/parlament-refs";

describe("normalizeTram", () => {
  it("normalitza i omple a 5 xifres", () => {
    expect(normalizeTram("tram. 255-8/15")).toBe("255-00008/15");
    expect(normalizeTram("250 - 00123 / 15")).toBe("250-00123/15");
    expect(normalizeTram("250-00123/15")).toBe("250-00123/15");
    expect(normalizeTram("sense número")).toBeNull();
    expect(normalizeTram(null)).toBeNull();
  });
});

describe("extractParlamentRefs", () => {
  const text = `Tram. 250-00123/15 i tram. 255-00008/15. També 250-00123/15 (repetit).
  Publicat al BOPC 345, p. 12 i al BOPC núm. 346. Butlletí Oficial del Parlament de Catalunya núm. 400.
  Debat: DSPC-P 45, DSPC-C 123 i DSPC núm. 7.
  Reg. 12345 / Coneixement: Mesa. Número de registre 67890. Ref.: 250SOS18062500001.`;
  const r = extractParlamentRefs(text);

  it("trams sense duplicats", () => {
    expect(r.trams).toEqual(["250-00123/15", "255-00008/15"]);
  });
  it("BOPC amb pàgina opcional", () => {
    expect(r.bopc.map(formatBopc)).toEqual(["BOPC 345, p. 12", "BOPC 346", "BOPC 400"]);
  });
  it("DSPC amb sèrie", () => {
    expect(r.dspc.map(formatDspc)).toEqual(["DSPC-P 45", "DSPC-C 123", "DSPC 7"]);
  });
  it("registres i codis de referència", () => {
    expect(r.registres).toEqual(["12345", "67890", "250SOS18062500001"]);
  });
  it("no confon dates ni números llargs amb trams", () => {
    const x = extractParlamentRefs("Data 2026-00001/15 i 1250-00001/150 i telèfon 93-555/12");
    expect(x.trams).toEqual([]);
    expect(hasRefs(extractParlamentRefs("text sense res"))).toBe(false);
    expect(hasRefs(extractParlamentRefs(""))).toBe(false);
  });
  it("normalizeRegistre", () => {
    expect(normalizeRegistre(" 250sos 1806 ")).toBe("250SOS1806");
    expect(normalizeRegistre("  ")).toBeNull();
  });
});
