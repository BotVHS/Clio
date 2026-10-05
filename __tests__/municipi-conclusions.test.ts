import { describe, it, expect } from "vitest";
import {
  informeConclusionsSchema,
  normalitzarConclusions,
  validarRefsConclusions,
  netejarRefsConclusions,
  comptadorsConclusions,
  calcularPrecisio,
  encertVot,
  alineacioVot,
  ordenarSeguiment,
  esquemaConclusionsJSON,
  conclusionsBuides,
  idsCitatsConclusions,
  fmtMinut,
  colorNota,
  EXEMPLE_CONCLUSIONS,
  IDS_EXEMPLE_CONCLUSIONS,
  GUIA_CONCLUSIONS_MCP,
  SYSTEM_CONCLUSIONS,
  SECCIONS_CONCLUSIONS,
  RESULTAT_PUNT,
  RESULTAT_PUNT_LABEL,
  COLOR_RESULTAT_PUNT,
  VOT_REAL,
  VOT_REAL_LABEL,
  VALORACIO_RESPOSTA,
  VALORACIO_RESPOSTA_LABEL,
  COLOR_VALORACIO_RESPOSTA,
  ESTAT_RISC,
  ESTAT_RISC_LABEL,
} from "../lib/municipi-conclusions";
import { CLASSES_COLOR } from "../lib/municipi-preparacio";

describe("esquema de conclusions", () => {
  it("l'exemple és vàlid i té contingut", () => {
    expect(informeConclusionsSchema.safeParse(EXEMPLE_CONCLUSIONS).success).toBe(true);
    expect(EXEMPLE_CONCLUSIONS.punts.length).toBeGreaterThan(0);
    expect(EXEMPLE_CONCLUSIONS.actuacioRegidors[0].notes?.global).toBe(7);
  });

  it("unes conclusions buides són vàlides", () => {
    const b = conclusionsBuides();
    expect(b.versio).toBe(1);
    expect(b.punts).toEqual([]);
    expect(b.seguiment).toEqual([]);
  });

  it("genera el JSON Schema i la guia MCP l'exposa", () => {
    const s = esquemaConclusionsJSON() as { properties: Record<string, unknown> };
    expect(s.properties.actuacioRegidors).toBeTruthy();
    expect(JSON.parse(JSON.stringify(GUIA_CONCLUSIONS_MCP)).esquema).toBeTruthy();
    expect(GUIA_CONCLUSIONS_MCP.eines).toContain("enviar_conclusions");
    expect(SYSTEM_CONCLUSIONS).toContain("JSON");
  });

  it("etiquetes i colors complets", () => {
    for (const r of RESULTAT_PUNT) {
      expect(RESULTAT_PUNT_LABEL[r]).toBeTruthy();
      expect(CLASSES_COLOR[COLOR_RESULTAT_PUNT[r]]).toBeTruthy();
    }
    for (const v of VOT_REAL) expect(VOT_REAL_LABEL[v]).toBeTruthy();
    for (const v of VALORACIO_RESPOSTA) {
      expect(VALORACIO_RESPOSTA_LABEL[v]).toBeTruthy();
      expect(CLASSES_COLOR[COLOR_VALORACIO_RESPOSTA[v]]).toBeTruthy();
    }
    for (const e of ESTAT_RISC) expect(ESTAT_RISC_LABEL[e]).toBeTruthy();
    const claus = SECCIONS_CONCLUSIONS.map((s) => s.clau);
    expect(new Set(claus).size).toBe(claus.length);
    const shape = Object.keys(informeConclusionsSchema.shape);
    for (const c of claus) expect(shape).toContain(c);
  });
});

describe("normalitzarConclusions", () => {
  it("accepta text JSON embolicat en markdown i amb clau conclusions", () => {
    const r = normalitzarConclusions("```json\n" + JSON.stringify({ conclusions: { versio: 1, punts: [] } }) + "\n```");
    expect(r.conclusions).not.toBeNull();
  });

  it("rebutja el que no és JSON", () => {
    expect(normalitzarConclusions("no és json").conclusions).toBeNull();
    expect(normalitzarConclusions(42).conclusions).toBeNull();
  });

  it("tolera errors habituals dels models", () => {
    const r = normalitzarConclusions({
      versio: "1",
      resumExecutiu: {
        titular: "Ple mixt",
        valoracioGlobal: { nota: "7/10", semafor: "green" },
        claus: "Primera clau\n- Segona clau\n- Tercera clau",
        balanc: [{ tipus: "guanyat", titol: "Compromís obtingut" }],
      },
      dadesPle: { duradaMinuts: "160", assistencia: [{ nom: "Regidora X", present: "no" }] },
      punts: [
        {
          numero: 4,
          titol: "Taxa de guals",
          resultat: "aprovada",
          recompte: { aFavor: "11", enContra: "4" },
          nostreVot: { real: "en contra", recomanat: "contra", alineacio: "seguit" },
          votsGrups: [
            { grupId: "grp_erc", vot: "Abstenció", previst: "en_contra", encert: "error" },
            { grupId: "grp_junts", vot: "favor", previst: "A_FAVOR", encert: "Encertat" },
          ],
          cites: ["No farem cap estudi"],
        },
        { numero: "5" }, // sense títol → descartat
      ],
      actuacioRegidors: [
        { regidorId: "reg_ac1", nombreIntervencions: "6", to: "contundent", notes: { global: "8,5", oratoria: 12 }, puntsForts: "Dades" },
      ],
      preguntesPrecs: [{ text: "Quan es licitarà?", formulacio: "feta", valoracio: "evasiu", seguiment: { necessari: "sí" } }],
      riscosPrevistos: [{ titol: "Atac sobre ajuts", estat: "materialitzada" }],
      comunicacio: { peces: [{ tipus: "tweet", canal: "twitter", text: "Text" }] },
      seguiment: [{ titol: "Pregunta escrita", tipus: "pregunta escrita", prioritat: "alt" }],
      precisioPrevisions: { percentatgeEncert: "75%" },
      inventat: "s'ignora",
    });
    expect(r.conclusions).not.toBeNull();
    const c = r.conclusions!;
    expect(c.resumExecutiu?.valoracioGlobal?.nota).toBe(7);
    expect(c.resumExecutiu?.valoracioGlobal?.semafor).toBe("VERD");
    expect(c.resumExecutiu?.claus).toHaveLength(3);
    expect(c.resumExecutiu?.balanc[0].tipus).toBe("GUANY");
    expect(c.dadesPle?.duradaMinuts).toBe(160);
    expect(c.dadesPle?.assistencia[0].present).toBe(false);
    expect(c.punts).toHaveLength(1);
    const p = c.punts[0];
    expect(p.numero).toBe("4");
    expect(p.resultat).toBe("APROVAT");
    expect(p.recompte?.aFavor).toBe(11);
    expect(p.nostreVot).toMatchObject({ real: "EN_CONTRA", recomanat: "EN_CONTRA", alineacio: "SEGUIT" });
    expect(p.votsGrups[0]).toMatchObject({ vot: "ABSTENCIO", previst: "EN_CONTRA", encert: "ERROR" });
    expect(p.votsGrups[1]).toMatchObject({ vot: "A_FAVOR", encert: "ENCERT" });
    expect(p.cites[0].text).toBe("No farem cap estudi");
    const a = c.actuacioRegidors[0];
    expect(a.nombreIntervencions).toBe(6);
    expect(a.to).toBe("CONTUNDENT");
    expect(a.notes?.global).toBe(8.5);
    expect(a.notes?.oratoria).toBe(10);
    expect(a.puntsForts).toEqual(["Dades"]);
    expect(c.preguntesPrecs[0]).toMatchObject({ formulacio: "FORMULADA", valoracio: "EVASIVA" });
    expect(c.preguntesPrecs[0].seguiment?.necessari).toBe(true);
    expect(c.riscosPrevistos[0].estat).toBe("MATERIALITZAT");
    expect(c.comunicacio?.peces[0]).toMatchObject({ tipus: "TUIT", canal: "X" });
    expect(c.seguiment[0]).toMatchObject({ tipus: "PREGUNTA_ESCRITA", prioritat: "ALTA" });
    expect(c.precisioPrevisions?.percentatgeEncert).toBe(75);
    expect(r.errors.some((e) => e.startsWith("punts[1]"))).toBe(true);
  });

  it("enums desconeguts → DESCONEGUT / ALTRE", () => {
    const r = normalitzarConclusions({ versio: 1, punts: [{ titol: "X", resultat: "rarissim", tipus: "cosa" }] });
    expect(r.conclusions!.punts[0].resultat).toBe("DESCONEGUT");
    expect(r.conclusions!.punts[0].tipus).toBe("ALTRE");
    expect(r.errors.length).toBeGreaterThan(0);
  });
});

describe("referències", () => {
  it("l'exemple només cita ids coneguts", () => {
    expect(validarRefsConclusions(EXEMPLE_CONCLUSIONS, IDS_EXEMPLE_CONCLUSIONS)).toEqual([]);
    expect(idsCitatsConclusions(EXEMPLE_CONCLUSIONS)).toContain("reg_ac1");
  });

  it("detecta i neteja ids inventats", () => {
    const ids = new Set(IDS_EXEMPLE_CONCLUSIONS);
    ids.delete("reg_seg");
    ids.delete("inf_prep_1");
    const avisos = validarRefsConclusions(EXEMPLE_CONCLUSIONS, ids);
    expect(avisos.some((a) => a.id === "reg_seg")).toBe(true);
    expect(avisos.some((a) => a.camp === "preparacioInformeId")).toBe(true);
    const net = netejarRefsConclusions(EXEMPLE_CONCLUSIONS, ids);
    expect(validarRefsConclusions(net.conclusions, ids)).toEqual([]);
    expect(net.conclusions.compromisosNous).toHaveLength(1);
    expect(net.conclusions.compromisosNous[0].qui?.regidorId).toBeUndefined();
  });

  it("regidorsPropisIds desconeguts", () => {
    const c = informeConclusionsSchema.parse({ versio: 1, metadades: { regidorsPropisIds: ["reg_x", "reg_ac1"] } });
    const av = validarRefsConclusions(c, new Set(["reg_ac1"]));
    expect(av).toHaveLength(1);
    expect(netejarRefsConclusions(c, new Set(["reg_ac1"])).conclusions.metadades?.regidorsPropisIds).toEqual(["reg_ac1"]);
  });
});

describe("ajudes", () => {
  it("comptadors", () => {
    const k = comptadorsConclusions(EXEMPLE_CONCLUSIONS);
    expect(k.punts).toBe(2);
    expect(k.resultats.APROVAT).toBe(1);
    expect(k.resultats.REBUTJAT).toBe(1); // la moció 7 coincideix amb el punt 7: no es compta dos cops
    expect(k.alineacio.SEGUIT).toBe(2);
    expect(k.preguntesFormulades).toBe(1);
    expect(k.seguimentsPendents).toBe(1);
    expect(k.riscosMaterialitzats).toBe(1);
    expect(k.esmenesPropies).toBe(1);
    expect(k.esmenesPropiesAcceptades).toBe(0);
    expect(k.seguimentPendent).toBe(2);
    expect(k.peces).toBe(1);
  });

  it("precisió calculada", () => {
    const p = calcularPrecisio(EXEMPLE_CONCLUSIONS);
    // punt 4: Junts encert, ERC error, AC encert; punt 7: ERC encert
    expect(p.total).toBe(4);
    expect(p.encerts).toBe(3);
    expect(p.percentatge).toBe(75);
    expect(p.perGrup.find((g) => g.grupId === "grp_erc")?.percentatge).toBe(50);
    expect(calcularPrecisio(conclusionsBuides()).percentatge).toBeNull();
  });

  it("encertVot i alineacioVot", () => {
    expect(encertVot("A_FAVOR", "A_FAVOR")).toBe("ENCERT");
    expect(encertVot("A_FAVOR", "EN_CONTRA")).toBe("ERROR");
    expect(encertVot("DIVIDIT", "A_FAVOR")).toBe("ENCERT_PARCIAL");
    expect(encertVot("DESCONEGUT", "A_FAVOR")).toBe("SENSE_PREVISIO");
    expect(encertVot("A_FAVOR", undefined)).toBe("DESCONEGUT");
    expect(alineacioVot("EN_CONTRA", "EN_CONTRA")).toBe("SEGUIT");
    expect(alineacioVot("EN_CONTRA", "ABSTENCIO")).toBe("DESVIACIO");
    expect(alineacioVot("PENDENT", "ABSTENCIO")).toBe("SENSE_RECOMANACIO");
    expect(alineacioVot("VOT_SEPARAT", "DIVIDIT")).toBe("SEGUIT");
  });

  it("ordenarSeguiment, fmtMinut, colorNota", () => {
    const s = ordenarSeguiment(EXEMPLE_CONCLUSIONS.seguiment);
    expect(s[0].prioritat).toBe("ALTA");
    expect(fmtMinut(3725)).toBe("1:02:05");
    expect(fmtMinut(65)).toBe("1:05");
    expect(fmtMinut(null)).toBe("");
    expect(colorNota(8)).toBe("emerald");
    expect(colorNota(5)).toBe("amber");
    expect(colorNota(2)).toBe("rose");
  });
});
