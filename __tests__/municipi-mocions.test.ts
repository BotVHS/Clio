import { describe, it, expect } from "vitest";
import { avisosMocio, calculaDataLimit, composaTextMocio, ordinal, CONFIG_MOCIONS_DEFECTE } from "@/lib/municipi-mocions-api";
import { normalitzaEtiquetes } from "@/lib/municipi-coneixement-api";
import {
  netejaAcord,
  normalitzarAnalisi,
  normalitzarArgumentari,
  normalitzarComunicacio,
  normalitzarEsmenesPrevistes,
  normalitzarRedaccio,
} from "@/lib/municipi-mocions-ia";

describe("Preparador de mocions — text de la moció", () => {
  const base = {
    titol: "per a la millora de la seguretat al barri vell",
    tipus: "ORDINARIA" as const,
    exposicioMotius: "Els veïns denuncien...",
    acords: ["Instar el govern municipal a reforçar la presència policial.", "Demanar un pla de civisme."],
    trasllats: ["el Departament d'Interior", "les entitats veïnals"],
    signants: "Joan Garcia, portaveu",
    grupsConjunts: [],
    config: { nomOficial: "Ajuntament de Ripoll", formulaPresentacio: null },
    data: new Date("2026-10-01T10:00:00Z"),
  };

  it("numera els acords en ordinals i hi afegeix el trasllat", () => {
    const t = composaTextMocio(base);
    expect(t).toContain("**Primer.–** Instar el govern municipal");
    expect(t).toContain("**Segon.–** Demanar un pla");
    expect(t).toContain("**Tercer.–** Traslladar aquests acords al Departament d'Interior i les entitats veïnals.");
    expect(t).toContain("al Ple de l'Ajuntament de Ripoll l'adopció");
    expect(t).toContain("en nom del Grup Municipal d'Aliança Catalana a l'Ajuntament de Ripoll");
    expect(t).toContain("\nRipoll, ");
  });

  it("les mocions d'urgència inclouen la justificació", () => {
    const t = composaTextMocio({ ...base, tipus: "URGENCIA", justificacioUrgencia: "El termini acaba demà." });
    expect(t).toContain("MOCIÓ D'URGÈNCIA");
    expect(t).toContain("Justificació de la urgència");
  });

  it("ordinals", () => {
    expect(ordinal(0)).toBe("Primer");
    expect(ordinal(9)).toBe("Desè");
    expect(ordinal(20)).toBe("21è");
  });
});

describe("Preparador de mocions — avisos i terminis", () => {
  it("calcula la data límit a partir del ple", () => {
    expect(calculaDataLimit("2026-10-20T00:00:00.000Z", null, 7)).toBe("2026-10-13T00:00:00.000Z");
    expect(calculaDataLimit("2026-10-20T00:00:00.000Z", "2026-10-15T00:00:00.000Z", 7)).toBe("2026-10-15T00:00:00.000Z");
    expect(calculaDataLimit(null, null, 7)).toBeNull();
  });

  it("detecta acords sense infinitiu, urgència sense justificació i termini vençut", () => {
    const av = avisosMocio(
      {
        tipus: "URGENCIA", estat: "ESBORRANY", titol: "x", exposicioMotius: "curta", acords: ["Que el govern faci una cosa", "Instar la Generalitat"],
        justificacioUrgencia: null, dataLimit: "2026-10-01T00:00:00.000Z", dataPle: "2026-10-08T00:00:00.000Z", signants: null,
      },
      new Date("2026-10-05T00:00:00Z")
    );
    expect(av.some((a) => a.includes("acord primer no comença amb un infinitiu"))).toBe(true);
    expect(av.some((a) => a.includes("acord segon"))).toBe(false);
    expect(av.some((a) => a.includes("justificació de la urgència"))).toBe(true);
    expect(av.some((a) => a.includes("termini ordinari ha passat"))).toBe(true);
  });

  it("una idea no té avisos", () => {
    expect(avisosMocio({ tipus: "ORDINARIA", estat: "IDEA", titol: "x", exposicioMotius: "", acords: [], justificacioUrgencia: null, dataLimit: null, dataPle: null, signants: null })).toEqual([]);
  });

  it("la configuració per defecte té terminis raonables", () => {
    expect(CONFIG_MOCIONS_DEFECTE.diesPresentacio).toBeGreaterThan(0);
    expect(CONFIG_MOCIONS_DEFECTE.minutsIntervencio).toBeGreaterThan(0);
  });
});

describe("Preparador de mocions — resultats de la IA", () => {
  it("normalitza la redacció i treu numeracions dels acords", () => {
    const { redaccio, errors } = normalitzarRedaccio({
      titol: "Títol",
      exposicioMotius: "Text",
      acords: ["Primer.– Instar el govern", "2. Demanar informes", "  "],
      trasllats: ["la Generalitat"],
    });
    expect(errors).toEqual([]);
    expect(redaccio?.acords).toEqual(["Instar el govern", "Demanar informes"]);
  });

  it("rebutja una redacció sense acords", () => {
    const { redaccio, errors } = normalitzarRedaccio({ titol: "T", exposicioMotius: "E", acords: [] });
    expect(redaccio).toBeNull();
    expect(errors.join(" ")).toContain("acords");
  });

  it("netejaAcord", () => {
    expect(netejaAcord("**Tercer.–** Rebutjar")).toBe("Rebutjar");
    expect(netejaAcord("a) Instar")).toBe("Instar");
    expect(netejaAcord("Instar el govern")).toBe("Instar el govern");
  });

  it("normalitza l'anàlisi amb valors per defecte i límits", () => {
    const { valor } = normalitzarAnalisi({
      resum: "Viable",
      probabilitatAprovacio: 140,
      competencia: { tipus: "INVENTAT" },
      previsioVots: [{ grup: "PSC", sentit: "FAVOR", confianca: "ALT", motiu: "x" }, { sentit: "CONTRA" }],
      checklist: [{ tasca: "Registrar" }],
    });
    expect(valor?.probabilitatAprovacio).toBe(100);
    expect(valor?.competencia.tipus).toBe("PROPIA");
    expect(valor?.previsioVots).toHaveLength(1);
    expect(valor?.checklist[0]).toEqual({ tasca: "Registrar", feta: false });
  });

  it("argumentari, comunicació i esmenes", () => {
    expect(normalitzarArgumentari({ missatgeClau: "M", intervencio: { text: "Bon dia" } }, 5).valor?.intervencio.minuts).toBe(5);
    expect(normalitzarArgumentari({ missatgeClau: "M" }, 5).valor).toBeNull();
    expect(normalitzarComunicacio({ notaPremsa: { titular: "T", cos: "C" }, xarxes: [{ canal: "TIKTOK", text: "x" }] }).valor?.xarxes[0].canal).toBe("X");
    expect(normalitzarEsmenesPrevistes({ esmenes: [{ grup: "ERC", textPrevist: "Suprimir el punt 2", resposta: "TRANSACCIONAR" }] }).valor?.esmenes[0].resposta).toBe("TRANSACCIONAR");
  });
});

describe("Base de Coneixement — etiquetes", () => {
  it("normalitza i deduplica", () => {
    expect(normalitzaEtiquetes("Seguretat, seguretat ,  Civisme,")).toEqual(["seguretat", "civisme"]);
    expect(normalitzaEtiquetes(["A", 3, "b"])).toEqual(["a", "b"]);
  });
});
