import path from "path";
import { describe, expect, it } from "vitest";
import { ambitsOficials } from "@/lib/atles-territori";
import { construeixArbre, calculaAbast, potEditar, potVeure, parseAmbitId, territoriJoventDeComarca } from "@/lib/atles-ambits";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const seed = require(path.resolve(__dirname, "../scripts/seed-territori.js"));
const ref = seed.carregaReferencia();
const sinonimsOficials = seed.carregaSinonims();

/** Fixture amb els casos problemàtics del seed antic (scripts/seed-comarques.ts). */
function fixture() {
  const comarques = [
    { id: "c-bl", nom: "Baix Llobregat", territori: "BCN", codi: null, vegueriaCodi: null, capital: null, oficial: false },
    { id: "c-ba", nom: "Barcelonès", territori: "BCN", codi: null, vegueriaCodi: null, capital: null, oficial: false },
    { id: "c-se", nom: "Selva", territori: "GIRONA", codi: null, vegueriaCodi: null, capital: null, oficial: false },
    { id: "c-mo", nom: "Montsià", territori: "EBRE", codi: null, vegueriaCodi: null, capital: null, oficial: false },
    { id: "c-be", nom: "Baix Empordà", territori: "GIRONA", codi: null, vegueriaCodi: null, capital: null, oficial: false },
    { id: "c-va", nom: "Val d'Aran", territori: "PIRINEU", codi: null, vegueriaCodi: null, capital: null, oficial: false },
    { id: "c-ve", nom: "Vallès Oriental", territori: "BCN", codi: null, vegueriaCodi: null, capital: null, oficial: false },
    { id: "c-inv", nom: "Comarca inventada", territori: "BCN", codi: null, vegueriaCodi: null, capital: null, oficial: false },
  ];
  const m = (id: string, nom: string, comarcaId: string) => ({ id, nom, comarcaId, ine: null, idescat: null, vegueriaCodi: null, poblacio: null, poblacioAny: null, superficieKm2: null, oficial: false });
  const municipis = [
    m("m-hosp", "l'Hospitalet de Llobregat", "c-bl"), // comarca errònia (és Barcelonès)
    m("m-hosp2", "l'Hospitalet de Llobregat", "c-ba"), // la bona
    m("m-molins", "Molins de Rei", "c-bl"),
    m("m-rapita", "Sant Carles de la Ràpita", "c-mo"), // nom antic → sinònim de la Ràpita
    m("m-rapita2", "La Ràpita", "c-mo"),
    m("m-perata", "Peratallada", "c-be"), // nucli → sinònim de Forallac (no referenciat)
    m("m-jesus", "Jesús", "c-mo"), // nucli, però hi ha militants amb aquest text → es conserva
    m("m-valh", "Valhermoso", "c-va"), // inventat → es conserva
    m("m-garriga", "Garriga (la)", "c-ve"), // nom amb article postposat → casa i conserva el nom
    m("m-drive", "Bigues i Riells", "c-ve"), // nom antic però enllaçat al Drive → es conserva
  ];
  const municipiSinonims = [{ id: "s1", nom: "Ràpita", municipiId: "m-rapita" }];
  return { comarques, municipis, municipiSinonims };
}

describe("seed-territori — pla de conciliació", () => {
  const f = fixture();
  const pla = seed.planificaTerritori({
    ref,
    sinonimsOficials,
    ...f,
    municipisReferenciats: new Set(["m-drive"]),
    textosMilitants: new Set(["Jesús", "Garriga (la)"]),
  });

  it("casa les comarques per nom normalitzat i en crea les que falten", () => {
    expect(pla.informe.comarquesCasades).toBe(7);
    expect(pla.informe.comarquesCreades).toBe(36);
    expect(pla.comarcaUpdates.find((u: { id: string }) => u.id === "c-se").data).toMatchObject({ codi: "34", oficial: true });
    expect(pla.comarcaUpdates.find((u: { id: string }) => u.id === "c-va").data).toMatchObject({ codi: "39", vegueriaCodi: "00" });
    // Les comarques existents conserven el nom i el territori (Jovent)
    for (const u of pla.comarcaUpdates) {
      expect(u.data.nom).toBeUndefined();
      expect(u.data.territori).toBeUndefined();
    }
    // Les noves: Penedès → BCN (decisió de coordinació) i Moianès → CENTRAL
    const garraf = pla.comarcaCreates.find((c: { codi: string }) => c.codi === "17");
    expect(garraf).toMatchObject({ nom: "Garraf", territori: "BCN" });
    expect(pla.comarcaCreates.find((c: { codi: string }) => c.codi === "42").territori).toBe("CENTRAL");
    expect(pla.comarcaCreates.find((c: { codi: string }) => c.codi === "12").territori).toBe("TARRAGONA"); // excepció històrica
  });

  it("crea tots els municipis absents fins a 947 oficials", () => {
    expect(pla.informe.municipisCasats + pla.informe.municipisCreats).toBe(947);
    expect(pla.municipiCreates.every((c: { ine: string; oficial: boolean }) => /^\d{5}$/.test(c.ine) && c.oficial)).toBe(true);
  });

  it("prefereix la fila de la comarca correcta i conserva el nom de les existents", () => {
    const hosp = pla.municipiUpdates.find((u: { id: string }) => u.id === "m-hosp2");
    expect(hosp.data).toMatchObject({ ine: "08101", oficial: true });
    expect(hosp.data.nom).toBeUndefined();
    const garriga = pla.municipiUpdates.find((u: { id: string }) => u.id === "m-garriga");
    expect(garriga.data.ine).toBe("08088");
    expect(pla.informe.municipisMoguts).toBe(0);
  });

  it("converteix en sinònims els sobrants resolubles i no referenciats", () => {
    expect(pla.esborrar).toEqual(expect.arrayContaining(["m-hosp", "m-rapita", "m-perata"]));
    expect(pla.esborrar).not.toContain("m-jesus");
    expect(pla.esborrar).not.toContain("m-valh");
    expect(pla.esborrar).not.toContain("m-drive");
    expect(pla.sinonimsCrear).toEqual(expect.arrayContaining([
      { nom: "Sant Carles de la Ràpita", ine: "43136" },
      { nom: "Peratallada", ine: "17902" },
    ]));
    // El duplicat amb el mateix nom no crea cap sinònim
    expect(pla.sinonimsCrear.find((s: { nom: string }) => s.nom === "l'Hospitalet de Llobregat")).toBeUndefined();
    // Els sinònims de la fila esborrada es traslladen
    expect(pla.sinonimsMoure).toEqual([{ id: "s1", ine: "43136" }]);
    expect(pla.informe.noResolts).toContain("Valhermoso");
  });

  it("és idempotent: aplicat el pla, una segona passada no canvia res", () => {
    // Simula l'aplicació
    const comarques = f.comarques.map((c) => ({ ...c, ...(pla.comarcaUpdates.find((u: { id: string }) => u.id === c.id)?.data ?? {}) }));
    for (const c of pla.comarcaCreates) comarques.push({ id: `nova:${c.codi}`, ...c });
    const municipis = f.municipis
      .filter((x) => !pla.esborrar.includes(x.id))
      .map((x) => ({ ...x, ...(pla.municipiUpdates.find((u: { id: string }) => u.id === x.id)?.data ?? {}) }));
    pla.municipiCreates.forEach((c: Record<string, unknown>, i: number) => municipis.push({ id: `n${i}`, ...(c as object) } as (typeof municipis)[number]));
    const pla2 = seed.planificaTerritori({ ref, sinonimsOficials, comarques, municipis, municipiSinonims: [], municipisReferenciats: new Set(["m-drive"]), textosMilitants: new Set(["Jesús"]) });
    expect(pla2.comarcaCreates).toEqual([]);
    expect(pla2.municipiCreates).toEqual([]);
    expect(pla2.esborrar).toEqual([]);
    expect(pla2.comarcaUpdates).toEqual([]);
    expect(pla2.municipiUpdates).toEqual([]);
  });
});

describe("àmbits oficials", () => {
  const ts = ambitsOficials();
  it("1.084 àmbits: 1 + 9 + 44 + 947 + 10 + 73", () => {
    expect(ts).toHaveLength(1084);
    const per = (t: string) => ts.filter((a) => a.tipus === t).length;
    expect([per("CATALUNYA"), per("VEGUERIA"), per("DEMARCACIO"), per("MUNICIPI"), per("DISTRICTE"), per("BARRI")]).toEqual([1, 9, 44, 947, 10, 73]);
  });

  it("la llista del seed (JS) és idèntica a la de lib/atles-territori.ts", () => {
    const js = seed.ambitsOficials(ref);
    const norm = (a: Record<string, unknown>) => ({ id: a.id, tipus: a.tipus, codi: a.codi, nom: a.nom, parentId: a.parentId ?? null, municipiIne: a.municipiIne ?? null, comarcaCodi: a.comarcaCodi ?? null, vegueriaCodi: a.vegueriaCodi ?? null, poblacio: a.poblacio ?? null, ordre: a.ordre });
    expect(js.map(norm)).toEqual(ts.map((a) => norm(a as unknown as Record<string, unknown>)));
  });

  it("tots els pares existeixen i els ids es poden interpretar", () => {
    const ids = new Set(ts.map((a) => a.id));
    for (const a of ts) {
      if (a.parentId) expect(ids.has(a.parentId), a.id).toBe(true);
      expect(parseAmbitId(a.id)?.tipus, a.id).toBe(a.tipus);
    }
    expect(ts.find((a) => a.id === "M08019")!.parentId).toBe("DBCN");
    expect(ts.find((a) => a.id === "M08101")!.parentId).toBe("D13");
    expect(ts.find((a) => a.id === "M08019-B01")!.parentId).toBe("M08019-D01");
  });
});

describe("abast territorial", () => {
  const arbre = construeixArbre(ambitsOficials());
  it("sense assignacions = tot Catalunya", () => {
    const a = calculaAbast(arbre, []);
    expect(a.total).toBe(true);
    expect(potEditar(a, "M08019")).toBe(true);
  });

  it("un usuari de Barcelona ciutat veu el municipi i els barris però no l'Hospitalet", () => {
    const a = calculaAbast(arbre, [{ ambitId: "DBCN", edicio: true }]);
    expect(potVeure(a, "M08019")).toBe(true);
    expect(potVeure(a, "M08019-B07")).toBe(true);
    expect(potVeure(a, "M08101")).toBe(false);
    expect(potEditar(a, "M08019-D03")).toBe(true);
  });

  it("consulta contra edició i vegueria amb comarca compartida (Anoia)", () => {
    const a = calculaAbast(arbre, [{ ambitId: "D24", edicio: false }]);
    expect(potVeure(a, "M08298")).toBe(true); // Vic
    expect(potEditar(a, "M08298")).toBe(false);
    const anoia = ambitsOficials().filter((x) => x.comarcaCodi === "06" && x.tipus === "MUNICIPI");
    const alPenedes = anoia.filter((x) => x.vegueriaCodi === "08");
    expect(alPenedes.length).toBeGreaterThan(0);
    const penedes = calculaAbast(arbre, [{ ambitId: "V08", edicio: true }]);
    for (const m of alPenedes) expect(potVeure(penedes, m.id), m.nom).toBe(true);
  });

  it("territori del Jovent per defecte", () => {
    expect(territoriJoventDeComarca("03", "08")).toBe("BCN"); // Alt Penedès
    expect(territoriJoventDeComarca("39", "00")).toBe("PIRINEU"); // Aran
    expect(territoriJoventDeComarca("15", "06")).toBe("GIRONA"); // Cerdanya (històric)
  });
});

describe("territori del Jovent: TS i seed JS coincideixen", () => {
  it("per a totes les comarques oficials", () => {
    for (const c of ref.comarques) {
      const vp = seed.vegueriaPrincipal(ref, c.codi);
      expect(seed.territoriJoventDeComarca(c.codi, vp), c.nom).toBe(territoriJoventDeComarca(c.codi, vp));
    }
  });
});
