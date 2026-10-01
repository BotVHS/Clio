import { describe, it, expect } from "vitest";
import { mapaDe, pleATornsEstadistics, regidorDelSegment, tornsEfectius } from "@/lib/municipi-grups";

const segs = [
  { start: 0, end: 2, speaker: "SPEAKER_00", text: "Bon dia." },
  { start: 2.5, end: 5, speaker: "SPEAKER_00", text: "Comencem el ple." },
  { start: 5.2, end: 8, speaker: "SPEAKER_01", text: "Gràcies alcaldessa." },
  { start: 8.5, end: 10, speaker: "SPEAKER_02", text: "Bona tarda." },
];

describe("regidorDelSegment", () => {
  it("la correcció per segment té prioritat; \"\" força no identificat", () => {
    expect(regidorDelSegment(0, segs[0], { SPEAKER_00: "r1" }, {})).toBe("r1");
    expect(regidorDelSegment(0, segs[0], { SPEAKER_00: "r1" }, { "0": "r2" })).toBe("r2");
    expect(regidorDelSegment(0, segs[0], { SPEAKER_00: "r1" }, { "0": "" })).toBeNull();
    expect(regidorDelSegment(2, segs[2], {}, {})).toBeNull();
  });
});

describe("tornsEfectius", () => {
  it("fusiona parlants diferents assignats al mateix regidor", () => {
    const t = tornsEfectius(segs, { SPEAKER_00: "r1", SPEAKER_02: "r2" }, { "2": "r1" });
    expect(t.map((x) => [x.regidorId, x.segments])).toEqual([["r1", [0, 1, 2]], ["r2", [3]]]);
    expect(t[0].paraules).toBe(7);
  });

  it("sense assignacions agrupa per parlant de la diarització", () => {
    const t = tornsEfectius(segs, {}, {});
    expect(t).toHaveLength(3);
    expect(t[0].regidorId).toBeNull();
  });
});

describe("pleATornsEstadistics", () => {
  it("compta els parlants sense assignar", () => {
    const r = pleATornsEstadistics({ idioma: "ca", model: null, diaritzat: true, segments: segs }, { SPEAKER_00: "r1" }, {});
    expect(r.parlantsSenseAssignar).toBe(2);
    expect(r.torns[0]).toEqual({ s: 0, e: 5, r: "r1", k: "SPEAKER_00", p: 5 });
  });
});

describe("mapaDe", () => {
  it("descarta valors que no són text", () => {
    expect(mapaDe({ a: "x", b: 3, c: null })).toEqual({ a: "x" });
    expect(mapaDe(["x"])).toEqual({});
  });
});
