import { describe, it, expect } from "vitest";
import { aplicarCorreccions, previsualitzarCorreccions, type EstatTranscripcio } from "@/lib/municipi-plens-correccions";
import { correccioTranscripcioSchema, validarContingut } from "@/lib/municipi-plens-ia";
import { tornsEfectius } from "@/lib/municipi-grups";

const estat = (): EstatTranscripcio => ({
  transcripcio: {
    idioma: "ca", model: "large-v3", diaritzat: true,
    segments: [
      { start: 0, end: 10, speaker: "S0", text: "Bon dia. Té la paraula el regidor Oms." },
      { start: 10, end: 30, speaker: "S1", text: "Gràcies alcalde. Volem saber què passa amb la Ronda Campodon. Moltes gràcies, passem al punt següent." },
      { start: 30, end: 40, speaker: "S2", text: "Senyor Oms, li respondré després." },
    ],
  },
  parlantsRegidors: { S0: "alc", S1: "homs" },
  segmentsRegidors: {},
});

const parse = (c: unknown) => correccioTranscripcioSchema.parse({ versio: 1, correccions: c });

describe("aplicarCorreccions", () => {
  it("substitueix noms propis només com a paraula sencera", () => {
    const r = aplicarCorreccions(estat(), parse([{ tipus: "SUBSTITUIR", cerca: "Oms", substitut: "Homs" }, { tipus: "SUBSTITUIR", cerca: "Ronda Campodon", substitut: "Ronda Camprodon" }]).correccions);
    expect(r.transcripcio.segments[0].text).toBe("Bon dia. Té la paraula el regidor Homs.");
    expect(r.transcripcio.segments[1].text).toContain("Ronda Camprodon");
    expect(r.transcripcio.segments[2].text).toBe("Senyor Homs, li respondré després.");
  });

  it("divideix un torn amb paraules de l'alcalde i desplaça les correccions posteriors", () => {
    const e = estat();
    e.segmentsRegidors = { "2": "alc" };
    const r = aplicarCorreccions(e, parse([{
      tipus: "DIVIDIR", segment: 1,
      textPrimer: "Gràcies alcalde. Volem saber què passa amb la Ronda Campodon.",
      textSegon: "Moltes gràcies, passem al punt següent.", regidorIdSegon: "alc",
    }]).correccions);
    const s = r.transcripcio.segments;
    expect(s).toHaveLength(4);
    expect(s[1].end).toBe(s[2].start);
    expect(s[2].start).toBeGreaterThan(10);
    expect(r.segmentsRegidors).toEqual({ "2": "alc", "3": "alc" });
    const torns = tornsEfectius(s, r.parlantsRegidors, r.segmentsRegidors);
    expect(torns.map((t) => t.regidorId)).toEqual(["alc", "homs", "alc"]);
  });

  it("atribució de segment i identificació de veu", () => {
    const r = aplicarCorreccions(estat(), parse([{ tipus: "ATRIBUCIO", segment: 2, regidorId: "alc" }, { tipus: "PARLANT", speaker: "S2", regidorId: "riera" }]).correccions);
    expect(r.parlantsRegidors.S2).toBe("riera");
    expect(r.segmentsRegidors["2"]).toBe("alc");
  });

  it("rebutja divisions que no corresponen al text i segments inexistents", () => {
    expect(() => aplicarCorreccions(estat(), parse([{ tipus: "DIVIDIR", segment: 1, textPrimer: "Una cosa", textSegon: "totalment diferent", regidorIdSegon: "alc" }]).correccions)).toThrow();
    expect(() => aplicarCorreccions(estat(), parse([{ tipus: "TEXT", segment: 9, textNou: "x" }]).correccions)).toThrow();
  });

  it("no modifica l'estat original", () => {
    const e = estat();
    aplicarCorreccions(e, parse([{ tipus: "TEXT", segment: 0, textNou: "Canviat" }]).correccions);
    expect(e.transcripcio.segments[0].text).toContain("Oms");
  });
});

describe("previsualitzarCorreccions", () => {
  it("descriu abans/després i avisa dels problemes", () => {
    const p = previsualitzarCorreccions(estat(), parse([
      { tipus: "SUBSTITUIR", cerca: "Oms", substitut: "Homs" },
      { tipus: "ATRIBUCIO", segment: 2, regidorId: "alc" },
      { tipus: "TEXT", segment: 7, textNou: "x" },
      { tipus: "PARLANT", speaker: "S9", regidorId: "x" },
    ]).correccions);
    expect(p[0]).toMatchObject({ afectats: 2, abans: "Oms", despres: "Homs", segment: 0 });
    expect(p[1]).toMatchObject({ abansRegidorId: null, despresRegidorId: "alc", inici: 30 });
    expect(p[2].avis).toContain("#7");
    expect(p[3].avis).toContain("S9");
  });

  it("l'esquema rebutja tipus desconeguts", () => {
    expect(validarContingut("TRANSCRIPCIO", { versio: 1, correccions: [{ tipus: "ESBORRAR", segment: 1 }] }).success).toBe(false);
  });
});

import { idsDesconeguts } from "@/lib/municipi-plens-ia";
describe("ids desconeguts a les correccions", () => {
  it("\"\" (no identificat) i __no_adscrit no generen avisos", () => {
    const c = { versio: 1, correccions: [{ tipus: "ATRIBUCIO", segment: 1, regidorId: "" }] };
    expect(idsDesconeguts(c, { grups: new Set(["__no_adscrit"]), regidors: new Set(), plens: new Set() })).toEqual([]);
    expect(idsDesconeguts({ vots: { __no_adscrit: "FAVOR" } }, { grups: new Set(["__no_adscrit"]), regidors: new Set(), plens: new Set() })).toEqual([]);
  });
});
