import { describe, expect, it } from "vitest";
import {
  llistesObertes,
  majoriaAbsoluta,
  midaLlista,
  modeParitat,
  necessitatsGlobals,
  proposaOrdreParitari,
  regidorsPerPoblacio,
  reglaParitat,
  REGLA_PARITAT_PER_DEFECTE,
  suplentsRecomanats,
  validaLlista,
  validaParitat,
  type CandidatValidacio,
} from "@/lib/atles-candidatura";

describe("LOREG art. 179 — mida del ple", () => {
  it.each([
    [0, 3], [1, 3], [100, 3], [101, 5], [250, 5], [251, 7], [1000, 7], [1001, 9], [2000, 9], [2001, 11],
    [3000, 11], [3001, 11], [5000, 11], [5001, 13], [10000, 13], [10001, 17], [20000, 17], [20001, 21],
    [50000, 21], [50001, 25], [100000, 25],
    // >100.000: +1 per cada 100.000 o fracció; +1 si surt parell
    [100001, 27], [200000, 27], [200001, 27], [300000, 27], [300001, 29], [400000, 29], [400001, 29], [500001, 31],
    [1636193, 41], // Barcelona (padró 2022) → 41 regidors
    [3300000, 57], // Madrid → 57
  ])("%i residents → %i regidors", (pob, ple) => {
    expect(regidorsPerPoblacio(pob)).toBe(ple);
  });

  it("el resultat és sempre senar", () => {
    for (let p = 0; p < 4_000_000; p += 7919) expect(regidorsPerPoblacio(p) % 2).toBe(1);
  });

  it("majoria absoluta i llistes obertes", () => {
    expect(majoriaAbsoluta(41)).toBe(21);
    expect(majoriaAbsoluta(17)).toBe(9);
    expect(majoriaAbsoluta(3)).toBe(2);
    expect(llistesObertes(250)).toBe(true);
    expect(llistesObertes(251)).toBe(false);
  });

  it("mida de llista: titulars, suplents màxims i recomanats", () => {
    expect(midaLlista(47000)).toMatchObject({ ple: 21, majoria: 11, titularsMinimLegal: 21, suplentsMax: 10, suplentsRecomanats: 6, totalRecomanat: 27, llistesObertes: false });
    expect(midaLlista(200)).toMatchObject({ ple: 5, llistesObertes: true, titularsMinimLegal: 1, suplentsMax: 0, suplentsRecomanats: 0 });
    expect(midaLlista(1700000).suplentsRecomanats).toBe(10);
    expect(suplentsRecomanats(9)).toBe(3);
    expect(suplentsRecomanats(13)).toBe(5);
    expect(suplentsRecomanats(9, { "3": 1, "9": 7 })).toBe(7);
    expect(suplentsRecomanats(99, { "3": 20 })).toBe(10); // mai més de 10 (art. 46.3)
  });
});

const persona = (i: number, sexe: string, suplent = false): CandidatValidacio => ({
  ordre: i, suplent, sexe, personaId: `${suplent ? "s" : "t"}${i}`, acceptacioSignada: true, elegibilitatVerificada: true,
});
const cremallera = (n: number, primer = "D") => Array.from({ length: n }, (_, i) => persona(i + 1, (i % 2 === 0) === (primer === "D") ? "D" : "H"));

describe("Paritat (art. 44 bis, configurable)", () => {
  it("mode segons la població (per defecte)", () => {
    expect(modeParitat(3000)).toBe("EXEMPTA");
    expect(modeParitat(3001)).toBe("BANDA");
    expect(modeParitat(5000)).toBe("BANDA");
    expect(modeParitat(5001)).toBe("CREMALLERA");
  });

  it("exempta: qualsevol composició és vàlida", () => {
    expect(validaParitat(Array.from({ length: 11 }, (_, i) => persona(i + 1, "H")), 2500).ok).toBe(true);
  });

  it("banda 40-60 %", () => {
    const ok = [..."DDDDHHHHHHH"].map((s, i) => persona(i + 1, s)); // 4 D / 7 H = 36 % → no
    expect(validaParitat(ok, 4000).ok).toBe(false);
    const be = [..."DDDDDHHHHHH"].map((s, i) => persona(i + 1, s)); // 5/11 = 45 %
    expect(validaParitat(be, 4000).ok).toBe(true);
  });

  it("banda amb trams de 5 (regla configurable)", () => {
    const regla = reglaParitat({ bandaTram: 5 });
    const l = [..."DDDHHHHHDD"].map((s, i) => persona(i + 1, s)); // global 5/5; tram 2 (HHHDD)= 2/5 ok; tram 1 DDDHH ok
    expect(validaParitat(l, 4000, regla).ok).toBe(true);
    const mal = [..."DDDDDHHHHH"].map((s, i) => persona(i + 1, s)); // tram 1 = 5 D
    expect(validaParitat(mal, 4000, regla).ok).toBe(false);
  });

  it("cremallera: titulars i suplents junts", () => {
    const tit = cremallera(13);
    expect(validaParitat(tit, 8000).ok).toBe(true);
    // El primer suplent ha de continuar l'alternança: el titular 13 és D → suplent 1 ha de ser H
    expect(validaParitat([...tit, persona(1, "D", true)], 8000).ok).toBe(false);
    expect(validaParitat([...tit, persona(1, "H", true)], 8000).ok).toBe(true);
    const r = validaParitat([persona(1, "D"), persona(2, "D"), persona(3, "H")], 8000);
    expect(r.ok).toBe(false);
    expect(r.posicionsConflicte).toEqual([2]);
  });

  it("sexe no informat impedeix validar; X no trenca l'alternança", () => {
    expect(validaParitat([persona(1, "D"), { ordre: 2, suplent: false, sexe: null }], 8000).ok).toBe(false);
    expect(validaParitat([persona(1, "D"), persona(2, "X"), persona(3, "H")], 8000).ok).toBe(true);
  });

  it("les renúncies no compten", () => {
    const l = [persona(1, "D"), { ...persona(2, "D"), estat: "RENUNCIA" }, persona(3, "H")];
    expect(validaParitat(l, 8000).ok).toBe(true);
  });

  it("regla parcial de la BD → valors per defecte", () => {
    expect(reglaParitat(null)).toEqual(REGLA_PARITAT_PER_DEFECTE);
    expect(reglaParitat({ exempcioFinsA: 0, cremallera: false })).toMatchObject({ exempcioFinsA: 0, cremallera: false, bandaMinPct: 40 });
    expect(modeParitat(100000, reglaParitat({ cremallera: false }))).toBe("BANDA");
  });
});

describe("validaLlista", () => {
  it("llista completa amb paritat i suplents", () => {
    const v = validaLlista([...cremallera(13), persona(1, "H", true), persona(2, "D", true)], 8000);
    expect(v.valida).toBe(true);
    expect(v.completa).toBe(true);
    expect(v.pctCompletesa).toBe(100);
    expect(v.suplentsPendents).toBe(3); // recomanats 5 per a un ple de 13
  });

  it("llista incompleta: buits i percentatge", () => {
    const v = validaLlista(cremallera(4), 8000);
    expect(v.completa).toBe(false);
    expect(v.valida).toBe(false); // calen 13 titulars per presentar-la
    expect(v.buitsTitulars).toEqual([5, 6, 7, 8, 9, 10, 11, 12, 13]);
    expect(v.pctCompletesa).toBe(31);
  });

  it("detecta ordres i persones duplicades, excessos i documentació", () => {
    const l = [...cremallera(13), { ...persona(13, "H"), personaId: "t1" }];
    const v = validaLlista(l, 8000);
    expect(v.ordresDuplicats).toEqual(["T13"]);
    expect(v.personesDuplicades).toEqual(["t1"]);
    expect(v.massaTitulars).toBe(true);
    const sup = Array.from({ length: 11 }, (_, i) => persona(i + 1, i % 2 ? "D" : "H", true));
    expect(validaLlista([...cremallera(13), ...sup], 8000).massaSuplents).toBe(true);
    const doc = validaLlista([{ ...persona(1, "D"), acceptacioSignada: false }], 200);
    expect(doc.senseAcceptacio).toBe(1);
  });

  it("llistes obertes (≤ 250 hab.): vàlida amb un sol candidat", () => {
    const v = validaLlista([persona(1, "H")], 180);
    expect(v.valida).toBe(true);
    expect(v.completa).toBe(false);
    expect(v.mida.ple).toBe(5);
  });
});

describe("simulador i necessitats", () => {
  it("proposa una ordenació en cremallera mantenint el número 1", () => {
    const ps = [{ n: 1, sexe: "H" }, { n: 2, sexe: "H" }, { n: 3, sexe: "H" }, { n: 4, sexe: "D" }, { n: 5, sexe: "D" }, { n: 6, sexe: "X" }];
    const ord = proposaOrdreParitari(ps, ps[0]);
    expect(ord[0].n).toBe(1);
    expect(ord.map((p) => p.sexe).slice(0, 5)).toEqual(["H", "D", "H", "D", "H"]);
    expect(ord).toHaveLength(6);
  });

  it("necessitats globals: titulars i dèficit", () => {
    const r = necessitatsGlobals([
      { ambitId: "a", poblacio: 47000, titulars: 10, suplents: 0 },
      { ambitId: "b", poblacio: 900, titulars: 7, suplents: 3 },
    ]);
    expect(r.titularsNecessaris).toBe(28);
    expect(r.titularsConfirmats).toBe(17);
    expect(r.deficitTitulars).toBe(11);
    expect(r.deficitRecomanat).toBe(11 + 6);
  });
});
