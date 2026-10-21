import { describe, expect, it } from "vitest";
import { camiMesCurt, centralitat, comunitats, construeixGraf, consellersComuns, senyalsDeRisc, type EntitatEntrada, type EnllacEntrada } from "@/lib/investigacio/graf";
import { disposicioForces, disposicioRadial } from "@/lib/investigacio/disposicio";

const ent = (id: string, tipus: "EMPRESA" | "PERSONA", extra: Partial<EntitatEntrada> = {}): EntitatEntrada => ({
  id, slug: id, nom: id.toUpperCase(), tipus, identitatId: null, robinson: false, estatEmpresa: "activa", cif: null, municipi: null, provincia: null,
  adreca: null, codiPostal: null, capitalEur: null, nivell: 1, estat: "FET", ocult: false, marques: [], ...extra,
});
let n = 0;
const vin = (o: string, d: string, carrec = "Consejero", actiu = true): EnllacEntrada => ({ id: `l${n++}`, origenId: o, destiId: d, carrec, actiu, desde: null, fins: actiu ? null : "01/01/2020", mandats: 1 });

describe("graf", () => {
  const entitats = [
    ent("e1", "EMPRESA", { nivell: 0 }), ent("e2", "EMPRESA"), ent("e3", "EMPRESA"),
    ent("p1", "PERSONA", { identitatId: "I", identitatNom: "Persona U" }), ent("p1b", "PERSONA", { identitatId: "I", identitatNom: "Persona U" }),
    ent("p2", "PERSONA"), ent("p3", "PERSONA"),
  ];
  const enllacos = [vin("p1", "e1"), vin("p1b", "e2", "ADM.UNICO"), vin("p2", "e1"), vin("p2", "e2"), vin("p3", "e3"), vin("p2", "e3", "Apoderado", false)];
  const g = construeixGraf(entitats, enllacos, "e1");

  it("agrupa les identitats en un sol node i agrega vincles", () => {
    const u = g.nodes.find((x) => x.id === "i:I")!;
    expect(u.entitatIds.sort()).toEqual(["p1", "p1b"]);
    expect(u.nom).toBe("Persona U");
    expect(u.variants).toEqual(["P1", "P1B"]);
    expect(u.grau).toBe(2);
    expect(g.nodes.find((x) => x.id === "e1")!.origen).toBe(true);
    expect(construeixGraf(entitats, enllacos, "e1", { fusionar: false }).nodes.length).toBe(7);
  });

  it("camí més curt", () => {
    const c = camiMesCurt(g, "i:I", "p3")!;
    expect(c.nodes.length).toBe(5); // i:I → e1|e2 → p2 → e3 → p3
    expect(c.nodes[0]).toBe("i:I");
    expect(c.nodes.at(-1)).toBe("p3");
    expect(camiMesCurt(g, "i:I", "p3", { nomesActius: true })).toBeNull();
  });

  it("consellers comuns i centralitat", () => {
    const cc = consellersComuns(g, { minComuns: 2 });
    expect(cc[0]).toMatchObject({ a: "e1", b: "e2" });
    expect(cc[0].comuns.map((c) => c.id).sort()).toEqual(["i:I", "p2"]);
    const c = centralitat(g);
    expect(c[0].id).toBe("p2");
    expect(comunitats(g).size).toBe(6);
  });

  it("senyals de risc", () => {
    const molts = [ent("x", "PERSONA"), ...Array.from({ length: 6 }, (_, i) => ent(`s${i}`, "EMPRESA", { adreca: "C/ Major 1", codiPostal: "08500", capitalEur: 3000 }))];
    const g2 = construeixGraf(molts, molts.slice(1).map((e) => vin("x", e.id, "ADM.UNICO")), null);
    const s = senyalsDeRisc(g2);
    expect(s.some((x) => x.tipus === "MULTIADMINISTRADOR" && x.nodes.length === 7)).toBe(true);
    expect(s.some((x) => x.tipus === "MATEIXA_ADRECA")).toBe(true);
    expect(s.filter((x) => x.tipus === "CAPITAL_MINIM").length).toBe(6);
  });

  it("disposicions", () => {
    const nodes = g.nodes.map((x) => ({ id: x.id, nivell: x.nivell, r: 12 }));
    const ar = g.arestes.map((a) => ({ source: a.source, target: a.target }));
    const f = disposicioForces(nodes, ar);
    expect(Object.keys(f).length).toBe(nodes.length);
    expect(Object.values(f).every((p) => Number.isFinite(p.x) && Number.isFinite(p.y))).toBe(true);
    const r = disposicioRadial(nodes, ar, "e1");
    expect(r.e1).toEqual({ x: 0, y: 0 });
  });
});
