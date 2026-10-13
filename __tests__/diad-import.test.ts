import { describe, expect, it } from "vitest";
import { interpretaRol, interpretaTorn, mapejaColumnes, normalitzaCapcalera, parseFilesMeses, parseFilesPersones, parseFilesResultats, PATRONS_MESES } from "@/lib/diad-import-core";

describe("capçaleres", () => {
  it("normalitza i reconeix columnes", () => {
    expect(normalitzaCapcalera("Municipi INE")).toBe("municipi_ine");
    expect(normalitzaCapcalera("Col·legi")).toBe("collegi");
    expect(normalitzaCapcalera("Secció")).toBe("seccio");
    const col = mapejaColumnes(["Municipi INE", "Municipi", "Districte", "Secció", "Mesa", "Electors", "Col·legi", "Adreça"], PATRONS_MESES);
    expect(col).toMatchObject({ municipiIne: "Municipi INE", municipi: "Municipi", districte: "Districte", seccio: "Secció", mesa: "Mesa", electors: "Electors", colegi: "Col·legi", adreca: "Adreça" });
  });
});

describe("importació de meses", () => {
  it("files vàlides, errors i duplicats", () => {
    const r = parseFilesMeses([
      { municipi_ine: "8019", municipi: "Barcelona", districte: "1", seccio: "1", mesa: "a", electors: "612", colegi: "Escola Pau Casals", adreca: "C/ Major 1" },
      { municipi_ine: "08019", municipi: "Barcelona", districte: "01", seccio: "001", mesa: "A", electors: "612", colegi: "Escola Pau Casals" },
      { municipi_ine: "08019", districte: "01", seccio: "002", mesa: "B", electors: "abc", colegi: "X" },
      { municipi_ine: "99999", districte: "01", seccio: "002", mesa: "B" },
      { municipi_ine: "", districte: "", seccio: "", mesa: "" },
      { municipi_ine: "17079", districte: "1", seccio: "3", mesa: "U", electors: "1.200", prioritaria: "sí" },
    ]);
    expect(r.valides.map((v) => v.codi)).toEqual(["08-019-01-001-A", "17-079-01-003-U"]);
    expect(r.valides[0]).toMatchObject({ electors: 612, colegi: "Escola Pau Casals", adreca: "C/ Major 1", fila: 2 });
    expect(r.valides[1]).toMatchObject({ electors: 1200, prioritaria: true });
    expect(r.avisos.some((a) => a.fila === 3 && /repetida/.test(a.missatge))).toBe(true);
    expect(r.errors.map((e) => e.fila)).toEqual([4, 5]);
  });

  it("columna única de codi", () => {
    const r = parseFilesMeses([{ codi_mesa: "08-019-02-015-B", electors: 500 }]);
    expect(r.valides[0].codi).toBe("08-019-02-015-B");
  });

  it("falten columnes", () => {
    expect(parseFilesMeses([{ nom: "x" }]).errors[0].fila).toBe(1);
  });
});

describe("importació de persones", () => {
  it("valida DNI, rols, torns i mesa; no exposa res més del necessari", () => {
    const r = parseFilesPersones([
      { Nom: "Anna Roca", DNI: "12345678Z", Telèfon: "612 34 56 78", Email: "anna@exemple.cat", Rol: "Interventora", "Municipi INE": "08019", Mesa: "08-019-01-001-A", Torn: "Matí" },
      { Nom: "Pere", DNI: "12345678A", Rol: "Interventor" },
      { Nom: "Joan", DNI: "12345678Z" },
      { Nom: "Marta", Rol: "Apoderada", "Col·legi": "Escola X", Telèfon: "12" },
      { Nom: "Laia", Rol: "Votant" },
      { Nom: "", DNI: "" },
    ]);
    expect(r.valides.map((v) => v.nom)).toEqual(["Anna Roca", "Marta"]);
    expect(r.valides[0]).toMatchObject({ dni: "12345678Z", telefon: "34612345678", rol: "INTERVENTOR", municipiIne: "08019", torn: "MATI" });
    expect(r.valides[0].mesa?.codi).toBe("08-019-01-001-A");
    expect(r.valides[1]).toMatchObject({ rol: "APODERAT", colegi: "Escola X", telefon: null });
    expect(r.errors.map((e) => e.fila)).toEqual([3, 6]);
    expect(r.avisos.some((a) => a.fila === 4 && /repetit/.test(a.missatge))).toBe(true);
    expect(r.avisos.some((a) => a.fila === 5 && /Telèfon/.test(a.missatge))).toBe(true);
  });

  it("rols i torns", () => {
    expect(interpretaRol("interventor suplent")).toBe("INTERVENTOR_SUPLENT");
    expect(interpretaRol("APODERADO")).toBe("APODERAT");
    expect(interpretaRol("Coordinadora")).toBe("COORDINADOR");
    expect(interpretaRol("votant")).toBeNull();
    expect(interpretaTorn("")).toBe("COMPLET");
    expect(interpretaTorn("tarda")).toBe("TARDA");
    expect(interpretaTorn("nit")).toBeNull();
  });
});

describe("importació de resultats", () => {
  const cands = [
    { id: "ac", sigles: "AC" },
    { id: "psc", sigles: "PSC" },
  ];
  it("reconeix les columnes de candidatura per les sigles", () => {
    const r = parseFilesResultats(
      [
        { mesa: "08-019-01-001-A", votants: "431", nuls: "11", blancs: "12", AC: "74", PSC: "334", Altres: "3" },
        { mesa: "malament", votants: "1", nuls: "0", blancs: "0", AC: "1", PSC: "0", Altres: "0" },
      ],
      cands
    );
    expect(r.candidatures).toEqual({ AC: "ac", PSC: "psc" });
    expect(r.noReconegudes).toEqual(["Altres"]);
    expect(r.valides[0]).toMatchObject({ votants: 431, nuls: 11, blanc: 12, linies: [{ candidaturaId: "ac", vots: 74 }, { candidaturaId: "psc", vots: 334 }] });
    expect(r.errors.map((e) => e.fila)).toEqual([3]);
  });
  it("falten columnes obligatòries", () => {
    expect(parseFilesResultats([{ mesa: "08-019-01-001-A", AC: 1 }], cands).errors[0].fila).toBe(1);
  });
});

describe("plantilles d'importació de public/", () => {
  const llegeix = async (f: string) => {
    const { read, utils } = await import("xlsx");
    const fs = await import("fs");
    const wb = read(fs.readFileSync(f), { type: "buffer", raw: false });
    return utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[wb.SheetNames[0]], { defval: "", raw: false });
  };
  it("meses", async () => {
    const r = parseFilesMeses(await llegeix("public/exemple-importacio-dia-d-meses.xlsx"));
    expect(r.errors).toEqual([]);
    expect(r.valides).toHaveLength(3);
  });
  it("persones", async () => {
    const r = parseFilesPersones(await llegeix("public/exemple-importacio-dia-d-persones.xlsx"));
    expect(r.errors).toEqual([]);
    expect(r.valides.map((v) => v.rol)).toEqual(["INTERVENTOR", "INTERVENTOR_SUPLENT", "APODERAT"]);
  });
  it("resultats (CSV)", async () => {
    const r = parseFilesResultats(await llegeix("public/exemple-importacio-dia-d-resultats.csv"), [
      { id: "ac", sigles: "AC" },
      { id: "psc", sigles: "PSC" },
      { id: "erc", sigles: "ERC" },
    ]);
    expect(r.errors).toEqual([]);
    expect(r.valides).toHaveLength(2);
  });
});
