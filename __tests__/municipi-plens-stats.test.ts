import { describe, it, expect } from "vitest";
import { GRUP_NO_ADSCRIT, type GrupMunicipal, type PleEstadistic, type PlensEstadistiquesDataset, type Regidor, type TornEstadistic } from "@/lib/municipi-grups";
import {
  CLAU_ALTRES,
  CLAU_NO_ADSCRIT,
  CLAU_NO_ID,
  FILTRE_PER_DEFECTE,
  aCsv,
  abansDespres,
  agregarPerTemps,
  agregarVotacions,
  anysDisponibles,
  calcularEstadistiques,
  canvisConsistori,
  comparativaInteranual,
  construirContext,
  evolucioRegidor,
  filtreActiu,
  formatDurada,
  formatEscons,
  hrefMoment,
  mapaCalorMensual,
  matriuRepliques,
  mediana,
  rangAny,
  rangUltims12Mesos,
  seleccionarPlens,
  sumarMesos,
  type FiltreEstadistiques,
} from "@/lib/municipi-plens-stats";

const grup = (id: string, govern: boolean, ordre: number): GrupMunicipal => ({
  id, nom: `Grup ${id}`, sigles: id.toUpperCase(), color: "#0f4c81", govern, descripcio: null, web: null, ordre, actiu: true,
});
const regidor = (id: string, grupId: string | null, rol: Regidor["rol"] = "REGIDOR", actiu = true, extra: Partial<Regidor> = {}): Regidor => ({
  id, grupId, noAdscrit: false, dataAlta: null, dataBaixa: null, motiuBaixa: null, substitueixId: null, adscripcions: [],
  nom: `Regidor ${id}`, rol, carrec: null, portaveu: false, delegacions: null, foto: null, email: null, actiu, ordre: 0, ...extra,
});
/** Grup actual dels regidors del dataset bàsic (cap canvi de grup) */
const G: Record<string, string | null> = { a: "g1", b: "g1", c: "g2", d: "g2", e: "g2", s: null };
const t = (s: number, e: number, r: string | null, p = 10, k: string | null = null, g: string | null = r ? G[r] ?? null : null): TornEstadistic => ({ s, e, r, k, p, g });
const ple = (id: string, dataPle: string | null, torns: TornEstadistic[], extra: Partial<PleEstadistic> = {}): PleEstadistic => {
  const d = dataPle ? new Date(dataPle) : null;
  return {
    id, titol: `Ple ${id}`, youtubeId: "x", dataPle,
    periodeAny: d ? d.getUTCFullYear() : null, periodeMes: d ? d.getUTCMonth() + 1 : null, descripcio: null,
    composicio: { g1: 2, g2: 3 },
    duradaSegons: null, idioma: "ca", diaritzat: true, parlantsSenseAssignar: 0, torns, analisi: null, ...extra,
  };
};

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
    expect(filtreActiu({ ...F, desde: "2026-01" })).toBe(true);
  });
});

describe("selecció de plens", () => {
  it("ordena cronològicament amb els sense període al final", () => {
    expect(seleccionarPlens(dataset.plens, F).map((p) => p.id)).toEqual(["p1", "p2", "p0"]);
  });
  it("el rang de períodes exclou els plens sense període", () => {
    expect(seleccionarPlens(dataset.plens, { ...F, desde: "2026-03" }).map((p) => p.id)).toEqual(["p2"]);
    expect(seleccionarPlens(dataset.plens, { ...F, fins: "2026-02" }).map((p) => p.id)).toEqual(["p1"]);
    const st = calcularEstadistiques(dataset, { ...F, desde: "2026-01" });
    expect(st.qualitat.sensePeriodeExclosos).toBe(1);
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
    expect(g1.escons).toBe(2); // composicio de cada ple
    expect(g2.escons).toBe(3);
    expect(g1.pctEscons).toBeCloseTo(40);
    expect(g1.pctTempsGrups).toBeCloseTo(52.5);
    expect(g1.representacio).toBeCloseTo(12.5);
    expect(g2.membres).toBe(3);
    expect(g2.segonsPerEsco).toBeCloseTo(95 / 3);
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

  it("evolució d'un regidor per ple", () => {
    const ev = evolucioRegidor(agregarPerTemps(st.plens, "ple").blocs, "c");
    expect(ev.map((x) => x.segons)).toEqual([30, 60, 0]);
    expect(ev[1].pct).toBeCloseTo(60);
    expect(ev[2].plensMandat).toBe(1); // p0 sense data: regidor actiu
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

// ─── Historial del consistori i model de període ─────────────────────────────
//
// x: grup A fins al 2026-04-01, després no adscrit.
// y: grup B, renuncia el 2026-04-01; z (grup B) el substitueix.
// w: grup A sempre.
// Plens (durada 100 s): h1 febrer, h2 març, h4 maig, h3 = ple d'AGOST celebrat el 30 de juliol.
describe("historial: grups per data, mandat i període", () => {
  const A = grup("A", true, 1);
  const B = grup("B", false, 2);
  const x = regidor("x", null, "REGIDOR", true, {
    noAdscrit: true,
    adscripcions: [
      { id: "1", grupId: "A", tipus: "GRUP", desde: null, fins: "2026-04-01T00:00:00Z", notes: null },
      { id: "2", grupId: null, tipus: "NO_ADSCRIT", desde: "2026-04-01T00:00:00Z", fins: null, notes: null },
    ],
  });
  const y = regidor("y", "B", "REGIDOR", false, { dataBaixa: "2026-04-01T00:00:00Z", motiuBaixa: "Renúncia" });
  const z = regidor("z", "B", "REGIDOR", true, { dataAlta: "2026-04-01T00:00:00Z", substitueixId: "y" });
  const w = regidor("w", "A");
  const tt = (s: number, e: number, r: string, g: string | null): TornEstadistic => ({ s, e, r, k: null, p: e - s, g });
  const abans = { A: 2, B: 1 };
  const despres = { A: 1, [GRUP_NO_ADSCRIT]: 1, B: 1 };
  const hist: PlensEstadistiquesDataset = {
    generatAt: "2026-10-01T00:00:00Z",
    grups: [A, B],
    regidors: [x, y, z, w],
    plens: [
      ple("h3", "2026-07-30T18:00:00Z", [tt(0, 40, "x", GRUP_NO_ADSCRIT), tt(40, 60, "z", "B")], { periodeAny: 2026, periodeMes: 8, duradaSegons: 100, composicio: despres }),
      ple("h1", "2026-02-15T18:00:00Z", [tt(0, 60, "x", "A"), tt(60, 90, "y", "B"), tt(90, 100, "w", "A")], { duradaSegons: 100, composicio: abans }),
      ple("h4", "2026-05-20T18:00:00Z", [tt(0, 10, "z", "B")], { duradaSegons: 100, composicio: despres }),
      ple("h2", "2026-03-15T18:00:00Z", [tt(0, 30, "x", "A")], { duradaSegons: 100, composicio: abans }),
    ],
  };
  const st = calcularEstadistiques(hist, F);

  it("ordena per període (el ple d'agost celebrat al juliol va després del de maig)", () => {
    expect(st.plens.map((p) => p.ple.id)).toEqual(["h1", "h2", "h4", "h3"]);
  });

  it("el filtre de període fa servir el mes al qual correspon, no la data de celebració", () => {
    expect(seleccionarPlens(hist.plens, { ...F, desde: "2026-08", fins: "2026-08" }).map((p) => p.id)).toEqual(["h3"]);
    expect(seleccionarPlens(hist.plens, { ...F, desde: "2026-07", fins: "2026-07" }).map((p) => p.id)).toEqual([]);
    expect(seleccionarPlens(hist.plens, { ...F, fins: "2026-07" }).map((p) => p.id)).toEqual(["h1", "h2", "h4"]);
    expect(seleccionarPlens(hist.plens, { ...F, ...rangAny(2026) }).length).toBe(4);
  });

  it("dreceres de període", () => {
    expect(rangUltims12Mesos(new Date(2026, 9, 1))).toEqual({ desde: "2025-11", fins: null });
    expect(sumarMesos({ any: 2026, mes: 1 }, -1)).toEqual({ any: 2025, mes: 12 });
    expect(anysDisponibles(hist.plens)).toEqual([2026]);
  });

  it("temps per grup segons el grup del dia del ple (t.g), no el grup actual", () => {
    const g = (k: string) => st.grups.find((x) => x.info.clau === k)!;
    expect(g("A").segons).toBe(100); // x 60 + 30 (quan era d'A) + w 10
    expect(g(CLAU_NO_ADSCRIT).segons).toBe(40); // x a h3
    expect(g("B").segons).toBe(60); // y 30 + z 20 + z 10
    expect(g(CLAU_NO_ADSCRIT).info.nom).toBe("No adscrits");
    expect(st.ctx.grups.map((x) => x.clau)).toEqual(["A", "B", CLAU_NO_ADSCRIT]);
  });

  it("escons de la composició de cada ple, ponderats per durada", () => {
    const g = (k: string) => st.grups.find((x) => x.info.clau === k)!;
    expect(g("A").escons).toBeCloseTo(1.5);
    expect(g("A").pctEscons).toBeCloseTo(50);
    expect(g("B").pctEscons).toBeCloseTo(100 / 3);
    expect(g(CLAU_NO_ADSCRIT).pctEscons).toBeCloseTo(100 / 6);
    expect(g("A").pctTempsGrups).toBeCloseTo(50);
    expect(g(CLAU_NO_ADSCRIT).representacio).toBeCloseTo(20 - 100 / 6);
    expect(g("A").membres).toBe(2); // x (fins a l'abril) i w
    expect(st.governOposicio.noAdscrits.segons).toBe(40);
    expect(formatEscons(1.5)).toBe("1,5");
    expect(formatEscons(2)).toBe("2");
  });

  it("trajectòria i temps per grup d'un regidor que canvia de grup", () => {
    const rx = st.regidors.find((r) => r.regidor.id === "x")!;
    expect(rx.trajectoria).toEqual(["A", CLAU_NO_ADSCRIT]);
    expect(rx.clauGrup).toBe(CLAU_NO_ADSCRIT);
    expect(rx.perGrup.map((p) => [p.clau, p.segons, p.plens])).toEqual([["A", 90, 2], [CLAU_NO_ADSCRIT, 40, 2]]);
    expect(rx.perGrup[1].primer).toBe("2026-05");
    expect(rx.perGrup[1].darrer).toBe("2026-08");
  });

  it("assistència activa sobre els plens del mandat (baixes i substituts)", () => {
    const r = (id: string) => st.regidors.find((x) => x.regidor.id === id)!;
    expect(r("y").plensMandat).toBe(2); // h1, h2
    expect(r("y").assistenciaActiva).toBe(50);
    expect(r("z").plensMandat).toBe(2); // h4, h3
    expect(r("z").assistenciaActiva).toBe(100);
    expect(r("z").segonsPerPle).toBe(15);
    expect(r("w").plensMandat).toBe(4);
    expect(r("w").assistenciaActiva).toBe(25);
    expect(st.plens[0].mandat).toEqual({ x: "A", y: "B", w: "A" });
  });

  it("filtre de grup: compta només els torns i els plens del mandat en aquell grup", () => {
    const sa = calcularEstadistiques(hist, { ...F, grups: ["A"] });
    const rx = sa.regidors.find((r) => r.regidor.id === "x")!;
    expect(rx.segons).toBe(90);
    expect(rx.plensMandat).toBe(2);
    expect(rx.trajectoria).toEqual(["A"]);
    expect(sa.regidors.map((r) => r.regidor.id).sort()).toEqual(["w", "x"]);
  });

  it("rèpliques amb el grup del dia del ple", () => {
    const m = matriuRepliques(hist, F, { ometrePresidencia: false, minDurada: 0 });
    const i = (k: string) => m.claus.indexOf(k);
    expect(m.comptes[i("A")][i("B")]).toBe(1); // h1 x→y
    expect(m.comptes[i(CLAU_NO_ADSCRIT)][i("B")]).toBe(1); // h3 x→z
  });

  it("agregació per mes, trimestre i any (amb forats del calendari)", () => {
    const mes = agregarPerTemps(st.plens, "mes");
    expect(mes.blocs.map((b) => b.key)).toEqual(["2026-02", "2026-03", "2026-04", "2026-05", "2026-06", "2026-07", "2026-08"]);
    expect(mes.blocs.map((b) => b.plens.length)).toEqual([1, 1, 0, 1, 0, 0, 1]);
    expect(mes.blocs[2].buit).toBe(true);
    expect(mes.blocs[6].label).toBe("ago. 2026");
    expect(mes.blocs[6].perGrup[CLAU_NO_ADSCRIT]).toBe(40);
    const tri = agregarPerTemps(st.plens, "trimestre");
    expect(tri.blocs.map((b) => [b.label, b.plens.length])).toEqual([["T1 2026", 2], ["T2 2026", 1], ["T3 2026", 1]]);
    const any = agregarPerTemps(st.plens, "any");
    expect(any.blocs).toHaveLength(1);
    expect(any.blocs[0].durada).toBe(400);
    expect(any.blocs[0].mandat.y).toBe(2);
    expect(any.blocs[0].regidorsAmbParaula).toBe(4);
    const ev = evolucioRegidor(mes.blocs, "z");
    expect(ev[0].plensMandat).toBe(0); // al febrer encara no era regidor: no és un zero
    expect(ev[3]).toMatchObject({ segons: 10, plensMandat: 1 });
  });

  it("agregació per ple: etiquetes de període i plens sense període", () => {
    const d2 = { ...hist, plens: [...hist.plens, ple("h5", "2026-08-05T18:00:00Z", []), ple("h6", null, [])] };
    const s2 = calcularEstadistiques(d2, F);
    const r = agregarPerTemps(s2.plens, "ple");
    expect(r.blocs.map((b) => b.label).slice(3)).toEqual(["ago. 2026 (1)", "ago. 2026 (2)", "Ple h6"]);
    expect(r.sensePeriode).toBe(1);
    expect(agregarPerTemps(s2.plens, "mes").sensePeriode).toBe(1);
    expect(s2.qualitat.plensSensePeriode).toBe(1);
  });

  it("mapa de calor mes × any", () => {
    const m = mapaCalorMensual(st.plens);
    expect(m.anys).toEqual([2026]);
    expect(m.celes[0][7]).toEqual({ plens: 1, segonsPle: 100, segonsConsiderats: 60 });
    expect(m.celes[0][6].plens).toBe(0); // juliol: el ple celebrat al juliol és d'agost
  });

  it("comparació interanual en els mateixos mesos", () => {
    const d2 = { ...hist, plens: [...hist.plens, ple("h0", "2025-02-10T18:00:00Z", [tt(0, 50, "w", "A")], { duradaSegons: 100, composicio: abans }), ple("h9", "2025-11-10T18:00:00Z", [tt(0, 50, "w", "A")], { composicio: abans })] };
    const c = comparativaInteranual(d2, F, 2026)!;
    expect(c.mesFi).toBe(8);
    expect(c.plensActual).toBe(4);
    expect(c.plensAnterior).toBe(1); // h9 (novembre) queda fora
    const gA = c.grups.find((g) => g.clau === "A")!;
    expect(gA.actual.pct).toBeCloseTo(50);
    expect(gA.anterior.pct).toBeCloseTo(100);
    expect(gA.difPp).toBeCloseTo(-50);
    const rw = c.regidors.find((r) => r.regidor.id === "w")!;
    expect(rw.actual).toMatchObject({ plens: 4, segons: 10 });
    expect(rw.anterior).toMatchObject({ plens: 1, segons: 50 });
    expect(rw.mostraPetita).toBe(true);
    expect(comparativaInteranual(d2, F, 2030)).toBeNull();
  });

  it("canvis al consistori: relleus, canvis de grup i abans/després", () => {
    const c = canvisConsistori(st.ctx);
    expect(c.relleus).toHaveLength(1);
    expect(c.relleus[0]).toMatchObject({ data: "2026-04-01T00:00:00Z", motiu: "Renúncia", clauGrup: "B" });
    expect(c.relleus[0].sortint?.id).toBe("y");
    expect(c.relleus[0].entrant.id).toBe("z");
    expect(c.canvisGrup.map((g) => [g.regidor.id, g.de, g.a])).toEqual([["x", "A", CLAU_NO_ADSCRIT]]);
    expect(c.baixesSenseSubstitut).toEqual([]);
    const ad = abansDespres(st, "x", c.canvisGrup[0].data);
    expect(ad.abans).toMatchObject({ plens: 2, plensAmbParaula: 2, segons: 90, segonsPerPle: 45 });
    expect(ad.despres).toMatchObject({ plens: 2, plensAmbParaula: 1, segons: 40, assistencia: 50 });
    expect(ad.abans.pctMitja).toBeCloseTo((60 + 100) / 2);
    expect(ad.despres.mostraPetita).toBe(true);
  });
});
