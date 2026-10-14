import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { construeixArbre, potEditar, potVeure, type AmbitNode } from "@/lib/atles-ambits";
import { abastEspai, nivellClauAtles, nivellSuficient, permisosAtlesDeEspai, resolRutaEspai, RUTES_ESPAI, textMunicipiDeEspai } from "@/lib/atles-espai";
import { DEFAULT_MUNICIPI_ROLS, emptyMunicipiPermisos, fullMunicipiPermisos, normalizeMunicipiPermisos } from "@/lib/municipi-permissions";

const ROOT = path.resolve(__dirname, "..");

const AMBITS: AmbitNode[] = [
  { id: "CAT", tipus: "CATALUNYA", codi: "CAT", nom: "Catalunya", parentId: null },
  { id: "V01", tipus: "VEGUERIA", codi: "01", nom: "Barcelona", parentId: "CAT" },
  { id: "DBCN", tipus: "DEMARCACIO", codi: "BCN", nom: "Barcelona ciutat", parentId: "V01" },
  { id: "M08019", tipus: "MUNICIPI", codi: "08019", nom: "Barcelona", parentId: "DBCN", municipiIne: "08019" },
  { id: "M08019-D01", tipus: "DISTRICTE", codi: "01", nom: "Ciutat Vella", parentId: "M08019", municipiIne: "08019" },
  { id: "M08019-B01", tipus: "BARRI", codi: "01", nom: "el Raval", parentId: "M08019-D01", municipiIne: "08019" },
  { id: "D11", tipus: "DEMARCACIO", codi: "11", nom: "Baix Llobregat", parentId: "V01" },
  { id: "M08101", tipus: "MUNICIPI", codi: "08101", nom: "L'Hospitalet", parentId: "D11", municipiIne: "08101" },
  { id: "M08169", tipus: "MUNICIPI", codi: "08169", nom: "el Prat", parentId: "D11", municipiIne: "08169" },
];
const arbre = construeixArbre(AMBITS);

describe("Atles a l'espai municipal — abast", () => {
  it("es limita al municipi vinculat i, a Barcelona, als districtes i barris", () => {
    const a = abastEspai(arbre, "08019", true)!;
    expect(a.total).toBe(false);
    expect([...a.visibles].sort()).toEqual(["M08019", "M08019-B01", "M08019-D01"]);
    expect(potVeure(a, "M08101")).toBe(false);
    expect(potVeure(a, "DBCN")).toBe(false);
    expect(potVeure(a, "CAT")).toBe(false);
    expect(potEditar(a, "M08019-B01")).toBe(true);
  });

  it("un municipi sense fills només es veu a si mateix", () => {
    const a = abastEspai(arbre, "08169", true)!;
    expect([...a.visibles]).toEqual(["M08169"]);
    expect(potVeure(a, "M08101")).toBe(false);
  });

  it("sense permís d'edició no hi ha res editable", () => {
    const a = abastEspai(arbre, "08019", false)!;
    expect(potVeure(a, "M08019")).toBe(true);
    expect(potEditar(a, "M08019")).toBe(false);
  });

  it("sense vincle (o amb un INE inexistent o mal format) no hi ha abast, mai el total", () => {
    expect(abastEspai(arbre, null, true)).toBeNull();
    expect(abastEspai(arbre, "", true)).toBeNull();
    expect(abastEspai(arbre, "99999", true)).toBeNull();
    expect(abastEspai(arbre, "CAT", true)).toBeNull();
    expect(abastEspai(arbre, "0801", true)).toBeNull();
  });
});

describe("Atles a l'espai municipal — permisos", () => {
  it("tradueix els permisos de l'espai i mai dona importar, exportar ni configurar", () => {
    const p = permisosAtlesDeEspai(fullMunicipiPermisos());
    expect(p).toEqual({ atles: "EDIT", organs: "EDIT", candidatures: "EDIT", persones: "EDIT", importar: false, exportar: false, configuracio: false });
    expect(nivellClauAtles(p, "atles.importar")).toBe("NONE");
    expect(nivellClauAtles(p, "atles.exportar")).toBe("NONE");
    expect(nivellClauAtles(p, "atles.configuracio")).toBe("NONE");
    expect(nivellClauAtles(p, "atles.desconeguda")).toBe("NONE");
  });

  it("sense el permís d'espai no hi ha accés; els contactes depenen del permís pare", () => {
    expect(permisosAtlesDeEspai(emptyMunicipiPermisos()).atles).toBe("NONE");
    const nomesVeure = permisosAtlesDeEspai(normalizeMunicipiPermisos({ atles: "VIEW" }));
    expect(nomesVeure).toMatchObject({ atles: "VIEW", organs: "VIEW", candidatures: "VIEW", persones: "NONE" });
    expect(nivellSuficient(nivellClauAtles(nomesVeure, "atles.organs"), "EDIT")).toBe(false);
    expect(nivellSuficient(nivellClauAtles(nomesVeure, "atles"), "VIEW")).toBe(true);
    // Contactes sense el pare: la normalització els anul·la
    expect(normalizeMunicipiPermisos({ atles: "NONE", "atles.contactes": "EDIT" })["atles.contactes"]).toBe("NONE");
  });

  it("l'administrador de l'espai hi té accés complet; l'assessor, de lectura; consulta, cap", () => {
    const [admin, assessor, consulta] = DEFAULT_MUNICIPI_ROLS;
    expect(admin.permisos.atles).toBe("EDIT");
    expect(admin.permisos["atles.vincle"]).toBe("EDIT");
    expect(assessor.permisos.atles).toBe("VIEW");
    expect(assessor.permisos["atles.vincle"]).toBe("NONE");
    expect(consulta.permisos.atles).toBe("NONE");
  });
});

describe("Atles a l'espai municipal — rutes", () => {
  it("resol rutes, prioritza els literals i rebutja mètodes i rutes no permeses", () => {
    expect(resolRutaEspai(["ambits", "M08019"], "GET")).toEqual({ patro: "ambits/:id", params: { id: "M08019" } });
    expect(resolRutaEspai(["regidors", "sincronitza"], "POST")).toEqual({ patro: "regidors/sincronitza", params: {} });
    expect(resolRutaEspai(["regidors", "abc"], "PATCH")).toEqual({ patro: "regidors/:id", params: { id: "abc" } });
    expect(resolRutaEspai(["persones", "abc"], "DELETE")).toBe("METODE");
    expect(resolRutaEspai(["radar"], "GET")).toBeNull();
    expect(resolRutaEspai(["taula"], "GET")).toBeNull();
    expect(resolRutaEspai(["importar"], "POST")).toBeNull();
    expect(resolRutaEspai(["exportar"], "GET")).toBeNull();
    expect(resolRutaEspai(["abast"], "GET")).toBeNull();
    expect(resolRutaEspai(["configuracio", "tipusOrgan"], "POST")).toBeNull();
    expect(resolRutaEspai([], "GET")).toBeNull();
  });

  it("cada ruta permesa existeix a /api/atles amb el mètode i està connectada al despatxador", () => {
    const proxy = fs.readFileSync(path.join(ROOT, "app/api/municipi/[slug]/atles/[...ruta]/route.ts"), "utf8");
    for (const r of RUTES_ESPAI) {
      const fitxer = path.join(ROOT, "app/api/atles", r.patro.replace(/:id/g, "[id]"), "route.ts");
      expect(fs.existsSync(fitxer), r.patro).toBe(true);
      const src = fs.readFileSync(fitxer, "utf8");
      for (const m of r.metodes) expect(new RegExp(`export async function ${m}\\b`).test(src), `${r.patro} ${m}`).toBe(true);
      const clau = /^[a-z]+$/.test(r.patro) ? new RegExp(`\\b${r.patro}\\b`) : new RegExp(`"${r.patro.replace(/[/:]/g, (c) => `\\${c}`)}"`);
      expect(clau.test(proxy), `despatxador: ${r.patro}`).toBe(true);
      // Cap ruta accessible des de l'espai no ha de saltar-se guarda() (on s'aplica l'abast de l'espai)
      expect(/guarda\(req,/.test(src), `${r.patro} usa guarda()`).toBe(true);
    }
  });
});

describe("vinculació", () => {
  it("extreu el nom del municipi del nom de l'espai", () => {
    expect(textMunicipiDeEspai("Ajuntament de Vic")).toBe("Vic");
    expect(textMunicipiDeEspai("Ajuntament d'Olot")).toBe("Olot");
    expect(textMunicipiDeEspai("Sant Cugat del Vallès")).toBe("Sant Cugat del Vallès");
    expect(textMunicipiDeEspai("Badalona (grup municipal)")).toBe("Badalona");
  });
});

describe("client: reescriptura dins de l'espai", () => {
  it("reescriu només les rutes de l'API de l'Atles", async () => {
    const { reescriuUrlAtles } = await import("@/lib/atles-espai");
    const base = "/api/municipi/vic";
    expect(reescriuUrlAtles("/api/atles/ambits/M08298?eleccio=x", base)).toBe("/api/municipi/vic/atles/ambits/M08298?eleccio=x");
    expect(reescriuUrlAtles("/api/atles/organs", base)).toBe("/api/municipi/vic/atles/organs");
    expect(reescriuUrlAtles("http://h:1/api/atles/regidors", base, "http://h:1")).toBe("http://h:1/api/municipi/vic/atles/regidors");
    expect(reescriuUrlAtles("/api/atlesx/a", base)).toBe("/api/atlesx/a");
    expect(reescriuUrlAtles("/api/organigrama/1", base)).toBe("/api/organigrama/1");
    expect(reescriuUrlAtles("https://altre.cat/api/atles/a", base, "http://h:1")).toBe("https://altre.cat/api/atles/a");
  });

  it("decideix el destí dels enllaços de les fitxes", async () => {
    const { destiEnllacAtles } = await import("@/lib/atles-espai");
    const o = { municipiIne: "08019", atlesGlobal: false, clioUser: false };
    expect(destiEnllacAtles("/atles/ambit/M08019-D01?pestanya=organs", o)).toEqual({ tipus: "espai", ambit: "M08019-D01", pestanya: "organs" });
    expect(destiEnllacAtles("/atles/ambit/M08019", o)).toEqual({ tipus: "espai", ambit: "M08019", pestanya: null });
    expect(destiEnllacAtles("/atles/ambit/DBCN", o)).toEqual({ tipus: "bloca" });
    expect(destiEnllacAtles("/atles/ambit/M080190", o)).toEqual({ tipus: "bloca" });
    expect(destiEnllacAtles("/atles?sel=M08019", { ...o, atlesGlobal: true })).toEqual({ tipus: "global" });
    expect(destiEnllacAtles("/organigrama/abc", o)).toEqual({ tipus: "bloca" });
    expect(destiEnllacAtles("/municipi/barcelona", o)).toBeNull();
  });
});
