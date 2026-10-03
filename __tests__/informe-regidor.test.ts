import { describe, it, expect } from "vitest";
import type { FitxaRegidor } from "@/lib/municipi-regidor-fitxa";
import {
  avisosQualitat, columnesTemps, dataPle, mesCurt, nomFitxerFitxa, perRevisar, refsUniques, seccionsInforme, teDebat, teFets, teVots,
  type InformeRegidorDades,
} from "@/lib/informe-regidor/dades";

function fitxaBuida(extra: Partial<FitxaRegidor> = {}): FitxaRegidor {
  return {
    generatAt: "2026-10-03T10:00:00.000Z", regidorId: "r1", grupActual: "g1", govern: false, trajectoria: [], substitueix: null, substitut: null,
    activitat: {
      plensTotals: 0, plensMandat: 0, plensAmbParaula: 0, assistenciaActiva: null, segons: 0, segonsPerPle: 0, torns: 0, intervencions: 0, interjeccions: 0, paraules: 0,
      ritme: null, mitjanaTorn: 0, tornMesLlarg: null, rangTemps: null, rangPerPle: null, mitjanaConsistoriPerPle: 0, pctTempsGrup: null, pctTempsConsistori: null,
    },
    serie: [],
    vots: { votacions: 0, perSentit: { FAVOR: 0, CONTRA: 0, ABSTENCIO: 0, ABSENT: 0, DIVIDIT: 0 }, individuals: 0, trencaments: [], coincidenciaGrup: null, darreres: [] },
    preguntes: { fetes: [], rebudes: [], pctSatisfFetes: null, pctSatisfRebudes: null },
    interaccions: { fetes: 0, rebudes: 0, rebudesGrup: 0, perTipusFetes: {}, perTipusRebudes: {}, objectius: [], origens: [], items: [] },
    temes: [], to: { sentiment: null, confrontacio: null, formalitat: null, carregaEmocional: null, plens: 0 }, paraulesClau: [], posicions: [], perPostura: {}, propostes: [], anuncis: [],
    compromisos: { items: [], perEstat: { PENDENT_VERIFICACIO: 0, EN_CURS: 0, COMPLERT: 0, PARCIAL: 0, INCOMPLERT: 0, DESCARTAT: 0 }, pctCompliment: null },
    contradiccions: [], verificacions: { perVeredicte: { FALS: 0, ENGANYOS: 0, PARCIAL: 0, CERT: 0, INVERIFICABLE: 0 }, items: [] },
    citesClau: [], alertes: [], oportunitats: [], indicadors: [], cronologia: [],
    qualitat: { plensAmbAnalisi: 0, plensMandatAmbAnalisi: 0, transversal: { disponible: false, dataTall: null, plens: 0 } },
    ...extra,
  };
}

function dades(extra: Partial<InformeRegidorDades> = {}): InformeRegidorDades {
  return {
    municipi: { nom: "Vilanova" },
    regidor: { id: "r1", nom: "Marta Soler", rol: "Regidor/a", carrec: null, portaveu: false, delegacions: null, dataAlta: null, dataBaixa: null, motiuBaixa: null, enCarrec: true },
    fitxa: fitxaBuida(), grups: [], regidors: [], plens: [], personalitat: null, documents: [], urlFitxa: null,
    generat: { at: "2026-10-03T10:00:00.000Z", per: "" },
    ...extra,
  };
}

describe("nomFitxerFitxa", () => {
  it("fa un slug sense accents amb la data", () => {
    expect(nomFitxerFitxa("Marta Soler i Puig", new Date("2026-10-03T22:00:00Z"))).toBe("fitxa-marta-soler-i-puig-2026-10-03.pdf");
    expect(nomFitxerFitxa("Núria Casals·Roca", "2026-01-05T00:00:00Z")).toBe("fitxa-nuria-casals-roca-2026-01-05.pdf");
    expect(nomFitxerFitxa("Pau Gil·lem", "2026-01-05T00:00:00Z")).toBe("fitxa-pau-gillem-2026-01-05.pdf");
    expect(nomFitxerFitxa("«»", "2026-01-05T00:00:00Z")).toBe("fitxa-regidor-2026-01-05.pdf");
  });
  it("no deixa caràcters perillosos per a la capçalera", () => {
    expect(nomFitxerFitxa('a"b\r\nc/../d', "2026-01-05T00:00:00Z")).toMatch(/^fitxa-[a-z0-9-]+-2026-01-05\.pdf$/);
  });
});

describe("seccionsInforme", () => {
  it("sense permís no inclou la personalitat (ni cap avís)", () => {
    expect(seccionsInforme(dades())).toEqual(["resum", "activitat", "vots", "debat", "fets", "annex"]);
  });
  it("amb permís la personalitat va primer, encara que no hi hagi anàlisi", () => {
    const s = seccionsInforme(dades({ personalitat: { perfil: null, enCurs: true } }));
    expect(s[0]).toBe("personalitat");
  });
  it("documents només si n'hi ha", () => {
    const s = seccionsInforme(dades({ documents: [{ tipus: "NOTICIA", nom: "x", data: null, url: "https://x.cat", fitxer: false, mimeType: null, mida: null, notes: null }] }));
    expect(s).toContain("documents");
    expect(s.indexOf("documents")).toBe(s.length - 2);
  });
});

describe("dades derivades", () => {
  it("perRevisar compta trencaments, falsos i compromisos vençuts", () => {
    const f = fitxaBuida({
      verificacions: { perVeredicte: { FALS: 2, ENGANYOS: 1, PARCIAL: 0, CERT: 4, INVERIFICABLE: 0 }, items: [] },
      compromisos: {
        items: [
          { id: "c1", numero: 1, text: "a", pleId: "p", estat: "EN_CURS", tipus: "ALTRE", tema: null, dataPrevista: null, inici: null, cita: null, vencut: true },
          { id: "c2", numero: 2, text: "b", pleId: "p", estat: "EN_CURS", tipus: "ALTRE", tema: null, dataPrevista: null, inici: null, cita: null, vencut: false },
        ],
        perEstat: { PENDENT_VERIFICACIO: 0, EN_CURS: 2, COMPLERT: 0, PARCIAL: 0, INCOMPLERT: 0, DESCARTAT: 0 },
        pctCompliment: null,
      },
    });
    const r = Object.fromEntries(perRevisar(f).map((x) => [x.text, x.n]));
    expect(r["Afirmacions falses o enganyoses"]).toBe(3);
    expect(r["Compromisos vençuts i oberts"]).toBe(1);
  });
  it("teVots / teDebat / teFets", () => {
    expect([teVots(fitxaBuida()), teDebat(fitxaBuida()), teFets(fitxaBuida())]).toEqual([false, false, false]);
    expect(teDebat(fitxaBuida({ interaccions: { ...fitxaBuida().interaccions, rebudes: 2 } }))).toBe(true);
  });
  it("avisos de qualitat", () => {
    expect(avisosQualitat(fitxaBuida())[0]).toMatch(/Cap ple/);
  });
  it("columnes de temps: mandat i fora de mandat amb paraula", () => {
    const punt = (pleId: string, enMandat: boolean, segons: number) => ({
      pleId, titol: null, data: null, periode: null, enMandat, grupId: "g1", segons, torns: 0, intervencions: 0, paraules: 0, pctPle: 0, posicio: null, parlants: 0, primerTorn: null, teAnalisi: false, to: null,
    });
    const c = columnesTemps(fitxaBuida({ serie: [punt("a", false, 0), punt("b", false, 30), punt("c", true, 0)] }));
    expect(c.map((x) => x.pleId)).toEqual(["b", "c"]);
  });
  it("refsUniques treu duplicats i limita", () => {
    const r = refsUniques([{ pleId: "a", inici: 10.2 }, { pleId: "a", inici: 10.9 }, { pleId: "b", inici: null }, { pleId: "c", inici: 1 }], 2);
    expect(r).toEqual([{ pleId: "a", inici: 10.2 }, { pleId: "b", inici: null }]);
  });
  it("dates curtes dels plens", () => {
    const p = { id: "p", titol: "Ple ordinari", data: "2025-03-28T18:00:00.000Z", titolPeriode: "Ple de març de 2025", videoUrl: "" };
    expect(dataPle(p)).toBe("28/3/2025");
    expect(mesCurt(p)).toBe("març 25");
    expect(dataPle({ ...p, data: null })).toBe("Ple de març de 2025");
    expect(dataPle(undefined)).toBe("Ple desconegut");
  });
});
