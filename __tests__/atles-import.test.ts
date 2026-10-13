import { describe, expect, it } from "vitest";
import { aBoolea, aData, aNumero, aPrioritat, aSexe, filesAObjectes, llegeixCsv, mapaColumnes, PLANTILLES, COLUMNES, resolAmbitFila, resolCataleg } from "@/lib/atles-import";
import { construeixIndex } from "@/lib/atles-noms";
import { MUNICIPIS, resolComarcaCodi } from "@/lib/territori-catalunya";
import { aCsv, taulaMunicipis } from "@/lib/atles-export";
import { catalegPerDefecte } from "@/lib/atles-defaults";

const idx = construeixIndex(MUNICIPIS.map((m) => ({ ine: m.ine, nom: m.nom, comarca: m.comarca, pob: m.pob ?? undefined, idescat: m.idescat })));
const opts = { ambitExisteix: (id: string) => id === "D24" || id.startsWith("M"), comarcaCodi: resolComarcaCodi };

describe("importació — lectura CSV", () => {
  it("detecta el separador, les cometes, el BOM i les files buides", () => {
    const r = llegeixCsv('﻿ine;municipi;resum\r\n08298;Vic;"Comitè; constituït ""ara"""\r\n\r\n17147;Ripoll;\n');
    expect(r.capcalera).toEqual(["ine", "municipi", "resum"]);
    expect(r.files).toEqual([["08298", "Vic", 'Comitè; constituït "ara"'], ["17147", "Ripoll", ""]]);
    expect(llegeixCsv("a,b\n1,2").files).toEqual([["1", "2"]]);
    expect(llegeixCsv("a\tb\n1\t2").files).toEqual([["1", "2"]]);
  });

  it("reconeix columnes amb àlies i accents", () => {
    const m = mapaColumnes("RESULTATS", ["Codi INE", "Municipi", "Vots AC", "% vots", "Escons", "Cens electoral", "Altres"]);
    expect(m).toEqual({ "Codi INE": "ine", Municipi: "municipi", "Vots AC": "vots", "% vots": "percentatge", Escons: "regidors", "Cens electoral": "cens" });
    const o = filesAObjectes(["Codi INE", "Vots AC"], [["17147", "1.401"]], m);
    expect(o).toEqual([{ ine: "17147", vots: "1.401" }]);
  });

  it("les plantilles fan servir columnes reconegudes", () => {
    for (const [tipus, p] of Object.entries(PLANTILLES)) {
      const m = mapaColumnes(tipus as keyof typeof COLUMNES, p.capcalera);
      expect(Object.keys(m).length, tipus).toBe(p.capcalera.length);
    }
  });
});

describe("importació — resolució del municipi", () => {
  it("per INE, nom, sinònim, àmbit i amb candidats si no és segur", () => {
    expect(resolAmbitFila({ ine: "8298" }, idx, opts)).toMatchObject({ ambitId: "M08298", resolucio: "INE" });
    expect(resolAmbitFila({ municipi: "Peratallada" }, idx, opts)).toMatchObject({ ambitId: "M17902", resolucio: "SINONIM" });
    expect(resolAmbitFila({ ambit: "D24" }, idx, opts).ambitId).toBe("D24");
    expect(resolAmbitFila({ ambit: "D99" }, idx, opts).error).toMatch(/desconegut/);
    const amb = resolAmbitFila({ municipi: "Sant Boi" }, idx, opts);
    expect(amb.ambitId).toBeNull();
    expect(amb.error).toMatch(/no és segur/);
    expect(amb.candidats.length).toBeGreaterThan(1);
    expect(resolAmbitFila({ municipi: "Sant Boi", comarca: "Baix Llobregat" }, idx, opts).ambitId).toBe("M08200");
    expect(resolAmbitFila({}, idx, opts).error).toMatch(/Falta/);
  });
});

describe("importació — conversió de valors", () => {
  it("números, booleans, dates, sexe, prioritat i catàlegs", () => {
    expect(aNumero("1.401")).toBe(1401);
    expect(aNumero("30,8")).toBe(30.8);
    expect(aNumero("30,8 %")).toBe(30.8);
    expect(aNumero("x")).toBeNull();
    expect(aBoolea("Sí")).toBe(true);
    expect(aBoolea("no")).toBe(false);
    expect(aBoolea("potser")).toBeNull();
    expect(aData("12/3/2026")).toBe("2026-03-12");
    expect(aData("2026-03-12T10:00")).toBe("2026-03-12");
    expect(aData("46000")).toBe("2025-12-09");
    expect(aSexe("Dona")).toBe("D");
    expect(aSexe("home")).toBe("H");
    expect(aSexe("?")).toBeNull();
    expect(aPrioritat("A")).toBe("ALTA");
    expect(aPrioritat("")).toBeNull();
    expect(aPrioritat("urgent")).toBeUndefined();
    const cat = catalegPerDefecte();
    expect(resolCataleg(cat.estats, "Agrupació constituïda")?.clau).toBe("AGRUPACIO");
    expect(resolCataleg(cat.estats, "nucli actiu")?.clau).toBe("NUCLI_ACTIU");
    expect(resolCataleg(cat.tipusCarrec, "Secretari/ària")?.clau).toBe("SECRETARI");
  });
});

describe("exportació CSV", () => {
  it("protegeix contra la injecció de fórmules i inclou el BOM", () => {
    const csv = aCsv({ titol: "t", capcalera: ["a", "b"], files: [["=SUM(A1)", -3], ["normal", null]] });
    expect(csv.startsWith("﻿")).toBe(true);
    expect(csv).toContain(`"'=SUM(A1)"`);
    expect(csv).toContain(`"-3"`);
    expect(taulaMunicipis([]).capcalera).toContain("Cap de llista");
  });
});
