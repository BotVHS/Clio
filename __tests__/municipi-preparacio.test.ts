import { describe, it, expect } from "vitest";
import { z } from "zod";
import {
  informePreparacioSchema,
  normalitzarInforme,
  validarRefs,
  netejarRefsDesconegudes,
  comptadorsInforme,
  ordenarFiscalitzacio,
  ordenarPerPrioritat,
  esquemaInformeJSON,
  parseNumero,
  extreureRefsXat,
  idsCitats,
  informeBuit,
  EXEMPLE_INFORME,
  IDS_EXEMPLE,
  GUIA_PREPARACIO_MCP,
  SYSTEM_PREPARACIO,
  SYSTEM_XAT_PREPARACIO,
  AVIS_COMPROMISOS_INCOMPLERTS,
  RECOMANACIO_VOT,
  RECOMANACIO_VOT_LABEL,
  COLOR_RECOMANACIO_VOT,
  TIPUS_FISCALITZACIO,
  TIPUS_FISCALITZACIO_LABEL,
  TIPUS_FONT,
  TIPUS_FONT_LABEL,
  SECCIONS_INFORME,
  MAX_TEXT_LLIURE_INFORME,
  type Fiscalitzacio,
} from "../lib/municipi-preparacio";

/** Informe realista (Vic) tal com el podria enviar una IA externa. */
const INFORME_VIC = {
  versio: 1,
  metadades: { municipi: "Vic", dataPle: "2026-10-27", tipusPle: "ORDINARI", grupPropiId: "grp_ac", regidorsPropisIds: ["reg_ac1"] },
  resumExecutiu: {
    titular: "Fiscalitzar la contractació policial i marcar perfil en civisme",
    puntsClau: ["Pròrroga encadenada del contracte EUROCOP", "Moció de la CUP amb trampa sobre l'empadronament", "Pujada de la taxa de guals"],
    semafor: { global: "VERD", oportunitat: 3, risc: 1 },
  },
  punts: [
    { numero: "1", titol: "Aprovació de l'acta anterior", tipus: "ALTRE", recomanacioVot: "A_FAVOR", confianca: 0.95 },
    {
      numero: "4",
      titol: "Modificació de l'Ordenança fiscal núm. 8",
      tipus: "DICTAMEN",
      presentatPer: { nom: "Govern", esGovern: true },
      recomanacioVot: "EN_CONTRA",
      justificacioVot: "Pujada per sobre de l'IPC",
      posicionamentPartit: { resum: "Rebaixa de la pressió fiscal", origen: "CORPUS", fonts: [{ tipus: "CONEIXEMENT", id: "kb_prog" }] },
      previsioVotsAltresGrups: [{ grupId: "grp_junts", vot: "A_FAVOR", probabilitat: 0.9 }],
      esmenes: [{ tipus: "MODIFICACIO", text: "Limitar l'increment a l'IPC" }],
    },
    {
      numero: "7",
      titol: "Moció de la CUP pel Banc d'Aliments",
      tipus: "MOCIO",
      presentatPer: { grupId: "grp_cup" },
      docId: "doc_mocio_cup",
      recomanacioVot: "VOT_SEPARAT",
      votSeparat: [{ part: "Acord 1", vot: "A_FAVOR" }, { part: "Acord 3", vot: "EN_CONTRA" }],
    },
  ],
  mocions: [
    {
      docId: "doc_mocio_cup",
      grupId: "grp_cup",
      titol: "Moció per reforçar el Banc d'Aliments",
      objectiuReal: "Retratar-nos com a insensibles",
      trampes: [{ descripcio: "L'acord 3 elimina el requisit d'empadronament", comEvitar: "Votació per parts" }],
      recomanacioVot: "VOT_SEPARAT",
    },
  ],
  fiscalitzacio: [
    {
      titol: "Segona pròrroga contracte EUROCOP",
      descripcio: "Expedient 12475/2026: segona pròrroga del contracte del programari policial EUROCOP per 15.681,60 €.",
      tipus: "PRORROGA_ENCADENADA",
      gravetat: 2,
      imports: [{ concepte: "Pròrroga", euros: 15681.6 }],
      importTotal: 15681.6,
      accioRecomanada: "PREGUNTA_PLE",
      fonts: [{ tipus: "JUNTA_ACORD", id: "acord_12475", titol: "Expedient 12475/2026" }],
    },
  ],
  compromisosRelacionats: [{ compromisId: "comp_047", numero: "COMPROMÍS #047", estat: "PARCIAL" }],
  promesesIncomplertes: [
    { compromisId: "comp_047", text: "6 agents més de Policia Local el 2026", estat: "PARCIAL", comAprofitarHo: [{ us: "PREGUNTA", proposta: "Quants agents s'han incorporat?" }] },
  ],
  aprofitamentTransversal: [
    { tipus: "PREDICCIO", clau: "prediccions", titol: "ERC s'absté", puntNumero: "7", comAplicarHo: "Centrar el missatge en l'esmena", caldriaRevalidar: true },
  ],
};

const IDS_VIC = new Set(["grp_ac", "reg_ac1", "kb_prog", "grp_junts", "grp_cup", "doc_mocio_cup", "acord_12475", "comp_047"]);

describe("informePreparacioSchema", () => {
  it("accepta un informe realista de Vic", () => {
    const r = informePreparacioSchema.safeParse(INFORME_VIC);
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.punts).toHaveLength(3);
      expect(r.data.promesesIncomplertes[0].requereixRevisio).toBe(true);
      expect(r.data.aprofitamentTransversal[0].vigent).toBe(true);
      expect(r.data.preguntes).toEqual([]);
    }
  });

  it("accepta un informe mínim i l'informe buit", () => {
    expect(informePreparacioSchema.safeParse({ versio: 1 }).success).toBe(true);
    expect(informeBuit().punts).toEqual([]);
  });

  it("EXEMPLE_INFORME és vàlid", () => {
    expect(informePreparacioSchema.safeParse(EXEMPLE_INFORME).success).toBe(true);
    expect(EXEMPLE_INFORME.fiscalitzacio[0].importTotal).toBe(15681.6);
  });

  it("toJSONSchema no falla i el getter de la guia MCP el retorna", () => {
    expect(() => z.toJSONSchema(informePreparacioSchema)).not.toThrow();
    const js = esquemaInformeJSON() as { properties: Record<string, unknown> };
    expect(js.properties.punts).toBeDefined();
    expect(js.properties.promesesIncomplertes).toBeDefined();
    expect(js.properties.aprofitamentTransversal).toBeDefined();
    expect(GUIA_PREPARACIO_MCP.esquema).toBe(js);
    const serialitzat = JSON.parse(JSON.stringify(GUIA_PREPARACIO_MCP));
    expect(serialitzat.esquema.properties.fiscalitzacio).toBeDefined();
    expect(GUIA_PREPARACIO_MCP.flux.join(" ")).toContain("enviar_preparacio");
    expect(GUIA_PREPARACIO_MCP.flux.join(" ")).toContain("obtenir_analisis");
  });
});

describe("normalitzarInforme", () => {
  it("retorna l'informe sense errors si ja és vàlid", () => {
    const r = normalitzarInforme(INFORME_VIC);
    expect(r.informe).not.toBeNull();
    expect(r.errors).toEqual([]);
  });

  it("accepta text JSON amb fences de markdown i embolcall", () => {
    const r = normalitzarInforme("Aquí el tens:\n```json\n" + JSON.stringify({ informe: INFORME_VIC }) + "\n```");
    expect(r.informe?.punts).toHaveLength(3);
  });

  it("desa el text que no és JSON com a informe en text lliure", () => {
    const r = normalitzarInforme("no és json");
    expect(r.informe!.textLliure).toBe("no és json");
    expect(r.errors[0]).toMatch(/JSON/);
  });

  it("coacciona errors habituals", () => {
    const r = normalitzarInforme({
      versio: "1",
      resumExecutiu: { titular: "Titular", puntsClau: "- primer\n- segon\n- tercer", semafor: { global: "verd" } },
      punts: [
        { numero: 4, titol: "Ordenança", tipus: "dictamen", recomanacioVot: "favor", confianca: 80 },
        { numero: "5", titol: "Moció", recomanacioVot: "votar en contra", confianca: "35%" },
        { numero: "6", titol: "Altre", recomanacioVot: "qui sap", posicionamentPartit: "Posició inferida: rigor" },
        { numero: "8" }, // sense títol → descartat
      ],
      fiscalitzacio: [
        { titol: "EUROCOP", descripcio: "Pròrroga", gravetat: "alta", importTotal: "15.681,60 €", tipus: "inventat", fonts: "JUNTA_ACORD:acord_12475" },
      ],
      preguntes: { text: "Quan es licitarà?", prioritat: "alt", tipus: "oral" },
      agendaPreparacio: [{ tasca: "Registrar", fet: "no" }],
    });
    expect(r.informe).not.toBeNull();
    const inf = r.informe!;
    expect(inf.versio).toBe(1);
    expect(inf.resumExecutiu?.puntsClau).toEqual(["primer", "segon", "tercer"]);
    expect(inf.resumExecutiu?.semafor?.global).toBe("VERD");
    expect(inf.punts).toHaveLength(3);
    expect(inf.punts[0]).toMatchObject({ numero: "4", tipus: "DICTAMEN", recomanacioVot: "A_FAVOR", confianca: 0.8 });
    expect(inf.punts[1]).toMatchObject({ recomanacioVot: "EN_CONTRA", confianca: 0.35 });
    expect(inf.punts[2].recomanacioVot).toBe("PENDENT");
    expect(inf.punts[2].posicionamentPartit).toMatchObject({ resum: "Posició inferida: rigor", origen: "INFERIDA" });
    const f = inf.fiscalitzacio[0];
    expect(f.gravetat).toBe(3);
    expect(f.importTotal).toBeCloseTo(15681.6);
    expect(f.tipus).toBe("ALTRE");
    expect(f.fonts[0]).toEqual({ tipus: "JUNTA_ACORD", id: "acord_12475" });
    expect(inf.preguntes[0]).toMatchObject({ text: "Quan es licitarà?", prioritat: "ALTA", tipus: "ORAL" });
    expect(inf.agendaPreparacio[0].fet).toBe(false);
    expect(r.errors.some((e) => e.startsWith("punts[3]") && /descartat/.test(e))).toBe(true);
    expect(r.errors.some((e) => /inventat/.test(e))).toBe(true);
  });

  it("descarta elements invàlids sense rebutjar l'informe i retalla textos llargs", () => {
    const r = normalitzarInforme({
      versio: 1,
      preguntes: [{ text: "" }, { text: "Vàlida" }, 42, null],
      promesesIncomplertes: [{ text: "Sense id" }, { compromisId: "comp_1", text: "Amb id", estat: "incomplit" }],
      limitacions: ["x".repeat(2000)],
    });
    expect(r.informe!.preguntes.map((p) => p.text)).toEqual(["Vàlida", "42"]);
    expect(r.informe!.promesesIncomplertes).toHaveLength(1);
    expect(r.informe!.promesesIncomplertes[0].estat).toBe("INCOMPLERT");
    expect(r.informe!.limitacions[0].length).toBeLessThanOrEqual(800);
    expect(r.errors.length).toBeGreaterThan(0);
  });

  describe("informe en text lliure (MCP)", () => {
    it("accepta un JSON estructurat com a text (contingut d'un arxiu .json)", () => {
      const r = normalitzarInforme(JSON.stringify(INFORME_VIC));
      expect(r.informe!.punts).toHaveLength(INFORME_VIC.punts.length);
      expect(r.informe!.textLliure).toBeUndefined();
    });

    it("accepta text que no és JSON com a text lliure", () => {
      const r = normalitzarInforme("# Informe\n\nVotar en contra del punt 4 { per la pujada }.");
      expect(r.informe!.textLliure).toContain("Votar en contra");
      expect(r.informe!.punts).toEqual([]);
      expect(r.errors.some((e) => /text lliure/.test(e))).toBe(true);
    });

    it("no confon un fragment JSON dins d'un text lliure amb un informe", () => {
      const r = normalitzarInforme('Resum: {"a": 1} és el recompte.');
      expect(r.informe!.textLliure).toContain("recompte");
    });

    it("accepta fins a 2000000 caràcters i rebutja el que ho supera", () => {
      const ok = normalitzarInforme("a".repeat(MAX_TEXT_LLIURE_INFORME));
      expect(ok.informe!.textLliure).toHaveLength(MAX_TEXT_LLIURE_INFORME);
      const ko = normalitzarInforme("a".repeat(MAX_TEXT_LLIURE_INFORME + 1));
      expect(ko.informe).toBeNull();
      expect(ko.errors[0]).toMatch(/2000000/);
    });

    it("el text lliure es pot combinar amb seccions estructurades", () => {
      const r = normalitzarInforme({ versio: 1, textLliure: "Anàlisi llarga", preguntes: [{ text: "Quant costa?" }] });
      expect(r.informe!.textLliure).toBe("Anàlisi llarga");
      expect(r.informe!.preguntes).toHaveLength(1);
    });

    it("rebutja un text buit", () => {
      expect(normalitzarInforme("   ").informe).toBeNull();
    });
  });

  it("limita gravetat i confiança al rang", () => {
    const r = normalitzarInforme({ versio: 1, fiscalitzacio: [{ titol: "a", descripcio: "b", gravetat: 7, confianca: 250 }] });
    expect(r.informe!.fiscalitzacio[0].gravetat).toBe(3);
    expect(r.informe!.fiscalitzacio[0].confianca).toBe(1);
  });
});

describe("parseNumero", () => {
  it("entén formats catalans i anglesos", () => {
    expect(parseNumero("15.681,60 €")).toBeCloseTo(15681.6);
    expect(parseNumero("15681.6")).toBeCloseTo(15681.6);
    expect(parseNumero("1.200")).toBe(1200);
    expect(parseNumero("1,5")).toBe(1.5);
    expect(parseNumero("15,681.60")).toBeCloseTo(15681.6);
    expect(parseNumero("cap")).toBeNull();
  });
});

describe("validarRefs", () => {
  it("no avisa si tots els ids són coneguts", () => {
    const inf = informePreparacioSchema.parse(INFORME_VIC);
    expect(validarRefs(inf, IDS_VIC)).toEqual([]);
    expect(validarRefs(EXEMPLE_INFORME, IDS_EXEMPLE)).toEqual([]);
  });

  it("detecta i neteja ids inventats", () => {
    const inf = informePreparacioSchema.parse(INFORME_VIC);
    const ids = new Set(IDS_VIC);
    ids.delete("acord_12475");
    ids.delete("comp_047");
    const avisos = validarRefs(inf, ids);
    expect(avisos.map((a) => a.id)).toEqual(expect.arrayContaining(["acord_12475", "comp_047"]));
    expect(avisos.find((a) => a.id === "acord_12475")!.cami).toBe("fiscalitzacio[0].fonts[0].id");

    const net = netejarRefsDesconegudes(inf, ids);
    expect(net.informe.fiscalitzacio[0].fonts[0]).toEqual({ tipus: "JUNTA_ACORD", titol: "Expedient 12475/2026" });
    // compromisId és obligatori: els elements queden descartats
    expect(net.informe.promesesIncomplertes).toEqual([]);
    expect(net.informe.compromisosRelacionats).toEqual([]);
    expect(validarRefs(net.informe, ids)).toEqual([]);
  });

  it("idsCitats recull tots els ids", () => {
    const inf = informePreparacioSchema.parse(INFORME_VIC);
    expect(new Set(idsCitats(inf))).toEqual(IDS_VIC);
  });
});

describe("ajudes", () => {
  it("comptadorsInforme", () => {
    const c = comptadorsInforme(informePreparacioSchema.parse(INFORME_VIC));
    expect(c.punts).toBe(3);
    expect(c.fiscalitzacio).toBe(1);
    expect(c.promesesIncomplertes).toBe(1);
    expect(c.transversalARevalidar).toBe(1);
    expect(c.vots.VOT_SEPARAT).toBe(1); // la moció té punt equivalent: no es compta dos cops
    expect(c.vots.EN_CONTRA).toBe(1);
    expect(c.esmenes).toBe(1);
  });

  it("ordenarFiscalitzacio per gravetat i import", () => {
    const base = { descripcio: "d", tipus: "ALTRE", imports: [], beneficiaris: [], accioRecomanada: "SEGUIMENT", accionsAlternatives: [], fonts: [] };
    const items = [
      { ...base, titol: "a", gravetat: 1, importTotal: 99999 },
      { ...base, titol: "b", gravetat: 3, importTotal: 10 },
      { ...base, titol: "c", gravetat: 3, importTotal: 5000 },
    ] as Fiscalitzacio[];
    expect(ordenarFiscalitzacio(items).map((f) => f.titol)).toEqual(["c", "b", "a"]);
    expect(items[0].titol).toBe("a");
  });

  it("ordenarPerPrioritat és estable", () => {
    const r = ordenarPerPrioritat([
      { t: 1, prioritat: "BAIXA" as const },
      { t: 2, prioritat: "ALTA" as const },
      { t: 3 },
      { t: 4, prioritat: "ALTA" as const },
    ]);
    expect(r.map((x) => x.t)).toEqual([2, 4, 3, 1]);
  });

  it("extreureRefsXat", () => {
    expect(extreureRefsXat("Import [REF:dec_1] i [REF:acord_2] i [REF:dec_1]")).toEqual(["dec_1", "acord_2"]);
  });

  it("etiquetes i colors cobreixen tots els valors", () => {
    for (const v of RECOMANACIO_VOT) {
      expect(RECOMANACIO_VOT_LABEL[v]).toBeTruthy();
      expect(COLOR_RECOMANACIO_VOT[v]).toBeTruthy();
    }
    for (const t of TIPUS_FISCALITZACIO) expect(TIPUS_FISCALITZACIO_LABEL[t]).toBeTruthy();
    for (const t of TIPUS_FONT) expect(TIPUS_FONT_LABEL[t]).toBeTruthy();
    const claus = Object.keys(informePreparacioSchema.shape).filter((k) => k !== "versio" && k !== "metadades");
    expect(SECCIONS_INFORME.map((s) => s.clau).sort()).toEqual(claus.sort());
  });

  it("prompts", () => {
    expect(SYSTEM_PREPARACIO).toContain("INFERIDA");
    expect(SYSTEM_PREPARACIO).toContain("aprofitamentTransversal");
    expect(SYSTEM_PREPARACIO).toMatch(/MAI no afirmis públicament/);
    expect(SYSTEM_XAT_PREPARACIO).toContain("[REF:id]");
    expect(AVIS_COMPROMISOS_INCOMPLERTS).toMatch(/^Revisa primer/);
  });
});
