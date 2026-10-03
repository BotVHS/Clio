import { describe, it, expect } from "vitest";
import {
  AnalisiDecretIASchema,
  candidatsBeneficiari,
  construirPromptAnalisi,
  estructuraLegacy,
  llegirAnalisi,
  normalitzaCategoria,
  normalitzarAnalisi,
  parseEuros,
  repararJson,
  textEmbeddingDecret,
} from "@/lib/municipi-decrets-ia";
import { parseDataFiltre, parseFiltresDecrets, whereFiltresDecrets } from "@/lib/municipi-decrets-filtres";

describe("repararJson", () => {
  it("treu <think> i tanques markdown", () => {
    expect(repararJson('<think>pensant…</think>\n```json\n{"a": 1}\n```')).toEqual({ a: 1 });
  });
  it("accepta text abans i després i comes finals", () => {
    expect(repararJson('Aquí tens: {"a": [1, 2,], "b": "x",} gràcies')).toEqual({ a: [1, 2], b: "x" });
  });
  it("repara una resposta tallada descartant l'element incomplet", () => {
    const r = repararJson('{"titol": "Decret", "temes": ["festes", "cultura"], "resum": "Aprova la desp');
    expect(r).toMatchObject({ titol: "Decret", temes: ["festes", "cultura"] });
  });
  it("repara objectes niats tallats", () => {
    const r = repararJson('{"imports": [{"concepte": "So", "euros": 100}, {"concepte": "Llum", "eur');
    // L'element incomplet es conserva sense el camp tallat; la normalització el descarta
    expect(r).toEqual({ imports: [{ concepte: "So", euros: 100 }, { concepte: "Llum" }] });
    expect(normalitzarAnalisi(r).imports).toEqual([{ concepte: "So", euros: 100, ivaInclos: null }]);
  });
  it("no trenca cometes tipogràfiques dins d'un string vàlid", () => {
    expect(repararJson('{"resum": "Aprova el “Pla de festes”"}')).toEqual({ resum: "Aprova el “Pla de festes”" });
  });
  it("null si no hi ha cap objecte", () => {
    expect(repararJson("no ho sé")).toBeNull();
    expect(repararJson("")).toBeNull();
  });
});

describe("parseEuros", () => {
  it.each([
    [14900.5, 14900.5],
    ["14.900,50 €", 14900.5],
    ["14,900.50", 14900.5],
    ["45.000€", 45000],
    ["1.234.567", 1234567],
    ["12,5", 12.5],
    ["3.5", 3.5],
    ["1,234", 1234],
    ["sense import", null],
    [null, null],
    [-5, null],
  ])("%s → %s", (entrada, sortida) => {
    expect(parseEuros(entrada)).toBe(sortida);
  });
});

describe("normalitzaCategoria", () => {
  it("accepta ids, etiquetes i sinònims", () => {
    expect(normalitzaCategoria("CONTRACTACIO")).toBe("CONTRACTACIO");
    expect(normalitzaCategoria("contractacio")).toBe("CONTRACTACIO");
    expect(normalitzaCategoria("Cultura, esports i festes")).toBe("CULTURA_ESPORTS_FESTES");
    expect(normalitzaCategoria("Festa major")).toBe("CULTURA_ESPORTS_FESTES");
    expect(normalitzaCategoria("Seguretat ciutadana")).toBe("SEGURETAT_CIUTADANA");
    expect(normalitzaCategoria("qualsevol cosa")).toBe("ALTRES");
    expect(normalitzaCategoria(null)).toBe("ALTRES");
  });
});

describe("normalitzarAnalisi", () => {
  const brut = {
    titol: "Adjudicació del so de la Festa Major",
    numero: "2026/245",
    data: "03/07/2026",
    categoria: "Cultura, esports i festes",
    resum: "Adjudica el contracte menor de so.",
    temes: ["Festa Major", "festa major", "Contractació"],
    tipusActe: "adjudicació",
    imports: [{ concepte: "So i llum", euros: "14.900,00 €", ivaInclos: "true" }, { concepte: "x", euros: "res" }],
    beneficiaris: [
      { nom: "Sons del Vallès, SL", tipus: "EMPRESA", nif: "b-12345678", euros: 14900 },
      { nom: "Joan Garcia Puig", tipus: "PERSONA_FISICA", nif: "12345678Z", euros: 300 },
      { nom: "Maria Pou", nif: "87654321X" },
    ],
    procediment: "Contracte menor",
    rellevancia: "7",
    alertes: [{ tipus: "fraccionament", descripcio: "Tercer contracte menor en 6 mesos", gravetat: 5 }, { tipus: "X" }],
    fets: [{ tipus: "Furt", descripcio: "Furt al mercat", data: "2026-02-30" }],
  };

  it("produeix una anàlisi vàlida segons l'esquema", () => {
    const a = normalitzarAnalisi(brut);
    expect(AnalisiDecretIASchema.safeParse(a).success).toBe(true);
    expect(a.versio).toBe(1);
    expect(a.data).toBe("2026-07-03");
    expect(a.categoria).toBe("CULTURA_ESPORTS_FESTES");
    expect(a.tipusActe).toBe("ADJUDICACIO");
    expect(a.temes).toEqual(["festa major", "contractació"]);
    expect(a.imports).toEqual([{ concepte: "So i llum", euros: 14900, ivaInclos: true }]);
    expect(a.importTotal).toBe(14900);
    expect(a.contracteMenor).toBe(true);
    expect(a.rellevancia).toBe(5);
    expect(a.alertes).toEqual([{ tipus: "FRACCIONAMENT", descripcio: "Tercer contracte menor en 6 mesos", gravetat: 3 }]);
    expect(a.fets[0]).toMatchObject({ tipus: "furt", data: null });
  });

  it("anonimitza les persones físiques i només desa NIF de persones jurídiques", () => {
    const a = normalitzarAnalisi(brut);
    expect(a.beneficiaris[0]).toEqual({ nom: "Sons del Vallès, SL", tipus: "EMPRESA", nif: "B12345678", euros: 14900 });
    // Les dues persones físiques s'agrupen en una sola entrada anònima
    expect(a.beneficiaris).toHaveLength(2);
    expect(a.beneficiaris[1]).toEqual({ nom: "Persona física", tipus: "PERSONA_FISICA", nif: null, euros: 300 });
    expect(JSON.stringify(a)).not.toMatch(/Joan Garcia|Maria Pou|12345678Z/);
  });

  it("omple els valors per defecte sense inventar", () => {
    const a = normalitzarAnalisi({}, { titol: "Decret 1/2026", resum: "r" });
    expect(a).toMatchObject({ titol: "Decret 1/2026", resum: "r", categoria: "ALTRES", importTotal: null, rellevancia: 2, beneficiaris: [], alertes: [] });
  });

  it("calcula l'import total a partir dels imports si falta", () => {
    const a = normalitzarAnalisi({ imports: [{ concepte: "a", euros: 100 }, { concepte: "b", euros: 50.5 }] });
    expect(a.importTotal).toBe(150.5);
  });

  it("llegirAnalisi valida el camp de la BD", () => {
    expect(llegirAnalisi(normalitzarAnalisi(brut))).not.toBeNull();
    expect(llegirAnalisi({ versio: 1 })).toBeNull();
    expect(llegirAnalisi(null)).toBeNull();
  });

  it("estructura compatible i text d'embedding enriquit", () => {
    const a = normalitzarAnalisi(brut);
    expect(estructuraLegacy(a)).toMatchObject({ importEconomic: expect.stringContaining("14"), adjudicatari: "Sons del Vallès, SL" });
    const t = textEmbeddingDecret({ titol: "T", contingut: "x".repeat(10000), ia: a });
    expect(t).toContain("Cultura, esports i festes");
    expect(t).toContain("furt");
    expect(t).toContain("Sons del Vallès");
    expect(t.length).toBeLessThanOrEqual(4000);
  });
});

describe("candidatsBeneficiari i prompt", () => {
  const text = "Adjudicar a l'empresa Sons del Vallès, SL, amb NIF B12345678, el servei. El Sr. Joan (DNI 12345678Z) en queda informat. Construccions Puig SA també.";
  it("detecta CIF de persones jurídiques però no DNI", () => {
    const c = candidatsBeneficiari(text);
    expect(c.nifs).toEqual(["B12345678"]);
    expect(c.noms.some((n) => /Sons del Vallès/.test(n))).toBe(true);
  });
  it("inclou context de recurrència i retalla el text", () => {
    const p = construirPromptAnalisi(
      { titol: "T", numero: "1", data: new Date("2026-07-03"), ajuntament: null, fitxerNom: "d.pdf", contingut: "a".repeat(500) },
      { municipi: "Ripoll", beneficiaris: [{ clau: "B12345678", decrets: [{ numero: "9", data: "2026-01-02", titol: "Anterior", importTotal: 14000, contracteMenor: true, categoria: null }] }] },
      100
    );
    expect(p).toContain("MUNICIPI: Ripoll");
    expect(p).toContain("B12345678: 1 decrets anteriors (1 contractes menors)");
    expect(p).toContain("retallat a 100 caràcters de 500");
  });
});

describe("filtres de la llista", () => {
  it("parseja dates YYYY-MM i YYYY-MM-DD", () => {
    expect(parseDataFiltre("2026-02", "fi")?.toISOString()).toBe("2026-02-28T23:59:59.999Z");
    expect(parseDataFiltre("2026-02-03", "inici")?.toISOString()).toBe("2026-02-03T00:00:00.000Z");
    expect(parseDataFiltre("2026-02-31", "inici")).toBeNull();
    expect(parseDataFiltre("xx", "inici")).toBeNull();
  });
  it("construeix les condicions", () => {
    const f = parseFiltresDecrets(new URLSearchParams("categoria=contractacio,FALS,SENSE&alerta=1&rellevanciaMin=4&iaEstat=error"));
    expect(f.categories).toEqual(["CONTRACTACIO", "SENSE"]);
    expect(f.iaEstat).toBe("ERROR");
    const w = whereFiltresDecrets(f);
    expect(w).toContainEqual({ numAlertes: { gt: 0 } });
    expect(w).toContainEqual({ rellevancia: { gte: 4 } });
    expect(w).toContainEqual({ OR: [{ categoria: { in: ["CONTRACTACIO"] } }, { categoria: null }] });
  });
});
