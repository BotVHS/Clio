import { describe, it, expect } from "vitest";
import { informePreparacioSchema, type InformePreparacio } from "@/lib/municipi-preparacio";
import type { CompromisDossier } from "@/lib/municipi-preparacio-api";
import {
  briefingMocio,
  briefingPunt,
  clauPunt,
  compromisosDelMaterial,
  diesFinsPle,
  equip,
  fontsAgrupades,
  mocioDelPunt,
  nomFitxerPreparacio,
  ordreDelDia,
  partsActives,
  primeraFrase,
  recompteVots,
  resolFont,
  senseVotacio,
  teSeccio,
  textDiesPle,
  trobaGrup,
  type InformePreparacioDades,
} from "@/lib/informe-preparacio/dades";

const inf = (x: Record<string, unknown> = {}): InformePreparacio => informePreparacioSchema.parse({ versio: 1, ...x });

const grups = [
  { id: "g_erc", nom: "Esquerra Republicana", sigles: "ERC", color: "#f2a900", govern: false, propi: false },
  { id: "g_ac", nom: "Aliança Catalana", sigles: "AC", color: "#1f3f73", govern: false, propi: true },
  { id: "g_junts", nom: "Junts per Catalunya", sigles: null, color: "#00b2a9", govern: true, propi: false },
];

function dades(informe: InformePreparacio, extra: Partial<InformePreparacioDades> = {}): InformePreparacioDades {
  return {
    municipi: { nom: "Castellví" },
    preparacio: { id: "p1", titol: "Ple d'octubre", dataPle: "2026-10-30", estat: "ESBORRANY", ordreDia: [], notes: null, actualitzat: "2026-10-01T00:00:00Z" },
    informe,
    versio: { id: "v1", origen: "APP", model: null, createdAt: "2026-10-01T00:00:00Z", numero: 1, total: 1, avisos: [] },
    grups,
    regidors: [],
    documents: [],
    decrets: [],
    acords: [],
    compromisos: [],
    enllacos: null,
    generat: { at: "2026-10-26T10:00:00Z", per: "" },
    ...extra,
  };
}

describe("nomFitxerPreparacio", () => {
  it("fa un slug sense accents ni apòstrofs amb la data", () => {
    expect(nomFitxerPreparacio("Ple ordinari d'octubre · Col·lecció", new Date("2026-10-04T10:00:00Z"))).toBe("preparacio-ple-ple-ordinari-d-octubre-colleccio-2026-10-04.pdf");
  });
  it("té un nom per defecte si el títol queda buit", () => {
    expect(nomFitxerPreparacio("***", "2026-10-04T10:00:00Z")).toBe("preparacio-ple-ple-2026-10-04.pdf");
  });
});

describe("clauPunt", () => {
  it("normalitza les numeracions habituals", () => {
    expect(clauPunt("Punt 4.")).toBe("4");
    expect(clauPunt(" 4) ")).toBe("4");
    expect(clauPunt("4 bis")).toBe("4bis");
    expect(clauPunt(undefined)).toBe("");
  });
});

describe("trobaGrup", () => {
  it("troba per id, per sigles o pel nom sense accents", () => {
    expect(trobaGrup(grups, "g_erc")?.id).toBe("g_erc");
    expect(trobaGrup(grups, null, "erc")?.id).toBe("g_erc");
    expect(trobaGrup(grups, "inexistent", "Alianca Catalana")?.id).toBe("g_ac");
    expect(trobaGrup(grups, null, "Grup ERC")?.id).toBe("g_erc");
    expect(trobaGrup(grups, null, "Govern")).toBeUndefined();
  });
});

describe("equip", () => {
  const r = (id: string, grupId: string, propi: boolean, actiu = true) => ({ id, nom: id, grupId, rol: "Regidor/a", carrec: null, propi, actiu, foto: null });
  it("prioritza els regidors marcats com a propis i en actiu", () => {
    expect(equip({ grups, regidors: [r("a", "g_ac", true), r("b", "g_ac", true, false), r("c", "g_erc", false)] }).map((x) => x.id)).toEqual(["a"]);
  });
  it("si no n'hi ha cap de marcat, fa servir el grup propi", () => {
    expect(equip({ grups, regidors: [r("a", "g_ac", false), r("c", "g_erc", false)] }).map((x) => x.id)).toEqual(["a"]);
  });
});

describe("briefingPunt", () => {
  const informe = inf({
    punts: [
      {
        numero: "Punt 3.",
        titol: "Modificació de crèdit",
        docId: "d1",
        recomanacioVot: "EN_CONTRA",
        confianca: 0.8,
        riscos: ["Que ens acusin de votar contra l'escola"],
        argumentsEnContra: ["Quart reconeixement extrajudicial"],
        preguntesAlGovern: ["Quan es revisarà el contracte?"],
        previsioVotsAltresGrups: [{ nom: "Junts", vot: "A_FAVOR" }, { nom: "ERC", vot: "ABSTENCIO" }, { nom: "PP", vot: "DESCONEGUT" }],
      },
      { numero: "4", titol: "Ordenança", recomanacioVot: "A_FAVOR", justificacioVot: "Encaixa amb el civisme. I a més recull les al·legacions." },
    ],
    riscos: [
      { titol: "Atac sobre l'escola", gravetat: 3, puntNumero: "3" },
      { titol: "Un altre punt", gravetat: 1, puntNumero: "5" },
    ],
    preguntes: [{ text: "Quan es revisarà el contracte?", puntNumero: "3" }, { text: "Quant costa la neteja?", puntNumero: "3" }],
    mocions: [{ titol: "Moció", docId: "d1", recomanacioVot: "EN_CONTRA" }],
  });

  it("agrega riscos, preguntes i previsió del mateix punt", () => {
    const b = briefingPunt(informe, informe.punts[0]);
    expect(b.vot).toBe("EN_CONTRA");
    expect(b.risc).toBe(3);
    expect(b.nRiscos).toBe(2);
    expect(b.preguntes).toEqual(["Quan es revisarà el contracte?", "Quant costa la neteja?"]);
    expect(b.previsio).toEqual({ favor: 1, contra: 0, abstencio: 1, altres: 1 });
    expect(b.argumentClau).toBe("Quart reconeixement extrajudicial");
    expect(b.mocioIndex).toBe(0);
  });

  it("sense riscos estructurats el nivell és desconegut i l'argument surt de la justificació", () => {
    const b = briefingPunt(informe, informe.punts[1]);
    expect(b.risc).toBeNull();
    expect(b.nRiscos).toBe(0);
    expect(b.argumentClau).toBe("Encaixa amb el civisme.");
    expect(b.mocio).toBeNull();
  });

  it("mocioDelPunt també casa pel número", () => {
    const i2 = inf({ punts: [{ numero: "7", titol: "Moció PP" }], mocions: [{ titol: "Moció PP", puntNumero: "7." }] });
    expect(mocioDelPunt(i2, i2.punts[0])?.index).toBe(0);
  });

  it("briefingMocio compta les trampes com a risc", () => {
    const m = inf({ mocions: [{ titol: "M", recomanacioVot: "VOT_SEPARAT", trampes: [{ descripcio: "Acord 3" }] }] }).mocions[0];
    const b = briefingMocio(inf(), m);
    expect(b.risc).toBe(2);
    expect(b.nRiscos).toBe(1);
  });
});

describe("vots", () => {
  it("recompteVots no compta dues vegades les mocions que ja són punts", () => {
    const i = inf({
      punts: [
        { numero: "1", titol: "A", recomanacioVot: "A_FAVOR" },
        { numero: "6", titol: "Moció CUP", docId: "d1", recomanacioVot: "VOT_SEPARAT" },
      ],
      mocions: [
        { titol: "Moció CUP", docId: "d1", recomanacioVot: "VOT_SEPARAT" },
        { titol: "Moció fora de l'ordre", recomanacioVot: "A_FAVOR" },
      ],
    });
    expect(recompteVots(i)).toEqual([
      { vot: "A_FAVOR", n: 2 },
      { vot: "VOT_SEPARAT", n: 1 },
    ]);
  });

  it("senseVotacio només per a punts informatius sense recomanació", () => {
    expect(senseVotacio({ tipus: "DONAR_COMPTE", recomanacioVot: "PENDENT" })).toBe(true);
    expect(senseVotacio({ tipus: "DONAR_COMPTE", recomanacioVot: "A_FAVOR" })).toBe(false);
    expect(senseVotacio({ tipus: "DICTAMEN", recomanacioVot: "PENDENT" })).toBe(false);
  });

  it("ordreDelDia fa servir l'ordre de l'equip si l'informe no té punts", () => {
    const d = dades(inf(), { preparacio: { ...dades(inf()).preparacio, ordreDia: [{ numero: 1, text: "Pressupost" }] } });
    expect(ordreDelDia(d)).toEqual([{ numero: "1", titol: "Pressupost", vot: null, index: null }]);
    const d2 = dades(inf({ punts: [{ titol: "Precs i preguntes", tipus: "PREGUNTES" }] }));
    expect(ordreDelDia(d2)[0]).toMatchObject({ numero: "1", vot: null, index: 0 });
  });
});

describe("seccions", () => {
  it("un informe mínim només té l'essencial (resum) i l'annex", () => {
    const parts = partsActives(dades(inf({ resumExecutiu: { titular: "Ple de tràmit" } })));
    expect(parts.map((p) => p.clau)).toEqual(["essencial", "annex"]);
    expect(parts[0].seccions.map((s) => s.clau)).toEqual(["resum"]);
  });

  it("les seccions buides no surten", () => {
    const d = dades(inf({ context: { temesCalents: [] }, comunicacio: { hashtags: [] }, dadesQuantitatives: { perCategoria: [] } }), { preparacio: { ...dades(inf()).preparacio, notes: "  " } });
    expect(teSeccio(d, "context")).toBe(false);
    expect(teSeccio(d, "comunicacio")).toBe(false);
    expect(teSeccio(d, "dades")).toBe(false);
    expect(teSeccio(d, "objectius")).toBe(false);
    expect(teSeccio(d, "material")).toBe(false);
  });

  it("el material del dossier i els objectius de l'equip activen les seves seccions", () => {
    const d = dades(inf(), {
      preparacio: { ...dades(inf()).preparacio, notes: "Sortir amb una data per al carrer Major" },
      decrets: [{ id: "x", numero: "1", titol: "T", data: "2026-10-01", categoria: null, importTotal: null, rellevancia: null, resum: null }],
    });
    expect(teSeccio(d, "objectius")).toBe(true);
    expect(partsActives(d).map((p) => p.clau)).toEqual(["essencial", "material", "annex"]);
  });
});

describe("fonts", () => {
  const base = dades(inf(), {
    decrets: [{ id: "dec1", numero: "2026/1873", titol: "Adjudicació", data: "2026-10-02", categoria: null, importTotal: null, rellevancia: null, resum: null }],
    acords: [{ id: "ac1", juntaId: "j40", juntaNumero: "40/2026", data: "2026-10-07", expedient: null, titol: "Pròrroga", categoria: null, importTotal: null, rellevancia: null, resum: null }],
    enllacos: { origen: "https://clio.example.cat", basePath: "/municipi/castellvi" },
  });

  it("resol títols i enllaços a Clio", () => {
    expect(resolFont(base, { tipus: "DECRET", id: "dec1" })).toMatchObject({ text: "Decret 2026/1873", url: "https://clio.example.cat/municipi/castellvi/decrets/dec1" });
    expect(resolFont(base, { tipus: "JUNTA_ACORD", id: "ac1" })).toMatchObject({ text: "JGL 40/2026 · Pròrroga", url: "https://clio.example.cat/municipi/castellvi/juntes/j40" });
    expect(resolFont(base, { tipus: "PLE", id: "ple1", inici: 4210, titol: "Ple de setembre" })).toMatchObject({ text: "Ple de setembre · 1:10:10", url: "https://clio.example.cat/municipi/castellvi/plens/ple1?t=4210" });
  });

  it("no enllaça URL que no siguin http(s) ni res si no hi ha origen", () => {
    expect(resolFont(base, { tipus: "WEB", url: "javascript:alert(1)" }).url).toBeNull();
    expect(resolFont({ ...base, enllacos: null }, { tipus: "DECRET", id: "dec1" }).url).toBeNull();
    expect(resolFont(base, { tipus: "CONEIXEMENT" }).text).toBe("Base de Coneixement");
  });

  it("agrupa per tipus sense repeticions", () => {
    const g = fontsAgrupades([
      { tipus: "DECRET", id: "a" },
      { tipus: "DECRET", id: "a" },
      { tipus: "MOCIO", id: "m" },
      { tipus: "DECRET", id: "b" },
    ]);
    expect(g.map((x) => [x.tipus, x.fonts.length])).toEqual([
      ["MOCIO", 1],
      ["DECRET", 2],
    ]);
  });
});

describe("compromisosDelMaterial", () => {
  const c = (id: string, numero: number): CompromisDossier => ({
    id, numero, text: id, estat: "INCOMPLERT", tema: null, grupId: null, autorRegidorId: null, pleId: "p", dataPle: null, dataPrevista: null, inici: null, cita: null, darreraVerificacio: null,
  });
  it("inclou els del projecte i els citats a qualsevol lloc de l'informe", () => {
    const i = inf({
      compromisosRelacionats: [{ compromisId: "c1" }],
      preguntes: [{ text: "?", fonts: [{ tipus: "COMPROMIS", id: "c3" }] }],
    });
    expect(compromisosDelMaterial([c("c1", 1), c("c2", 2), c("c3", 3), c("c4", 4)], i, ["c4"]).map((x) => x.id)).toEqual(["c4", "c3", "c1"]);
  });
});

describe("dates i textos", () => {
  it("diesFinsPle compta dies naturals en hora de Catalunya", () => {
    expect(diesFinsPle("2026-10-30", "2026-10-26T10:00:00Z")).toBe(4);
    expect(diesFinsPle("2026-10-27", "2026-10-26T23:30:00Z")).toBe(0);
    expect(diesFinsPle(null, "2026-10-26T10:00:00Z")).toBeNull();
    expect(textDiesPle(4)).toBe("Falten 4 dies");
    expect(textDiesPle(1)).toBe("És demà");
    expect(textDiesPle(-3)).toBe("Va ser fa 3 dies");
  });

  it("primeraFrase talla en una frase o en una paraula sencera", () => {
    expect(primeraFrase("Primera frase prou llarga. Segona.")).toBe("Primera frase prou llarga.");
    expect(primeraFrase("paraula ".repeat(60), 40)!.endsWith("…")).toBe(true);
    expect(primeraFrase("  ")).toBeNull();
  });
});
