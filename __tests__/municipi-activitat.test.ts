import { describe, it, expect } from "vitest";
import {
  coincideixCerca,
  descriuActivitat,
  diaISO,
  diffActivitat,
  esVencuda,
  isActivitatTipus,
  ordreDesplacat,
  titolCopia,
  type TascaSnapshot,
} from "@/lib/municipi-activitat";

const base: TascaSnapshot = {
  titol: "Revisar el pressupost",
  columna: { id: "c1", nom: "Per fer" },
  sprint: null,
  prioritat: "MITJANA",
  tipus: "TASCA",
  punts: null,
  dataLimit: null,
  assignats: [{ id: "u1", name: "Anna" }],
  decret: null,
};

describe("historial — diffActivitat", () => {
  it("no genera res si no hi ha canvis", () => {
    expect(diffActivitat(base, { ...base, assignats: [...base.assignats] })).toEqual([]);
  });

  it("detecta canvi d'estat i de sprint amb els noms", () => {
    const d = diffActivitat(base, { ...base, columna: { id: "c2", nom: "En curs" }, sprint: { id: "s1", nom: "Sprint 1" } });
    expect(d).toEqual([
      { tipus: "ESTAT", dades: { de: "Per fer", a: "En curs" } },
      { tipus: "SPRINT", dades: { de: null, a: "Sprint 1" } },
    ]);
  });

  it("separa persones afegides i tretes amb usuariId", () => {
    const d = diffActivitat(base, { ...base, assignats: [{ id: "u2", name: "Joan" }] });
    expect(d).toEqual([
      { tipus: "ASSIGNAT", usuariId: "u2", dades: { nom: "Joan" } },
      { tipus: "DESASSIGNAT", usuariId: "u1", dades: { nom: "Anna" } },
    ]);
  });

  it("registra camps (prioritat, punts, data, títol, tipus, decret)", () => {
    const d = diffActivitat(base, {
      ...base,
      prioritat: "URGENT",
      tipus: "INCIDENCIA",
      punts: 5,
      dataLimit: "2026-10-10",
      titol: "Nou títol",
      decret: { id: "d1", titol: "Decret 12/2026" },
    });
    expect(d.map((x) => x.tipus)).toEqual(["PRIORITAT", "TIPUS", "PUNTS", "DATA_LIMIT", "TITOL", "DECRET"]);
    expect(d.find((x) => x.tipus === "DECRET")?.dades).toEqual({ de: null, a: "Decret 12/2026" });
  });

  it("no confon un canvi d'ordre dins la mateixa columna amb un moviment", () => {
    expect(diffActivitat(base, { ...base, columna: { id: "c1", nom: "Per fer (reanomenada)" } })).toEqual([]);
  });
});

describe("historial — textos", () => {
  it("descriu cada tipus", () => {
    expect(descriuActivitat("CREADA", null)).toBe("ha creat la targeta");
    expect(descriuActivitat("ESTAT", { de: "Per fer", a: "Fet" })).toBe("ha mogut la targeta de «Per fer» a «Fet»");
    expect(descriuActivitat("SPRINT", { de: null, a: "Sprint 2" })).toBe("ha planificat la targeta a «Sprint 2»");
    expect(descriuActivitat("SPRINT", { de: "Sprint 2", a: null })).toContain("backlog");
    expect(descriuActivitat("ASSIGNAT", { nom: "Joan" })).toBe("ha assignat la targeta a Joan");
    expect(descriuActivitat("PRIORITAT", { de: "BAIXA", a: "URGENT" })).toBe("ha canviat la prioritat de baixa a urgent");
    expect(descriuActivitat("PUNTS", { de: null, a: 3 })).toBe("ha estimat la targeta en 3 punts");
    expect(descriuActivitat("PUNTS", { de: 3, a: null })).toBe("ha tret l'estimació de punts");
    expect(descriuActivitat("DATA_LIMIT", { de: null, a: null })).toBe("ha tret la data límit");
    expect(descriuActivitat("DECRET", { de: "D-1", a: null })).toBe("ha desvinculat el decret «D-1»");
    expect(descriuActivitat("DUPLICADA", { numero: 7 })).toContain("#7");
    expect(descriuActivitat("DE_SUBTASCA", { numero: 3 })).toContain("#3");
  });
  it("tolera dades malformades i tipus desconeguts", () => {
    expect(descriuActivitat("ESTAT", "brossa")).toContain("«undefined»");
    expect(descriuActivitat("XYZ", null)).toBe("ha modificat la targeta");
    expect(isActivitatTipus("ESTAT")).toBe(true);
    expect(isActivitatTipus("XYZ")).toBe(false);
  });
});

describe("tauler — cerca per clau", () => {
  const t = { numero: 12, titol: "Revisar ordenança 3", etiquetes: ["urbanisme"] };
  const t112 = { numero: 112, titol: "Una altra", etiquetes: [] };
  it("una clau troba exactament el número", () => {
    expect(coincideixCerca(t, "RIP-12", "RIP")).toBe(true);
    expect(coincideixCerca(t112, "RIP-12", "RIP")).toBe(false);
    expect(coincideixCerca(t, "rip12", "RIP")).toBe(true);
    expect(coincideixCerca(t, "#12", "RIP")).toBe(true);
    expect(coincideixCerca(t, "RIP-1", "RIP")).toBe(false);
  });
  it("un número sol troba la targeta i els títols que el contenen", () => {
    expect(coincideixCerca(t, "12", "RIP")).toBe(true);
    expect(coincideixCerca(t112, "12", "RIP")).toBe(false);
    expect(coincideixCerca(t, "3", "RIP")).toBe(true); // "ordenança 3"
  });
  it("text al títol o a les etiquetes; clau d'un altre prefix es tracta com a text", () => {
    expect(coincideixCerca(t, "ORDENANÇA", "RIP")).toBe(true);
    expect(coincideixCerca(t, "urban", "RIP")).toBe(true);
    expect(coincideixCerca(t, "GEN-12", "RIP")).toBe(false);
    expect(coincideixCerca(t, "   ", "RIP")).toBe(true);
  });
});

describe("tauler — vençudes, còpies i reordenació", () => {
  const avui = new Date("2026-09-30T10:00:00Z");
  it("vençuda només si la data és anterior a avui i no està feta", () => {
    expect(esVencuda("2026-09-29T00:00:00.000Z", false, avui)).toBe(true);
    expect(esVencuda("2026-09-30T00:00:00.000Z", false, avui)).toBe(false);
    expect(esVencuda("2026-09-29T00:00:00.000Z", true, avui)).toBe(false);
    expect(esVencuda(null, false, avui)).toBe(false);
    expect(diaISO("no-data")).toBeNull();
  });
  it("títol de còpia sense passar de 200 i sense acumular sufixos", () => {
    expect(titolCopia("Tasca")).toBe("Tasca (còpia)");
    expect(titolCopia("Tasca (còpia)")).toBe("Tasca (còpia)");
    expect(titolCopia("x".repeat(200)).length).toBe(200);
  });
  it("desplaça una posició amunt o avall", () => {
    const o = [1000, 2000, 3000];
    expect(ordreDesplacat(o, 1, -1)).toBe(0);
    expect(ordreDesplacat(o, 1, 1)).toBe(4000);
    expect(ordreDesplacat(o, 0, 1)).toBe(2500);
    expect(ordreDesplacat(o, 0, -1)).toBeNull();
    expect(ordreDesplacat(o, 2, 1)).toBeNull();
  });
});
