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
    expect(r.torns[0]).toEqual({ s: 0, e: 5, r: "r1", k: "SPEAKER_00", p: 5, g: null });
  });
});

describe("mapaDe", () => {
  it("descarta valors que no són text", () => {
    expect(mapaDe({ a: "x", b: 3, c: null })).toEqual({ a: "x" });
    expect(mapaDe(["x"])).toEqual({});
  });
});

import { composicioEnData, dataReferenciaPle, grupEnData, GRUP_NO_ADSCRIT, regidorActiuEnData, regidorsPerData, type Regidor } from "@/lib/municipi-grups";
import { formatPeriode, periodeDiferentDeData, periodeEfectiu } from "@/lib/municipi-plens";

const base: Regidor = {
  id: "x", grupId: "g1", nom: "X", rol: "REGIDOR", carrec: null, portaveu: false, delegacions: null, foto: null, email: null,
  actiu: true, ordre: 0, noAdscrit: false, dataAlta: null, dataBaixa: null, motiuBaixa: null, substitueixId: null, adscripcions: [],
};
const d = (s: string) => new Date(`${s}T12:00:00Z`);

describe("historial del consistori", () => {
  it("relleu: actiu només dins del seu període", () => {
    const sortint = { ...base, id: "a", actiu: false, dataBaixa: "2026-03-01T00:00:00.000Z" };
    const entrant = { ...base, id: "b", dataAlta: "2026-03-01T00:00:00.000Z", substitueixId: "a" };
    expect(regidorActiuEnData(sortint, d("2026-02-28"))).toBe(true);
    expect(regidorActiuEnData(sortint, d("2026-03-01"))).toBe(false);
    expect(regidorActiuEnData(entrant, d("2026-02-28"))).toBe(false);
    expect(regidorActiuEnData(entrant, d("2026-03-02"))).toBe(true);
    expect(regidorsPerData([sortint, entrant], d("2026-01-10")).enCarrec.map((r) => r.id)).toEqual(["a"]);
    // L'acta es manté: 1 escó del grup abans i després del relleu
    expect(composicioEnData([sortint, entrant], d("2026-01-10"))).toEqual({ g1: 1 });
    expect(composicioEnData([sortint, entrant], d("2026-05-10"))).toEqual({ g1: 1 });
  });

  it("pas a no adscrit: el grup depèn de la data", () => {
    const r: Regidor = {
      ...base, grupId: null, noAdscrit: true,
      adscripcions: [
        { id: "1", grupId: "g1", tipus: "GRUP", desde: null, fins: "2026-04-01T00:00:00.000Z", notes: null },
        { id: "2", grupId: null, tipus: "NO_ADSCRIT", desde: "2026-04-01T00:00:00.000Z", fins: null, notes: null },
      ],
    };
    expect(grupEnData(r, d("2026-03-31"))).toBe("g1");
    expect(grupEnData(r, d("2026-04-01"))).toBe(GRUP_NO_ADSCRIT);
    expect(grupEnData(r, null)).toBe(GRUP_NO_ADSCRIT);
    expect(grupEnData(base, d("2020-01-01"))).toBe("g1");
  });

  it("data de referència i període", () => {
    expect(dataReferenciaPle({ dataPle: null, periodeAny: 2026, periodeMes: 8 })?.toISOString()).toBe("2026-08-15T12:00:00.000Z");
    const ple = { dataPle: "2026-07-30T12:00:00.000Z", periodeAny: 2026, periodeMes: 8 };
    expect(periodeEfectiu(ple)).toEqual({ any: 2026, mes: 8 });
    expect(periodeDiferentDeData(ple)).toBe(true);
    expect(periodeEfectiu({ dataPle: "2026-07-30T12:00:00.000Z", periodeAny: null, periodeMes: null })).toEqual({ any: 2026, mes: 7 });
    expect(formatPeriode({ any: 2026, mes: 8 })).toBe("agost 2026");
  });
});
