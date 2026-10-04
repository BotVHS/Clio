import { describe, it, expect } from "vitest";
import {
  DEFAULT_MUNICIPI_ROLS,
  MUNICIPI_FEATURES,
  fullMunicipiPermisos,
  isValidMunicipiPermisosInput,
  isValidMunicipiSlug,
  municipiLevelAtLeast,
  municipiPermisosWithin,
  municipiSlugFromHost,
  normalizeMunicipiPermisos,
  parseMunicipiBaseHosts,
  slugifyMunicipi,
} from "@/lib/municipi-permissions";

describe("permisos municipals — normalització", () => {
  it("absència de registre = NONE (res no es permet si no s'autoritza)", () => {
    const p = normalizeMunicipiPermisos({});
    for (const f of MUNICIPI_FEATURES) expect(p[f.key]).toBe("NONE");
    expect(normalizeMunicipiPermisos(null)).toEqual(p);
    expect(normalizeMunicipiPermisos(["decrets"])).toEqual(p);
  });

  it("descarta claus desconegudes i nivells invàlids", () => {
    const p = normalizeMunicipiPermisos({ decrets: "VIEW", admin: "EDIT", membres: "ROOT" });
    expect(p.decrets).toBe("VIEW");
    expect(p.membres).toBe("NONE");
    expect("admin" in p).toBe(false);
  });

  it("retalla nivells no suportats per la funcionalitat", () => {
    // decrets.analisi només té NONE/EDIT: VIEW → NONE
    expect(normalizeMunicipiPermisos({ decrets: "EDIT", "decrets.analisi": "VIEW" })["decrets.analisi"]).toBe("NONE");
    // permisos només té NONE/EDIT
    expect(normalizeMunicipiPermisos({ permisos: "EDIT" }).permisos).toBe("EDIT");
  });

  it("cascada: sense veure decrets no es poden analitzar ni eliminar", () => {
    const p = normalizeMunicipiPermisos({ decrets: "NONE", "decrets.analisi": "EDIT", "decrets.eliminar": "EDIT" });
    expect(p["decrets.analisi"]).toBe("NONE");
    expect(p["decrets.eliminar"]).toBe("NONE");
  });

  it("perfil de personalitat: només VIEW i depèn de veure plens", () => {
    expect(normalizeMunicipiPermisos({ plens: "VIEW", "plens.personalitat": "VIEW" })["plens.personalitat"]).toBe("VIEW");
    // EDIT no existeix per a aquesta funcionalitat: es retalla a VIEW
    expect(normalizeMunicipiPermisos({ plens: "VIEW", "plens.personalitat": "EDIT" })["plens.personalitat"]).toBe("VIEW");
    expect(normalizeMunicipiPermisos({ plens: "NONE", "plens.personalitat": "VIEW" })["plens.personalitat"]).toBe("NONE");
    expect(isValidMunicipiPermisosInput({ "plens.personalitat": "EDIT" })).toBe(false);
    expect(fullMunicipiPermisos()["plens.personalitat"]).toBe("VIEW");
  });

  it("valida l'entrada de l'API", () => {
    expect(isValidMunicipiPermisosInput({ decrets: "VIEW" })).toBe(true);
    expect(isValidMunicipiPermisosInput({ decrets: "SUPER" })).toBe(false);
    expect(isValidMunicipiPermisosInput({ desconeguda: "VIEW" })).toBe(false);
    expect(isValidMunicipiPermisosInput({ permisos: "VIEW" })).toBe(false);
    expect(isValidMunicipiPermisosInput("decrets")).toBe(false);
  });
});

describe("permisos municipals — rols", () => {
  it("l'Administrador té tots els permisos i és de sistema", () => {
    const admin = DEFAULT_MUNICIPI_ROLS.find((r) => r.nom === "Administrador");
    expect(admin?.sistema).toBe(true);
    expect(admin?.permisos).toEqual(fullMunicipiPermisos());
  });

  it("l'Assessor no gestiona permisos ni elimina decrets", () => {
    const a = normalizeMunicipiPermisos(DEFAULT_MUNICIPI_ROLS.find((r) => r.nom === "Assessor")?.permisos);
    expect(a.permisos).toBe("NONE");
    expect(a["decrets.eliminar"]).toBe("NONE");
    expect(a.decrets).toBe("EDIT");
  });

  it("detecta escalades en assignar rols", () => {
    const assessor = normalizeMunicipiPermisos(DEFAULT_MUNICIPI_ROLS[1].permisos);
    const consulta = normalizeMunicipiPermisos(DEFAULT_MUNICIPI_ROLS[2].permisos);
    expect(municipiPermisosWithin(consulta, assessor)).toBe(true);
    expect(municipiPermisosWithin(fullMunicipiPermisos(), assessor)).toBe(false);
  });

  it("compara nivells", () => {
    expect(municipiLevelAtLeast("EDIT", "VIEW")).toBe(true);
    expect(municipiLevelAtLeast("VIEW", "EDIT")).toBe(false);
    expect(municipiLevelAtLeast(undefined, "VIEW")).toBe(false);
  });
});

describe("espais municipals — slugs i subdominis", () => {
  it("genera slugs vàlids a partir del nom", () => {
    expect(slugifyMunicipi("L'Hospitalet de Llobregat")).toBe("lhospitalet-de-llobregat");
    expect(slugifyMunicipi("Sant Cugat del Vallès")).toBe("sant-cugat-del-valles");
    expect(slugifyMunicipi("Cervià de Ter")).toBe("cervia-de-ter");
    expect(slugifyMunicipi("Sant Pere Pescador")).toBe("sant-pere-pescador");
    expect(isValidMunicipiSlug(slugifyMunicipi("Castell-Platja d'Aro"))).toBe(true);
  });

  it("rebutja slugs invàlids o reservats", () => {
    expect(isValidMunicipiSlug("ripoll")).toBe(true);
    expect(isValidMunicipiSlug("Ripoll")).toBe(false);
    expect(isValidMunicipiSlug("-ripoll")).toBe(false);
    expect(isValidMunicipiSlug("rip oll")).toBe(false);
    expect(isValidMunicipiSlug("www")).toBe(false);
    expect(isValidMunicipiSlug("api")).toBe(false);
    expect(isValidMunicipiSlug("espais")).toBe(false);
    expect(isValidMunicipiSlug("")).toBe(false);
  });

  it("extreu el municipi del subdomini", () => {
    const bases = parseMunicipiBaseHosts(undefined);
    expect(bases).toEqual(["localhost"]);
    expect(municipiSlugFromHost("ripoll.localhost:3000", bases)).toBe("ripoll");
    expect(municipiSlugFromHost("RIPOLL.localhost", bases)).toBe("ripoll");
    expect(municipiSlugFromHost("localhost:3000", bases)).toBeNull();
    expect(municipiSlugFromHost("a.b.localhost:3000", bases)).toBeNull();
    expect(municipiSlugFromHost("www.localhost:3000", bases)).toBeNull();
    expect(municipiSlugFromHost(null, bases)).toBeNull();
  });

  it("admet diversos dominis base", () => {
    const bases = parseMunicipiBaseHosts("localhost, clio.exemple.cat");
    expect(municipiSlugFromHost("olot.clio.exemple.cat", bases)).toBe("olot");
    expect(municipiSlugFromHost("clio.exemple.cat", bases)).toBeNull();
    expect(municipiSlugFromHost("olot.altre.cat", bases)).toBeNull();
  });
});

describe("permisos municipals — auditoria", () => {
  it("la funcionalitat «auditoria» és al catàleg, només NONE/VIEW", () => {
    const f = MUNICIPI_FEATURES.find((x) => x.key === "auditoria");
    expect(f?.levels).toEqual(["NONE", "VIEW"]);
    expect(isValidMunicipiPermisosInput({ auditoria: "VIEW" })).toBe(true);
    expect(isValidMunicipiPermisosInput({ auditoria: "EDIT" })).toBe(false);
    expect(normalizeMunicipiPermisos({ auditoria: "EDIT" }).auditoria).toBe("VIEW");
    expect(normalizeMunicipiPermisos({}).auditoria).toBe("NONE");
  });

  it("l'Administrador la té; Assessor i Consulta no", () => {
    expect(fullMunicipiPermisos().auditoria).toBe("VIEW");
    const rol = (nom: string) => DEFAULT_MUNICIPI_ROLS.find((r) => r.nom === nom)!.permisos;
    expect(rol("Administrador").auditoria).toBe("VIEW");
    expect(rol("Assessor").auditoria).toBe("NONE");
    expect(rol("Consulta").auditoria).toBe("NONE");
    expect(municipiLevelAtLeast(rol("Administrador").auditoria, "VIEW")).toBe(true);
  });
});
