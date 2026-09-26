import { describe, it, expect } from "vitest";
import {
  compareTexts,
  splitParagraphs,
  pairParagraphs,
  paragraphSimilarity,
  wordDiff,
  buildExplicaPrompt,
  normalizeExplicacio,
  COMPARE_MAX_PARAGRAPHS,
} from "@/lib/drive-compare-core";
import { safeParseJson, stripJsonFences } from "@/lib/llm";

describe("splitParagraphs", () => {
  it("parteix per línies en blanc", () => {
    expect(splitParagraphs("Primer paràgraf\namb dues línies.\n\nSegon.\n\n\nTercer.")).toEqual([
      "Primer paràgraf\namb dues línies.",
      "Segon.",
      "Tercer.",
    ]);
  });
  it("parteix per línies si gairebé no hi ha línies en blanc", () => {
    const text = Array.from({ length: 12 }, (_, i) => `Línia ${i}`).join("\n");
    expect(splitParagraphs(text)).toHaveLength(12);
  });
  it("normalitza CRLF i ignora buits", () => {
    expect(splitParagraphs("a\r\n\r\n  \r\n\r\nb")).toEqual(["a", "b"]);
  });
});

describe("paragraphSimilarity / pairParagraphs", () => {
  it("semblança alta per a canvis petits i baixa per a textos diferents", () => {
    expect(paragraphSimilarity("El Govern garantirà 100 places", "El Govern estudiarà 100 places")).toBeGreaterThan(0.6);
    expect(paragraphSimilarity("El Govern garantirà 100 places", "Cap relació amb res")).toBeLessThan(0.2);
  });
  it("aparella en ordre els paràgrafs semblants", () => {
    const removed = ["El Govern garantirà l'habitatge públic", "Paràgraf esborrat del tot sense relació"];
    const added = ["Text nou totalment diferent i independent", "El Govern estudiarà l'habitatge públic"];
    expect(pairParagraphs(removed, added)).toEqual([[0, 1]]);
  });
});

describe("compareTexts", () => {
  it("textos idèntics → tot igual", () => {
    const r = compareTexts("A\n\nB\n\nC", "A\n\nB\n\nC");
    expect(r.hunks.map((h) => h.tipus)).toEqual(["igual", "igual", "igual"]);
    expect(r.stats).toEqual({ iguals: 3, afegits: 0, eliminats: 0, canviats: 0 });
  });

  it("detecta afegit, eliminat i canviat alineats", () => {
    const a = [
      "Introducció comuna.",
      "El Govern es compromet a garantir 500 places noves abans del 2027.",
      "Aquest paràgraf s'elimina completament.",
      "Conclusió comuna.",
    ].join("\n\n");
    const b = [
      "Introducció comuna.",
      "El Govern es compromet a estudiar 300 places noves abans del 2030.",
      "Conclusió comuna.",
      "Disposició addicional nova sobre finançament.",
    ].join("\n\n");
    const r = compareTexts(a, b);
    expect(r.hunks.map((h) => h.tipus)).toEqual(["igual", "canviat", "eliminat", "igual", "afegit"]);
    const canviat = r.hunks[1];
    expect(canviat.parts?.filter((p) => p.t === "-").map((p) => p.v.trim())).toEqual(
      expect.arrayContaining(["garantir", "500", "2027"])
    );
    expect(canviat.parts?.filter((p) => p.t === "+").map((p) => p.v.trim())).toEqual(
      expect.arrayContaining(["estudiar", "300", "2030"])
    );
    // Reconstruccions: les parts "=" + "-" donen A, "=" + "+" donen B
    const recA = canviat.parts!.filter((p) => p.t !== "+").map((p) => p.v).join("");
    const recB = canviat.parts!.filter((p) => p.t !== "-").map((p) => p.v).join("");
    expect(recA).toBe(canviat.a);
    expect(recB).toBe(canviat.b);
    expect(r.stats).toEqual({ iguals: 2, afegits: 1, eliminats: 1, canviats: 1 });
  });

  it("canvis només d'espais es consideren iguals", () => {
    const r = compareTexts("Hola   món\ncom va", "Hola món com va");
    expect(r.hunks.map((h) => h.tipus)).toEqual(["igual"]);
  });

  it("buit contra text → tot afegit", () => {
    const r = compareTexts("", "U\n\nDos");
    expect(r.hunks.map((h) => h.tipus)).toEqual(["afegit", "afegit"]);
  });

  it("limita el nombre de paràgrafs", () => {
    const big = Array.from({ length: COMPARE_MAX_PARAGRAPHS + 50 }, (_, i) => `p${i}`).join("\n\n");
    const r = compareTexts(big, big);
    expect(r.truncated).toBe(true);
    expect(r.hunks.length).toBe(COMPARE_MAX_PARAGRAPHS);
  });

  it("wordDiff de paràgrafs enormes no fa diff per paraules", () => {
    const a = "x ".repeat(10_000);
    const parts = wordDiff(a, a + "y");
    expect(parts).toEqual([
      { t: "-", v: a },
      { t: "+", v: a + "y" },
    ]);
  });
});

describe("explicació IA", () => {
  it("el prompt només inclou els blocs canviats", () => {
    const r = compareTexts("Comú.\n\nEs garantirà X.", "Comú.\n\nS'estudiarà X.");
    const p = buildExplicaPrompt(r.hunks, { a: "v1", b: "v2" })!;
    expect(p.prompt).toContain("Es garantirà X.");
    expect(p.prompt).toContain("S'estudiarà X.");
    expect(p.prompt).not.toContain("Comú.");
    expect(buildExplicaPrompt(compareTexts("a", "a").hunks, { a: "1", b: "2" })).toBeNull();
  });

  it("normalitza la resposta del model", () => {
    const n = normalizeExplicacio({
      resum: " R ",
      canvisSubstancials: [
        { tipus: "Compromís", abans: "es garantirà", despres: "s'estudiarà", valoracio: "rebaixa" },
        { tipus: "inventat", abans: "a", despres: "b", valoracio: "c" },
        "brossa",
      ],
      veredicte: "Suavitzat",
    });
    expect(n).toEqual({
      resum: "R",
      canvisSubstancials: [
        { tipus: "compromis", abans: "es garantirà", despres: "s'estudiarà", valoracio: "rebaixa" },
        { tipus: "altre", abans: "a", despres: "b", valoracio: "c" },
      ],
      veredicte: "Suavitzat",
    });
    expect(normalizeExplicacio(null)).toBeNull();
    expect(normalizeExplicacio({})).toBeNull();
  });

  it("parseja JSON amb tanques o text al voltant", () => {
    expect(stripJsonFences('```json\n{"a":1}\n```')).toBe('{"a":1}');
    expect(safeParseJson('```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(safeParseJson('Aquí tens: {"a":"}"} i prou')).toEqual({ a: "}" });
    expect(safeParseJson("res")).toBeNull();
  });
});
