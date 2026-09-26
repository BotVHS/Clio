import { describe, expect, it } from "vitest";
import {
  buildMunicipiIndex,
  matchMunicipis,
  matchPersones,
  municipiKeys,
  normalizeNom,
  parseFitxaResponse,
  parseLooseJsonObject,
  personaTokens,
  readFitxaIA,
} from "@/lib/drive-fitxa-core";
import {
  clampLlindar,
  matchesFiltres,
  mimeKind,
  normalizeFiltres,
  parseConfirmacio,
  parseVigilanciaInput,
  selectCoincidencies,
} from "@/lib/drive-vigilancies-core";

describe("parseLooseJsonObject", () => {
  it("accepta JSON net", () => {
    expect(parseLooseJsonObject('{"a":1}')).toEqual({ a: 1 });
  });
  it("tolera tanques, text i comes finals", () => {
    expect(parseLooseJsonObject('Aquí tens:\n```json\n{"a": [1,2,], "b": "x",}\n```\nFi')).toEqual({ a: [1, 2], b: "x" });
  });
  it("tolera claus sense cometes i cometes simples", () => {
    expect(parseLooseJsonObject("{a: 'x', b: 2}")).toEqual({ a: "x", b: 2 });
  });
  it("tolera JSON tallat", () => {
    expect(parseLooseJsonObject('{"a": "x", "b": {"c": 1}')).toEqual({ a: "x", b: { c: 1 } });
  });
  it("respecta claus dins cadenes", () => {
    expect(parseLooseJsonObject('{"a": "x } y"} i més')).toEqual({ a: "x } y" });
  });
  it("null si no hi ha objecte", () => {
    expect(parseLooseJsonObject("cap resposta")).toBeNull();
    expect(parseLooseJsonObject(null)).toBeNull();
  });
});

describe("parseFitxaResponse", () => {
  it("valida i neteja una resposta completa", () => {
    const f = parseFitxaResponse(JSON.stringify({
      tipusDocument: "Moció",
      autorOGrup: "Grup Parlamentari X",
      data: "2026-03-01",
      puntsClau: ["U", "Dos", "Tres", "Quatre"],
      persones: ["Joan Garriga", "joan garriga", ""],
      organitzacions: [],
      municipis: ["Girona", "Salt"],
    }));
    expect(f).toMatchObject({
      tipusDocument: "Moció",
      puntsClau: ["U", "Dos", "Tres"],
      persones: ["Joan Garriga"],
      municipis: ["Girona", "Salt"],
    });
  });
  it("tolera claus alternatives, llistes com a text i valors buits", () => {
    const f = parseFitxaResponse('{"tipo":"acta","autor":"null","fecha":null,"punts_clau":"Primer, amb coma; Segon","municipios":"Lleida, Tàrrega","personas":[{"nom":"Anna Puig"}]}');
    expect(f).toMatchObject({
      tipusDocument: "acta",
      autorOGrup: null,
      data: null,
      puntsClau: ["Primer, amb coma", "Segon"],
      municipis: ["Lleida", "Tàrrega"],
      persones: ["Anna Puig"],
      organitzacions: [],
    });
  });
  it("desembolica {fitxa: {...}}", () => {
    expect(parseFitxaResponse('{"fitxa":{"tipusDocument":"informe"}}')?.tipusDocument).toBe("informe");
  });
  it("null si està buida o no és JSON", () => {
    expect(parseFitxaResponse("{}")).toBeNull();
    expect(parseFitxaResponse("no ho sé")).toBeNull();
  });
});

describe("normalització de noms", () => {
  it("normalizeNom", () => {
    expect(normalizeNom("L’Hospitalet de Llobregat")).toBe("l hospitalet de llobregat");
    expect(normalizeNom("Sant Martí de Tous")).toBe("sant marti de tous");
    expect(normalizeNom("Castellbell i el Vilar")).toBe("castellbell i el vilar");
    expect(normalizeNom("Sant Pere Pescador")).toBe("sant pere pescador");
    expect(normalizeNom("Vila-seca")).toBe("vila seca");
    expect(normalizeNom("Cabanelles·l·")).toBe("cabanelles l");
  });
  it("municipiKeys: sense article i forma girada", () => {
    expect(municipiKeys("La Seu d'Urgell")).toEqual(expect.arrayContaining(["la seu d urgell", "seu d urgell"]));
    expect(municipiKeys("Bisbal d'Empordà, la")).toEqual(expect.arrayContaining(["la bisbal d emporda", "bisbal d emporda"]));
  });
  it("personaTokens: 'Cognoms, Nom'", () => {
    expect(personaTokens("Garriga Doménech, Joan")).toEqual(["joan", "garriga", "domenech"]);
  });
});

describe("matchMunicipis", () => {
  const index = buildMunicipiIndex(
    [
      { id: "m1", nom: "L'Hospitalet de Llobregat" },
      { id: "m2", nom: "Lleida" },
      { id: "m3", nom: "Bisbal d'Empordà, la" },
      { id: "m4", nom: "Castell" },
      { id: "m5", nom: "Castell" },
    ],
    [{ nom: "Lérida", municipiId: "m2" }, { nom: "Hospitalet", municipiId: "m1" }]
  );
  it("troba per nom, sense accents/articles, sinònims i prefix 'Ajuntament de'", () => {
    const r = matchMunicipis(["l'hospitalet de llobregat", "LÉRIDA", "La Bisbal d’Empordà", "Ajuntament de Lleida", "Hospitalet"], index);
    expect(r.map((x) => x.municipiId)).toEqual(["m1", "m2", "m3"]);
    expect(r[1]).toEqual({ text: "LÉRIDA", municipiId: "m2", nom: "Lleida" });
  });
  it("no vincula noms ambigus ni desconeguts", () => {
    expect(matchMunicipis(["Castell", "Barcelona"], index)).toEqual([]);
  });
});

describe("matchPersones", () => {
  const persones = [
    { id: "p1", nom: "Joan Garriga Doménech", codiPersona: "1" },
    { id: "p2", nom: "Puig i Serra, Anna", codiPersona: "2" },
    { id: "p3", nom: "Anna Puig Vila", codiPersona: "3" },
  ];
  it("coincidència exacta o parcial única", () => {
    expect(matchPersones(["Joan Garriga"], persones).map((p) => p.personId)).toEqual(["p1"]);
    expect(matchPersones(["Anna Puig i Serra"], persones).map((p) => p.personId)).toEqual(["p2"]);
  });
  it("ignora noms d'una paraula o ambigus", () => {
    expect(matchPersones(["Garriga", "Anna Puig"], persones)).toEqual([]);
  });
});

describe("readFitxaIA", () => {
  it("llegeix una fitxa desada i descarta coincidències corruptes", () => {
    const f = readFitxaIA({
      tipusDocument: "acta", puntsClau: ["a"], municipis: ["Lleida"], persones: [], organitzacions: [],
      coincidencies: { municipis: [{ text: "Lleida", municipiId: "m2", nom: "Lleida" }, { x: 1 }], persones: "no" },
      versio: 1, model: "m", generatAt: "2026-01-01",
    });
    expect(f?.coincidencies.municipis).toHaveLength(1);
    expect(f?.coincidencies.persones).toEqual([]);
    expect(readFitxaIA(null)).toBeNull();
    expect(readFitxaIA([1])).toBeNull();
  });
});

describe("vigilàncies (pur)", () => {
  it("normalizeFiltres", () => {
    expect(normalizeFiltres({ scope: "all", kind: "all" })).toBeNull();
    expect(normalizeFiltres({ scope: "comu", kind: "docs", x: 1 })).toEqual({ scope: "comu", kind: "docs" });
    expect(normalizeFiltres({ scope: "hack" })).toBeNull();
  });
  it("mimeKind i matchesFiltres", () => {
    expect(mimeKind("application/pdf")).toBe("docs");
    expect(mimeKind("image/png")).toBe("images");
    const node = { mimetype: "application/pdf", ownerId: "u2", esCompartit: true };
    expect(matchesFiltres({ scope: "personal" }, node, "u1")).toBe(false);
    expect(matchesFiltres({ scope: "comu", kind: "docs" }, node, "u1")).toBe(true);
    expect(matchesFiltres({ kind: "images" }, node, "u1")).toBe(false);
  });
  it("clampLlindar", () => {
    expect(clampLlindar(2)).toBe(0.99);
    expect(clampLlindar(0.1)).toBe(0.5);
    expect(clampLlindar("x")).toBe(0.78);
  });
  it("selectCoincidencies: llindar, dimensions i ordre", () => {
    const node = { mimetype: "text/plain", ownerId: null, esCompartit: true };
    const r = selectCoincidencies(
      [
        { id: "a", userId: "u", embedding: [1, 0], filtres: null, llindar: 0.78 },
        { id: "b", userId: "u", embedding: [0, 1], filtres: null, llindar: 0.78 },
        { id: "c", userId: "u", embedding: [1, 0, 0], filtres: null, llindar: 0.5 },
        { id: "d", userId: "u", embedding: [0.9, 0.1], filtres: null, llindar: 0.78 },
        { id: "e", userId: "u", embedding: "x", filtres: null, llindar: 0.1 },
        { id: "f", userId: "u", embedding: [1, 0], filtres: { kind: "images" }, llindar: 0.5 },
      ],
      [1, 0],
      node
    );
    expect(r.map((x) => x.vigilancia.id)).toEqual(["a", "d"]);
  });
  it("parseVigilanciaInput", () => {
    expect(parseVigilanciaInput({ consulta: "  pressupostos   Girona " }, false)).toEqual({ ok: true, value: { consulta: "pressupostos Girona" } });
    expect(parseVigilanciaInput({}, false).ok).toBe(false);
    expect(parseVigilanciaInput({ consulta: "ab" }, false).ok).toBe(false);
    expect(parseVigilanciaInput({}, true).ok).toBe(false);
    expect(parseVigilanciaInput({ actiu: false, llindar: 0.9 }, true)).toEqual({ ok: true, value: { actiu: false, llindar: 0.9 } });
    expect(parseVigilanciaInput({ actiu: "no" }, true).ok).toBe(false);
  });
  it("parseConfirmacio", () => {
    expect(parseConfirmacio('{"rellevant": true}')).toBe(true);
    expect(parseConfirmacio('{"rellevant": false}')).toBe(false);
    expect(parseConfirmacio("Sí, ho és")).toBe(true);
    expect(parseConfirmacio("potser")).toBeNull();
  });
});
