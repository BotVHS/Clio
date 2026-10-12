import { describe, expect, it } from "vitest";
import { WorkbookData } from "@/lib/office/sheet/data";
import { FormulaEngine, FErr, parseFormula, ALL_FUNCTIONS, shiftFormula, adjustFormulaForStructure, renameSheetInFormula, toFileFormula, fromFileFormula, tokenize, relocateRefsInFormula, invalidateSheetInFormula } from "@/lib/office/sheet/formula";
import { parseAddr, type CellModel, type WorkbookModel } from "@/lib/office/sheet/model";
import { dateSerial } from "@/lib/office/sheet/dates";

type Input = Record<string, string | number | boolean | null>;

function cellOf(v: string | number | boolean | null): CellModel {
  if (typeof v === "string" && v.startsWith("=")) return { v: null, f: v.slice(1) };
  return { v };
}

function book(sheets: Record<string, Input>, names?: WorkbookModel["definedNames"]) {
  const model: WorkbookModel = {
    sheets: Object.entries(sheets).map(([name, cells]) => ({
      name, rowCount: 100, colCount: 26,
      cells: Object.fromEntries(Object.entries(cells).map(([k, v]) => [k, cellOf(v)])),
    })),
    activeSheet: 0, styles: [{}], definedNames: names,
  };
  const data = new WorkbookData(model);
  const engine = new FormulaEngine(data);
  const get = (ref: string, sheet = 0) => {
    const a = parseAddr(ref)!;
    const v = engine.getValue(sheet, a.r, a.c);
    return v instanceof FErr ? v.code : v;
  };
  const set = (ref: string, v: string | number | boolean | null, sheet = 0) => {
    const a = parseAddr(ref)!;
    data.sheets[sheet].set(a.r, a.c, cellOf(v));
    engine.invalidate([{ s: sheet, r: a.r, c: a.c }]);
  };
  const ev = (f: string) => {
    const v = engine.evaluate(f, 0, 50, 10);
    return v instanceof FErr ? v.code : v;
  };
  return { data, engine, get, set, ev };
}

describe("parser", () => {
  it("respecta la precedència", () => {
    const { ev } = book({ S: {} });
    expect(ev("1+2*3")).toBe(7);
    expect(ev("(1+2)*3")).toBe(9);
    expect(ev("2^3^2")).toBe(64); // associativitat esquerra com Excel
    expect(ev("-2^2")).toBe(4);
    expect(ev("10-2-3")).toBe(5);
    expect(ev("50%*2")).toBe(1);
    expect(ev('"a"&"b"&1')).toBe("ab1");
    expect(ev("1+2=3")).toBe(true);
    expect(ev("1<2")).toBe(true);
    expect(ev('"abc"="ABC"')).toBe(true);
    expect(ev("0.1+0.2=0.3")).toBe(true);
    expect(ev("2>=3")).toBe(false);
    expect(ev("3<>3")).toBe(false);
    expect(ev("TRUE+1")).toBe(2);
    expect(ev("#N/A")).toBe("#N/A");
  });
  it("accepta ; com a separador i arrays constants", () => {
    const { ev } = book({ S: {} });
    expect(ev("SUM(1;2;3)")).toBe(6);
    expect(ev("SUM({1,2;3,4})")).toBe(10);
    expect(ev("INDEX({1,2;3,4},2,1)")).toBe(3);
  });
  it("tokenitza referències", () => {
    const t = tokenize("SUM('Full 1'!A1:B2,$C$3,D:D,2:3,LOG10(5))").filter((x) => x.type === "ref");
    expect(t.map((x) => x.text)).toEqual(["'Full 1'!A1:B2", "$C$3", "D:D", "2:3"]);
    expect(t[0].ref!.sheet).toBe("Full 1");
    expect(() => parseFormula("SUM(1,")).toThrow();
    expect(() => parseFormula("1+")).toThrow();
  });
});

describe("referències i rangs", () => {
  it("cel·les, rangs, columnes senceres i altres fulls", () => {
    const { get } = book({
      Dades: { A1: 1, A2: 2, A3: 3, B1: "=SUM(A1:A3)", B2: "=SUM(A:A)", B3: "=A1*$A$2", D10: "=SUM(1:1)" },
      "Full 2": { A1: "=Dades!B1*2", A2: "='Full 2'!A1+1", A3: "=SUM(Dades!A1:A3)" },
    });
    expect(get("B1")).toBe(6);
    expect(get("B2")).toBe(6);
    expect(get("B3")).toBe(2);
    expect(get("D10")).toBe(7);
    expect(get("A1", 1)).toBe(12);
    expect(get("A2", 1)).toBe(13);
    expect(get("A3", 1)).toBe(6);
  });
  it("cel·la buida val 0 i noms definits", () => {
    const { get } = book({ S: { A1: "=B1", A2: 5, A3: 7, A4: "=SUM(Valors)*Taxa", A5: "=Inexistent" } }, [
      { name: "Valors", ref: "S!$A$2:$A$3" }, { name: "Taxa", ref: "2" },
    ]);
    expect(get("A1")).toBe(0);
    expect(get("A4")).toBe(24);
    expect(get("A5")).toBe("#NAME?");
  });
  it("full inexistent → #REF!", () => {
    const { get } = book({ S: { A1: "=NoExisteix!A1" } });
    expect(get("A1")).toBe("#REF!");
  });
});

describe("errors", () => {
  it("propaga i genera errors", () => {
    const { ev, get } = book({ S: { A1: "=1/0", A2: "=A1+1", A3: '="a"+1', A4: "=SQRT(-1)", A5: "=NOFUNC(1)", A6: "=VLOOKUP(9,B1:C2,2,FALSE)", A7: "=IFERROR(A1,\"x\")", A8: "=ISERROR(A1)" } });
    expect(get("A1")).toBe("#DIV/0!");
    expect(get("A2")).toBe("#DIV/0!");
    expect(get("A3")).toBe("#VALUE!");
    expect(get("A4")).toBe("#NUM!");
    expect(get("A5")).toBe("#NAME?");
    expect(get("A6")).toBe("#N/A");
    expect(get("A7")).toBe("x");
    expect(get("A8")).toBe(true);
    expect(ev("IFNA(NA(),5)")).toBe(5);
    expect(ev("ERROR.TYPE(1/0)")).toBe(2);
  });
  it("detecta referències circulars", () => {
    const { get } = book({ S: { A1: "=B1+1", B1: "=A1+1", C1: "=C1", D1: "=A1*2", E1: 5 } });
    expect(get("A1")).toBe("#CIRC!");
    expect(get("B1")).toBe("#CIRC!");
    expect(get("C1")).toBe("#CIRC!");
    expect(get("D1")).toBe("#CIRC!");
    expect(get("E1")).toBe(5);
  });
  it("cadenes molt llargues no desborden la pila", () => {
    const cells: Input = { A1: 1 };
    for (let i = 2; i <= 20000; i++) cells[`A${i}`] = `=A${i - 1}+1`;
    const fwd = book({ S: cells });
    expect(fwd.get("A20000")).toBe(20000);
    const rev: Input = { A20000: 1 };
    for (let i = 1; i < 20000; i++) rev[`A${i}`] = `=A${i + 1}+1`;
    const b = book({ S: rev });
    expect(b.get("A1")).toBe(20000);
  });
});

describe("recàlcul incremental", () => {
  it("actualitza dependents directes, per rang i transitius", () => {
    const b = book({ S: { A1: 1, A2: 2, B1: "=A1*10", C1: "=SUM(A1:A5)", D1: "=C1+B1", E1: "=SUM(A:A)" }, T: { A1: "=S!D1" } });
    expect(b.get("D1")).toBe(13);
    expect(b.get("A1", 1)).toBe(13);
    b.set("A1", 5);
    expect(b.get("B1")).toBe(50);
    expect(b.get("C1")).toBe(7);
    expect(b.get("D1")).toBe(57);
    expect(b.get("E1")).toBe(7);
    expect(b.get("A1", 1)).toBe(57);
    b.set("A4", 100);
    expect(b.get("C1")).toBe(107);
    b.set("B1", "=A1*2");
    expect(b.get("D1")).toBe(117);
    b.set("A2", null);
    expect(b.get("C1")).toBe(105);
  });
  it("trenca i recupera un cicle", () => {
    const b = book({ S: { A1: "=B1", B1: 3 } });
    expect(b.get("A1")).toBe(3);
    b.set("B1", "=A1");
    expect(b.get("A1")).toBe("#CIRC!");
    b.set("B1", 9);
    expect(b.get("A1")).toBe(9);
  });
});

describe("funcions matemàtiques", () => {
  const { ev, get } = book({ S: { A1: 1, A2: 2, A3: 3, A4: "x", A5: true, B1: 10, B2: 20, B3: 30, C1: "a", C2: "b", C3: "a" } });
  it("bàsiques", () => {
    expect(ev("SUM(A1:A5)")).toBe(6);
    expect(ev("SUM(A1:A3,10,\"5\")")).toBe(21);
    expect(ev("PRODUCT(A1:A3)")).toBe(6);
    expect(ev("ROUND(2.675,2)")).toBe(2.68);
    expect(ev("ROUND(-2.5,0)")).toBe(-3);
    expect(ev("ROUND(1234.5,-2)")).toBe(1200);
    expect(ev("ROUNDUP(3.21,1)")).toBe(3.3);
    expect(ev("ROUNDDOWN(-3.29,1)")).toBe(-3.2);
    expect(ev("INT(-3.5)")).toBe(-4);
    expect(ev("TRUNC(-3.5)")).toBe(-3);
    expect(ev("MOD(-3,2)")).toBe(1);
    expect(ev("MOD(3,-2)")).toBe(-1);
    expect(ev("ABS(-4)")).toBe(4);
    expect(ev("POWER(2,10)")).toBe(1024);
    expect(ev("SQRT(16)")).toBe(4);
    expect(ev("EXP(0)")).toBe(1);
    expect(ev("LN(EXP(2))")).toBeCloseTo(2);
    expect(ev("LOG(8,2)")).toBeCloseTo(3);
    expect(ev("LOG10(1000)")).toBeCloseTo(3);
    expect(ev("PI()")).toBeCloseTo(Math.PI);
    expect(ev("CEILING(4.3,2)")).toBe(6);
    expect(ev("FLOOR(4.3,2)")).toBe(4);
    expect(ev("SIGN(-2)")).toBe(-1);
    expect(ev("FACT(5)")).toBe(120);
    expect(ev("GCD(12,18)")).toBe(6);
    expect(ev("LCM(4,6)")).toBe(12);
    expect(ev("EVEN(3)")).toBe(4);
    expect(ev("ODD(2)")).toBe(3);
    expect(ev("COMBIN(5,2)")).toBe(10);
    expect(ev("QUOTIENT(7,2)")).toBe(3);
    expect(ev("MROUND(10,3)")).toBe(9);
    expect(ev("ROMAN(1994)")).toBe("MCMXCIV");
    const r = ev("RANDBETWEEN(1,6)") as number;
    expect(r >= 1 && r <= 6).toBe(true);
    expect(typeof ev("RAND()")).toBe("number");
  });
  it("condicionals i productes", () => {
    expect(ev("SUMIF(A1:A3,\">1\")")).toBe(5);
    expect(ev("SUMIF(C1:C3,\"a\",B1:B3)")).toBe(40);
    expect(ev("SUMIF(C1:C3,\"a\",B1)")).toBe(40);
    expect(ev("SUMIFS(B1:B3,C1:C3,\"a\",A1:A3,\">1\")")).toBe(30);
    expect(ev("SUMPRODUCT(A1:A3,B1:B3)")).toBe(140);
    expect(ev("SUMPRODUCT((A1:A3>1)*B1:B3)")).toBe(50);
    expect(ev("SUM((A1:A3>1)*1)")).toBe(2);
    expect(ev("SUMSQ(1,2,3)")).toBe(14);
    expect(ev("SUBTOTAL(9,A1:A3)")).toBe(6);
    expect(ev("SUBTOTAL(1,B1:B3)")).toBe(20);
    expect(get("A1")).toBe(1);
  });
});

describe("funcions estadístiques", () => {
  const { ev } = book({ S: { A1: 2, A2: 4, A3: 4, A4: 4, A5: 5, A6: 5, A7: 7, A8: 9, B1: "x", B2: "", B3: null, C1: "a", C2: "b", C3: "a" } });
  it("tendència central i dispersió", () => {
    expect(ev("AVERAGE(A1:A8)")).toBe(5);
    expect(ev("MEDIAN(A1:A8)")).toBe(4.5);
    expect(ev("MODE(A1:A8)")).toBe(4);
    expect(ev("STDEV.P(A1:A8)")).toBe(2);
    expect(ev("STDEV(A1:A8)")).toBeCloseTo(2.13809, 4);
    expect(ev("VAR.P(A1:A8)")).toBe(4);
    expect(ev("VAR(A1:A8)")).toBeCloseTo(4.571428, 5);
    expect(ev("MIN(A1:A8)")).toBe(2);
    expect(ev("MAX(A1:A8)")).toBe(9);
    expect(ev("LARGE(A1:A8,2)")).toBe(7);
    expect(ev("SMALL(A1:A8,3)")).toBe(4);
    expect(ev("RANK(7,A1:A8)")).toBe(2);
    expect(ev("RANK(7,A1:A8,1)")).toBe(7);
    expect(ev("PERCENTILE(A1:A8,0.5)")).toBe(4.5);
    expect(ev("QUARTILE(A1:A8,1)")).toBe(4);
    expect(ev("AVERAGE(B1:B3)")).toBe("#DIV/0!");
  });
  it("recomptes", () => {
    expect(ev("COUNT(A1:A8,B1:B3)")).toBe(8);
    expect(ev("COUNTA(A1:B3)")).toBe(5);
    expect(ev("COUNTBLANK(B1:B3)")).toBe(2);
    expect(ev("COUNTIF(A1:A8,4)")).toBe(3);
    expect(ev("COUNTIF(A1:A8,\">4\")")).toBe(4);
    expect(ev("COUNTIF(A1:A8,\"<>4\")")).toBe(5);
    expect(ev("COUNTIF(C1:C3,\"a*\")")).toBe(2);
    expect(ev("COUNTIF(C1:C3,\"?\")")).toBe(3);
    expect(ev("COUNTIFS(A1:A3,\">2\",C1:C3,\"a\")")).toBe(1);
    expect(ev("AVERAGEIF(A1:A8,\">4\")")).toBe(6.5);
    expect(ev("AVERAGEIFS(A1:A3,C1:C3,\"a\")")).toBe(3);
    expect(ev("MINIFS(A1:A3,C1:C3,\"a\")")).toBe(2);
    expect(ev("MAXIFS(A1:A3,C1:C3,\"a\")")).toBe(4);
  });
});

describe("funcions lògiques", () => {
  const { ev } = book({ S: { A1: 5 } });
  it("IF, IFS, AND, OR…", () => {
    expect(ev("IF(A1>3,\"gran\",\"petit\")")).toBe("gran");
    expect(ev("IF(A1>10,\"gran\")")).toBe(false);
    expect(ev("IF(FALSE,1/0,2)")).toBe(2);
    expect(ev("IFS(A1<3,\"a\",A1<6,\"b\",TRUE,\"c\")")).toBe("b");
    expect(ev("IFS(A1>100,1)")).toBe("#N/A");
    expect(ev("AND(TRUE,A1>1)")).toBe(true);
    expect(ev("OR(FALSE,A1>10)")).toBe(false);
    expect(ev("XOR(TRUE,TRUE)")).toBe(false);
    expect(ev("NOT(FALSE)")).toBe(true);
    expect(ev("SWITCH(A1,1,\"u\",5,\"cinc\",\"altre\")")).toBe("cinc");
    expect(ev("SWITCH(A1,1,\"u\",\"altre\")")).toBe("altre");
    expect(ev("TRUE()")).toBe(true);
  });
});

describe("funcions de cerca", () => {
  const { ev } = book({
    S: {
      A1: "Codi", B1: "Nom", C1: "Preu",
      A2: 1, B2: "Poma", C2: 0.5,
      A3: 2, B3: "Pera", C3: 0.75,
      A4: 3, B4: "Kiwi", C4: 1.2,
      E1: 10, F1: 20, G1: 30,
    },
  });
  it("VLOOKUP / HLOOKUP / XLOOKUP / LOOKUP", () => {
    expect(ev("VLOOKUP(2,A2:C4,2,FALSE)")).toBe("Pera");
    expect(ev("VLOOKUP(2.5,A2:C4,3)")).toBe(0.75);
    expect(ev("VLOOKUP(\"kiwi\",B2:C4,2,FALSE)")).toBe(1.2);
    expect(ev("VLOOKUP(\"P*\",B2:C4,2,FALSE)")).toBe(0.5);
    expect(ev("VLOOKUP(9,A2:C4,2,FALSE)")).toBe("#N/A");
    expect(ev("VLOOKUP(1,A2:C4,5,FALSE)")).toBe("#REF!");
    expect(ev("HLOOKUP(\"Nom\",A1:C4,3,FALSE)")).toBe("Pera");
    expect(ev("XLOOKUP(\"Kiwi\",B2:B4,C2:C4)")).toBe(1.2);
    expect(ev("XLOOKUP(\"Res\",B2:B4,C2:C4,\"cap\")")).toBe("cap");
    expect(ev("XLOOKUP(2.5,A2:A4,B2:B4,,-1)")).toBe("Pera");
    expect(ev("XLOOKUP(2.5,A2:A4,B2:B4,,1)")).toBe("Kiwi");
    expect(ev("LOOKUP(2,A2:A4,B2:B4)")).toBe("Pera");
  });
  it("INDEX / MATCH / CHOOSE / OFFSET / INDIRECT", () => {
    expect(ev("INDEX(A1:C4,3,2)")).toBe("Pera");
    expect(ev("INDEX(A1:C4,MATCH(\"Kiwi\",B1:B4,0),3)")).toBe(1.2);
    expect(ev("MATCH(2.5,A2:A4)")).toBe(2);
    expect(ev("MATCH(\"Pera\",B1:B4,0)")).toBe(3);
    expect(ev("XMATCH(\"Kiwi\",B1:B4)")).toBe(4);
    expect(ev("SUM(INDEX(C2:C4,0,1))")).toBeCloseTo(2.45);
    expect(ev("SUM(A2:INDEX(A2:A4,2))")).toBe(3);
    expect(ev("CHOOSE(2,\"a\",\"b\",\"c\")")).toBe("b");
    expect(ev("SUM(OFFSET(A1,1,0,3,1))")).toBe(6);
    expect(ev("INDIRECT(\"B\"&3)")).toBe("Pera");
    expect(ev("SUM(INDIRECT(\"S!A2:A4\"))")).toBe(6);
    expect(ev("ROW(B7)")).toBe(7);
    expect(ev("ROWS(A1:C4)")).toBe(4);
    expect(ev("COLUMN(C1)")).toBe(3);
    expect(ev("COLUMNS(A1:C4)")).toBe(3);
    expect(ev("ADDRESS(2,3)")).toBe("$C$2");
    expect(ev("ADDRESS(2,3,4)")).toBe("C2");
    expect(ev("INDEX(TRANSPOSE(E1:G1),2,1)")).toBe(20);
  });
});

describe("funcions de text", () => {
  const { ev } = book({ S: { A1: "Hola", A2: "Món", A3: null, A4: 1.5 } });
  it("concatenació i extracció", () => {
    expect(ev("CONCAT(A1:A2)")).toBe("HolaMón");
    expect(ev("CONCATENATE(A1,\" \",A2)")).toBe("Hola Món");
    expect(ev("TEXTJOIN(\", \",TRUE,A1:A3)")).toBe("Hola, Món");
    expect(ev("TEXTJOIN(\"-\",FALSE,A1:A3)")).toBe("Hola-Món-");
    expect(ev("LEFT(A1,2)")).toBe("Ho");
    expect(ev("LEFT(A1)")).toBe("H");
    expect(ev("RIGHT(A1,3)")).toBe("ola");
    expect(ev("MID(\"abcdef\",2,3)")).toBe("bcd");
    expect(ev("LEN(A2)")).toBe(3);
    expect(ev("UPPER(A2)")).toBe("MÓN");
    expect(ev("LOWER(A1)")).toBe("hola");
    expect(ev("PROPER(\"l'hospitalet de llobregat\")")).toBe("L'hospitalet De Llobregat");
    expect(ev("TRIM(\"  a   b  \")")).toBe("a b");
    expect(ev("SUBSTITUTE(\"a-b-c\",\"-\",\"+\")")).toBe("a+b+c");
    expect(ev("SUBSTITUTE(\"a-b-c\",\"-\",\"+\",2)")).toBe("a-b+c");
    expect(ev("REPLACE(\"abcdef\",2,3,\"X\")")).toBe("aXef");
    expect(ev("FIND(\"b\",\"abcb\",3)")).toBe(4);
    expect(ev("FIND(\"B\",\"abc\")")).toBe("#VALUE!");
    expect(ev("SEARCH(\"B\",\"abc\")")).toBe(2);
    expect(ev("SEARCH(\"b?d\",\"abcd\")")).toBe(2);
    expect(ev("REPT(\"ab\",3)")).toBe("ababab");
    expect(ev("EXACT(\"a\",\"A\")")).toBe(false);
    expect(ev("CHAR(65)")).toBe("A");
    expect(ev("CODE(\"A\")")).toBe(65);
    expect(ev("T(A1)")).toBe("Hola");
    expect(ev("T(A4)")).toBe("");
    expect(ev("N(A4)")).toBe(1.5);
    expect(ev("CLEAN(\"a\"&CHAR(10)&\"b\")")).toBe("ab");
    expect(ev("A1&A4")).toBe("Hola1,5");
    expect(ev("TEXTBEFORE(\"a@b.c\",\"@\")")).toBe("a");
    expect(ev("TEXTAFTER(\"a@b.c\",\"@\")")).toBe("b.c");
  });
  it("TEXT i VALUE", () => {
    expect(ev("TEXT(1234.567,\"#,##0.00\")")).toBe("1.234,57");
    expect(ev("TEXT(0.256,\"0.0%\")")).toBe("25,6%");
    expect(ev("TEXT(DATE(2024,3,5),\"dd/mm/yyyy\")")).toBe("05/03/2024");
    expect(ev("TEXT(DATE(2024,3,5),\"dddd d mmmm\")")).toBe("dimarts 5 març");
    expect(ev("VALUE(\"1,5\")")).toBe(1.5);
    expect(ev("VALUE(\"12%\")")).toBe(0.12);
    expect(ev("VALUE(\"abc\")")).toBe("#VALUE!");
    expect(ev("FIXED(1234.5,1)")).toBe("1.234,5");
    expect(ev("TEXT(1234.5,\"#.##0,00\")")).toBe("1.234,50");
    expect(ev("TEXT(3.14159,\"0,00\")")).toBe("3,14");
    expect(ev("NUMBERVALUE(\"1.234,5\")")).toBe(1234.5);
  });
});

describe("funcions de data", () => {
  const { ev } = book({ S: { A1: dateSerial(2024, 1, 31), A2: dateSerial(2024, 3, 15) } });
  it("components i aritmètica de dates", () => {
    expect(ev("DATE(2024,1,1)")).toBe(45292);
    expect(ev("DATE(1900,1,1)")).toBe(1);
    expect(ev("DATE(1900,3,1)")).toBe(61);
    expect(ev("DATE(2024,14,1)")).toBe(ev("DATE(2025,2,1)"));
    expect(ev("YEAR(A1)")).toBe(2024);
    expect(ev("MONTH(A1)")).toBe(1);
    expect(ev("DAY(A1)")).toBe(31);
    expect(ev("TIME(12,30,0)")).toBeCloseTo(0.520833, 5);
    expect(ev("HOUR(0.75)")).toBe(18);
    expect(ev("MINUTE(TIME(1,45,0))")).toBe(45);
    expect(ev("SECOND(TIME(1,45,30))")).toBe(30);
    expect(ev("WEEKDAY(DATE(2024,3,5))")).toBe(3);
    expect(ev("WEEKDAY(DATE(2024,3,5),2)")).toBe(2);
    expect(ev("WEEKNUM(DATE(2024,1,7))")).toBe(2);
    expect(ev("ISOWEEKNUM(DATE(2024,12,30))")).toBe(1);
    expect(ev("EDATE(A1,1)")).toBe(dateSerial(2024, 2, 29));
    expect(ev("EOMONTH(A1,1)")).toBe(dateSerial(2024, 2, 29));
    expect(ev("EOMONTH(A2,-1)")).toBe(dateSerial(2024, 2, 29));
    expect(ev("DATEDIF(DATE(2020,5,10),DATE(2024,3,5),\"Y\")")).toBe(3);
    expect(ev("DATEDIF(DATE(2020,5,10),DATE(2024,3,5),\"M\")")).toBe(45);
    expect(ev("DATEDIF(DATE(2020,5,10),DATE(2024,3,5),\"YM\")")).toBe(9);
    expect(ev("DAYS(A2,A1)")).toBe(44);
    expect(ev("NETWORKDAYS(DATE(2024,3,1),DATE(2024,3,31))")).toBe(21);
    expect(ev("NETWORKDAYS(DATE(2024,3,1),DATE(2024,3,31),DATE(2024,3,29))")).toBe(20);
    expect(ev("WORKDAY(DATE(2024,3,1),5)")).toBe(dateSerial(2024, 3, 8));
    expect(ev("DATEVALUE(\"05/03/2024\")")).toBe(dateSerial(2024, 3, 5));
    expect(ev("A1+1")).toBe(dateSerial(2024, 2, 1));
    expect(typeof ev("TODAY()")).toBe("number");
    expect((ev("NOW()") as number) >= (ev("TODAY()") as number)).toBe(true);
  });
});

describe("funcions d'informació i financeres", () => {
  const { ev } = book({ S: { A1: 1, A2: "x", A3: null, A4: true, A5: "=1/0", A6: "=A1" } });
  it("informació", () => {
    expect(ev("ISBLANK(A3)")).toBe(true);
    expect(ev("ISBLANK(A1)")).toBe(false);
    expect(ev("ISNUMBER(A1)")).toBe(true);
    expect(ev("ISTEXT(A2)")).toBe(true);
    expect(ev("ISLOGICAL(A4)")).toBe(true);
    expect(ev("ISERROR(A5)")).toBe(true);
    expect(ev("ISNA(A5)")).toBe(false);
    expect(ev("ISEVEN(4)")).toBe(true);
    expect(ev("ISODD(3)")).toBe(true);
    expect(ev("ISFORMULA(A6)")).toBe(true);
    expect(ev("TYPE(A2)")).toBe(2);
  });
  it("financeres", () => {
    expect(ev("PMT(0.05/12,360,200000)")).toBeCloseTo(-1073.64, 2);
    expect(ev("FV(0.06/12,10,-200,-500,1)")).toBeCloseTo(2581.40, 2);
    expect(ev("PV(0.08/12,240,500)")).toBeCloseTo(-59777.15, 2);
    expect(ev("NPV(0.1,-10000,3000,4200,6800)")).toBeCloseTo(1188.44, 2);
    expect(ev("IRR({-70000,12000,15000,18000,21000,26000})")).toBeCloseTo(0.0866, 4);
    expect(ev("RATE(48,-200,8000)")).toBeCloseTo(0.007701, 5);
    expect(ev("NPER(0.01,-100,1000)")).toBeCloseTo(10.5886, 3);
    expect(ev("SLN(30000,7500,10)")).toBe(2250);
  });
  it("té més de 120 funcions amb descripció en català", () => {
    expect(ALL_FUNCTIONS.length).toBeGreaterThanOrEqual(120);
    for (const f of ALL_FUNCTIONS) {
      expect(f.desc.length).toBeGreaterThan(5);
      expect(f.name).toBe(f.name.toUpperCase());
    }
    expect(new Set(ALL_FUNCTIONS.map((f) => f.name)).size).toBe(ALL_FUNCTIONS.length);
  });
});

describe("reescriptura de referències", () => {
  it("desplaça referències relatives en copiar", () => {
    expect(shiftFormula("A1+$B$1+C$1+$D1", 2, 1)).toBe("B3+$B$1+D$1+$D3");
    expect(shiftFormula("SUM(A1:B2)", 1, 0)).toBe("SUM(A2:B3)");
    expect(shiftFormula("SUM(A:A)", 5, 1)).toBe("SUM(B:B)");
    expect(shiftFormula("A1", -1, 0)).toBe("#REF!");
    expect(shiftFormula("Full2!A1*2", 1, 1)).toBe("Full2!B2*2");
    expect(shiftFormula("\"A1\"&A1", 1, 0)).toBe("\"A1\"&A2");
  });
  it("ajusta per inserir i eliminar files/columnes", () => {
    const ins = { sheet: "S", axis: "row" as const, index: 2, count: 2 };
    expect(adjustFormulaForStructure("A1+A3+SUM(A1:A5)", "S", ins)).toBe("A1+A5+SUM(A1:A7)");
    expect(adjustFormulaForStructure("T!A3+A3", "T", ins)).toBe("T!A3+A3");
    expect(adjustFormulaForStructure("S!A3", "T", ins)).toBe("S!A5");
    const del = { sheet: "S", axis: "row" as const, index: 2, count: -2 };
    expect(adjustFormulaForStructure("A3", "S", del)).toBe("#REF!");
    expect(adjustFormulaForStructure("A5+SUM(A1:A5)", "S", del)).toBe("A3+SUM(A1:A3)");
    expect(adjustFormulaForStructure("SUM(A3:A4)", "S", del)).toBe("SUM(#REF!)");
    const insCol = { sheet: "S", axis: "col" as const, index: 1, count: 1 };
    expect(adjustFormulaForStructure("A1+B1+SUM(B:C)", "S", insCol)).toBe("A1+C1+SUM(C:D)");
  });
  it("canvia el nom dels fulls i prefixos _xlfn", () => {
    expect(renameSheetInFormula("Vell!A1+'Vell'!B2+A1", "Vell", "Full nou")).toBe("'Full nou'!A1+'Full nou'!B2+A1");
    expect(invalidateSheetInFormula("Vell!A1+A1", "Vell")).toBe("#REF!+A1");
    expect(toFileFormula("XLOOKUP(A1,B:B,C:C)+SUM(1)")).toBe("_xlfn.XLOOKUP(A1,B:B,C:C)+SUM(1)");
    expect(fromFileFormula("_xlfn.XLOOKUP(A1,B:B,C:C)")).toBe("XLOOKUP(A1,B:B,C:C)");
    expect(relocateRefsInFormula("A1+B5", "S", "S", { r1: 0, c1: 0, r2: 1, c2: 1 }, 3, 0)).toBe("A4+B5");
  });
});
