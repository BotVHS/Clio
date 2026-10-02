import { describe, it, expect } from "vitest";
import { analisiPleSchema, idsDesconeguts, recompteContingut, validarContingut } from "@/lib/municipi-plens-ia";
import { fragmentarSegments, textMeta } from "@/lib/municipi-plens-index";
import { extracte, termesConsulta } from "@/lib/municipi-plens-cerca";

const analisi = {
  versio: 2,
  resum: "Ple ordinari amb tres punts.",
  punts: [
    {
      titol: "Moció sobre habitatge",
      tipus: "MOCIO",
      proposantGrupId: "g1",
      posicions: [{ grupId: "g2", postura: "CRITICA", arguments: ["Cost excessiu"], inici: 120 }],
      votacio: { resultat: "APROVAT", vots: { g1: "FAVOR", g2: "CONTRA" }, inici: 600 },
    },
  ],
  votacions: [{ punt: "Moció sobre habitatge", resultat: "APROVAT", vots: { g1: "FAVOR", g2: "CONTRA" } }],
  compromisos: [{ text: "Presentarem el pla de mobilitat abans de final d'any", autorRegidorId: "r1", tipus: "TEMPORAL", dataPrevista: "2026-12-31", inici: 5027 }],
  momentsClau: [{ inici: 5027, titol: "Anunci del pla de mobilitat" }],
};

describe("esquema fase 1", () => {
  it("valida una anàlisi correcta i omple valors per defecte", () => {
    const r = analisiPleSchema.safeParse(analisi);
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.acords).toEqual([]);
      expect(r.data.punts[0].posicions[0].arguments).toEqual(["Cost excessiu"]);
    }
  });

  it("rebutja vots amb sentits inventats i dates mal formades", () => {
    const r = validarContingut("PLE", { ...analisi, votacions: [{ punt: "x", resultat: "APROVAT", vots: { g1: "SI" } }] });
    expect(r.success).toBe(false);
    const r2 = validarContingut("PLE", { ...analisi, compromisos: [{ text: "x", dataPrevista: "31/12/2026" }] });
    expect(r2.success).toBe(false);
  });

  it("detecta ids desconeguts (també dins dels registres de vots)", () => {
    const r = analisiPleSchema.parse(analisi);
    const avisos = idsDesconeguts(r, { grups: new Set(["g1"]), regidors: new Set(["r1"]), plens: new Set() });
    expect(avisos).toContain("Grup desconegut: g2");
    expect(avisos.some((a) => a.includes("r1"))).toBe(false);
  });

  it("recompte per a la quarantena", () => {
    expect(recompteContingut("PLE", analisiPleSchema.parse(analisi))).toMatchObject({ punts: 1, votacions: 1, compromisos: 1, momentsClau: 1 });
  });
});

describe("fases 2 i 4", () => {
  it("MULTI necessita almenys dos plens", () => {
    expect(validarContingut("MULTI", { versio: 1, pleIds: ["p1"], resum: "x" }).success).toBe(false);
    expect(validarContingut("MULTI", { versio: 1, pleIds: ["p1", "p2"], resum: "x", aliances: [{ descripcio: "JxP i PSC voten junts", grupIds: ["g1", "g2"] }] }).success).toBe(true);
  });
  it("SEGUIMENT amb estats vàlids", () => {
    expect(validarContingut("SEGUIMENT", { versio: 1, verificacions: [{ compromisId: "k1", estat: "COMPLERT", nota: "Presentat al ple de desembre", pleId: "p9", inici: 300 }] }).success).toBe(true);
    expect(validarContingut("SEGUIMENT", { versio: 1, verificacions: [{ compromisId: "k1", estat: "FET", nota: "x" }] }).success).toBe(false);
  });
});

describe("índex de cerca", () => {
  it("talla per parlant i no supera la mida màxima", () => {
    const segs = [
      { start: 0, end: 5, speaker: "S0", text: "Bon dia a tothom." },
      { start: 5, end: 9, speaker: "S0", text: "Comencem el ple." },
      { start: 10, end: 20, speaker: "S1", text: "x".repeat(500) },
      { start: 20, end: 30, speaker: "S1", text: "y".repeat(500) },
      { start: 60, end: 62, speaker: "S1", text: "Després d'una pausa." },
    ];
    const f = fragmentarSegments(segs);
    expect(f.map((x) => [x.segInici, x.segFi, x.speaker])).toEqual([[0, 1, "S0"], [2, 2, "S1"], [3, 3, "S1"], [4, 4, "S1"]]);
    expect(f.every((x) => x.text.length <= 900)).toBe(true);
    expect(f[0].text).toBe("Bon dia a tothom. Comencem el ple.");
  });

  it("text META amb l'ordre del dia", () => {
    expect(textMeta({ titol: "Ple de juny", descripcio: null, ordreDia: "1. Actes\n2. Pressupost" })).toBe("Títol: Ple de juny\nOrdre del dia:\n1. Actes\n2. Pressupost");
    expect(textMeta({ titol: null, descripcio: null, ordreDia: null })).toBeNull();
  });

  it("termes i extractes", () => {
    expect(termesConsulta("Què va dir l'alcaldessa sobre l'habitatge?")).toEqual(["què", "dir", "l'alcaldessa", "sobre", "l'habitatge"]);
    const e = extracte(`${"a ".repeat(300)}pressupost municipal ${"b ".repeat(300)}`, ["pressupost"], 80);
    expect(e.includes("pressupost")).toBe(true);
    expect(e.startsWith("…")).toBe(true);
  });
});
