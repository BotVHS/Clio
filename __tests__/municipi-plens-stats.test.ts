import { describe, it, expect } from "vitest";
import type { GrupMunicipal, PleEstadistic, PlensEstadistiquesDataset, Regidor, TornEstadistic } from "@/lib/municipi-grups";
import {
  CLAU_ALTRES,
  CLAU_NO_ID,
  FILTRE_PER_DEFECTE,
  aCsv,
  agregarVotacions,
  calcularEstadistiques,
  construirContext,
  evolucioRegidor,
  filtreActiu,
  formatDurada,
  hrefMoment,
  matriuRepliques,
  mediana,
  seleccionarPlens,
  type FiltreEstadistiques,
} from "@/lib/municipi-plens-stats";

const grup = (id: string, govern: boolean, ordre: number): GrupMunicipal => ({
  id, nom: `Grup ${id}`, sigles: id.toUpperCase(), color: "#0f4c81", govern, descripcio: null, web: null, ordre, actiu: true,
});
const regidor = (id: string, grupId: string | null, rol: Regidor["rol"] = "REGIDOR", actiu = true): Regidor => ({
  id, grupId, nom: `Regidor ${id}`, rol, carrec: null, portaveu: false, delegacions: null, foto: null, email: null, actiu, ordre: 0,
});
const t = (s: number, e: number, r: string | null, p = 10, k: string | null = null): TornEstadistic => ({ s, e, r, k, p });
const ple = (id: string, dataPle: string | null, torns: TornEstadistic[], extra: Partial<PleEstadistic> = {}): PleEstadistic => ({
  id, titol: `Ple ${id}`, youtubeId: "x", dataPle, duradaSegons: null, idioma: "ca", diaritzat: true, parlantsSenseAssignar: 0, torns, analisi: null, ...extra,
});

// Govern: g1 (alcaldessa a, regidor b). Oposició: g2 (c, d). Secretari s (ALTRES, sense grup). e mai no parla.
const dataset: PlensEstadistiquesDataset = {
  generatAt: "2026-01-01T00:00:00Z",
  grups: [grup("g2", false, 2), grup("g1", true, 1)],
  regidors: [
    regidor("a", "g1", "ALCALDE"),
    regidor("b", "g1"),
    regidor("c", "g2"),
    regidor("d", "g2"),
    regidor("e", "g2"),
    regidor("s", null, "ALTRES"),
    regidor("old", "g1", "REGIDOR", false),
  ],
  plens: [
    // Ple 2 (posterior), primer a la llista per provar l'ordre
    ple("p2", "2026-03-10T18:00:00Z", [
      t(0, 10, "a", 20), // 10 s
      t(10, 70, "c", 150), // 60 s
      t(70, 75, "a", 8), // 5 s
      t(75, 100, null, 50, "SPEAKER_09"), // 25 s no identificat
    ], { duradaSegons: 100, parlantsSenseAssignar: 1 }),
    ple("p1", "2026-02-10T18:00:00Z", [
      t(0, 30, "a", 60), // 30 s
      t(30, 90, "b", 120), // 60 s
      t(90, 100, "s", 25), // 10 s
      t(100, 130, "c", 70), // 30 s
      t(130, 135, "d", 12), // 5 s
      t(135, 140, "x-eliminat", 10), // 5 s regidor desconegut → no identificat
    ], { duradaSegons: 200 }),
    ple("p0", null, []),
  ],
};

const F = FILTRE_PER_DEFECTE;

describe("utilitats", () => {
  it("formatDurada", () => {
    expect(formatDurada(12)).toBe("12 s");
    expect(formatDurada(95)).toBe("1 min 35 s");
    expect(formatDurada(5400)).toBe("1 h 30 min");
    expect(formatDurada(7200)).toBe("2 h");
  });
  it("hrefMoment", () => {
    expect(hrefMoment("/municipi/x", "p1", 90.7)).toBe("/municipi/x/plens/p1?t=90");
    expect(hrefMoment("/municipi/x", "p1")).toBe("/municipi/x/plens/p1");
  });
  it("mediana", () => {
    expect(mediana([])).toBe(0);
    expect(mediana([3, 1, 2])).toBe(2);
    expect(mediana([4, 1, 2, 3])).toBe(2.5);
  });
  it("aCsv escapa i fa servir coma decimal", () => {
    const csv = aCsv(["a", "b"], [["x;y", 1.5], ['co"m', null]]);
    expect(csv.startsWith("﻿")).toBe(true);
    expect(csv).toContain('"x;y";1,5');
    expect(csv).toContain('"co""m";');
  });
  it("filtreActiu", () => {
    expect(filtreActiu(F)).toBe(false);
    expect(filtreActiu({ ...F, desde: "2026-01-01" })).toBe(true);
  });
});

describe("selecció de plens", () => {
  it("ordena cronològicament amb els sense data al final", () => {
    expect(seleccionarPlens(dataset.plens, F).map((p) => p.id)).toEqual(["p1", "p2", "p0"]);
  });
  it("el rang de dates exclou els plens sense data", () => {
    expect(seleccionarPlens(dataset.plens, { ...F, desde: "2026-03-01" }).map((p) => p.id)).toEqual(["p2"]);
    expect(seleccionarPlens(dataset.plens, { ...F, fins: "2026-02-10" }).map((p) => p.id)).toEqual(["p1"]);
  });
  it("selecció explícita", () => {
    expect(seleccionarPlens(dataset.plens, { ...F, plens: ["p2"] }).map((p) => p.id)).toEqual(["p2"]);
  });
});

describe("context", () => {
  it("ordena grups per ordre i afegeix la pseudo-categoria Altres", () => {
    const ctx = construirContext(dataset);
    expect(ctx.grups.map((g) => g.clau)).toEqual(["g1", "g2", CLAU_ALTRES]);
    expect(ctx.clauDeRegidor.get("s")).toBe(CLAU_ALTRES);
  });
});

describe("calcularEstadistiques — filtre per defecte", () => {
  const st = calcularEstadistiques(dataset, F);

  it("KPIs i cobertura", () => {
    expect(st.kpis.plens).toBe(3);
    expect(st.kpis.segonsPlens).toBe(300);
    expect(st.kpis.segonsParlats).toBe(240);
    expect(st.kpis.segonsIdentificats).toBe(210);
    expect(st.kpis.cobertura).toBeCloseTo(87.5);
    expect(st.kpis.torns).toBe(10);
    expect(st.kpis.segonsConsiderats).toBe(240);
    expect(st.kpis.paraules).toBe(525);
    // intervencions ≥ 20 s: a30, b60, c30, c60, noid25
    expect(st.kpis.intervencions).toBe(5);
    expect(st.kpis.mitjanaDuradaPle).toBe(100);
    expect(st.kpis.regidorsAmbParaula).toBe(5);
  });

  it("rànquing de regidors, inclosos els que mai no parlen", () => {
    const ids = st.regidors.map((r) => r.regidor.id);
    expect(ids.slice(0, 3)).toEqual(["c", "b", "a"]); // c 90 s, b 60 s, a 45 s
    expect(ids).toContain("e");
    expect(ids).not.toContain("old"); // inactiu sense torns
    const e = st.regidors.find((r) => r.regidor.id === "e")!;
    expect(e.segons).toBe(0);
    expect(e.mostraPetita).toBe(true);
    expect(e.ritme).toBeNull();
  });

  it("mètriques d'un regidor", () => {
    const c = st.regidors.find((r) => r.regidor.id === "c")!;
    expect(c.segons).toBe(90);
    expect(c.torns).toBe(2);
    expect(c.intervencions).toBe(2);
    expect(c.paraules).toBe(220);
    expect(c.ritme).toBeCloseTo(220 / 1.5);
    expect(c.maxTorn).toBe(60);
    expect(c.maxTornPle).toBe("p2");
    expect(c.maxTornInici).toBe(10);
    expect(c.plensAmbParaula).toBe(2);
    expect(c.assistenciaActiva).toBeCloseTo((2 / 3) * 100);
    const a = st.regidors.find((r) => r.regidor.id === "a")!;
    expect(a.vegadesPrimer).toBe(2);
    expect(a.interjeccions).toBe(2);
  });

  it("grups: temps, escons i representació", () => {
    const g1 = st.grups.find((g) => g.info.clau === "g1")!;
    const g2 = st.grups.find((g) => g.info.clau === "g2")!;
    expect(g1.segons).toBe(105);
    expect(g2.segons).toBe(95);
    expect(g1.escons).toBe(2); // old és inactiu
    expect(g2.escons).toBe(3);
    expect(g1.pctEscons).toBeCloseTo(40);
    expect(g1.pctTempsGrups).toBeCloseTo(52.5);
    expect(g1.representacio).toBeCloseTo(12.5);
    expect(g2.membres).toBe(3);
    expect(g2.segonsPerMembre).toBeCloseTo(95 / 3);
    expect(g2.regidorsAmbParaula).toBe(2);
    const altres = st.grups.find((g) => g.info.clau === CLAU_ALTRES)!;
    expect(altres.pctTempsGrups).toBeNull();
    expect(st.noIdentificat.segons).toBe(30);
  });

  it("govern / oposició i presidència", () => {
    expect(st.governOposicio.govern.segons).toBe(105);
    expect(st.governOposicio.oposicio.segons).toBe(95);
    expect(st.governOposicio.altres.segons).toBe(10);
    expect(st.governOposicio.noIdentificat.segons).toBe(30);
    const p = st.presidencia!;
    expect(p.segons).toBe(45);
    expect(p.torns).toBe(3);
    expect(p.pctModeracio).toBeCloseTo((2 / 3) * 100);
    // resta identificada: 240 − 30 (no id) − 45 = 165
    expect(p.ratioResta).toBeCloseTo(45 / 165);
  });

  it("per ple", () => {
    const p2 = st.plens.find((p) => p.ple.id === "p2")!;
    expect(p2.durada).toBe(100);
    expect(p2.pctIdentificat).toBeCloseTo(75);
    expect(p2.parlants).toBe(3);
    expect(p2.grupDominant).toEqual({ clau: "g2", pct: 60 });
    expect(p2.primer).toBe("a");
    expect(p2.ultim).toBe("a");
    const p1 = st.plens.find((p) => p.ple.id === "p1")!;
    expect(p1.durada).toBe(200);
    expect(p1.ultim).toBe("d");
  });

  it("top torns, histograma i posició", () => {
    expect(st.topTorns[0].durada).toBe(60);
    expect(st.topTorns.length).toBe(10);
    const total = st.histograma.reduce((a, b) => a + b.torns, 0);
    expect(total).toBe(10);
    expect(st.histograma[0].torns).toBe(0); // cap < 5 s
    expect(st.histograma[1].torns).toBe(3); // 5–10 s: a5, d5, x5 (10 s cau a 10–20)
    expect(st.posicio.g2.reduce((a, b) => a + b, 0)).toBe(95);
    // c a p2: punt mig 40/100 → franja 4
    expect(st.posicio.g2[4]).toBe(60);
  });

  it("qualitat de dades", () => {
    expect(st.qualitat.segonsNoIdentificat).toBe(30);
    expect(st.qualitat.tornsRegidorDesconegut).toBe(1);
    expect(st.qualitat.plensAmbPendents.map((p) => p.ple.id)).toEqual(["p2", "p1"]);
    expect(st.qualitat.plensSenseTorns.map((p) => p.id)).toEqual(["p0"]);
    expect(st.qualitat.plensSenseData).toBe(1);
  });

  it("evolució d'un regidor", () => {
    const ev = evolucioRegidor(st, "c");
    expect(ev.map((x) => x.segons)).toEqual([30, 60, 0]);
    expect(ev[1].pct).toBeCloseTo(60);
  });
});

describe("calcularEstadistiques — filtres de torns", () => {
  it("excloure no identificats i Altres", () => {
    const f: FiltreEstadistiques = { ...F, incloureNoIdentificat: false, incloureAltres: false };
    const st = calcularEstadistiques(dataset, f);
    expect(st.kpis.segonsConsiderats).toBe(200);
    expect(st.kpis.segonsParlats).toBe(240); // la cobertura no depèn del filtre
    expect(st.grups.map((g) => g.info.clau)).toEqual(["g1", "g2"]);
    expect(st.regidors.map((r) => r.regidor.id)).not.toContain("s");
    expect(st.noIdentificat.segons).toBe(0);
  });

  it("filtre per grup", () => {
    const st = calcularEstadistiques(dataset, { ...F, grups: ["g2"], incloureNoIdentificat: false });
    expect(st.kpis.segonsConsiderats).toBe(95);
    expect(st.regidors.every((r) => r.clauGrup === "g2")).toBe(true);
    expect(st.grups.map((g) => g.info.clau)).toEqual(["g2"]);
    expect(st.grups[0].pctTempsGrups).toBe(100);
    expect(st.presidencia).toBeNull();
  });

  it("llindar d'intervenció configurable", () => {
    const st = calcularEstadistiques(dataset, { ...F, llindarIntervencio: 60 });
    expect(st.kpis.intervencions).toBe(2); // b60, c60
  });

  it("dataset buit", () => {
    const st = calcularEstadistiques({ ...dataset, plens: [] }, F);
    expect(st.kpis.plens).toBe(0);
    expect(st.kpis.cobertura).toBe(0);
    expect(st.kpis.mitjanaDuradaPle).toBe(0);
    expect(st.topTorns).toEqual([]);
  });
});

describe("matriuRepliques", () => {
  it("compta transicions entre grups (sense no identificats)", () => {
    const m = matriuRepliques(dataset, F, { ometrePresidencia: false, minDurada: 0 });
    expect(m.claus).toEqual(["g1", "g2", CLAU_ALTRES]);
    const i = (k: string) => m.claus.indexOf(k);
    // p1: a→b (g1→g1), b→s (g1→altres), s→c (altres→g2), c→d (g2→g2); p2: a→c (g1→g2), c→a (g2→g1)
    expect(m.total).toBe(6);
    expect(m.comptes[i("g1")][i("g1")]).toBe(1);
    expect(m.comptes[i("g1")][i("g2")]).toBe(1);
    expect(m.comptes[i("g2")][i("g1")]).toBe(1);
    expect(m.parelles[0]).toEqual({ de: "a", a: "c", n: 2 });
  });
  it("ometre la presidència connecta els torns del voltant", () => {
    const m = matriuRepliques(dataset, F, { ometrePresidencia: true, minDurada: 0 });
    // p1: b→s, s→c, c→d; p2: només c
    expect(m.total).toBe(3);
  });
  it("durada mínima", () => {
    const m = matriuRepliques(dataset, F, { ometrePresidencia: false, minDurada: 20 });
    // p1: a30 → b60 → c30 ; p2: c60 sol
    expect(m.total).toBe(2);
  });
});

describe("agregarVotacions", () => {
  it("retorna zeros sense anàlisi", () => {
    const v = agregarVotacions(dataset.plens, dataset.grups);
    expect(v.plensAmbAnalisi).toBe(0);
    expect(v.votacions).toBe(0);
  });
  it("agrega vots, sintonia amb el govern i coincidència", () => {
    const plens = [
      ple("v", null, [], {
        analisi: {
          versio: 1, model: null, resum: null,
          temes: [{ titol: "Pressupost" }, { titol: "pressupost " }, { titol: "Urbanisme" }],
          acords: [{ text: "x" }],
          votacions: [
            { punt: "1", resultat: "APROVAT", vots: { g1: "FAVOR", g2: "CONTRA" } },
            { punt: "2", resultat: "APROVAT", vots: { g1: "FAVOR", g2: "FAVOR" } },
            { punt: "3", resultat: "REBUTJAT", vots: { g1: "CONTRA", g2: "ABSENT" } },
          ],
        },
      }),
    ];
    const v = agregarVotacions(plens, dataset.grups);
    expect(v.votacions).toBe(3);
    expect(v.resultats.APROVAT).toBe(2);
    expect(v.perGrup.g2).toEqual({ FAVOR: 1, CONTRA: 1, ABSTENCIO: 0, ABSENT: 1 });
    expect(v.sintoniaGovern.g1).toBe(100);
    expect(v.sintoniaGovern.g2).toBe(50);
    expect(v.coincidencia["g1|g2"]).toBe(50);
    expect(v.acords).toBe(1);
    expect(v.temes[0]).toEqual({ titol: "Pressupost", n: 2 });
  });
});

describe("no identificat", () => {
  it("CLAU_NO_ID present a perGrup del ple", () => {
    const st = calcularEstadistiques(dataset, F);
    expect(st.plens.find((p) => p.ple.id === "p2")!.perGrup[CLAU_NO_ID]).toBe(25);
  });
});
