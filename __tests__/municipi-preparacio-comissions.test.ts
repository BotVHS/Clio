import { describe, expect, it } from "vitest";
import {
  GUIA_PREPARACIO_MCP,
  MARC_COMISSIONS_INFORMATIVES,
  SECCIONS_INFORME,
  SYSTEM_COMISSIO,
  SYSTEM_PREPARACIO,
  comptadorsInforme,
  normalitzarInforme,
  systemPreparacio,
  systemXatPreparacio,
} from "@/lib/municipi-preparacio";
import { esComissio, nomSessio } from "@/lib/municipi-preparacio-api";
import { nomDocumentPreparacio, partsActives, teSeccio, type InformePreparacioDades } from "@/lib/informe-preparacio/dades";
import { renderInformePreparacio } from "@/lib/informe-preparacio/render";

/** Informe d'una comissió tal com el podria retornar un model (amb sinònims i camps imperfectes) */
const RAW = {
  versio: 1,
  resumExecutiu: { titular: "Reservar el vot a la modificació de crèdit fins tenir l'informe d'Intervenció", puntsClau: ["Falta l'informe d'Intervenció"] },
  comissio: {
    organ: "Comissió Informativa d'Hisenda",
    estrategia: "Obtenir l'informe que falta i anunciar esmenes per al Ple.",
    dictamens: [
      {
        puntNumero: 2,
        titol: "Modificació de crèdit 5/2026",
        posicio: "reserva de vot",
        votPrevistAlPle: "abstenció",
        informesExpedient: [
          { informe: "Informe de la Intervenció", estat: "no consta" },
          { informe: "Memòria de l'Alcaldia", estat: "CONSTA" },
        ],
        preguntesAclariment: ["Per què no hi ha informe d'Intervenció?"],
        esmenes: [{ tipus: "MODIFICACIO", text: "Destinar 20.000 € a la Policia Local" }],
      },
      { puntNumero: "3", titol: "Ordenança de civisme", posicio: "a favor", votPrevistAlPle: "A_FAVOR" },
      { titol: "Conveni amb l'entitat X", posicio: "favor" },
    ],
    seguimentGestio: [{ tema: "Neteja", pregunta: "Quan es licitarà el contracte de neteja?" }],
    peticionsPrevies: [{ peticio: "Accés a l'expedient de la modificació de crèdit", aQui: "Secretaria" }],
    passaAlPle: [{ puntNumero: "2", titol: "Modificació de crèdit", accio: "Preparar l'esmena i la intervenció" }],
    checklist: [
      { moment: "ABANS", accio: "Revisar l'expedient a Secretaria" },
      { moment: "DURANT", accio: "Demanar que consti en acta la manca d'informe" },
      { moment: "DESPRES", accio: "Registrar l'esmena per al Ple" },
    ],
  },
};

describe("informe de comissió informativa", () => {
  it("normalitza la secció comissio i els sinònims dels vots", () => {
    const { informe, errors } = normalitzarInforme(RAW);
    expect(informe, errors.join("\n")).not.toBeNull();
    const d = informe!.comissio!.dictamens;
    expect(d.map((x) => x.posicio)).toEqual(["RESERVA_VOT", "FAVORABLE", "FAVORABLE"]);
    expect(d[0].votPrevistAlPle).toBe("ABSTENCIO");
    expect(d[1].votPrevistAlPle).toBe("A_FAVOR");
    expect(d[0].puntNumero).toBe("2");
    expect(d[0].informesExpedient.map((x) => x.estat)).toEqual(["FALTA", "CONSTA"]);
    expect(d[0].preguntesAclariment[0].pregunta).toBe("Per què no hi ha informe d'Intervenció?");
    expect(informe!.comissio!.checklist.map((x) => x.moment)).toEqual(["ABANS", "DURANT", "DESPRES"]);
  });

  it("compta dictàmens, informes que falten i esmenes", () => {
    const { informe } = normalitzarInforme(RAW);
    const c = comptadorsInforme(informe!);
    expect(c.dictamens).toBe(3);
    expect(c.informesQueFalten).toBe(1);
    expect(c.esmenes).toBe(1);
  });

  it("un informe de ple sense la secció continua essent vàlid", () => {
    const { informe } = normalitzarInforme({ versio: 1, punts: [{ titol: "Pressupost", recomanacioVot: "A_FAVOR" }] });
    expect(informe!.comissio).toBeUndefined();
    expect(comptadorsInforme(informe!).dictamens).toBe(0);
  });

  it("la secció surt a l'índex de l'informe", () => {
    expect(SECCIONS_INFORME.some((s) => s.clau === "comissio")).toBe(true);
  });
});

describe("prompts i guia", () => {
  it("afegeix les instruccions de comissió només a les comissions", () => {
    expect(systemPreparacio("PLE")).toBe(SYSTEM_PREPARACIO);
    expect(systemPreparacio("COMISSIO_INFORMATIVA")).toContain(SYSTEM_COMISSIO);
    expect(SYSTEM_COMISSIO).toContain("RESERVA_VOT");
    expect(SYSTEM_COMISSIO).toContain("dictamens");
    expect(systemXatPreparacio("COMISSIO_INFORMATIVA")).toContain("COMISSIÓ INFORMATIVA");
    expect(systemXatPreparacio("PLE")).not.toContain("COMISSIÓ INFORMATIVA");
  });

  it("el marc normatiu i la guia MCP hi són", () => {
    expect(MARC_COMISSIONS_INFORMATIVES.length).toBeGreaterThanOrEqual(6);
    for (const m of MARC_COMISSIONS_INFORMATIVES) expect(SYSTEM_COMISSIO).toContain(m.text);
    expect(GUIA_PREPARACIO_MCP.comissions).toContain("comissio");
    expect(GUIA_PREPARACIO_MCP.flux.join(" ")).toContain("COMISSIÓ INFORMATIVA");
  });

  it("noms de sessió per a la UI", () => {
    expect(esComissio({ tipusSessio: "COMISSIO_INFORMATIVA" })).toBe(true);
    expect(nomSessio({ tipusSessio: "COMISSIO_INFORMATIVA" })).toBe("la comissió");
    expect(nomSessio({ tipusSessio: "PLE" })).toBe("el ple");
  });
});

describe("PDF de la comissió", () => {
  const dades = (tipusSessio: "PLE" | "COMISSIO_INFORMATIVA"): InformePreparacioDades => ({
    municipi: { nom: "Castellví" },
    preparacio: {
      id: "p1", titol: "Comissió d'Hisenda d'octubre", dataPle: "2026-10-30", estat: "ESBORRANY", ordreDia: [], notes: null,
      actualitzat: "2026-10-01T00:00:00Z", tipusSessio, organNom: "Comissió Informativa d'Hisenda",
    },
    informe: normalitzarInforme(RAW).informe!,
    versio: { id: "v1", origen: "APP", model: null, createdAt: "2026-10-01T00:00:00Z", numero: 1, total: 1, avisos: [] },
    grups: [],
    regidors: [],
    documents: [],
    decrets: [],
    acords: [],
    compromisos: [],
    enllacos: null,
    generat: { at: "2026-10-26T10:00:00Z", per: "" },
  });

  it("inclou la part de la comissió quan hi ha contingut", () => {
    const d = dades("COMISSIO_INFORMATIVA");
    expect(teSeccio(d, "comissio")).toBe(true);
    expect(partsActives(d).map((p) => p.clau)).toContain("comissio");
    expect(nomDocumentPreparacio(d).curt).toBe("Preparació de la comissió informativa");
    expect(nomDocumentPreparacio(dades("PLE")).curt).toBe("Preparació del ple");
  });

  it("es renderitza sense errors", async () => {
    const pdf = await renderInformePreparacio(dades("COMISSIO_INFORMATIVA"));
    expect(pdf.subarray(0, 5).toString("latin1")).toBe("%PDF-");
  }, 60_000);
});
