import { describe, expect, it } from "vitest";
import {
  agregaCobertura,
  alertesWarRoom,
  anomaliesEstadistiques,
  calculaEscalaAt,
  calendariEleccio,
  comparaRecomptes,
  conflictesAssignacions,
  configEscalat,
  CONFIG_ALERTES_DEFECTE,
  dinsAmbit,
  elegibilitatInterventor,
  estatActaResultant,
  estatCoberturaMeses,
  estatSla,
  horaLocal,
  instantLocal,
  matchCandidatura,
  nivellInicial,
  normalitzaCodiMesa,
  normalitzaIne,
  normalitzaTelefon,
  potActuar,
  potDifondreResultats,
  potVeure,
  prioritatPerDefecte,
  projeccioMostra,
  puntuacioCua,
  regidorsPerPoblacio,
  repartimentDHondt,
  seguentNivell,
  seleccionaMostra,
  terminiInterventorsTancat,
  testUltimDigit,
  transicioTriatge,
  validaAritmetica,
  validaDni,
  validaIne,
  validaNie,
  zRobust,
  afegeixValidacio,
  mascaraTelefon,
  type CoordinacioActiva,
  type ElementTriatge,
} from "@/lib/diad-core";

const CANDS = [
  { id: "ac", sigles: "AC", nom: "Aliança Catalana", propia: true, sinonims: ["Aliança"] },
  { id: "psc", sigles: "PSC", nom: "Partit dels Socialistes de Catalunya" },
  { id: "erc", sigles: "ERC", nom: "Esquerra Republicana" },
  { id: "jxc", sigles: "JUNTS", nom: "Junts per Catalunya", sinonims: ["JxCat"] },
];

describe("codis", () => {
  it("valida INE i el normalitza", () => {
    expect(validaIne("08019")).toBe(true);
    expect(validaIne("99019")).toBe(false);
    expect(validaIne("28079", { nomesCatalunya: true })).toBe(false);
    expect(normalitzaIne(8019)).toBe("08019");
    expect(normalitzaIne("080193")).toBe("08019");
    expect(normalitzaIne("abc")).toBeNull();
  });

  it("normalitza codis de mesa en molts formats", () => {
    for (const raw of ["08-019-01-001-A", "0801901001A", "08 019 01 001 a", "08019-1-1-A", "8-19-1-1-A"]) {
      expect(normalitzaCodiMesa(raw)?.codi, raw).toBe("08-019-01-001-A");
    }
    expect(normalitzaCodiMesa("08-019-01-001")).toBeNull();
    expect(normalitzaCodiMesa("hola")).toBeNull();
  });

  it("valida DNI i NIE amb la lletra de control", () => {
    expect(validaDni("12345678Z")).toBe(true);
    expect(validaDni("12345678A")).toBe(false);
    expect(validaDni("12.345.678-z")).toBe(true);
    expect(validaNie("X1234567L")).toBe(true);
    expect(validaNie("X1234567A")).toBe(false);
  });

  it("normalitza i emmascara telèfons", () => {
    expect(normalitzaTelefon("612 34 56 78")).toBe("34612345678");
    expect(normalitzaTelefon("+34 612345678")).toBe("34612345678");
    expect(normalitzaTelefon("12")).toBeNull();
    expect(mascaraTelefon("34612345678")).toBe("3••••••••78");
  });
});

describe("hora local i calendari", () => {
  it("converteix hora local de Catalunya (estiu, UTC+2)", () => {
    const d = instantLocal("2027-05-23", "08:15");
    expect(d.toISOString()).toBe("2027-05-23T06:15:00.000Z");
    expect(horaLocal(d)).toBe("08:15");
  });

  it("calendari municipal amb el tancament de nomenaments a T-3", () => {
    const cal = calendariEleccio("2027-05-23", "MUNICIPALS");
    expect(cal.find((f) => f.id === "NOMENAMENT_INTERVENTORS")?.data).toBe("2027-05-20");
    expect(cal.find((f) => f.id === "VOT_CORREU_SOLLICITUD")?.data).toBe("2027-05-13");
    expect(cal.some((f) => f.id === "CONSTITUCIO_AJUNTAMENTS")).toBe(true);
    expect(terminiInterventorsTancat("2027-05-23", new Date("2027-05-20T20:00:00Z"))).toBe(false);
    expect(terminiInterventorsTancat("2027-05-23", new Date("2027-05-20T22:30:00Z"))).toBe(true);
  });

  it("no permet difondre resultats abans d'hora (europees a les 23:00)", () => {
    const eur = { data: "2029-06-10", tipus: "EUROPEES" as const, horaTancament: "20:00" };
    expect(potDifondreResultats(eur, instantLocal("2029-06-10", "22:00"))).toBe(false);
    expect(potDifondreResultats(eur, instantLocal("2029-06-10", "23:01"))).toBe(true);
  });
});

describe("candidatures", () => {
  it("troba per sigles, sinònim, nom i amb una errada", () => {
    expect(matchCandidatura("ac", CANDS)?.id).toBe("ac");
    expect(matchCandidatura("A.C.", CANDS)?.id).toBe("ac");
    expect(matchCandidatura("JxCat", CANDS)?.id).toBe("jxc");
    expect(matchCandidatura("Esquerra Republicana", CANDS)?.id).toBe("erc");
    expect(matchCandidatura("JUNST", CANDS)?.id).toBe("jxc");
    expect(matchCandidatura("PP", CANDS)).toBeNull();
  });
});

describe("validació aritmètica de l'acta", () => {
  const base = {
    electors: 612,
    certificacions: 0,
    votants: 431,
    nuls: 11,
    blanc: 12,
    linies: [
      { candidaturaId: "ac", vots: 74 },
      { candidaturaId: "psc", vots: 200 },
      { candidaturaId: "erc", vots: 80 },
      { candidaturaId: "jxc", vots: 54 },
    ],
  };

  it("acta correcta", () => {
    const r = validaAritmetica(base, { candidatures: CANDS, electorsOficial: 612 });
    expect(r.ok).toBe(true);
    expect(r.suma.total).toBe(431);
    expect(r.participacio).toBeCloseTo(431 / 612);
  });

  it("V-02: la suma no quadra", () => {
    const r = validaAritmetica({ ...base, votants: 429 });
    expect(r.errors.map((e) => e.id)).toContain("V-02");
    expect(r.errors.find((e) => e.id === "V-02")?.diferencia).toBe(2);
  });

  it("V-01: camps buits", () => {
    const r = validaAritmetica({ ...base, nuls: null });
    expect(r.errors[0].id).toBe("V-01");
  });

  it("V-06: més votants que electors", () => {
    const r = validaAritmetica({ ...base, electors: 400 });
    expect(r.errors.map((e) => e.id)).toContain("V-06");
  });

  it("V-09 i V-10: candidatura desconeguda i cens diferent", () => {
    const r = validaAritmetica(
      { ...base, linies: [...base.linies.slice(0, 3), { sigles: "XYZ", vots: 54 }] },
      { candidatures: CANDS, electorsOficial: 600 }
    );
    expect(r.errors.map((e) => e.id)).toEqual(expect.arrayContaining(["V-09", "V-10"]));
  });

  it("V-08: llista oberta (≤250 hab.)", () => {
    const r = validaAritmetica(
      { votants: 100, nuls: 0, blanc: 0, linies: [{ candidaturaId: "ac", vots: 300 }, { candidaturaId: "psc", vots: 150 }] },
      { tipus: "MUNICIPALS", poblacio: 200 }
    );
    expect(r.errors.map((e) => e.id)).toContain("V-08");
    expect(r.errors.map((e) => e.id)).not.toContain("V-02");
  });

  it("avisos de coherència (C-01, C-08, C-14, C-15)", () => {
    const r = validaAritmetica(
      { ...base, certificacions: 9, electors: 612 },
      {
        votantsLlista: 430,
        candidatures: CANDS,
        altresActes: [{ mesaId: "x", vector: [431, 11, 12, 74, 54, 80, 200] }],
        quotaHistoricaPropia: 0.1,
      }
    );
    expect(r.avisos.map((a) => a.id)).toEqual(expect.arrayContaining(["C-01", "C-08"]));
  });
});

describe("comparació de recomptes", () => {
  const acta = { votants: 100, nuls: 2, blanc: 3, vots: { ac: 30, psc: 40, erc: 25 } };
  it("detecta diferència a la candidatura pròpia (C-02)", () => {
    const r = comparaRecomptes(acta, { ...acta, vots: { ac: 32, psc: 38, erc: 25 } }, { propiaId: "ac", candidatures: CANDS });
    expect(r.coincideix).toBe(false);
    expect(r.problemes.map((p) => p.id)).toContain("C-02");
  });
  it("detecta transposició de files (C-04)", () => {
    const r = comparaRecomptes(acta, { ...acta, vots: { ac: 40, psc: 30, erc: 25 } }, { propiaId: "ac", candidatures: CANDS });
    expect(r.transposicions).toEqual([{ a: "ac", b: "psc" }]);
    expect(r.problemes.map((p) => p.id)).toContain("C-04");
  });
  it("C-06 amb el provisional", () => {
    const r = comparaRecomptes(acta, { ...acta, vots: { ac: 29, psc: 40, erc: 25 } }, { codiFont: "PROVISIONAL" });
    expect(r.problemes[0].id).toBe("C-06");
  });
  it("tolerància si el recompte paral·lel és parcial", () => {
    const r = comparaRecomptes(acta, { ...acta, vots: { ac: 30, psc: 39, erc: 25 }, parcial: true }, { propiaId: "ac" });
    expect(r.problemes).toEqual([]);
  });
});

describe("estat resultant de l'acta", () => {
  const net = { errors: [], avisos: [] };
  it("la IA mai valida", () => {
    expect(estatActaResultant({ validacio: net })).toBe("PENDENT_REVISIO");
  });
  it("discrepància → AMB_DISCREPANCIES fins a doble validació", () => {
    const err = { errors: [{ id: "V-02", nivell: "ERROR" as const, gravetat: "S1" as const, missatge: "" }], avisos: [] };
    expect(estatActaResultant({ validacio: err })).toBe("AMB_DISCREPANCIES");
    expect(estatActaResultant({ validacio: err, validacionsHumanes: 1 })).toBe("AMB_DISCREPANCIES");
    expect(estatActaResultant({ validacio: err, validacionsHumanes: 2 })).toBe("VALIDADA");
    expect(estatActaResultant({ validacio: net, validacionsHumanes: 1 })).toBe("VALIDADA");
  });
  it("doble validació independent", () => {
    const a = afegeixValidacio([], { perUserId: "u1", at: "x" });
    expect(afegeixValidacio(a.validacions, { perUserId: "u1", at: "y" }).repetida).toBe(true);
    expect(afegeixValidacio(a.validacions, { perUserId: "u2", at: "y" }).validacions).toHaveLength(2);
  });
});

describe("àmbits, triatge i escalat", () => {
  const u = { mesaId: "m1", colegiId: "c1", municipiIne: "08187", comarcaCodi: "40", vegueriaCodi: "01" };
  const ara = new Date("2027-05-23T10:00:00Z");
  const coords: CoordinacioActiva[] = [
    { personaId: "pm", nivell: "MUNICIPI", municipiIne: "08187", actiu: true },
    { personaId: "pv", nivell: "VEGUERIA", vegueriaCodi: "01", actiu: true },
    { personaId: "pn", nivell: "NACIONAL", actiu: true },
    { personaId: "pc", nivell: "COLEGI", colegiId: "c1", actiu: false },
  ];
  const el: ElementTriatge = { ...u, id: "i1", kind: "INCIDENCIA", estat: "OBERTA", nivellActual: "MUNICIPI", prioritat: "ALTA", creadaPerPersonaId: "pi" };

  it("dinsAmbit", () => {
    expect(dinsAmbit({ nivell: "COMARCA", comarcaCodi: "40" }, u)).toBe(true);
    expect(dinsAmbit({ nivell: "COMARCA", comarcaCodi: "41" }, u)).toBe(false);
    expect(dinsAmbit({ nivell: "NACIONAL" }, u)).toBe(true);
  });

  it("nivell inicial salta coordinadors inactius", () => {
    expect(nivellInicial(u, coords, ara)).toBe("MUNICIPI");
    expect(nivellInicial(u, [], ara)).toBe("NACIONAL");
  });

  it("següent nivell salta nivells buits", () => {
    expect(seguentNivell("MUNICIPI", u, coords, ara)).toEqual({ nivell: "VEGUERIA", senseCoordinador: false });
    expect(seguentNivell("VEGUERIA", u, coords, ara)).toEqual({ nivell: "NACIONAL", senseCoordinador: false });
    expect(seguentNivell("NACIONAL", u, coords, ara)).toBeNull();
    expect(seguentNivell("COLEGI", u, [], ara)).toEqual({ nivell: "NACIONAL", senseCoordinador: true });
  });

  it("torn de guàrdia", () => {
    const fora = [{ personaId: "pm", nivell: "MUNICIPI" as const, municipiIne: "08187", actiu: true, tornFi: "2027-05-23T09:00:00Z" }];
    expect(nivellInicial(u, fora, ara)).toBe("NACIONAL");
  });

  it("escalaAt segons prioritat", () => {
    const cfg = configEscalat({ minuts: { ALTA: 8 } });
    expect(calculaEscalaAt("ALTA", cfg, ara).getTime() - ara.getTime()).toBe(8 * 60000);
    expect(cfg.minuts.URGENT).toBe(3);
    expect(configEscalat({ minuts: { URGENT: 999 } }).minuts.URGENT).toBe(3);
  });

  it("potVeure i potActuar", () => {
    const interventor = { personaId: "pi", ambits: [] };
    const municipal = { personaId: "pm", ambits: [{ nivell: "MUNICIPI" as const, municipiIne: "08187" }] };
    const altre = { personaId: "px", ambits: [{ nivell: "MUNICIPI" as const, municipiIne: "08019" }] };
    expect(potVeure(interventor, el)).toBe(true);
    expect(potVeure(altre, el)).toBe(false);
    expect(potActuar(municipal, el, "prendre")).toBe(true);
    expect(potActuar(municipal, { ...el, nivellActual: "VEGUERIA" }, "prendre")).toBe(false);
    expect(potActuar(municipal, { ...el, nivellActual: "VEGUERIA" }, "respondre")).toBe(true);
    expect(potActuar(interventor, el, "cancellar")).toBe(true);
    expect(potActuar(interventor, el, "prendre")).toBe(false);
    expect(potActuar({ ambits: [], warroomEdit: true }, el, "escalar")).toBe(true);
  });

  it("màquina d'estats del triatge", () => {
    expect(transicioTriatge("OBERTA", "PRESA")).toEqual({ ok: true, estat: "PRESA" });
    expect(transicioTriatge("OBERTA", "RESOLTA").ok).toBe(false);
    expect(transicioTriatge("OBERTA", "RESOLTA", "fet")).toEqual({ ok: true, estat: "RESOLTA" });
    expect(transicioTriatge("CANCELLADA", "OBERTA").ok).toBe(false);
  });

  it("prioritat per defecte", () => {
    expect(prioritatPerDefecte({ kind: "INCIDENCIA", gravetat: "CRITICA" })).toBe("URGENT");
    expect(prioritatPerDefecte({ kind: "SOLLICITUD", tipus: "MATERIAL" })).toBe("NORMAL");
    expect(prioritatPerDefecte({ kind: "SOLLICITUD", tipus: "MATERIAL" }, { urgent: true })).toBe("URGENT");
    expect(prioritatPerDefecte({ kind: "INCIDENCIA", gravetat: "MITJANA" }, { escrutini: true })).toBe("ALTA");
  });

  it("SLA i ordenació de la cua", () => {
    const cfg = configEscalat(null);
    const creat = new Date(ara.getTime() - 6 * 60000);
    const s = estatSla({ prioritat: "ALTA", createdAt: creat, estat: "OBERTA" }, cfg, ara);
    expect(s.vencut).toBe(true);
    expect(s.color).toBe("VERMELL");
    const urg = puntuacioCua({ prioritat: "URGENT", createdAt: ara, estat: "OBERTA" }, cfg, ara);
    const baixa = puntuacioCua({ prioritat: "BAIXA", createdAt: ara, estat: "OBERTA" }, cfg, ara);
    expect(urg).toBeGreaterThan(baixa);
    expect(puntuacioCua({ prioritat: "URGENT", createdAt: ara, estat: "RESOLTA" }, cfg, ara)).toBe(-1);
  });
});

describe("assignacions", () => {
  it("conflictes", () => {
    const c = conflictesAssignacions([
      { id: "a1", personaId: "p1", rol: "INTERVENTOR", mesaId: "m1", torn: "COMPLET" },
      { id: "a2", personaId: "p1", rol: "INTERVENTOR", mesaId: "m2", torn: "MATI" },
      { id: "a3", personaId: "p2", rol: "INTERVENTOR", mesaId: "m3", torn: "MATI" },
      { id: "a4", personaId: "p2", rol: "APODERAT", colegiId: "c1", torn: "TARDA" },
    ]);
    expect(c.map((x) => x.tipus).sort()).toEqual(["DUES_MESES_MATEIX_TORN", "INTERVENTOR_I_APODERAT"]);
  });
  it("elegibilitat del vot (art. 79.1)", () => {
    expect(elegibilitatInterventor("MUNICIPALS", "08019", "08187").potVotarALaMesa).toBe(false);
    expect(elegibilitatInterventor("PARLAMENT", "08019", "08187").potVotarALaMesa).toBe(true);
    expect(elegibilitatInterventor("PARLAMENT", "17079", "08187").potVotarALaMesa).toBe(false);
    expect(elegibilitatInterventor("MUNICIPALS", null, "08187").potVotarALaMesa).toBeNull();
  });
});

describe("cobertura i alertes", () => {
  const meses = [
    { id: "m1", colegiId: "c1", municipiIne: "08187", electors: 500, prioritaria: true, codi: "08-187-01-001-A" },
    { id: "m2", colegiId: "c1", municipiIne: "08187", electors: 500 },
    { id: "m3", colegiId: "c2", municipiIne: "08187", electors: 500, prioritaria: true },
  ];
  const assign = [
    { id: "a1", personaId: "p1", rol: "INTERVENTOR" as const, mesaId: "m1", torn: "COMPLET" as const },
    { id: "a2", personaId: "p2", rol: "INTERVENTOR" as const, mesaId: "m2", torn: "COMPLET" as const },
  ];
  const checkins = [{ assignacioId: "a1", tipus: "ARRIBADA" as const, at: "2027-05-23T05:40:00Z" }];

  it("estat de cobertura i agregats", () => {
    const e = estatCoberturaMeses(meses, assign, checkins);
    expect(e.get("m1")?.estat).toBe("COBERTA");
    expect(e.get("m2")?.estat).toBe("ASSIGNADA");
    expect(e.get("m3")?.estat).toBe("SENSE_INTERVENTOR");
    const ag = agregaCobertura(meses, e, "MUNICIPI");
    expect(ag[0]).toMatchObject({ ref: "08187", meses: 3, cobertes: 1, senseInterventor: 1, prioritariesSenseInterventor: 1 });
  });

  it("alertes: sense check-in a les 8:15, acta pendent, participació impossible", () => {
    const cobertura = estatCoberturaMeses(meses, assign, checkins);
    const al = alertesWarRoom({
      eleccio: { data: "2027-05-23", horaTancament: "20:00", tipus: "MUNICIPALS" },
      config: CONFIG_ALERTES_DEFECTE,
      now: instantLocal("2027-05-23", "22:00"),
      meses,
      cobertura,
      mesesAmbActa: new Set(["m1"]),
      actesDiscrepants: [],
      participacio: new Map([["m1", [{ hora: "11:00", votants: 600 }]]]),
    });
    const tipus = al.map((a) => a.clau);
    expect(tipus).toContain("SENSE_CHECKIN:m2");
    expect(tipus).toContain("ACTA_PENDENT:m2");
    expect(tipus).toContain("SENSE_INTERVENTOR_PRIORITARIA:m3");
    expect(tipus).toContain("PARTICIPACIO_IMPOSSIBLE:m1:11:00");
    expect(tipus.some((t) => t.startsWith("PARTICIPACIO_SALT:m1"))).toBe(true);
    expect(al[0].gravetat).toBe("CRITICA");
  });

  it("abans de les 8:15 no hi ha alerta de check-in", () => {
    const al = alertesWarRoom({
      eleccio: { data: "2027-05-23", horaTancament: "20:00", tipus: "MUNICIPALS" },
      config: CONFIG_ALERTES_DEFECTE,
      now: instantLocal("2027-05-23", "08:00"),
      meses,
      cobertura: estatCoberturaMeses(meses, assign, []),
      mesesAmbActa: new Set(),
      actesDiscrepants: [],
    });
    expect(al.some((a) => a.tipus === "SENSE_CHECKIN")).toBe(false);
  });
});

describe("estadística", () => {
  it("z robust i últim dígit", () => {
    const xs = [10, 11, 12, 11, 10, 12, 11, 50];
    expect(zRobust(50, xs)).toBeGreaterThan(3.5);
    const uniforme = Array.from({ length: 400 }, (_, i) => 100 + i);
    expect(testUltimDigit(uniforme).p).toBeGreaterThan(0.5);
    const rodons = Array.from({ length: 400 }, (_, i) => 100 + (i % 20) * 10);
    expect(testUltimDigit(rodons).p).toBeLessThan(0.01);
  });

  it("anomalies A-04 (nuls) i A-10 (discrepàncies al mateix local)", () => {
    const r = (id: string, nuls: number, disc = false) => ({ mesaId: id, colegiId: "c1", municipiIne: "08187", electors: 600, votants: 400, nuls, blanc: 5, votsPropia: 40, discrepancia: disc });
    const an = anomaliesEstadistiques([r("a", 4), r("b", 5), r("c", 6), r("d", 5), r("e", 40, true), r("f", 5, true)]);
    expect(an.some((a) => a.regla === "A-04" && a.mesaId === "e")).toBe(true);
    expect(an.filter((a) => a.regla === "A-10")).toHaveLength(2);
  });
});

describe("D'Hondt i regidors", () => {
  it("regidors segons població (LOREG 179.1)", () => {
    expect(regidorsPerPoblacio(80)).toBe(3);
    expect(regidorsPerPoblacio(3000)).toBe(11);
    expect(regidorsPerPoblacio(150000)).toBe(27);
    expect(regidorsPerPoblacio(250000)).toBe(27);
    expect(regidorsPerPoblacio(1_600_000)).toBe(41);
  });

  it("repartiment amb llindar del 5% sobre vàlids (inclou blancs)", () => {
    const r = repartimentDHondt(
      [
        { id: "a", vots: 4000 },
        { id: "b", vots: 3000 },
        { id: "c", vots: 2000 },
        { id: "d", vots: 480 },
      ],
      13,
      { blanc: 200, llindarPct: 5 }
    );
    expect(r.admeses).toEqual(["a", "b", "c"]);
    expect(r.escons.d).toBe(0);
    expect(Object.values(r.escons).reduce((x, y) => x + y, 0)).toBe(13);
    expect(r.marges.d.perLlindar).toBe(5);
    // Guanyar un escó més amb els vots indicats
    const a = r.marges.a.perGuanyar!;
    const r2 = repartimentDHondt([{ id: "a", vots: 4000 + a }, { id: "b", vots: 3000 }, { id: "c", vots: 2000 }, { id: "d", vots: 480 }], 13, { blanc: 200, llindarPct: 5 });
    expect(r2.escons.a).toBe(r.escons.a + 1);
  });
});

describe("mostra PVT", () => {
  it("selecció estratificada reproduïble i projecció", () => {
    const meses = Array.from({ length: 100 }, (_, i) => ({ id: `m${i}`, comarca: i < 60 ? "A" : "B" }));
    const m1 = seleccionaMostra(meses, 20, (m) => m.comarca, 7);
    const m2 = seleccionaMostra(meses, 20, (m) => m.comarca, 7);
    expect(m1.map((m) => m.id)).toEqual(m2.map((m) => m.id));
    expect(m1.filter((m) => m.comarca === "A")).toHaveLength(12);
    const p = projeccioMostra([{ valids: 100, vots: 10 }, { valids: 200, vots: 22 }, { valids: 150, vots: 14 }]);
    expect(p!.quota).toBeCloseTo(46 / 450);
    expect(p!.ic95[0]).toBeLessThan(p!.quota);
  });
});
