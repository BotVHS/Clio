import { describe, it, expect } from "vitest";
import { z } from "zod";
import type { Regidor } from "@/lib/municipi-grups";
import { calcularMulti, valorKpiClio, votacionsDe, type CalculInput } from "@/lib/municipi-plens-multi-calc";
import {
  analisiMultiV2Schema, decidirVerificacio, idsDesconeguts, normalitzaAnalisi, normalitzaMulti, recompteContingut, validarContingut,
} from "@/lib/municipi-plens-ia";

const regidor = (id: string, grupId: string | null, extra: Partial<Regidor> = {}): Regidor => ({
  id, grupId, noAdscrit: false, dataAlta: null, dataBaixa: null, motiuBaixa: null, substitueixId: null, adscripcions: [],
  nom: id.toUpperCase(), rol: "REGIDOR", carrec: null, portaveu: false, delegacions: null, foto: null, email: null, actiu: true, ordre: 0, ...extra,
});

// Govern: g1 (3 escons). Oposició: g2 (2, el nostre grup), g3 (1)
const regidors: Regidor[] = [regidor("a1", "g1"), regidor("a2", "g1"), regidor("a3", "g1"), regidor("b1", "g2"), regidor("b2", "g2"), regidor("c1", "g3")];

const ple1 = {
  versio: 2,
  resum: "Ple de gener",
  punts: [
    { titol: "Pressupost", proposantGrupId: "g1", votacio: { resultat: "APROVAT", vots: { g1: "FAVOR", g2: "CONTRA", g3: "ABSTENCIO" }, font: "ACTA", inici: 100 } },
    { titol: "Moció habitatge", proposantGrupId: "g2", votacio: { resultat: "REBUTJAT", vots: { g1: "CONTRA", g2: "FAVOR", g3: "FAVOR" }, votsIndividuals: { a3: "FAVOR" }, inici: 900 } },
  ],
  temes: [{ titol: "Habitatge", segons: 600 }, { titol: "Pressupost", inici: 0, fi: 300 }],
  preguntes: [
    { pregunta: "Quan s'obrirà la biblioteca?", autorRegidorId: "b1", destinatariRegidorId: "a1", resposta: "Al març", respostaSatisfactoria: true },
    { pregunta: "I el pavelló?", autorRegidorId: "b2", destinatariRegidorId: "a1", respostaSatisfactoria: false },
  ],
  interaccions: [{ deRegidorId: "b1", aRegidorId: "a1", tipus: "RETRET", to: { confrontacio: 0.8 } }],
  to: { perGrup: { g1: { sentiment: 0.4, confrontacio: 0.2 }, g2: { sentiment: -0.3, confrontacio: 0.7 } } },
};
const ple2 = {
  versio: 2,
  resum: "Ple d'abril",
  punts: [{ titol: "Moció neteja", proposantRegidorId: "c1", votacio: { resultat: "APROVAT", vots: { g1: "FAVOR", g2: "FAVOR", g3: "FAVOR" } } }],
  temes: [{ titol: "habitatge", segons: 120 }],
};
// v1 antiga (només votacions)
const ple3 = { versio: 1, resum: "Ple antic", temes: [], votacions: [{ punt: "Ordenança", resultat: "APROVAT", vots: { g1: "FAVOR", g2: "ABSTENCIO" } }], acords: [] };

const input: CalculInput = {
  ara: "2026-06-01T10:00:00Z",
  grups: [
    { id: "g1", nom: "Govern", sigles: "GOV", govern: true },
    { id: "g2", nom: "Nosaltres", sigles: "NOS", govern: false, propi: true },
    { id: "g3", nom: "Tercers", sigles: "TER", govern: false },
  ],
  regidors,
  plens: [
    { id: "p2", titol: "Abril", dataPle: "2026-04-20T18:00:00Z", periodeAny: null, periodeMes: null, analisi: ple2, teActa: false },
    { id: "p1", titol: "Gener", dataPle: "2026-01-20T18:00:00Z", periodeAny: null, periodeMes: null, analisi: ple1, teActa: true, segonsPerGrup: { g1: 1200, g2: 600 }, segonsPerRegidor: { a1: 1000, b1: 600 } },
    { id: "p0", titol: "Sense anàlisi", dataPle: "2026-02-20T18:00:00Z", periodeAny: null, periodeMes: null, analisi: null, teActa: false },
    { id: "p3", titol: "Antic", dataPle: "2025-11-20T18:00:00Z", periodeAny: null, periodeMes: null, analisi: ple3, teActa: false },
  ],
  compromisos: [
    { id: "k1", numero: 1, text: "Obrir la biblioteca", pleId: "p1", grupId: null, autorRegidorId: "a1", estat: "PENDENT_VERIFICACIO", dataPrevista: "2026-03-31", dataCompromis: "2026-01-20T18:00:00Z" },
    { id: "k2", numero: 2, text: "Pla de neteja", pleId: "p1", grupId: "g1", autorRegidorId: null, estat: "COMPLERT", dataPrevista: null, dataCompromis: null },
    { id: "k3", numero: 3, text: "Pavelló", pleId: "p1", grupId: "g1", autorRegidorId: null, estat: "PARCIAL", dataPrevista: "2026-07-01", dataCompromis: null },
    { id: "k4", numero: 4, text: "Carril bici", pleId: "p1", grupId: "g3", autorRegidorId: null, estat: "INCOMPLERT", dataPrevista: null, dataCompromis: null },
  ],
};

describe("calcularMulti", () => {
  const c = calcularMulti(input);
  const g = (id: string) => c.scorecardGrups.find((x) => x.grupId === id)!;

  it("ordena els plens amb anàlisi i ignora els que no en tenen", () => {
    expect(c.plens.map((p) => p.id)).toEqual(["p3", "p1", "p2"]);
    expect(c.qualitatDades).toMatchObject({ plens: 4, plensAmbAnalisi: 3, plensAmbActa: 1, votacions: 4, votacionsFontActa: 1, analisisV1: 1, plensAmbTranscripcio: 1 });
  });

  it("propostes, èxit i vots per grup (punts v2 o votacions v1)", () => {
    expect(g("g2")).toMatchObject({ propostes: 1, aprovades: 0, rebutjades: 1, pctExit: 0, propi: true });
    // El proposant regidor es resol al seu grup
    expect(g("g3")).toMatchObject({ propostes: 1, aprovades: 1, pctExit: 100 });
    expect(g("g1").vots).toMatchObject({ FAVOR: 3, CONTRA: 1 });
    expect(g("g2").vots).toMatchObject({ FAVOR: 2, CONTRA: 1, ABSTENCIO: 1 });
  });

  it("sintonia amb el govern i coincidència amb el nostre grup", () => {
    // g2: vota igual que el govern a p2 i diferent a p1 (x2) i p3 → 1/4
    expect(g("g2").sintoniaGovern).toBe(25);
    // g3 coincideix amb g2 a la moció d'habitatge i a la de neteja (2 de 3)
    expect(g("g3").coincidenciaPropi).toBeCloseTo(66.7, 1);
    expect(g("g2").coincidenciaPropi).toBeNull();
  });

  it("cohesió (Rice) i dissidents", () => {
    const coh = c.cohesioGrups.find((x) => x.grupId === "g1")!;
    // 4 votacions: 3 en bloc (1) i una amb 2 contra 1 → (1+1+1+1/3)/4
    expect(coh.rice).toBeCloseTo((3 + 1 / 3) / 4, 2);
    expect(coh.dissidents).toEqual([{ regidorId: "a3", vegades: 1, refs: [{ pleId: "p1", inici: 900 }] }]);
    expect(c.scorecardRegidors.find((r) => r.regidorId === "a3")?.dissidencies).toBe(1);
  });

  it("govern vs oposició i matriu per finestres", () => {
    expect(c.governVsOposicio.votacions).toBe(4);
    expect(c.governVsOposicio.unanimitats).toBe(1);
    expect(c.governVsOposicio.propostesOposicio).toEqual({ presentades: 2, aprovades: 1, pct: 50 });
    expect(c.matriuVotFinestres.finestres.map((f) => f.clau)).toEqual(["2025-T4", "2026-T1", "2026-T2"]);
    const g1g2 = c.matriuVotFinestres.global.find((p) => (p.a === "g1" && p.b === "g2") || (p.a === "g2" && p.b === "g1"))!;
    expect(g1g2).toMatchObject({ si: 1, n: 4, pct: 25 });
  });

  it("preguntes, temps de paraula, to i interaccions", () => {
    expect(g("g2")).toMatchObject({ preguntes: 2, preguntesSatisf: 1, preguntesValorades: 2, pctPreguntesSatisf: 50, segons: 600, sentiment: -0.3 });
    expect(c.rendimentPreguntes[0]).toMatchObject({ regidorId: "a1", rebudes: 2, satisfactories: 1, insatisfactories: 1 });
    expect(c.grafInteraccions).toEqual([{ de: "g2", a: "g1", n: 1, retrets: 1, confrontacio: 0.8 }]);
    expect(c.rankings.regidorsParaula[0]).toEqual({ regidorId: "a1", valor: 1000 });
  });

  it("mapa de temes per mes (agrupa majúscules i accents)", () => {
    const h = c.mapaTemes.temes.find((t) => t.tema === "Habitatge")!;
    expect(h).toMatchObject({ segons: 720, mencions: 2, perPeriode: { "2026-01": 600, "2026-04": 120 } });
    expect(c.mapaTemes.temes.find((t) => t.tema === "Pressupost")?.segons).toBe(300);
  });

  it("balanç de compromisos amb vençuts", () => {
    const b = c.balancCompromisos;
    expect(b.total).toBe(4);
    // (1 + 0,5) / 3 avaluats
    expect(b.pctCompliment).toBe(50);
    expect(b.vencuts).toHaveLength(1);
    expect(b.vencuts[0]).toMatchObject({ id: "k1", grupId: "g1", diesRetard: 62 });
    expect(b.propers.map((k) => k.id)).toEqual(["k3"]);
    expect(b.perGrup.find((x) => x.grupId === "g1")?.total).toBe(3);
  });

  it("indicadors amb clau estable", () => {
    expect(valorKpiClio(c, "plens.analitzats")).toBe(3);
    expect(valorKpiClio(c, "compromisos.vencuts")).toBe(1);
    expect(valorKpiClio(c, "grup.g2.exit")).toBe(0);
    expect(valorKpiClio(c, "inexistent")).toBeNull();
  });

  it("és robust sense dades", () => {
    const buit = calcularMulti({ grups: [], regidors: [], plens: [], compromisos: [] });
    expect(buit.scorecardGrups).toEqual([]);
    expect(buit.balancCompromisos.pctCompliment).toBeNull();
    expect(buit.governVsOposicio.pctUnanimitat).toBeNull();
    expect(calcularMulti({ ...input, plens: [{ ...input.plens[0], analisi: { brossa: true } }] }).plens).toHaveLength(1);
  });

  it("votacionsDe: punts primer, si no la llista compatible", () => {
    expect(votacionsDe(normalitzaAnalisi(ple1)!.analisi)).toHaveLength(2);
    expect(votacionsDe(normalitzaAnalisi(ple3)!.analisi)[0]).toMatchObject({ titol: "Ordenança", resultat: "APROVAT" });
  });
});

// ─── Esquema MULTI v1/v2 ────────────────────────────────────────────────────

const v2 = {
  versio: 2,
  dataTall: "2026-04-30",
  base: { propostaIdAnterior: "prop0", pleIdsNous: ["p2"] },
  pleIds: ["p1", "p2"],
  titular: "El govern perd suports en habitatge",
  resum: "Resum breu.",
  kpis: [{ clau: "confrontacio.global", titol: "Confrontació", valor: 0.6, sentitBo: "BAIXA" }],
  verificacionsCompromisos: [{ compromisId: "k1", estat: "EN_CURS", nota: "Licitació anunciada", pleId: "p2", inici: 50 }],
  verificacions: [
    { afirmacio: "Hem construït 200 pisos", autorRegidorId: "a1", ref: { pleId: "p2", inici: 30 }, tipus: "XIFRA", confianca: 0.7, evidencia: "L'acta parla de 20", fonts: [{ tipus: "ACTA", pleId: "p2" }, { tipus: "DECRET", decretId: "d1" }], veredicte: "FALS" },
  ],
  oportunitats: [{ titol: "Moció habitatge", tipus: "MOCIO", tema: "Habitatge", contraGrupId: "gX", prioritat: "ALT", impacte: 0.9, urgencia: 0.5, accioSuggerida: "Presentar-la al pròxim ple" }],
  aliances: [{ grupIds: ["g2", "g3"], tipus: "EMERGENT", forca: 60 }],
};

describe("esquema MULTI v2", () => {
  it("els enviaments nous han de ser v2; les guardades poden ser v1", () => {
    const v1 = { versio: 1, pleIds: ["p1", "p2"], resum: "x" };
    expect(validarContingut("MULTI", v1, { nou: true }).success).toBe(false);
    expect(validarContingut("MULTI", v1).success).toBe(true);
    const r = validarContingut("MULTI", v2, { nou: true });
    expect(r.success).toBe(true);
    if (r.success) {
      const d = r.data as z.infer<typeof analisiMultiV2Schema>;
      expect(d.novetats).toEqual([]);
      expect(d.verificacions[0].veredicte).toBe("FALS");
      expect(d.oportunitats[0].refs).toEqual([]);
    }
    expect(validarContingut("MULTI", v2).success).toBe(true);
  });

  it("rebutja claus inestables, veredictes inventats i textos massa llargs", () => {
    expect(validarContingut("MULTI", { ...v2, kpis: [{ clau: "Clau Amb Espais", titol: "x", valor: 1 }] }, { nou: true }).success).toBe(false);
    expect(validarContingut("MULTI", { ...v2, verificacions: [{ ...v2.verificacions[0], veredicte: "MENTIDA" }] }, { nou: true }).success).toBe(false);
    expect(validarContingut("MULTI", { ...v2, resum: "x".repeat(1501) }, { nou: true }).success).toBe(false);
  });

  it("es pot exportar a JSON Schema (guia MCP)", () => {
    const js = z.toJSONSchema(analisiMultiV2Schema) as { properties?: Record<string, unknown> };
    expect(js.properties).toHaveProperty("verificacionsCompromisos");
    expect(js.properties).toHaveProperty("kpis");
  });

  it("ids desconeguts: contraGrupId, pleIdsNous i compromisos; els decrets no es comproven", () => {
    const d = analisiMultiV2Schema.parse(v2);
    const avisos = idsDesconeguts(d, { grups: new Set(["g2", "g3"]), regidors: new Set(["a1"]), plens: new Set(["p1"]), compromisos: new Set(["k1"]), propostes: new Set(["prop0"]) });
    expect(avisos).toContain("Grup desconegut: gX");
    expect(avisos).toContain("Ple desconegut: p2");
    expect(avisos.some((a) => a.includes("d1"))).toBe(false);
    expect(avisos.some((a) => a.includes("k1") || a.includes("prop0"))).toBe(false);
  });

  it("recompte per a la quarantena", () => {
    expect(recompteContingut("MULTI", analisiMultiV2Schema.parse(v2))).toMatchObject({ kpis: 1, verificacions: 1, verificacionsCompromisos: 1, oportunitats: 1 });
  });
});

describe("normalitzaMulti", () => {
  it("v2 tal qual (amb valors per defecte)", () => {
    const n = normalitzaMulti(v2)!;
    expect(n.v1).toBe(false);
    expect(n.analisi.titular).toBe(v2.titular);
    expect(n.analisi.alertes).toEqual([]);
    expect(n.analisi.v1Llistes).toEqual([]);
  });

  it("v1 → forma v2 amb llistes noves buides i el text conservat", () => {
    const n = normalitzaMulti({
      versio: 1,
      pleIds: ["p1", "p2"],
      resum: "Primera frase. Segona frase.",
      aliances: [{ descripcio: "A i B voten junts", grupIds: ["g1"] }],
      temesRecurrents: [{ descripcio: "Habitatge", serie: [{ pleId: "p1", valor: 2 }] }],
      coincidenciesVot: [{ grupA: "g1", grupB: "g2", percent: 80, n: 10 }],
    })!;
    expect(n.v1).toBe(true);
    expect(n.analisi.titular).toBe("Primera frase.");
    expect(n.analisi.kpis).toEqual([]);
    expect(n.analisi.aliances).toEqual([]);
    expect(n.analisi.temesRecurrents[0].descripcio).toBe("Habitatge");
    expect(n.analisi.v1Llistes).toEqual([{ clau: "aliances", items: [expect.objectContaining({ descripcio: "A i B voten junts" })] }]);
    expect(n.analisi.coincidenciesVotV1).toHaveLength(1);
  });

  it("null si no és un objecte", () => {
    expect(normalitzaMulti(null)).toBeNull();
    expect(normalitzaMulti("x")).toBeNull();
  });
});

describe("decidirVerificacio", () => {
  const creada = "2026-05-01T10:00:00Z";
  const ver = { estat: "COMPLERT" as const, pleId: "p2", inici: 30 };

  it("aplica si no hi ha res a l'historial", () => {
    expect(decidirVerificacio({ estat: "PENDENT_VERIFICACIO", seguiment: null }, ver, creada)).toEqual({ accio: "APLICA", conflicteManual: false });
  });

  it("idempotent: omet si la darrera entrada és idèntica", () => {
    const seguiment = [{ data: "2026-05-02T00:00:00Z", estat: "COMPLERT", nota: "x", pleId: "p2", inici: 30, origen: "IA" }];
    expect(decidirVerificacio({ estat: "COMPLERT", seguiment }, ver, creada).accio).toBe("OMET");
  });

  it("mana la persona: una entrada manual posterior a la proposta no se sobreescriu", () => {
    const seguiment = [{ data: "2026-05-03T00:00:00Z", estat: "INCOMPLERT", nota: "revisat", origen: "MANUAL" }];
    expect(decidirVerificacio({ estat: "INCOMPLERT", seguiment }, ver, creada)).toEqual({ accio: "NOMES_HISTORIAL", conflicteManual: true });
    // Manual anterior a la proposta: s'aplica
    const antiga = [{ data: "2026-04-01T00:00:00Z", estat: "INCOMPLERT", nota: "revisat", origen: "MANUAL" }];
    expect(decidirVerificacio({ estat: "INCOMPLERT", seguiment: antiga }, ver, creada).accio).toBe("APLICA");
  });
});

describe("calcularMulti — «nosaltres» sense grup propi (regidor no adscrit)", () => {
  // c1 ha deixat g3 i és no adscrit; és dels nostres. Cap grup marcat com a propi.
  const regs: Regidor[] = [...regidors.filter((r) => r.id !== "c1"), regidor("c1", null, { noAdscrit: true, propi: true })];
  const plens = [
    {
      id: "q1", titol: "Maig", dataPle: "2026-05-20T18:00:00Z", periodeAny: null, periodeMes: null, teActa: false,
      analisi: {
        versio: 2, resum: "Ple de maig",
        punts: [
          { titol: "A", votacio: { resultat: "APROVAT", vots: { g1: "FAVOR", g2: "CONTRA", __no_adscrit: "FAVOR" } } },
          { titol: "B", votacio: { resultat: "REBUTJAT", vots: { g1: "CONTRA", g2: "FAVOR", __no_adscrit: "CONTRA" }, votsIndividuals: { c1: "FAVOR" } } },
        ],
      },
    },
  ];
  const c = calcularMulti({ ...input, grups: input.grups.map((g) => ({ ...g, propi: false })), regidors: regs, plens });

  it("exposa els regidors propis i hi orienta la coincidència de vot", () => {
    expect(c.grupPropiId).toBeNull();
    expect(c.regidorsPropisIds).toEqual(["c1"]);
    // Vot nostre: A → FAVOR (vot dels no adscrits), B → FAVOR (vot individual)
    expect(c.scorecardGrups.find((x) => x.grupId === "g1")!.coincidenciaPropi).toBe(50);
    expect(c.scorecardGrups.find((x) => x.grupId === "g2")!.coincidenciaPropi).toBe(50);
  });
});
