import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";
import { esBloqueig, parseActes, parseCarrecs, parseFitxa, parseSuggeriments, parseVinculacions, capitalEnEuros } from "@/lib/investigacio/datoscif-parse";

const fx = (f: string) => readFileSync(join(__dirname, "..", "__fixtures__", "investigacio", f), "utf8");

describe("datoscif: respostes reals", () => {
  it("sugerencias", () => {
    const s = parseSuggeriments(fx("despatx-i-gabinet-d-auditoria-sl/sugerencias.json"));
    expect(s.length).toBe(3);
    expect(s[0]).toMatchObject({ slug: "despatx-i-gabinet-d-auditoria-sl", tipus: "EMPRESA", nom: "DESPATX I GABINET D'AUDITORIA SL" });
  });

  it("vinculaciones: vigència a partir de hasta", () => {
    const v = parseVinculacions(fx("curtidos-codina-sa/vinculaciones-2-2.json"));
    expect(v.nodes.length).toBe(34);
    expect(v.links.length).toBe(139);
    const elisabeth = v.links.find((l) => l.origen === "codina-satorras-elisabeth");
    expect(elisabeth).toMatchObject({ desti: "curtidos-codina-sa", actiu: false, fins: "03/08/2018" });
    expect(v.links.some((l) => l.origen === "codina-ylla-ariadna" && l.carrec === "Presidente" && l.actiu)).toBe(true);
    expect(v.nodes.find((n) => n.slug === "codina-ylla-ariadna")?.tipus).toBe("PERSONA");
  });

  it("cargos", () => {
    const c = parseCarrecs(fx("curtidos-codina-sa/cargos-p1.json"));
    expect(c.carrecs.length).toBeGreaterThan(5);
    expect(c.carrecs[0]).toMatchObject({ carrec: "Vicepresidente", titularSlug: "costa-codina-raul", empresaSlug: "curtidos-codina-sa", desde: "03/08/2018", fins: "08/01/2025", titularTipus: "PERSONA" });
    expect(parseCarrecs(fx("despatx-i-gabinet-d-auditoria-sl/cargos-p1.json")).carrecs).toEqual([]);
  });

  it("actos", () => {
    const a = parseActes(fx("curtidos-codina-sa/actos-p1.json"));
    expect(a.total).toBe(37);
    expect(a.token).toBeTruthy();
    expect(a.actes[0].tipus).toBe("Nombramientos");
    expect(a.actes[0].carrecs[0]).toMatchObject({ carrec: "Presidente", titulars: [{ slug: "codina-genis-miquel", tipus: "PERSONA" }] });
    expect(a.actes[0].cve).toMatch(/^BORME-A-2014/);
  });

  it("fitxa d'empresa", () => {
    const f = parseFitxa(fx("curtidos-codina-sa/fitxa.html"));
    expect(f).toMatchObject({
      nom: "CURTIDOS CODINA SA", tipus: "EMPRESA", cif: "A08296790", adreca: "Pl Catedral, 2", codiPostal: "08500",
      municipi: "Vic", provincia: "Barcelona", telefon: "93 883 21 61", estatEmpresa: "activa", organAdministracio: "Consejo de administración",
    });
    expect(f.capitalEur).toBeCloseTo(1156263.9);
    expect(f.objecteSocial).toMatch(/PROMOCION INMOBILIARIA/);
    expect(f.coordenades?.lat).toBeCloseTo(41.9279, 3);
    expect(f.organigrama.find((o) => o.carrec === "Presidente")?.titulars[0].slug).toBe("codina-ylla-ariadna");
    expect(f.carrecs.length).toBe(10);
    expect(f.comptadors["càrrecs actuales"]).toBe(22);
    expect(f.codisCarrec["Consejero"]).toBe("43");
    expect(f.actes.length).toBeGreaterThan(0);
    expect(f.actes[0].tipus).toBe("Cambio de domicilio social");
    expect(f.actes[0].linies[0]).toMatch(/CATEDRAL/);
    expect(f.tokenActes).toBeTruthy();
  });

  it("fitxa de persona", () => {
    const f = parseFitxa(fx("codina-genis-miquel/fitxa.html"));
    expect(f.tipus).toBe("PERSONA");
    expect(f.nom).toBe("CODINA GENIS MIQUEL");
    expect(f.comptadors["Cargos activos"]).toBe(2);
    expect(f.carrecs[0]).toMatchObject({ slug: "curtidos-codina-sa", tipus: "EMPRESA", carrec: "Consejero" });
  });

  it("detecta bloquejos", () => {
    expect(esBloqueig(200, "<!doctype html><title>Acceso restringido - DatosCif</title>", false)).toBe(true);
    expect(esBloqueig(200, "<html>", true)).toBe(true);
    expect(esBloqueig(200, fx("curtidos-codina-sa/sugerencias.json"), true)).toBe(false);
    expect(esBloqueig(200, fx("curtidos-codina-sa/fitxa.html"), false)).toBe(false);
    expect(capitalEnEuros("3.006,00 €")).toBe(3006);
  });
});
