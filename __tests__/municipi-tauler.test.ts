import { describe, it, expect } from "vitest";
import {
  burndown,
  clauTasca,
  colorClasses,
  diesRestants,
  estatDataLimit,
  inicials,
  normalitzaEtiquetes,
  ordreEntre,
  ordrePerIndex,
  prefixClau,
  sprintStats,
} from "@/lib/municipi-tauler";
import { MUNICIPI_FEATURE_MAP, normalizeMunicipiPermisos, DEFAULT_MUNICIPI_ROLS } from "@/lib/municipi-permissions";

describe("tauler — ordenació fraccionària", () => {
  it("insereix entre veïns i als extrems", () => {
    expect(ordreEntre(null, null)).toBe(1000);
    expect(ordreEntre(1000, 2000)).toBe(1500);
    expect(ordreEntre(null, 1000)).toBe(0);
    expect(ordreEntre(3000, null)).toBe(4000);
  });
  it("calcula l'ordre per posició", () => {
    const o = [1000, 2000, 3000];
    expect(ordrePerIndex(o, 0)).toBeLessThan(1000);
    expect(ordrePerIndex(o, 1)).toBe(1500);
    expect(ordrePerIndex(o, 3)).toBe(4000);
    expect(ordrePerIndex(o, 99)).toBe(4000);
    expect(ordrePerIndex([], 0)).toBe(1000);
  });
});

describe("tauler — claus i presentació", () => {
  it("prefix de clau a partir del slug", () => {
    expect(prefixClau("ripoll")).toBe("RIP");
    expect(prefixClau("sant-cugat-del-valles")).toBe("SVA");
    expect(prefixClau("olot")).toBe("OLO");
    expect(prefixClau("vic")).toBe("VIC");
    expect(clauTasca("ripoll", 12)).toBe("RIP-12");
  });
  it("inicials", () => {
    expect(inicials("Joan Puig i Serra")).toBe("JS");
    expect(inicials("Anna")).toBe("A");
    expect(inicials("  ")).toBe("?");
  });
  it("color desconegut → slate", () => {
    expect(colorClasses("verd-fluor")).toEqual(colorClasses("slate"));
  });
  it("normalitza etiquetes", () => {
    expect(normalitzaEtiquetes([" Urbanisme ", "urbanisme", "", 3, "PLE"])).toEqual(["urbanisme", "ple"]);
    expect(normalitzaEtiquetes("x")).toEqual([]);
    expect(normalitzaEtiquetes(Array.from({ length: 20 }, (_, i) => `e${i}`))).toHaveLength(8);
  });
});

describe("tauler — dates", () => {
  const avui = new Date("2026-10-10T12:00:00Z");
  it("dies restants", () => {
    expect(diesRestants("2026-10-15", avui)).toBe(5);
    expect(diesRestants("2026-10-08", avui)).toBe(-2);
    expect(diesRestants(null, avui)).toBeNull();
  });
  it("estat de la data límit", () => {
    expect(estatDataLimit(null, false, avui)).toBe("cap");
    expect(estatDataLimit("2026-10-01", false, avui)).toBe("vencuda");
    expect(estatDataLimit("2026-10-11", false, avui)).toBe("aviat");
    expect(estatDataLimit("2026-10-30", false, avui)).toBe("ok");
    expect(estatDataLimit("2026-10-01", true, avui)).toBe("feta");
  });
});

describe("tauler — estadístiques i burndown", () => {
  const tasques = [
    { punts: 3, completadaAt: "2026-10-02T10:00:00Z", finalitzada: true },
    { punts: 5, completadaAt: null, finalitzada: false },
    { punts: 2, completadaAt: "2026-10-04T10:00:00Z", finalitzada: true },
  ];
  it("progrés per punts", () => {
    const s = sprintStats(tasques);
    expect(s).toMatchObject({ total: 3, fetes: 2, punts: 10, puntsFets: 5 });
    expect(s.progres).toBeCloseTo(0.5);
  });
  it("progrés per targetes si no hi ha punts", () => {
    const s = sprintStats([{ punts: null, completadaAt: null, finalitzada: true }, { punts: null, completadaAt: null, finalitzada: false }]);
    expect(s.progres).toBeCloseTo(0.5);
    expect(sprintStats([]).progres).toBe(0);
  });
  it("burndown: ideal lineal i real fins avui", () => {
    const b = burndown(tasques, new Date("2026-10-01"), new Date("2026-10-11"), new Date("2026-10-05T12:00:00Z"));
    expect(b.unitat).toBe("punts");
    expect(b.punts).toHaveLength(11);
    expect(b.punts[0]).toMatchObject({ dia: "2026-10-01", ideal: 10, real: 10 });
    expect(b.punts[1].real).toBe(7); // el dia 2 es completen 3 punts
    expect(b.punts[3].real).toBe(5); // el dia 4, 2 punts més
    expect(b.punts[4].real).toBe(5);
    expect(b.punts[5].real).toBeNull(); // futur
    expect(b.punts[10].ideal).toBe(0);
  });
});

describe("tauler — permisos", () => {
  it("sprints depèn de tauler (cascada)", () => {
    expect(MUNICIPI_FEATURE_MAP["tauler.sprints"].parent).toBe("tauler");
    expect(normalizeMunicipiPermisos({ tauler: "NONE", "tauler.sprints": "EDIT" })["tauler.sprints"]).toBe("NONE");
  });
  it("rols per defecte", () => {
    const [admin, assessor, consulta] = DEFAULT_MUNICIPI_ROLS.map((r) => normalizeMunicipiPermisos(r.permisos));
    expect(admin.tauler).toBe("EDIT");
    expect(admin["tauler.sprints"]).toBe("EDIT");
    expect(assessor.tauler).toBe("EDIT");
    expect(assessor["tauler.sprints"]).toBe("NONE");
    expect(consulta.tauler).toBe("VIEW");
  });
});
