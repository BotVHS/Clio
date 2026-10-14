import { describe, expect, it } from "vitest";
import { diesFins, fmtMinuts, fmtNum, fmtPct, fmtPp, inicials, tempsRelatiu, textDiesFins } from "@/components/dia-d/format";
import { passosPreparacio, progresGlobal, queFalta } from "@/components/dia-d/preparacio/passos";
import { enSerie, proposaAssignacions } from "@/components/dia-d/assignacions/proposta";
import { construeixArbre, forats } from "@/components/dia-d/coordinacio/arbre";
import { reagrupa, totalCobertura } from "@/components/dia-d/warroom/drill";
import { aValorsActa, campsBuits, campsInvalids, canvis, clauCand, confiancaCamp, cosValidacio, valorsInicials } from "@/components/dia-d/actes/valors";
import { toDiferenciaPp, toElement } from "@/components/dia-d/etiquetes";
import type { ActaDetall, AgregatCobertura, Candidatura, Coordinacio } from "@/lib/diad-contracte";

describe("format", () => {
  it("números i percentatges en català", () => {
    expect(fmtNum(1480)).toBe("1.480");
    expect(fmtNum(12480)).toBe("12.480");
    expect(fmtNum(null)).toBe("—");
    expect(fmtPct(41.23)).toBe("41,2 %");
    expect(fmtPct(41.6, 0)).toBe("42 %");
    expect(fmtPp(0.44)).toBe("+0,4 pp");
    expect(fmtPp(-1.25)).toBe("−1,3 pp");
    expect(fmtPp(-0.04)).toBe("±0,0 pp");
  });
  it("temps relatiu i minuts", () => {
    const ara = Date.parse("2027-05-23T12:00:00Z");
    expect(tempsRelatiu("2027-05-23T11:56:00Z", ara)).toBe("fa 4 min");
    expect(tempsRelatiu("2027-05-23T11:59:55Z", ara)).toBe("ara mateix");
    expect(tempsRelatiu("2027-05-26T12:00:00Z", ara)).toBe("d'aquí a 3 dies");
    expect(fmtMinuts(80)).toBe("1 h 20 min");
    expect(fmtMinuts(6.4)).toBe("6 min");
  });
  it("dies fins a l'elecció", () => {
    expect(diesFins("2027-05-23", new Date("2027-05-20T10:00:00Z"))).toBe(3);
    expect(textDiesFins(0)).toBe("És avui");
    expect(textDiesFins(12)).toBe("Falten 12 dies");
    expect(inicials("Anna Roca Puig")).toBe("AR");
  });
});

describe("preparació", () => {
  const base = { candidatures: 3, candidaturaPropia: true, colegis: 10, meses: 40, persones: 50, assignacions: 30, coordinadors: 5, accessosActius: 25, mesesAmbInterventor: 20, municipisAmbMeses: 4, municipisAmbCoordinador: 4, terminiInterventorsTancat: false };
  it("calcula el progrés i el que falta", () => {
    const p = passosPreparacio(base);
    expect(p.find((x) => x.id === "assignacions")?.progres).toBe(50);
    expect(p.find((x) => x.id === "coordinacio")?.estat).toBe("fet");
    expect(progresGlobal(p)).toBe(Math.round((100 + 100 + 100 + 50 + 100 + 50) / 6));
    expect(queFalta(p).map((x) => x.id)).toEqual(["assignacions", "accessos"]);
  });
  it("sense meses, el primer pas és importar", () => {
    const p = passosPreparacio({ ...base, meses: 0, colegis: 0, mesesAmbInterventor: null });
    expect(queFalta(p)[0].id).toBe("meses");
    expect(queFalta(p)[0].seg).toBe("importacio");
  });
});

describe("assignació massiva", () => {
  it("aparella per municipi, prioritàries primer", () => {
    const meses = [
      { id: "m1", codi: "A", municipiIne: "08019", prioritaria: false, electors: 500 },
      { id: "m2", codi: "B", municipiIne: "08019", prioritaria: true, electors: 300 },
      { id: "m3", codi: "C", municipiIne: "08187", prioritaria: false, electors: 400 },
    ];
    const persones = [
      { id: "p1", nom: "Berta", municipiIne: "08019" },
      { id: "p2", nom: "Anna", municipiIne: "17079" },
    ];
    const r = proposaAssignacions(meses, persones);
    expect(r.parelles).toEqual([{ mesa: meses[1], persona: persones[0] }]);
    expect(r.mesesSensePersona.map((m) => m.id)).toEqual(["m1", "m3"]);
    expect(r.personesSobrants.map((p) => p.id)).toEqual(["p2"]);
  });
  it("respecta la mesa preferida de la importació abans d'aparellar per municipi", () => {
    const meses = [
      { id: "m1", codi: "021-A", municipiIne: "08019", prioritaria: true, electors: 500 },
      { id: "m2", codi: "021-B", municipiIne: "08019", prioritaria: false, electors: 300 },
    ];
    const persones = [
      { id: "p1", nom: "Albert", municipiIne: "08019" },
      { id: "p2", nom: "Rita", municipiIne: "08019", mesaPreferidaId: "m2" },
    ];
    const r = proposaAssignacions(meses, persones);
    expect(r.parelles.map((x) => [x.persona.id, x.mesa.id])).toEqual([
      ["p2", "m2"],
      ["p1", "m1"],
    ]);
    expect(r.mesesSensePersona).toEqual([]);
  });
  it("executa en sèrie, recull errors i es pot aturar", async () => {
    const fets: number[] = [];
    const r = await enSerie(
      [1, 2, 3, 4],
      async (n) => {
        if (n === 2) throw new Error("x");
        fets.push(n);
      },
      () => undefined,
      () => fets.length >= 2
    );
    expect(r.fets).toBe(3);
    expect(r.errors).toHaveLength(1);
  });
});

describe("arbre de coordinació", () => {
  const c = (id: string, nivell: Coordinacio["nivell"], ref: Partial<Coordinacio>, principal = true): Coordinacio => ({
    id,
    personaId: `p-${id}`,
    personaNom: id,
    telefonMascara: null,
    principal,
    actiu: true,
    tornInici: null,
    tornFi: null,
    carrega: 0,
    nivell,
    etiqueta: id,
    ...ref,
  });
  const ctx = {
    municipi: (ine: string) => (ine === "08187" ? { comarcaCodi: "40", vegueriaCodi: "07" } : null),
    vegueriaDeComarca: () => "07",
    municipiDeColegi: (id: string) => (id === "col1" ? "08187" : null),
    nomVegueria: (x: string) => `V${x}`,
    nomComarca: (x: string) => `C${x}`,
    nomMunicipi: (x: string) => `M${x}`,
    nomColegi: (x: string) => `Col ${x}`,
  };
  it("insereix els nivells intermedis buits", () => {
    const a = construeixArbre([c("nac", "NACIONAL", {}), c("col", "COLEGI", { colegiId: "col1" }, false)], ctx);
    expect(a.coordinadors.map((x) => x.id)).toEqual(["nac"]);
    const veg = a.fills[0];
    expect(veg.nivell).toBe("VEGUERIA");
    expect(veg.fills[0].nivell).toBe("COMARCA");
    expect(veg.fills[0].fills[0].fills[0].coordinadors[0].id).toBe("col");
    const f = forats(a);
    expect(f.senseCoordinador).toBe(3);
    expect(f.senseTitular).toBe(1);
  });
});

describe("drill-down de cobertura", () => {
  const ag = (ref: string, meses: number, assignades: number, cobertes: number): AgregatCobertura => ({
    nivell: "MUNICIPI",
    ref,
    etiqueta: ref,
    meses,
    cobertes,
    assignades,
    senseInterventor: meses - assignades,
    prioritariesSenseInterventor: 0,
    percentatge: 0,
  });
  it("reagrupa municipis per comarca i ordena pitjor primer", () => {
    const comarca: Record<string, string> = { a: "01", b: "01", c: "02" };
    const r = reagrupa([ag("a", 10, 10, 5), ag("b", 10, 0, 0), ag("c", 4, 4, 4)], (ine) => comarca[ine] ?? null, "COMARCA", (x) => `C${x}`);
    expect(r.map((x) => [x.ref, x.percentatge])).toEqual([
      ["01", 50],
      ["02", 100],
    ]);
    expect(totalCobertura(r)).toMatchObject({ meses: 24, assignades: 14, percentatge: 58.3 });
  });
});

describe("revisor d'actes", () => {
  const cands: Candidatura[] = [
    { id: "ac", sigles: "AC", nom: "Aliança", color: null, propia: true, ambitIne: "", circumscripcio: null, ordre: 1, sinonims: [] },
    { id: "x", sigles: "X", nom: "Altres", color: null, propia: false, ambitIne: "", circumscripcio: null, ordre: 2, sinonims: [] },
  ];
  const acta = {
    recomptes: [],
    valorsExtrets: {
      electors: 600,
      certificacions: null,
      votants: 431,
      nuls: 11,
      blanc: 12,
      valids: null,
      candidatures: [
        { sigles: "AC", candidaturaId: "ac", vots: 74, confianca: 0.6 },
        { sigles: "X", candidaturaId: "x", vots: 334, confianca: 0.99 },
      ],
      confianca: { votants: 0.95 },
      observacions: null,
    },
    discrepancies: null,
  } as unknown as ActaDetall;
  it("parteix de la lectura IA i detecta la baixa confiança", () => {
    const { form, origen } = valorsInicials(acta, cands);
    expect(origen).toBe("IA");
    expect(form[clauCand("ac")]).toBe("74");
    expect(confiancaCamp(acta, clauCand("ac"))).toBe(0.6);
    expect(confiancaCamp(acta, "votants")).toBe(0.95);
  });
  it("valida camps buits, invàlids i canvis", () => {
    const { form } = valorsInicials(acta, cands);
    const f = { ...form, [clauCand("ac")]: "76", nuls: "x" };
    expect(campsInvalids(f)).toEqual(["nuls"]);
    expect(campsBuits({ ...f, blanc: "" }, cands)).toEqual(["blanc"]);
    expect(canvis(f, form).sort()).toEqual([clauCand("ac"), "nuls"].sort());
    expect(aValorsActa(form, cands).linies[1]).toMatchObject({ candidaturaId: "x", vots: 334 });
    expect(cosValidacio(form, cands)).toMatchObject({ votants: 431, nuls: 11, blanc: 12, linies: [{ candidaturaId: "ac", vots: 74 }, { candidaturaId: "x", vots: 334 }] });
  });
});

describe("tons", () => {
  it("diferències en punts i elements", () => {
    expect(toDiferenciaPp(0.3)).toBe("ok");
    expect(toDiferenciaPp(-1)).toBe("avis");
    expect(toDiferenciaPp(2)).toBe("error");
    expect(toElement({ gravetat: "CRITICA", prioritat: "URGENT" })).toBe("critic");
    expect(toElement({ gravetat: null, prioritat: "NORMAL" })).toBe("avis");
  });
});
