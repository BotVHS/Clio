import { describe, it, expect } from "vitest";
import {
  normalizeTag,
  stemTag,
  levenshtein,
  tagMatchScore,
  tagsMatch,
  suggerirTags,
  aplicarRespostaTags,
  esCarpetaSafata,
} from "@/lib/drive-tags";

describe("normalizeTag / stemTag", () => {
  it("minúscules, sense accents ni puntuació als extrems", () => {
    expect(normalizeTag("  Educació ")).toBe("educacio");
    expect(normalizeTag("#Pressupòst.")).toBe("pressupost");
    expect(normalizeTag("Col·legis")).toBe("collegis");
    expect(normalizeTag("Medi   ambient")).toBe("medi ambient");
  });

  it("arrel comuna per a singular i plural", () => {
    expect(stemTag("pressupostos")).toBe(stemTag("pressupost"));
    expect(stemTag("propostes")).toBe(stemTag("proposta"));
    expect(stemTag("lleis")).toBe(stemTag("llei"));
    expect(stemTag("Mocions")).toBe(stemTag("mocions"));
  });
});

describe("levenshtein", () => {
  it("calcula la distància", () => {
    expect(levenshtein("kitten", "sitting")).toBe(3);
    expect(levenshtein("abc", "abc")).toBe(0);
    expect(levenshtein("", "abc")).toBe(3);
  });
  it("talla quan supera el màxim", () => {
    expect(levenshtein("abcdef", "uvwxyz", 1)).toBe(2);
    expect(levenshtein("a", "abcd", 1)).toBe(2);
  });
});

describe("tagMatchScore", () => {
  it("prioritza igualtat > arrel > Levenshtein", () => {
    expect(tagMatchScore("Educació", "educacio")).toBe(3);
    expect(tagMatchScore("pressupostos", "Pressupost")).toBe(2);
    expect(tagMatchScore("habitatge", "habitatje")).toBe(1);
    expect(tagMatchScore("sanitat", "cultura")).toBe(0);
  });
  it("no aplica Levenshtein a paraules curtes", () => {
    expect(tagsMatch("iva", "ira")).toBe(false);
  });
});

describe("suggerirTags", () => {
  const workspace = [
    { tag: "Pressupostos", count: 12 },
    { tag: "educació", count: 8 },
    { tag: "Habitatge", count: 5 },
    { tag: "sanitat", count: 3 },
    { tag: "cultura", count: 1 },
    { tag: "mobilitat", count: 2 },
    { tag: "medi ambient", count: 2 },
  ];

  it("mapeja les paraules clau a les etiquetes existents", () => {
    expect(suggerirTags(["pressupost", "Educacio", "habitatje"], workspace)).toEqual([
      "Pressupostos",
      "educació",
      "Habitatge",
    ]);
  });

  it("exclou les etiquetes que el node ja té", () => {
    expect(suggerirTags(["pressupost", "educació"], workspace, ["pressupostos"])).toEqual(["educació"]);
  });

  it("afegeix com a molt 2 paraules clau noves sense coincidència", () => {
    expect(suggerirTags(["pressupost", "turisme", "platges", "ports"], workspace)).toEqual([
      "Pressupostos",
      "turisme",
      "platges",
    ]);
  });

  it("limita a 5 etiquetes existents (més les noves)", () => {
    const out = suggerirTags(
      ["pressupost", "educació", "habitatge", "sanitat", "cultura", "mobilitat", "medi ambient", "turisme"],
      workspace
    );
    expect(out).toEqual(["Pressupostos", "educació", "Habitatge", "sanitat", "cultura", "turisme"]);
  });

  it("no duplica quan diverses paraules clau apunten a la mateixa etiqueta", () => {
    expect(suggerirTags(["pressupost", "pressupostos", "Pressupòstos"], workspace)).toEqual(["Pressupostos"]);
  });

  it("desempata per ús quan hi ha dues etiquetes equivalents", () => {
    expect(suggerirTags(["llei"], [{ tag: "Lleis", count: 1 }, { tag: "lleis", count: 9 }, { tag: "lleí", count: 20 }])).toEqual(["lleí"]);
    expect(suggerirTags(["llei"], [{ tag: "Lleis", count: 1 }, { tag: "lleis", count: 9 }])).toEqual(["lleis"]);
    expect(suggerirTags(["habitatges"], [{ tag: "habitatge", count: 1 }, { tag: "habitatje", count: 9 }])).toEqual(["habitatge"]);
  });

  it("sense etiquetes a l'espai de treball només en suggereix de noves", () => {
    expect(suggerirTags(["Turisme", "turisme", "", "  "], [])).toEqual(["turisme"]);
  });

  it("accepta una llista simple d'etiquetes", () => {
    expect(suggerirTags(["educacio"], ["Educació"])).toEqual(["Educació"]);
  });
});

describe("aplicarRespostaTags", () => {
  it("fusiona les acceptades i treu les rebutjades", () => {
    expect(aplicarRespostaTags(["a"], ["Educació", "sanitat", "cultura"], ["educacio"], ["cultura"])).toEqual({
      tags: ["a", "Educació"],
      tagsSuggerits: ["sanitat"],
    });
  });
  it("ignora etiquetes no suggerides i no duplica", () => {
    expect(aplicarRespostaTags(["educació"], ["Educacio"], ["educacio", "inventada"])).toEqual({
      tags: ["educació"],
      tagsSuggerits: [],
    });
  });
});

describe("esCarpetaSafata", () => {
  it("reconeix Safata / Inbox", () => {
    expect(esCarpetaSafata("Safata")).toBe(true);
    expect(esCarpetaSafata("inbox")).toBe(true);
    expect(esCarpetaSafata("Safata d'entrada")).toBe(true);
    expect(esCarpetaSafata("Projectes")).toBe(false);
    expect(esCarpetaSafata(null)).toBe(false);
  });
});
