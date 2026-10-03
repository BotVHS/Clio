import { describe, it, expect } from "vitest";
import type { GrupMunicipal, Regidor } from "@/lib/municipi-grups";
import { calcularFitxa, hrefMomentPle, paraulesClau, type FitxaInput, type FitxaPleInput } from "@/lib/municipi-regidor-fitxa";

const regidor = (id: string, grupId: string | null, extra: Partial<Regidor> = {}): Regidor => ({
  id, grupId, noAdscrit: false, dataAlta: null, dataBaixa: null, motiuBaixa: null, substitueixId: null, adscripcions: [],
  nom: id.toUpperCase(), rol: "REGIDOR", carrec: null, portaveu: false, delegacions: null, foto: null, email: null, actiu: true, ordre: 0, ...extra,
});
const grup = (id: string, govern = false): GrupMunicipal => ({ id, nom: id.toUpperCase(), sigles: id.toUpperCase(), color: "#0f4c81", govern, descripcio: null, web: null, ordre: 0, actiu: true });

const grups = [grup("g1", true), grup("g2")];
const regidors = [regidor("a1", "g1"), regidor("a2", "g1"), regidor("b1", "g2"), regidor("b2", "g2", { dataAlta: "2024-03-01T00:00:00.000Z" })];

const ple1: FitxaPleInput = {
  id: "p1", titol: "Ple de gener", dataPle: "2024-01-30T18:00:00.000Z", periodeAny: 2024, periodeMes: 1, duradaSegons: 1000,
  torns: [
    { s: 0, e: 100, r: "a1", g: "g1", p: 200 },
    { s: 100, e: 160, r: "b1", g: "g2", p: 120 },
    { s: 160, e: 170, r: "a1", g: "g1", p: 20 },
    { s: 170, e: 400, r: "a2", g: "g1", p: 400 },
  ],
  analisi: {
    versio: 2,
    resum: "Ple de gener",
    punts: [
      {
        titol: "Moció de neteja", proposantRegidorId: "b1", inici: 100,
        posicions: [{ regidorId: "b1", postura: "DEFENSA", arguments: ["Cal més neteja"], cita: "Els carrers estan bruts", inici: 110 }],
        votacio: { resultat: "REBUTJAT", vots: { g1: "CONTRA", g2: "FAVOR" }, votsIndividuals: { b1: "ABSTENCIO" }, inici: 150 },
      },
    ],
    temes: [{ titol: "Neteja", inici: 90, fi: 200 }],
    preguntes: [
      { pregunta: "Quan arreglaran el parc?", autorRegidorId: "b1", destinatariRegidorId: "a1", respostaSatisfactoria: false, inici: 120 },
      { pregunta: "I el pressupost?", autorRegidorId: "a2", destinatariRegidorId: "b1", respostaSatisfactoria: true, inici: 300 },
    ],
    interaccions: [
      { deRegidorId: "b1", aRegidorId: "a1", tipus: "RETRET", to: { confrontacio: 0.8 }, cita: "No fan res", inici: 130 },
      { deRegidorId: "a1", aRegidorId: "b1", tipus: "REPLICA", to: { confrontacio: 0.4 }, inici: 165 },
      { deRegidorId: "a2", aGrupId: "g2", tipus: "RETRET", inici: 200 },
    ],
    to: { perRegidor: { b1: { sentiment: -0.4, confrontacio: 0.7, formalitat: 0.5 } } },
    contradiccions: [{ descripcio: "Diu una cosa i en vota una altra", regidorId: "b1", cita1: "Hi votarem a favor", inici1: 112, inici2: 150 }],
  },
};

const ple2: FitxaPleInput = {
  id: "p2", titol: "Ple de febrer", dataPle: "2024-02-27T18:00:00.000Z", periodeAny: 2024, periodeMes: 2, duradaSegons: 600,
  torns: [
    { s: 0, e: 50, r: "a1", g: "g1", p: 100 },
    { s: 50, e: 60, r: null, g: null, p: 10 },
  ],
  analisi: null,
};

const base = (extra: Partial<FitxaInput> = {}): FitxaInput => ({
  regidorId: "b1", grups, regidors, plens: [ple2, ple1], compromisos: [], multi: null, ara: "2024-06-01T00:00:00.000Z", ...extra,
});

describe("fitxa del regidor — temps de paraula", () => {
  it("agrega temps, torns, intervencions i assistència sobre els plens del mandat", () => {
    const f = calcularFitxa(base());
    expect(f.activitat.plensMandat).toBe(2);
    expect(f.activitat.plensAmbParaula).toBe(1);
    expect(f.activitat.assistenciaActiva).toBe(50);
    expect(f.activitat.segons).toBe(60);
    expect(f.activitat.torns).toBe(1);
    expect(f.activitat.intervencions).toBe(1);
    expect(f.activitat.segonsPerPle).toBe(30);
    // Ordre cronològic encara que l'entrada no ho estigui
    expect(f.serie.map((s) => s.pleId)).toEqual(["p1", "p2"]);
    expect(f.serie[0].posicio).toBe(3);
    expect(f.serie[0].parlants).toBe(3);
    expect(f.serie[0].primerTorn).toBe(100);
  });

  it("calcula la quota del grup i el rànquing", () => {
    const f = calcularFitxa(base());
    // Únic membre de g2 que parla → 100 % del temps del grup
    expect(f.activitat.pctTempsGrup).toBe(100);
    expect(f.activitat.rangTemps).toEqual({ posicio: 3, de: 3 });
    const a2 = calcularFitxa(base({ regidorId: "a2" }));
    expect(a2.activitat.rangTemps?.posicio).toBe(1);
    expect(a2.activitat.pctTempsGrup).toBeCloseTo((230 / (230 + 160)) * 100, 0);
  });

  it("respecta el mandat (un regidor que entra més tard no compta els plens anteriors)", () => {
    const f = calcularFitxa(base({ regidorId: "b2" }));
    expect(f.activitat.plensMandat).toBe(0);
    expect(f.activitat.assistenciaActiva).toBeNull();
    expect(f.serie.every((s) => !s.enMandat)).toBe(true);
    expect(f.cronologia.filter((e) => e.tipus === "PLE")).toHaveLength(0);
  });

  it("reparteix el temps per tema pel solapament dels torns", () => {
    const f = calcularFitxa(base());
    expect(f.temes).toEqual([{ tema: "Neteja", segons: 60, plens: 1 }]);
  });
});

describe("fitxa del regidor — anàlisis IA", () => {
  it("vots, trencaments de disciplina i propostes", () => {
    const f = calcularFitxa(base());
    expect(f.vots.votacions).toBe(1);
    expect(f.vots.perSentit.ABSTENCIO).toBe(1);
    expect(f.vots.trencaments).toHaveLength(1);
    expect(f.vots.trencaments[0]).toMatchObject({ pleId: "p1", sentitGrup: "FAVOR", sentitPropi: "ABSTENCIO", inici: 150 });
    expect(f.vots.coincidenciaGrup).toBe(0);
    expect(f.propostes[0]).toMatchObject({ titol: "Moció de neteja", resultat: "REBUTJAT" });
    // Qui no té vot individual hereta el del grup
    const a1 = calcularFitxa(base({ regidorId: "a1" }));
    expect(a1.vots.perSentit.CONTRA).toBe(1);
    expect(a1.vots.coincidenciaGrup).toBe(100);
    expect(a1.vots.trencaments).toHaveLength(0);
  });

  it("preguntes, interaccions i relacions", () => {
    const f = calcularFitxa(base());
    expect(f.preguntes.fetes).toHaveLength(1);
    expect(f.preguntes.rebudes).toHaveLength(1);
    expect(f.preguntes.pctSatisfFetes).toBe(0);
    expect(f.preguntes.pctSatisfRebudes).toBe(100);
    expect(f.interaccions.fetes).toBe(1);
    expect(f.interaccions.rebudes).toBe(1);
    expect(f.interaccions.rebudesGrup).toBe(1);
    expect(f.interaccions.objectius[0]).toMatchObject({ id: "a1", esGrup: false, n: 1, retrets: 1, confrontacio: 0.8 });
    expect(f.interaccions.origens[0]).toMatchObject({ id: "a1", n: 1, retrets: 0 });
  });

  it("to, posicions i contradiccions amb referències al vídeo", () => {
    const f = calcularFitxa(base());
    expect(f.to).toMatchObject({ sentiment: -0.4, confrontacio: 0.7, plens: 1 });
    expect(f.posicions[0]).toMatchObject({ pleId: "p1", postura: "DEFENSA", inici: 110 });
    expect(f.perPostura.DEFENSA).toBe(1);
    expect(f.contradiccions[0]).toMatchObject({ origen: "PLE", a: { pleId: "p1", inici: 112 }, b: { pleId: "p1", inici: 150 } });
    const ple = f.cronologia.find((e) => e.pleId === "p1");
    expect(ple?.destacat).toBe(true);
    expect(ple?.fets.some((x) => x.includes("vot diferent"))).toBe(true);
  });

  it("compromisos: estat, vençuts i grau de compliment", () => {
    const c = (numero: number, estat: string, dataPrevista: string | null = null) => ({ id: `c${numero}`, numero, text: "x", pleId: "p1", estat, tipus: "ALTRE", tema: null, dataPrevista, inici: 10, cita: null });
    const f = calcularFitxa(base({ compromisos: [c(1, "COMPLERT"), c(2, "PARCIAL"), c(3, "INCOMPLERT"), c(4, "EN_CURS", "2024-03-01"), c(5, "ESTRANY")] }));
    expect(f.compromisos.perEstat.COMPLERT).toBe(1);
    expect(f.compromisos.perEstat.PENDENT_VERIFICACIO).toBe(1);
    expect(f.compromisos.pctCompliment).toBe(50);
    expect(f.compromisos.items.find((x) => x.numero === 4)?.vencut).toBe(true);
  });

  it("transversal: verificacions, contradiccions i cites del regidor", () => {
    const multi = {
      versio: 2, dataTall: "2024-03-01", base: { propostaIdAnterior: null, pleIdsNous: [] }, pleIds: ["p1", "p2"], titular: "t", resum: "r",
      kpis: [], indicadors: [], novetats: [], verificacionsCompromisos: [],
      verificacions: [
        { afirmacio: "Hem netejat el doble", autorRegidorId: "b1", ref: { pleId: "p1", inici: 120 }, tipus: "XIFRA", veredicte: "FALS", confianca: 0.9, evidencia: "No", fonts: [] },
        { afirmacio: "Altre", autorRegidorId: "a1", ref: { pleId: "p1" }, tipus: "FET", veredicte: "CERT", confianca: 0.5, evidencia: "Sí", fonts: [] },
      ],
      contradiccionsTransversals: [
        { regidorId: "b1", tema: "Neteja", tipus: "DISCURS_VS_VOT", abans: { pleId: "p1", text: "A" }, despres: { pleId: "p2", text: "B" }, gravetat: 0.9, explotable: true },
      ],
      oportunitats: [], vulnerabilitats: [], alertes: [], posicionsTema: [], canvisVot: [], propostesRecuperades: [], aliances: [], prediccions: [],
      citesClau: [{ regidorId: "b1", ref: { pleId: "p1", inici: 130 }, cita: "No fan res", tema: "Neteja", us: "ATAC", impacte: 0.7 }],
      argumentari: [], cronologia: [], temesPrioritaris: [], evolucioPosicionament: [], sintoniaGovernOposicio: [], evolucioDiscurs: [], regidorsActius: [],
      temesRecurrents: [], evolucioConfrontacio: [], canvisPrioritats: [], canvisDiscurs: [], limitacions: [],
    } as unknown as FitxaInput["multi"];
    const f = calcularFitxa(base({ multi }));
    expect(f.verificacions.items).toHaveLength(1);
    expect(f.verificacions.perVeredicte.FALS).toBe(1);
    expect(f.contradiccions[0].origen).toBe("TRANSVERSAL");
    expect(f.citesClau[0].ref).toMatchObject({ pleId: "p1", inici: 130 });
    expect(f.qualitat.transversal).toMatchObject({ disponible: true, plens: 2 });
  });

  it("tolera plens sense anàlisi, torns buits i regidors desconeguts", () => {
    const f = calcularFitxa(base({ plens: [{ ...ple2, torns: [{ s: 0, e: 5, r: "fantasma", g: null, p: 2 }] }] }));
    expect(f.activitat.segons).toBe(0);
    expect(f.vots.votacions).toBe(0);
    expect(() => calcularFitxa(base({ regidorId: "ningu" }))).toThrow();
  });
});

describe("fitxa del regidor — trajectòria i utilitats", () => {
  it("historial de grups i relleus a la cronologia", () => {
    const r = regidor("x", "g2", {
      dataAlta: "2023-06-15T00:00:00.000Z",
      substitueixId: "a1",
      noAdscrit: true,
      adscripcions: [
        { id: "1", grupId: "g2", tipus: "GRUP", desde: "2023-06-15T00:00:00.000Z", fins: "2024-02-01T00:00:00.000Z", notes: null },
        { id: "2", grupId: null, tipus: "NO_ADSCRIT", desde: "2024-02-01T00:00:00.000Z", fins: null, notes: "Expulsat" },
      ],
    });
    const f = calcularFitxa(base({ regidorId: "x", regidors: [...regidors, r] }));
    expect(f.grupActual).toBe("__no_adscrit");
    expect(f.govern).toBeNull();
    expect(f.substitueix?.id).toBe("a1");
    expect(f.trajectoria).toHaveLength(2);
    const tipus = f.cronologia.map((e) => e.tipus);
    expect(tipus).toContain("RELLEU");
    expect(tipus).toContain("CANVI_GRUP");
  });

  it("paraules clau: les que fa servir més que la resta, sense paraules buides", () => {
    const propis = ["La biblioteca necessita més pressupost", "La biblioteca i la cultura", "Biblioteca biblioteca cultura cultura"];
    const altres = ["El pressupost municipal i les obres", "Les obres del carrer", "Pressupost pressupost obres"];
    const p = paraulesClau(propis, altres);
    expect(p[0].terme).toBe("biblioteca");
    expect(p.map((x) => x.terme)).toContain("cultura");
    expect(p.map((x) => x.terme)).not.toContain("pressupost");
    expect(paraulesClau([], altres)).toEqual([]);
  });

  it("enllaç al moment del vídeo", () => {
    expect(hrefMomentPle("/municipi/x", "p1", 12.7)).toBe("/municipi/x/plens/p1?t=12");
    expect(hrefMomentPle("", "p1", null)).toBe("/plens/p1");
  });
});
