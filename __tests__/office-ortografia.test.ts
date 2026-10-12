import { describe, it, expect } from "vitest";
import {
  regleslocals, normalitzaLanguageTool, tipusDeRegla, uneixBlocs, repartirFaltes, lotsDeBlocs,
  combinaFaltes, codiLanguageTool, esIdiomaOrtografia, IDIOMA_PER_DEFECTE, dedupFaltes, type FaltaOrtografia,
} from "@/lib/office/ortografia-core";

const regles = (text: string, idioma: Parameters<typeof regleslocals>[1] = "ca") => regleslocals(text, idioma).map((f) => f.regla);

describe("ortografia: idioma", () => {
  it("per defecte és el català", () => {
    expect(IDIOMA_PER_DEFECTE).toBe("ca");
    expect(codiLanguageTool("ca")).toBe("ca-ES");
    expect(codiLanguageTool("ca-valencia")).toBe("ca-ES-valencia");
    expect(codiLanguageTool("es")).toBe("es");
    expect(codiLanguageTool("en-GB")).toBe("en-GB");
    expect(esIdiomaOrtografia("fr")).toBe(false);
  });
});

describe("ortografia: regles locals (català)", () => {
  it("detecta faltes freqüents i conserva majúscules", () => {
    const f = regleslocals("Perque no ho fem tambe?", "ca");
    const freq = f.filter((x) => x.regla === "FALTA_FREQUENT");
    expect(freq.map((x) => x.suggeriments[0])).toEqual(["Perquè", "també"]);
    expect(freq[0].offset).toBe(0);
  });
  it("no marca paraules correctes", () => {
    expect(regleslocals("El pressupost municipal d'aquest any és molt més alt.", "ca")).toEqual([]);
  });
  it("ela geminada, apòstrof amb espai i apostrofació", () => {
    expect(regles("La col.lecció és bonica.")).toContain("ELA_GEMINADA");
    expect(regleslocals("La col.lecció.", "ca").find((f) => f.regla === "ELA_GEMINADA")?.suggeriments[0]).toBe("l·l");
    expect(regles("Va venir l' home.")).toContain("APOSTROF_ESPAI");
    expect(regleslocals("Anem a la escola.", "ca").find((f) => f.regla === "APOSTROFACIO")?.suggeriments[0]).toBe("l'escola");
    expect(regles("Va arribar la idea.")).not.toContain("APOSTROFACIO");
    expect(regles("Hi ha una casa de una planta.")).toContain("APOSTROFACIO"); // «d'una»
    expect(regles("Menjo un iogurt de iogurt.")).not.toContain("APOSTROFACIO");
  });
  it("paraules repetides, espais i puntuació", () => {
    expect(regles("Això és és important.")).toContain("PARAULA_REPETIDA");
    expect(regles("Hola  món.")).toContain("ESPAIS_DOBLES");
    expect(regles("Hola , món.")).toContain("ESPAI_ABANS_PUNTUACIO");
    expect(regles("Hola,món.")).toContain("ESPAI_DESPRES_PUNTUACIO");
    expect(regles("1,5 milions.")).not.toContain("ESPAI_DESPRES_PUNTUACIO");
    expect(regles("Bon dia. com estàs?")).toContain("MAJUSCULA_INICI_FRASE");
    expect(regles("Vegeu p. ex. el punt 3.")).not.toContain("MAJUSCULA_INICI_FRASE");
    expect(regles("¿Què vols?")).toContain("SIGNE_INICIAL");
  });
  it("«lo que» és barbarisme però «fer-lo que» no", () => {
    expect(regles("Lo que diguis.")).toContain("FALTA_FREQUENT");
    expect(regles("Vull fer-lo que pugui.")).not.toContain("FALTA_FREQUENT");
  });
});

describe("ortografia: regles locals sense falsos positius", () => {
  const cap = (t: string, i: Parameters<typeof regleslocals>[1] = "ca") => regleslocals(t, i);
  it("apostrofació: suggeriment correcte, majúscula inicial i preposició «de»", () => {
    expect(cap("Va venir el home.").find((f) => f.regla === "APOSTROFACIO")?.suggeriments[0]).toBe("l'home");
    expect(cap("La escola és gran.").find((f) => f.regla === "APOSTROFACIO")?.suggeriments[0]).toBe("L'escola");
    expect(cap("La història de aquest poble.").find((f) => f.regla === "APOSTROFACIO")?.suggeriments[0]).toBe("d'aquest");
    expect(cap("Parlem de un lloc.").map((f) => f.regla)).toContain("APOSTROFACIO");
    expect(cap("La anormalitat del cas.").map((f) => f.regla)).not.toContain("APOSTROFACIO");
    expect(cap("Arribarem a la una.").map((f) => f.regla)).not.toContain("APOSTROFACIO");
  });
  it("abreviatures, punts suspensius, numeracions", () => {
    for (const t of ["Hi havia aprox. un centenar.", "Doncs... potser sí.", "Use e.g. this one.", "I.e. molts casos.", "At 5 p.m. yesterday.", "1. introducció al tema"]) {
      expect(cap(t, t.startsWith("Use") || t.startsWith("At") ? "en-US" : "ca").map((f) => f.regla), t).not.toContain("MAJUSCULA_INICI_FRASE");
    }
  });
  it("URL, correus, extensions i cometes", () => {
    expect(cap("Escriu a manel.llopis@gmail.com avui.")).toEqual([]);
    expect(cap("Vegeu https://www.politica.cat/economic?pero=1 ara.")).toEqual([]);
    expect(cap("Adjunto el fitxer informe.docx i el .pdf de la sessió.").map((f) => f.regla)).not.toContain("ESPAI_ABANS_PUNTUACIO");
    expect(cap("Molt bé :) fins demà.").map((f) => f.regla)).not.toContain("ESPAI_ABANS_PUNTUACIO");
    expect(cap("La lletra 'd' és consonant.").map((f) => f.regla)).not.toContain("APOSTROF_ESPAI");
    expect(cap("I like rock 'n' roll.", "en-US").map((f) => f.regla)).not.toContain("APOSTROF_ESPAI");
    expect(cap("He had had enough and that that was it.", "en-US").map((f) => f.regla)).not.toContain("PARAULA_REPETIDA");
  });
});

describe("ortografia: regles locals (castellà i anglès)", () => {
  it("castellà", () => {
    const f = regleslocals("Tambien vino despues.", "es");
    expect(f.map((x) => x.suggeriments[0])).toEqual(["También", "después"]);
    expect(regles("Cómo estás?", "es")).toContain("SIGNO_APERTURA");
    expect(regles("¿Qué tal?", "es")).not.toContain("SIGNO_APERTURA");
  });
  it("anglès", () => {
    const f = regleslocals("I recieve teh letter.", "en-US");
    expect(f.map((x) => x.suggeriments[0])).toEqual(["receive", "the"]);
  });
});

describe("ortografia: LanguageTool", () => {
  it("normalitza les coincidències i classifica els tipus", () => {
    const text = "Aixo es una prova";
    const data = {
      matches: [
        { message: "Falta d'ortografia", offset: 0, length: 4, replacements: [{ value: "Això" }], rule: { id: "MORFOLOGIK_RULE_CA_ES", issueType: "misspelling", category: { id: "TYPOS" } } },
        { message: "Accent", offset: 5, length: 2, replacements: [{ value: "és" }], rule: { id: "ES_ACCENT", issueType: "grammar", category: { id: "GRAMMAR" } } },
        { message: "fora de rang", offset: 100, length: 3, replacements: [] },
      ],
    };
    const r = normalitzaLanguageTool(text, data);
    expect(r).toHaveLength(2);
    expect(r[0]).toMatchObject({ text: "Aixo", tipus: "ortografia", suggeriments: ["Això"], font: "languagetool" });
    expect(r[1].tipus).toBe("gramatica");
    expect(tipusDeRegla("typographical", "PUNCTUATION")).toBe("tipografia");
    expect(tipusDeRegla("style", "STYLE")).toBe("estil");
    expect(normalitzaLanguageTool(text, null)).toEqual([]);
  });
});

describe("ortografia: blocs i lots", () => {
  it("uneix i reparteix les faltes per bloc", () => {
    const blocs = [{ id: "a", text: "Primer paragraf" }, { id: "b", text: "Segon tambe" }];
    const { text, inicis } = uneixBlocs(blocs);
    expect(text).toBe("Primer paragraf\n\nSegon tambe");
    const f = (offset: number, length: number): FaltaOrtografia => ({
      offset, length, text: text.slice(offset, offset + length), missatge: "", suggeriments: [], tipus: "ortografia", regla: "X", font: "local",
    });
    const per = repartirFaltes(blocs, inicis, [f(7, 8), f(text.indexOf("tambe"), 5), f(14, 4)]);
    expect(per.get("a")!.map((x) => x.offset)).toEqual([7]);
    expect(per.get("b")!.map((x) => [x.offset, x.text])).toEqual([[6, "tambe"]]);
  });
  it("parteix en lots que no superen el màxim", () => {
    const blocs = Array.from({ length: 10 }, (_, i) => ({ id: String(i), text: "x".repeat(30) }));
    const lots = lotsDeBlocs(blocs, 100);
    expect(lots.every((l) => uneixBlocs(l).text.length <= 100)).toBe(true);
    expect(lots.flat()).toHaveLength(10);
  });
  it("combina sense solapaments (LanguageTool mana)", () => {
    const base = { text: "", missatge: "", suggeriments: [], tipus: "ortografia" as const, regla: "" };
    const lt = [{ ...base, offset: 0, length: 5, font: "languagetool" as const }];
    const loc = [{ ...base, offset: 2, length: 3, font: "local" as const }, { ...base, offset: 10, length: 2, font: "local" as const }];
    expect(combinaFaltes(lt, loc).map((f) => f.offset)).toEqual([0, 10]);
    expect(dedupFaltes([...loc, ...lt]).map((f) => f.font)).toEqual(["languagetool", "local"]);
  });
});
