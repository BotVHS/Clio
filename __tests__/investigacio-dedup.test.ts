import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";
import { clauNom, comparaNoms, normalitza, tokensNom, clauEmpresa, normalitzaCif } from "@/lib/investigacio/noms";
import { agrupa, clauParell, detectaDuplicats, type EntitatDedup } from "@/lib/investigacio/dedup";
import { parseVinculacions } from "@/lib/investigacio/datoscif-parse";

describe("noms", () => {
  it("normalitza i treu partícules", () => {
    expect(normalitza("Ramón  D'Ors i Pérez")).toBe("ramon d ors i perez");
    expect(tokensNom("Ramón D'Ors i Pérez")).toEqual(["ramon", "ors", "perez"]);
    expect(clauNom("Codina Satorras Elisabet")).toBe(clauNom("Elisabet Codina Satorras"));
  });
  it("compara amb independència de l'ordre i variants", () => {
    expect(comparaNoms("Codina Satorras Elisabet", "Elisabet Codina Satorras")?.metode).toBe("EXACTE");
    expect(comparaNoms("Codina Satorras Elisabeth", "Codina Satorras Elisabet")?.metode).toBe("VARIANT");
    expect(comparaNoms("Garcia Lopez Jorge", "Jordi Garcia Lopez")?.metode).toBe("VARIANT");
    expect(comparaNoms("Codina Satorras Elisabet", "Codina Satorras Jordi")!.puntuacio).toBeLessThan(0.85);
    expect(comparaNoms("Codina Genis Jacint", "Codina Ylla Jacint")!.puntuacio).toBeLessThan(0.88);
  });
  it("empreses i CIF", () => {
    expect(clauEmpresa("DESPATX I GABINET D'AUDITORIA SL")).toBe(clauEmpresa("Despatx i Gabinet d'Auditoria, S.L.P."));
    expect(normalitzaCif("a-08296790")).toBe("A08296790");
    expect(normalitzaCif("xx")).toBeNull();
  });
});

describe("duplicats", () => {
  it("fusiona Elisabet / Elisabeth (dades reals de datoscif)", () => {
    const v = parseVinculacions(readFileSync(join(__dirname, "..", "__fixtures__", "investigacio", "curtidos-codina-sa", "vinculaciones-2-2.json"), "utf8"));
    const ents: EntitatDedup[] = v.nodes.map((n) => ({ id: n.slug, tipus: n.tipus, nom: n.nom }));
    const parells = detectaDuplicats(ents, v.links.map((l) => ({ origenId: l.origen, destiId: l.desti })));
    const p = parells.find((x) => x.a === "codina-satorras-elisabet" && x.b === "codina-satorras-elisabeth");
    expect(p).toBeTruthy();
    expect(p!.auto).toBe(true);
    expect(p!.metode).toBe("VARIANT");
    // Cap fusió automàtica entre germans/familiars amb cognoms compartits
    expect(parells.filter((x) => x.auto && !(x.a === "codina-satorras-elisabet" && x.b === "codina-satorras-elisabeth"))).toEqual([]);
  });

  it("ordre diferent: automàtic amb 3 paraules; amb 2 només amb context", () => {
    const ents: EntitatDedup[] = [
      { id: "a", tipus: "PERSONA", nom: "Codina Satorras Elisabet" },
      { id: "b", tipus: "PERSONA", nom: "Elisabet Codina Satorras" },
      { id: "c", tipus: "PERSONA", nom: "Garcia Joan" },
      { id: "d", tipus: "PERSONA", nom: "Joan Garcia" },
    ];
    const r = detectaDuplicats(ents, []);
    expect(r.find((p) => p.a === "a")?.auto).toBe(true);
    expect(r.find((p) => p.a === "c")?.auto).toBe(false);
    const ambContext = detectaDuplicats([...ents, { id: "e", tipus: "EMPRESA", nom: "X SL" }], [{ origenId: "c", destiId: "e" }, { origenId: "d", destiId: "e" }]);
    expect(ambContext.find((p) => p.a === "c")?.auto).toBe(true);
  });

  it("respecta els rebutjats i les identitats ja fusionades", () => {
    const ents: EntitatDedup[] = [
      { id: "a", tipus: "PERSONA", nom: "Codina Satorras Elisabet" },
      { id: "b", tipus: "PERSONA", nom: "Elisabet Codina Satorras", identitatId: "i1" },
      { id: "c", tipus: "PERSONA", nom: "Satorras Codina Elisabet", identitatId: "i1" },
    ];
    const r = detectaDuplicats(ents, [], { rebutjats: new Set([clauParell("a", "b")]) });
    expect(r.map((p) => `${p.a}${p.b}`)).toEqual(["ac"]);
  });

  it("empreses: CIF automàtic, nom suggeriment", () => {
    const r = detectaDuplicats([
      { id: "x", tipus: "EMPRESA", nom: "ACME SL", cif: "B12345678" },
      { id: "y", tipus: "EMPRESA", nom: "ACME 2 SA", cif: "B-12345678" },
      { id: "z", tipus: "EMPRESA", nom: "ACME SLU" },
    ], []);
    expect(r.find((p) => p.metode === "CIF")?.auto).toBe(true);
    expect(r.find((p) => p.metode === "NOM_EMPRESA")?.auto).toBe(false);
  });

  it("agrupa", () => {
    expect(agrupa([{ a: "a", b: "b" }, { a: "b", b: "c" }, { a: "x", b: "y" }]).map((g) => g.sort().join("")).sort()).toEqual(["abc", "xy"]);
  });
});
