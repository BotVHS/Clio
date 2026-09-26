import { describe, it, expect } from "vitest";
import {
  isValidDni,
  isValidNie,
  isValidCif,
  isValidIban,
  isValidSpanishPhone,
  findPii,
  detectPii,
  maskValue,
  uniquePiiItems,
  buildDadesPersonalsInfo,
  parseDadesPersonals,
} from "@/lib/pii-detector";

describe("validadors", () => {
  it("DNI amb lletra de control", () => {
    expect(isValidDni("12345678Z")).toBe(true);
    expect(isValidDni("12.345.678-Z")).toBe(true);
    expect(isValidDni("12345678z")).toBe(true);
    expect(isValidDni("00000000T")).toBe(true);
    expect(isValidDni("12345678A")).toBe(false);
    expect(isValidDni("1234567Z")).toBe(false);
    expect(isValidDni("123456789")).toBe(false);
  });

  it("NIE amb lletra de control", () => {
    expect(isValidNie("X1234567L")).toBe(true);
    expect(isValidNie("Y1234567X")).toBe(true);
    expect(isValidNie("Z1234567R")).toBe(true);
    expect(isValidNie("X1234567A")).toBe(false);
    expect(isValidNie("W1234567L")).toBe(false);
  });

  it("CIF amb dígit/lletra de control", () => {
    expect(isValidCif("B12345674")).toBe(true);
    expect(isValidCif("B12345675")).toBe(false);
    // P (organismes públics) → control amb lletra
    expect(isValidCif("P1234567D")).toBe(true);
    expect(isValidCif("P12345674")).toBe(false);
    expect(isValidCif("I12345674")).toBe(false);
  });

  it("IBAN amb mòdul 97", () => {
    expect(isValidIban("ES9121000418450200051332")).toBe(true);
    expect(isValidIban("ES91 2100 0418 4502 0005 1332")).toBe(true);
    expect(isValidIban("GB82WEST12345698765432")).toBe(true);
    expect(isValidIban("ES9121000418450200051333")).toBe(false);
    expect(isValidIban("ES912100041845020005133")).toBe(false); // longitud
    expect(isValidIban("XX00")).toBe(false);
  });

  it("telèfons espanyols", () => {
    expect(isValidSpanishPhone("612345678")).toBe(true);
    expect(isValidSpanishPhone("+34 612 34 56 78")).toBe(true);
    expect(isValidSpanishPhone("0034612345678")).toBe(true);
    expect(isValidSpanishPhone("93 123 45 67")).toBe(true);
    expect(isValidSpanishPhone("711234567")).toBe(true);
    expect(isValidSpanishPhone("872 12 34 56")).toBe(true);
    expect(isValidSpanishPhone("751234567")).toBe(false); // 75x no assignat
    expect(isValidSpanishPhone("900123456")).toBe(false); // gratuït (servei)
    expect(isValidSpanishPhone("806123456")).toBe(false); // tarificació especial
    expect(isValidSpanishPhone("512345678")).toBe(false);
    expect(isValidSpanishPhone("61234567")).toBe(false);
  });
});

describe("findPii / detectPii", () => {
  const text = [
    "Fitxa de la militant Anna Puig, afiliada des del 2019.",
    "DNI: 12345678Z. NIE del company: X1234567L.",
    "Telèfon: +34 612 34 56 78, fix 93 123 45 67.",
    "Correu: anna.puig@example.cat",
    "IBAN per a la quota: ES91 2100 0418 4502 0005 1332",
    "Domicili: Carrer de Mallorca, 123, 2n 1a, 08013 Barcelona",
    "Data de naixement: 03/04/1998",
    "Observacions: diagnòstic de diabetis, en tractament mèdic.",
    "Entitat col·laboradora: B12345674",
  ].join("\n");

  it("detecta tots els tipus amb valors exactes", () => {
    const m = findPii(text);
    const byType = (t: string) => m.filter((x) => x.tipus === t).map((x) => x.valor);
    expect(byType("DNI")).toEqual(["12345678Z"]);
    expect(byType("NIE")).toEqual(["X1234567L"]);
    expect(byType("TELEFON")).toEqual(["+34 612 34 56 78", "93 123 45 67"]);
    expect(byType("EMAIL")).toEqual(["anna.puig@example.cat"]);
    expect(byType("IBAN")).toEqual(["ES91 2100 0418 4502 0005 1332"]);
    expect(byType("ADRECA")).toHaveLength(1);
    expect(byType("ADRECA")[0]).toMatch(/^Carrer de Mallorca, 123.*08013$/);
    expect(byType("DATA_NAIXEMENT")).toEqual(["03/04/1998"]);
    expect(byType("AFILIACIO").map((v) => v.toLowerCase())).toEqual(["militant", "afiliada"]);
    expect(byType("SALUT").map((v) => v.toLowerCase())).toEqual(["diagnòstic", "tractament mèdic"]);
    expect(byType("CIF")).toEqual(["B12345674"]);
    // l'índex apunta al valor
    for (const x of m) expect(text.slice(x.index, x.index + x.valor.length)).toBe(x.valor);
  });

  it("no dona falsos positius amb identificadors invàlids", () => {
    const m = findPii(
      "Ref 12345678A, IBAN ES9121000418450200051333, tel 512345678, 900123456, any 2024, CP 08013 sol, codi X1234567A"
    );
    expect(m.filter((x) => ["DNI", "NIE", "IBAN", "TELEFON", "ADRECA"].includes(x.tipus))).toEqual([]);
  });

  it("les xifres d'un IBAN no compten com a telèfon ni DNI", () => {
    const m = findPii("IBAN ES9121000418450200051332");
    expect(m.map((x) => x.tipus)).toEqual(["IBAN"]);
  });

  it("dates de naixement només a prop de la paraula clau", () => {
    expect(findPii("Reunió el 03/04/2024").filter((x) => x.tipus === "DATA_NAIXEMENT")).toEqual([]);
    const m = findPii("Nascuda el 5 de març de 1990 a Vic");
    expect(m.filter((x) => x.tipus === "DATA_NAIXEMENT").map((x) => x.valor)).toEqual(["5 de març de 1990"]);
    expect(findPii("Data naixement: 31/02/1990").filter((x) => x.tipus === "DATA_NAIXEMENT")).toEqual([]);
  });

  it("adreces amb abreviatures (c/, avinguda)", () => {
    const m = findPii("Viu a l'Avinguda Diagonal 640, 08017 Barcelona i abans a c/ Major 5, 25001 Lleida");
    expect(m.filter((x) => x.tipus === "ADRECA")).toHaveLength(2);
  });

  it("paraules clau sense fals positiu dins altres paraules", () => {
    expect(findPii("antimilitantisme").filter((x) => x.tipus === "AFILIACIO")).toEqual([]);
  });

  it("detectPii resumeix sense valors en clar", () => {
    const r = detectPii(text);
    const json = JSON.stringify(r);
    expect(json).not.toContain("12345678Z");
    expect(json).not.toContain("anna.puig");
    expect(json).not.toContain("0418");
    expect(r.find((x) => x.tipus === "TELEFON")).toMatchObject({ count: 2 });
    expect(r.find((x) => x.tipus === "DNI")!.samples).toEqual(["1*******Z"]);
  });
});

describe("maskValue", () => {
  it("emmascara cada tipus", () => {
    expect(maskValue("IBAN", "ES91 2100 0418 4502 0005 1332")).toBe("ES91 **** **** 1332");
    expect(maskValue("TELEFON", "+34 612 34 56 78")).toBe("*********78");
    expect(maskValue("EMAIL", "anna.puig@example.cat")).toBe("a***@***.cat");
    expect(maskValue("NOM_PERSONA", "Anna Puig")).toBe("A*** P***");
    expect(maskValue("DATA_NAIXEMENT", "03/04/1998")).toBe("**/**/****");
  });
});

describe("uniquePiiItems i format desat", () => {
  it("agrupa per valor i suggereix acció", () => {
    const items = uniquePiiItems(findPii("DNI 12345678Z i de nou 12345678Z. Militant i militant."));
    expect(items.find((i) => i.tipus === "DNI")).toMatchObject({ count: 2, accioSuggerida: "ocultar" });
    expect(items.find((i) => i.tipus === "AFILIACIO")).toMatchObject({ count: 2, accioSuggerida: "mantenir" });
  });

  it("buildDadesPersonalsInfo / parseDadesPersonals", () => {
    expect(buildDadesPersonalsInfo("sense res de personal")).toBeNull();
    expect(buildDadesPersonalsInfo(null)).toBeNull();
    const info = buildDadesPersonalsInfo("militant amb DNI 12345678Z", new Date("2026-01-01T00:00:00Z"))!;
    expect(info).toMatchObject({ v: 1, total: 2, categoriaEspecial: true, detectatAt: "2026-01-01T00:00:00.000Z" });
    expect(parseDadesPersonals(JSON.parse(JSON.stringify(info)))).toEqual(info);
    expect(parseDadesPersonals(null)).toBeNull();
    expect(parseDadesPersonals({ tipus: [{ tipus: "FAKE", count: 1 }] })).toBeNull();
  });
});
