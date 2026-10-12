import { ERR, FErr, isMatrix, isRef, type EvalResult, type Node, type Scalar } from "../types";
import { num } from "./helpers";
import { def, type FnCtx, type FnSpec } from "./spec";

const I = "info" as const;

/** Valor d'un argument sense propagar errors (ISERROR, ISNA…) */
function raw(ctx: FnCtx, x: EvalResult | undefined): Scalar {
  if (x === undefined) return null;
  if (isRef(x)) return ctx.cell(x.sheet, x.r1, x.c1);
  if (isMatrix(x)) return x.data[0]?.[0] ?? null;
  return x;
}

const ERROR_TYPE: Record<string, number> = { "#NULL!": 1, "#DIV/0!": 2, "#VALUE!": 3, "#REF!": 4, "#NAME?": 5, "#NUM!": 6, "#N/A": 7, "#GETTING_DATA": 8, "#SPILL!": 9, "#CALC!": 14, "#CIRC!": 4 };

/** Funcions d'informació que reben l'argument sense propagar errors */
function infoFn(name: string, desc: string, test: (v: Scalar, x: EvalResult | undefined, ctx: FnCtx) => boolean): FnSpec {
  return {
    name, cat: I, desc, args: ["valor"], min: 1, max: 1,
    lazy: (n: Node[], ctx: FnCtx) => {
      const x = ctx.evalNode(n[0]);
      return test(raw(ctx, x), x, ctx);
    },
  };
}

export const INFO_FUNCTIONS: FnSpec[] = [
  infoFn("ISBLANK", "VERTADER si la cel·la és buida.", (v, x) => v === null && (x === null || isRef(x))),
  infoFn("ISNUMBER", "VERTADER si el valor és un nombre.", (v) => typeof v === "number"),
  infoFn("ISTEXT", "VERTADER si el valor és text.", (v) => typeof v === "string"),
  infoFn("ISNONTEXT", "VERTADER si el valor no és text.", (v) => typeof v !== "string"),
  infoFn("ISLOGICAL", "VERTADER si el valor és lògic.", (v) => typeof v === "boolean"),
  infoFn("ISERROR", "VERTADER si el valor és qualsevol error.", (v) => v instanceof FErr),
  infoFn("ISERR", "VERTADER si el valor és un error diferent de #N/A.", (v) => v instanceof FErr && v.code !== "#N/A"),
  infoFn("ISNA", "VERTADER si el valor és l'error #N/A.", (v) => v instanceof FErr && v.code === "#N/A"),
  infoFn("ISREF", "VERTADER si el valor és una referència.", (_v, x) => isRef(x)),
  infoFn("ISFORMULA", "VERTADER si la cel·la conté una fórmula.", (_v, x, ctx) => isRef(x) && ctx.formula(x.sheet, x.r1, x.c1) !== undefined),
  def("ISEVEN", I, "VERTADER si el nombre és parell.", ["nombre"], (a, ctx) => Math.trunc(num(ctx, a[0])) % 2 === 0),
  def("ISODD", I, "VERTADER si el nombre és senar.", ["nombre"], (a, ctx) => Math.abs(Math.trunc(num(ctx, a[0]))) % 2 === 1),
  def("NA", I, "Retorna l'error #N/A.", [], () => ERR.NA),
  {
    name: "ERROR.TYPE", cat: I, desc: "Número corresponent a un tipus d'error.", args: ["valor_error"], min: 1, max: 1,
    lazy: (n, ctx) => {
      const v = raw(ctx, ctx.evalNode(n[0]));
      if (!(v instanceof FErr)) return ERR.NA;
      return ERROR_TYPE[v.code] ?? ERR.NA;
    },
  },
  {
    name: "TYPE", cat: I, desc: "Tipus de valor: 1 nombre, 2 text, 4 lògic, 16 error, 64 matriu.", args: ["valor"], min: 1, max: 1,
    lazy: (n, ctx) => {
      const x = ctx.evalNode(n[0]);
      if (isMatrix(x) || (isRef(x) && (x.r1 !== x.r2 || x.c1 !== x.c2))) return 64;
      const v = raw(ctx, x);
      if (v instanceof FErr) return 16;
      if (typeof v === "string") return 2;
      if (typeof v === "boolean") return 4;
      return 1;
    },
  },
  def("N", I, "Converteix un valor en nombre (text → 0).", ["valor"], (a, ctx) => {
    const v = ctx.scalar(a[0]);
    if (v instanceof FErr) throw v;
    if (typeof v === "number") return v;
    if (typeof v === "boolean") return v ? 1 : 0;
    return 0;
  }),
  def("SHEET", I, "Número de full de la referència (o del full actual).", ["[valor]"], (a, ctx) => (a[0] !== undefined && isRef(a[0]) ? a[0].sheet + 1 : ctx.s + 1)),
  def("SHEETS", I, "Nombre de fulls del llibre.", ["[referència]"], (a, ctx) => {
    if (a[0] !== undefined) return 1;
    let n = 0;
    while (ctx.sheetName(n)) n++;
    return n;
  }),
  def("CELL", I, "Informació sobre una cel·la (\"address\", \"row\", \"col\", \"contents\", \"type\").", ["tipus_info", "[referència]"], (a, ctx) => {
    const t = String(ctx.scalar(a[0]) ?? "").toLowerCase();
    const ref = a[1] !== undefined && isRef(a[1]) ? a[1] : { kind: "ref" as const, sheet: ctx.s, r1: ctx.r, c1: ctx.c, r2: ctx.r, c2: ctx.c };
    const v = ctx.cell(ref.sheet, ref.r1, ref.c1);
    switch (t) {
      case "row": return ref.r1 + 1;
      case "col": return ref.c1 + 1;
      case "address": {
        let s = "";
        let c = ref.c1 + 1;
        while (c > 0) { const m = (c - 1) % 26; s = String.fromCharCode(65 + m) + s; c = Math.floor((c - 1) / 26); }
        return `$${s}$${ref.r1 + 1}`;
      }
      case "contents": return v;
      case "type": return v === null ? "b" : typeof v === "string" ? "l" : "v";
      case "sheet": return ctx.sheetName(ref.sheet);
      default: throw ERR.VALUE;
    }
  }, { volatile: true }),
];

