import { describe, expect, it } from "vitest";
import { calculaCalendari, dataFita, diesEntre, quartDiumengeMaig } from "@/lib/atles-calendari";
import { dhondt, escenariAgregat, escenariMunicipi, pctMinimPerRegidors } from "@/lib/atles-dhondt";

describe("Calendari electoral (municipals 2027)", () => {
  it("quart diumenge de maig", () => {
    expect(quartDiumengeMaig(2027)).toBe("2027-05-23");
    expect(quartDiumengeMaig(2023)).toBe("2023-05-28");
    expect(quartDiumengeMaig(2019)).toBe("2019-05-26");
  });

  const cal = calculaCalendari({ data: "2027-05-23" }, new Date("2026-10-13T10:00:00Z"));

  it("convocatòria estimada 54 dies abans i terminis de la LOREG", () => {
    expect(cal.convocatoria).toBe("2027-03-30");
    expect(cal.convocatoriaEstimada).toBe(true);
    expect(dataFita(cal, "REPRESENTANTS_GENERALS")).toBe("2027-04-08");
    const pres = cal.fites.find((f) => f.clau === "PRESENTACIO_CANDIDATURES")!;
    expect([pres.data, pres.dataFi]).toEqual(["2027-04-14", "2027-04-19"]);
    expect(dataFita(cal, "PUBLICACIO_CANDIDATURES")).toBe("2027-04-21");
    expect(dataFita(cal, "PROCLAMACIO")).toBe("2027-04-26");
    expect(dataFita(cal, "PUBLICACIO_PROCLAMADES")).toBe("2027-04-27");
    const camp = cal.fites.find((f) => f.clau === "CAMPANYA")!;
    expect([camp.data, camp.dataFi]).toEqual(["2027-05-07", "2027-05-21"]);
    expect(dataFita(cal, "REFLEXIO")).toBe("2027-05-22");
    expect(dataFita(cal, "CONSTITUCIO_AJUNTAMENTS")).toBe("2027-06-12");
  });

  it("dies fins i fita següent", () => {
    expect(cal.fites.find((f) => f.clau === "ELECCIONS")!.diesFins).toBe(diesEntre("2026-10-13", "2027-05-23"));
    expect(cal.seguent?.clau).toBe("CONVOCATORIA");
    expect(cal.fites.every((f) => f.estat === "PENDENT")).toBe(true);
  });

  it("es recalcula amb la convocatòria real i accepta ajustos", () => {
    const c2 = calculaCalendari({ data: "2027-05-23", dataConvocatoria: "2027-03-29" }, new Date("2027-04-15T00:00:00Z"), { fites: { PROCLAMACIO: "2027-04-28" }, desactivades: ["REFLEXIO"] });
    expect(c2.convocatoriaEstimada).toBe(false);
    expect(dataFita(c2, "REPRESENTANTS_GENERALS")).toBe("2027-04-07");
    expect(dataFita(c2, "PROCLAMACIO")).toBe("2027-04-28");
    expect(c2.fites.find((f) => f.clau === "PROCLAMACIO")!.manual).toBe(true);
    expect(dataFita(c2, "REFLEXIO")).toBeNull();
    expect(c2.fites.find((f) => f.clau === "PRESENTACIO_CANDIDATURES")!.estat).toBe("EN_CURS");
    expect(c2.fites.find((f) => f.clau === "CONVOCATORIA")!.estat).toBe("PASSADA");
  });
});

describe("D'Hondt i escenaris", () => {
  it("repartiment clàssic", () => {
    const r = dhondt([{ id: "A", vots: 340000 }, { id: "B", vots: 280000 }, { id: "C", vots: 160000 }, { id: "D", vots: 60000 }, { id: "E", vots: 15000 }], 7);
    expect(r.escons).toEqual({ A: 3, B: 3, C: 1, D: 0, E: 0 });
    expect(r.excloses).toEqual(["E"]); // < 5 %
  });

  it("llindar del 5 % sobre vots vàlids (inclou blancs)", () => {
    const r = dhondt([{ id: "A", vots: 900 }, { id: "B", vots: 52 }], 5, { votsBlanc: 100 });
    expect(r.excloses).toEqual(["B"]); // 52 < 5 % de 1052
    expect(r.escons.A).toBe(5);
  });

  it("empat de quocients: guanya qui té més vots", () => {
    const r = dhondt([{ id: "A", vots: 200 }, { id: "B", vots: 100 }], 2);
    expect(r.escons).toEqual({ A: 2, B: 0 });
  });

  it("escenari d'un municipi i percentatge mínim", () => {
    const e = escenariMunicipi(47000, 20, { nPartits: 4 });
    expect(e.ple).toBe(21);
    // 20 % i 4 rivals iguals (20 % cada un): 4 regidors per cap i l'empat del darrer escó
    // es resol per ordre d'entrada (sorteig determinista)
    expect(Object.values(e.repartiment!).reduce((s, x) => s + x, 0)).toBe(21);
    expect(e.regidors).toBe(5);
    expect(e.majoria).toBe(false);
    expect(escenariMunicipi(47000, 60).majoria).toBe(true);
    expect(escenariMunicipi(180, 40).llistesObertes).toBe(true);
    const min = pctMinimPerRegidors(47000, 1)!;
    expect(min).toBeGreaterThan(4);
    expect(min).toBeLessThan(6);
    expect(escenariMunicipi(47000, min).regidors).toBeGreaterThanOrEqual(1);
    expect(pctMinimPerRegidors(150, 1)).toBeNull();
  });

  it("escenari agregat", () => {
    const r = escenariAgregat([
      { ambitId: "M1", poblacio: 47000, ambCandidatura: true },
      { ambitId: "M2", poblacio: 900, ambCandidatura: false },
      { ambitId: "M3", poblacio: 120, ambCandidatura: true },
    ], 15, { nomesAmbCandidatura: true });
    expect(r.municipis).toBe(2);
    expect(r.regidors).toBeGreaterThan(0);
    expect(r.detall.find((x) => x.ambitId === "M3")!.regidors).toBeNull();
  });
});
