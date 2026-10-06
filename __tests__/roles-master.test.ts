import { describe, it, expect } from "vitest";
import {
  esMaster, esAdminOMaster, rolDeSessio, rolVisiblePer, potGestionarCompte, potAssignarRol,
  parseMasterEmails, esEmailMasterBootstrap, nivellRol, etiquetaRol, ROLS,
} from "@/lib/roles";

describe("Rols — MASTER ⊇ ADMIN", () => {
  it("MASTER passa totes les comprovacions d'admin", () => {
    expect(esAdminOMaster("MASTER")).toBe(true);
    expect(esAdminOMaster("ADMIN")).toBe(true);
    expect(esAdminOMaster("ASSESSOR")).toBe(false);
    expect(esAdminOMaster("COLLABORADOR")).toBe(false);
    expect(esAdminOMaster(undefined)).toBe(false);
  });

  it("només MASTER és MASTER", () => {
    expect(esMaster("MASTER")).toBe(true);
    for (const r of ["ADMIN", "ASSESSOR", "COLLABORADOR", null, undefined, "master"]) expect(esMaster(r)).toBe(false);
  });

  it("a la sessió MASTER es presenta com ADMIN (les comprovacions role === 'ADMIN' el deixen passar)", () => {
    expect(rolDeSessio("MASTER")).toBe("ADMIN");
    expect(rolDeSessio("ADMIN")).toBe("ADMIN");
    expect(rolDeSessio("ASSESSOR")).toBe("ASSESSOR");
  });

  it("jerarquia de nivells", () => {
    expect(nivellRol("MASTER")).toBeGreaterThan(nivellRol("ADMIN"));
    expect(nivellRol("ADMIN")).toBeGreaterThan(nivellRol("ASSESSOR"));
    expect(ROLS.map(etiquetaRol)).toEqual(["Master", "Administrador", "Assessor", "Col·laborador"]);
  });

  it("els no-MASTER veuen un MASTER com a ADMIN", () => {
    expect(rolVisiblePer("MASTER", false)).toBe("ADMIN");
    expect(rolVisiblePer("MASTER", true)).toBe("MASTER");
    expect(rolVisiblePer("ASSESSOR", false)).toBe("ASSESSOR");
  });

  it("només un MASTER gestiona comptes MASTER i concedeix MASTER", () => {
    expect(potGestionarCompte(false, "MASTER")).toBe(false);
    expect(potGestionarCompte(true, "MASTER")).toBe(true);
    expect(potGestionarCompte(false, "ADMIN")).toBe(true);
    expect(potAssignarRol(false, "MASTER")).toBe(false);
    expect(potAssignarRol(true, "MASTER")).toBe(true);
    expect(potAssignarRol(false, "ADMIN")).toBe(true);
    expect(potAssignarRol(true, "SUPERUSER")).toBe(false);
  });
});

describe("Rols — MASTER_EMAILS", () => {
  it("parseja, normalitza i deduplica", () => {
    expect(parseMasterEmails(" A@x.cat, b@y.cat;a@X.cat  c@z.cat noemail ")).toEqual(["a@x.cat", "b@y.cat", "c@z.cat"]);
    expect(parseMasterEmails(undefined)).toEqual([]);
    expect(parseMasterEmails("")).toEqual([]);
  });

  it("compara sense distingir majúscules", () => {
    expect(esEmailMasterBootstrap("Xlbert@Proton.me", "xlbert@proton.me")).toBe(true);
    expect(esEmailMasterBootstrap("altre@proton.me", "xlbert@proton.me")).toBe(false);
    expect(esEmailMasterBootstrap("xlbert@proton.me", undefined)).toBe(false);
  });
});
