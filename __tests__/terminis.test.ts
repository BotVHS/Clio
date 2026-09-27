import { describe, it, expect } from "vitest";
import {
  dueRecordatori,
  madridToUtc,
  madridDayKey,
  madridMonthRange,
  madridParts,
  monthGrid,
  parseTerminiInput,
  fromMadridInputValue,
  toMadridInputValue,
  dossierFilename,
  recordatoriWindow,
} from "@/lib/terminis-core";

const H = 3600 * 1000;

describe("zona Europe/Madrid", () => {
  it("converteix hores locals d'estiu i d'hivern", () => {
    expect(madridToUtc(2026, 7, 15, 10, 0).toISOString()).toBe("2026-07-15T08:00:00.000Z");
    expect(madridToUtc(2026, 1, 15, 10, 0).toISOString()).toBe("2026-01-15T09:00:00.000Z");
  });

  it("gestiona els canvis d'hora", () => {
    // Primavera: 02:30 no existeix → s'avança a 03:30 CEST
    expect(madridToUtc(2026, 3, 29, 2, 30).toISOString()).toBe("2026-03-29T01:30:00.000Z");
    // Tardor: 02:30 és ambigua → primera (CEST)
    expect(madridToUtc(2026, 10, 25, 2, 30).toISOString()).toBe("2026-10-25T00:30:00.000Z");
  });

  it("clau de dia segons Madrid, no UTC", () => {
    // 23:30 UTC del 30 de juny = 01:30 de l'1 de juliol a Madrid
    expect(madridDayKey(new Date("2026-06-30T23:30:00Z"))).toBe("2026-07-01");
    expect(madridParts(new Date("2026-06-30T23:30:00Z")).hour).toBe(1);
  });

  it("interval del mes", () => {
    const r = madridMonthRange(2026, 10);
    expect(r.from.toISOString()).toBe("2026-09-30T22:00:00.000Z");
    expect(r.to.toISOString()).toBe("2026-10-31T23:00:00.000Z");
    const d = madridMonthRange(2026, 12);
    expect(d.to.toISOString()).toBe("2026-12-31T23:00:00.000Z");
  });

  it("graella comença en dilluns", () => {
    const g = monthGrid(2026, 9); // 1 de setembre de 2026 = dimarts
    expect(g[0]).toBeNull();
    expect(g[1]).toBe("2026-09-01");
    expect(g.length % 7).toBe(0);
    expect(g.filter(Boolean)).toHaveLength(30);
  });

  it("input datetime-local anada i tornada", () => {
    const d = fromMadridInputValue("2026-11-03T09:15")!;
    expect(d.toISOString()).toBe("2026-11-03T08:15:00.000Z");
    expect(toMadridInputValue(d)).toBe("2026-11-03T09:15");
    expect(fromMadridInputValue("bad")).toBeNull();
  });
});

describe("dueRecordatori", () => {
  const data = madridToUtc(2026, 10, 8, 12, 0); // dijous 8/10 12:00 Madrid

  it("res si falta més de 72 h o ja ha passat", () => {
    expect(dueRecordatori(data, new Date(data.getTime() - 73 * H))).toBeNull();
    expect(dueRecordatori(data, new Date(data.getTime() + 1000))).toBeNull();
    expect(dueRecordatori(data, data)).toBeNull();
  });

  it("H72 entre 72 h i 24 h", () => {
    expect(dueRecordatori(data, new Date(data.getTime() - 72 * H))).toBe("H72");
    expect(dueRecordatori(data, new Date(data.getTime() - 25 * H))).toBe("H72");
  });

  it("H24 dins de les 24 h prèvies (dia anterior)", () => {
    expect(dueRecordatori(data, new Date(data.getTime() - 24 * H))).toBe("H24");
    expect(dueRecordatori(data, madridToUtc(2026, 10, 7, 23, 30))).toBe("H24");
  });

  it("DIA el mateix dia a partir de les 07:00 (Madrid)", () => {
    expect(dueRecordatori(data, madridToUtc(2026, 10, 8, 6, 59))).toBe("H24");
    expect(dueRecordatori(data, madridToUtc(2026, 10, 8, 7, 0))).toBe("DIA");
    expect(dueRecordatori(data, madridToUtc(2026, 10, 8, 11, 59))).toBe("DIA");
  });

  it("el dia es calcula a Madrid encara que en UTC sigui un altre", () => {
    // Termini a les 00:30 Madrid de l'1/7 (22:30 UTC del 30/6)
    const t = madridToUtc(2026, 7, 1, 0, 30);
    expect(t.toISOString()).toBe("2026-06-30T22:30:00.000Z");
    // A les 21:00 UTC del 30/6 (23:00 Madrid, dia anterior) → H24, no DIA
    expect(dueRecordatori(t, new Date("2026-06-30T21:00:00Z"))).toBe("H24");
  });

  it("finestra de consulta de 72 h", () => {
    const now = new Date("2026-10-01T10:00:00Z");
    const w = recordatoriWindow(now);
    expect(w.to.getTime() - w.from.getTime()).toBe(72 * H);
  });
});

describe("parseTerminiInput", () => {
  it("valida la creació", () => {
    const r = parseTerminiInput({ tipus: "ESMENES", titol: "  Esmenes a la totalitat ", data: "2026-10-08T10:00:00Z", seguidors: ["a1", "a1", "b2"] }, false);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.titol).toBe("Esmenes a la totalitat");
      expect(r.value.seguidors).toEqual(["a1", "b2"]);
    }
  });

  it("rebutja camps obligatoris absents o invàlids", () => {
    expect(parseTerminiInput({ titol: "x", data: "2026-10-08" }, false).ok).toBe(false);
    expect(parseTerminiInput({ tipus: "XX", titol: "x", data: "2026-10-08" }, false).ok).toBe(false);
    expect(parseTerminiInput({ tipus: "ALTRE", titol: " ", data: "2026-10-08" }, false).ok).toBe(false);
    expect(parseTerminiInput({ tipus: "ALTRE", titol: "x", data: "no" }, false).ok).toBe(false);
    expect(parseTerminiInput({ tipus: "ALTRE", titol: "x", data: "2026-10-08", comissioId: "a b" }, false).ok).toBe(false);
    expect(parseTerminiInput({ seguidors: ["x; drop"] }, true).ok).toBe(false);
  });

  it("PATCH parcial només retorna els camps presents", () => {
    const r = parseTerminiInput({ descripcio: "", comissioId: null }, true);
    expect(r).toEqual({ ok: true, value: { descripcio: null, comissioId: null } });
  });
});

it("nom del dossier", () => {
  expect(dossierFilename("Ple: pressupostos 2027 — àmbit", madridToUtc(2026, 10, 8, 10))).toBe(
    "dossier-2026-10-08-Ple-pressupostos-2027-ambit.zip"
  );
});
