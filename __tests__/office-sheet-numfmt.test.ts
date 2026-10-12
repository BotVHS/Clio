import { describe, expect, it } from "vitest";
import { changeDecimals, editText, formatCategory, formatGeneral, formatValue, isDateFormat, parseInput, parseNumberText } from "@/lib/office/sheet/numfmt";
import { dateSerial, parseDateText, serialToParts, timeSerial } from "@/lib/office/sheet/dates";

const f = (v: number | string | boolean | null, code?: string) => formatValue(v, code).text;

describe("format General", () => {
  it("nombres en configuració catalana", () => {
    expect(f(0)).toBe("0");
    expect(f(1234.5)).toBe("1234,5");
    expect(f(0.1 + 0.2)).toBe("0,3");
    expect(f(-3)).toBe("-3");
    expect(f(1 / 3)).toBe("0,3333333333");
    expect(f(1e12)).toBe("1E+12");
    expect(f(123456789012)).toBe("1,23457E+11");
    expect(f(true)).toBe("VERTADER");
    expect(f(false)).toBe("FALS");
    expect(f("text")).toBe("text");
    expect(f("#DIV/0!")).toBe("#DIV/0!");
    expect(f(null)).toBe("");
    expect(formatGeneral(2.5)).toBe("2,5");
  });
});

describe("formats numèrics", () => {
  it("decimals, milers i percentatges", () => {
    expect(f(1234.567, "0")).toBe("1235");
    expect(f(1234.567, "0.00")).toBe("1234,57");
    expect(f(1234.567, "#,##0.00")).toBe("1.234,57");
    expect(f(1234567.891, "#,##0")).toBe("1.234.568");
    expect(f(-1234.5, "#,##0.00")).toBe("-1.234,50");
    expect(f(0.5, "#,##0.00")).toBe("0,50");
    expect(f(0.256, "0%")).toBe("26%");
    expect(f(0.256, "0.00%")).toBe("25,60%");
    expect(f(5, "000")).toBe("005");
    expect(f(1.5, "#.##")).toBe("1,5");
    expect(f(0, "#,##0")).toBe("0");
    expect(f(1234567, "#,##0,")).toBe("1.235");
    expect(f(1234567, '0.0,, "M"')).toBe("1,2 M");
  });
  it("moneda i comptabilitat", () => {
    expect(f(1234.5, "#,##0.00 €")).toBe("1.234,50 €");
    expect(f(-1234.5, "#,##0.00 €")).toBe("-1.234,50 €");
    expect(f(12, "$#,##0.00")).toBe("$12,00");
    expect(f(12, "#,##0.00 [$€-403]")).toBe("12,00 €");
    expect(f(-5, '#,##0.00;[Red]-#,##0.00')).toBe("-5,00");
    expect(formatValue(-5, '#,##0.00;[Red]-#,##0.00').color).toBe("#FF0000");
    expect(f(-5, "0.00;(0.00)")).toBe("(5,00)");
    expect(f(0, '0.00;-0.00;"zero"')).toBe("zero");
    expect(f(0, '_-* #,##0.00 €_-;-* #,##0.00 €_-;_-* "-"?? €_-;_-@_-').trim()).toBe("-   €");
    expect(f(1234.5, '_-* #,##0.00 €_-;-* #,##0.00 €_-;_-* "-"?? €_-;_-@_-').trim()).toBe("1.234,50 €");
    expect(f("hola", '0;0;0;"Text: "@')).toBe("Text: hola");
  });
  it("científic, fraccions i condicions", () => {
    expect(f(12345, "0.00E+00")).toBe("1,23E+04");
    expect(f(0.00012, "0.0E+0")).toBe("1,2E-4");
    expect(f(1.5, "# ?/?")).toBe("1 1/2");
    expect(f(0.75, "?/?")).toBe("3/4");
    expect(f(2.25, "# ?/4")).toBe("2 1/4");
    expect(f(3, "# ?/?").trim()).toBe("3");
    expect(f(150, '[>100]"gran";"petit"')).toBe("gran");
    expect(f(50, '[>100]"gran";"petit"')).toBe("petit");
  });
  it("text", () => {
    expect(f(12, "@")).toBe("12");
    expect(f("abc", "@")).toBe("abc");
  });
});

describe("dates i hores", () => {
  const d = dateSerial(2024, 3, 5) + timeSerial(14, 7, 9);
  it("formats de data", () => {
    expect(f(d, "dd/mm/yyyy")).toBe("05/03/2024");
    expect(f(d, "d/m/yy")).toBe("5/3/24");
    expect(f(d, "d-mmm")).toBe("5-març");
    expect(f(dateSerial(2024, 1, 5), "d-mmm-yy")).toBe("5-gen.-24");
    expect(f(d, "mmmm yyyy")).toBe("març 2024");
    expect(f(d, 'dddd, d" de "mmmm" de "yyyy')).toBe("dimarts, 5 de març de 2024");
    expect(f(d, "ddd")).toBe("dt.");
    expect(f(d, "yyyy-mm-dd")).toBe("2024-03-05");
    expect(f(d, "mmmmm")).toBe("m");
    expect(isDateFormat("dd/mm/yyyy")).toBe(true);
    expect(isDateFormat("#,##0.00")).toBe(false);
  });
  it("formats d'hora", () => {
    expect(f(d, "hh:mm")).toBe("14:07");
    expect(f(d, "hh:mm:ss")).toBe("14:07:09");
    expect(f(d, "h:mm AM/PM")).toBe("2:07 p. m.");
    expect(f(1.5, "[h]:mm")).toBe("36:00");
    expect(f(timeSerial(0, 1, 2.5), "mm:ss.0")).toBe("01:02,5");
    expect(f(d, "dd/mm/yyyy hh:mm")).toBe("05/03/2024 14:07");
  });
  it("sèries de dates", () => {
    expect(dateSerial(1900, 1, 1)).toBe(1);
    expect(dateSerial(1900, 2, 28)).toBe(59);
    expect(dateSerial(1900, 3, 1)).toBe(61);
    expect(serialToParts(60)).toMatchObject({ y: 1900, m: 2, d: 29 });
    expect(serialToParts(45356)).toMatchObject({ y: 2024, m: 3, d: 5 });
    expect(serialToParts(dateSerial(2024, 3, 5)).dow).toBe(2);
    expect(parseDateText("5/3/2024")?.serial).toBe(dateSerial(2024, 3, 5));
    expect(parseDateText("2024-03-05")?.serial).toBe(dateSerial(2024, 3, 5));
    expect(parseDateText("5 març 2024")?.serial).toBe(dateSerial(2024, 3, 5));
    expect(parseDateText("31/2/2024")).toBeNull();
    expect(parseDateText("10:30")?.serial).toBeCloseTo(timeSerial(10, 30, 0));
  });
});

describe("entrada de l'usuari", () => {
  it("interpreta nombres, percentatges, moneda, dates i booleans", () => {
    expect(parseNumberText("1,5")).toBe(1.5);
    expect(parseNumberText("1.5")).toBe(1.5);
    expect(parseNumberText("1.234")).toBe(1234);
    expect(parseNumberText("1.234,56")).toBe(1234.56);
    expect(parseNumberText("1,234.56")).toBe(1234.56);
    expect(parseNumberText("-3,2E+3")).toBe(-3200);
    expect(parseNumberText("(5)")).toBe(-5);
    expect(parseNumberText("12a")).toBeNull();
    expect(parseInput("42")).toEqual({ v: 42, t: "n", numFmt: undefined });
    expect(parseInput("15%")).toMatchObject({ v: 0.15, numFmt: "0%" });
    expect(parseInput("12,5 €")).toMatchObject({ v: 12.5, numFmt: "#,##0.00 €" });
    expect(parseInput("05/03/2024")).toMatchObject({ v: dateSerial(2024, 3, 5), numFmt: "dd/mm/yyyy" });
    expect(parseInput("VERTADER")).toEqual({ v: true, t: "b" });
    expect(parseInput("'0123")).toEqual({ v: "0123", t: "s" });
    expect(parseInput("hola")).toEqual({ v: "hola", t: "s" });
    expect(parseInput("0123", "@")).toEqual({ v: "0123", t: "s" });
    expect(parseInput("")).toEqual({ v: null });
  });
  it("text d'edició", () => {
    expect(editText(1234.5)).toBe("1234,5");
    expect(editText(dateSerial(2024, 3, 5), "d-mmm")).toBe("05/03/2024");
    expect(editText(0.15, "0%")).toBe("15%");
    expect(editText(true)).toBe("VERTADER");
  });
  it("decimals i categories", () => {
    expect(changeDecimals("0.00", 1)).toBe("0.000");
    expect(changeDecimals("0.00", -1)).toBe("0.0");
    expect(changeDecimals("0.0", -1)).toBe("0");
    expect(changeDecimals("#,##0", 1)).toBe("#,##0.0");
    expect(changeDecimals("#,##0.00 €", 1)).toBe("#,##0.000 €");
    expect(changeDecimals("0%", 1)).toBe("0.0%");
    expect(changeDecimals(undefined, 1, 2.5)).toBe("0.00");
    expect(changeDecimals(undefined, -1, 2)).toBe("0");
    expect(formatCategory("dd/mm/yyyy")).toBe("date");
    expect(formatCategory("hh:mm")).toBe("time");
    expect(formatCategory("0.00%")).toBe("percent");
    expect(formatCategory("#,##0.00 €")).toBe("currency");
    expect(formatCategory("0.00E+00")).toBe("scientific");
    expect(formatCategory("# ?/?")).toBe("fraction");
    expect(formatCategory("#,##0.00")).toBe("number");
    expect(formatCategory(undefined)).toBe("general");
  });
});
