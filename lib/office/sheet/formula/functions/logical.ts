import { ERR, FErr, isMatrix, isRef, matrix, type EvalResult, type Node, type Scalar } from "../types";
import { compare, toBool } from "./helpers";
import { def, type FnCtx, type FnSpec } from "./spec";

const L = "logical" as const;

function bools(ctx: FnCtx, args: EvalResult[]): boolean[] {
  const out: boolean[] = [];
  for (const a of args) {
    if (isRef(a) || isMatrix(a)) {
      ctx.each(a, (v) => {
        if (v instanceof FErr) throw v;
        if (typeof v === "boolean") out.push(v);
        else if (typeof v === "number") out.push(v !== 0);
      });
    } else if (a !== null) out.push(toBool(a as Scalar));
  }
  if (!out.length) throw ERR.VALUE;
  return out;
}

/** Avalua un node; si el resultat és error el retorna (no llança) */
function evalSafe(ctx: FnCtx, n: Node | undefined): EvalResult {
  if (!n) return null;
  try { return ctx.evalNode(n); } catch (e) { if (e instanceof FErr) return e; throw e; }
}

function isMissing(n: Node | undefined) { return !n || n.k === "missing"; }

/** IF amb condició matricial: element a element */
function ifArray(ctx: FnCtx, cond: Scalar[][], nodes: Node[]): EvalResult {
  const t = nodes[1] && !isMissing(nodes[1]) ? ctx.evalNode(nodes[1]) : true;
  const f = nodes.length > 2 ? (isMissing(nodes[2]) ? 0 : ctx.evalNode(nodes[2])) : false;
  const tm = isRef(t) || isMatrix(t) ? ctx.matrix(t) : null;
  const fm = isRef(f) || isMatrix(f) ? ctx.matrix(f) : null;
  const pick = (m: Scalar[][] | null, s: EvalResult, r: number, c: number): Scalar => {
    if (!m) return s as Scalar;
    const row = m.length === 1 ? m[0] : m[r];
    if (!row) return ERR.NA;
    const v = row.length === 1 ? row[0] : row[c];
    return v === undefined ? ERR.NA : v;
  };
  return matrix(cond.map((row, r) => row.map((v, c) => {
    if (v instanceof FErr) return v;
    let b: boolean;
    try { b = toBool(v); } catch (e) { return e instanceof FErr ? e : ERR.VALUE; }
    return b ? pick(tm, t, r, c) : pick(fm, f, r, c);
  })));
}

export const LOGICAL_FUNCTIONS: FnSpec[] = [
  {
    name: "IF", cat: L, desc: "Retorna un valor si la condició és certa i un altre si és falsa.",
    args: ["prova_lògica", "[valor_si_cert]", "[valor_si_fals]"], min: 1, max: 3,
    lazy: (n, ctx) => {
      const condR = ctx.evalNode(n[0]);
      if (isMatrix(condR) || (isRef(condR) && (condR.r1 !== condR.r2 || condR.c1 !== condR.c2))) {
        return ifArray(ctx, ctx.matrix(condR), n);
      }
      const cond = toBool(ctx.scalar(condR));
      if (cond) return isMissing(n[1]) ? (n.length > 1 ? 0 : true) : ctx.evalNode(n[1]);
      if (n.length < 3) return false;
      return isMissing(n[2]) ? 0 : ctx.evalNode(n[2]);
    },
  },
  {
    name: "IFS", cat: L, desc: "Comprova condicions i retorna el valor de la primera que és certa.",
    args: ["prova1", "valor1", "[prova2]", "[valor2]", "…"], min: 2, max: 254,
    lazy: (n, ctx) => {
      if (n.length % 2) throw ERR.VALUE;
      for (let i = 0; i < n.length; i += 2) {
        if (toBool(ctx.scalar(ctx.evalNode(n[i])))) return ctx.evalNode(n[i + 1]);
      }
      throw ERR.NA;
    },
  },
  def("AND", L, "Retorna VERTADER si tots els arguments són certs.", ["lògic1", "[lògic2]", "…"], (a, ctx) => bools(ctx, a).every(Boolean)),
  def("OR", L, "Retorna VERTADER si algun argument és cert.", ["lògic1", "[lògic2]", "…"], (a, ctx) => bools(ctx, a).some(Boolean)),
  def("XOR", L, "O exclusiva: VERTADER si un nombre senar d'arguments són certs.", ["lògic1", "[lògic2]", "…"], (a, ctx) => bools(ctx, a).filter(Boolean).length % 2 === 1),
  def("NOT", L, "Inverteix el valor lògic.", ["lògic"], (a, ctx) => !toBool(ctx.scalar(a[0]))),
  def("TRUE", L, "El valor lògic VERTADER.", [], () => true),
  def("FALSE", L, "El valor lògic FALS.", [], () => false),
  {
    name: "IFERROR", cat: L, desc: "Retorna un valor alternatiu si l'expressió és un error.",
    args: ["valor", "valor_si_error"], min: 2, max: 2,
    lazy: (n, ctx) => {
      const r = evalSafe(ctx, n[0]);
      if (isMatrix(r) || isRef(r)) {
        const m = ctx.matrix(r);
        if (m.length === 1 && m[0].length === 1) {
          return m[0][0] instanceof FErr ? ctx.evalNode(n[1]) : r;
        }
        const alt = ctx.scalar(evalSafe(ctx, n[1]));
        return matrix(m.map((row) => row.map((v) => (v instanceof FErr ? alt : v))));
      }
      return r instanceof FErr ? (isMissing(n[1]) ? 0 : ctx.evalNode(n[1])) : r;
    },
  },
  {
    name: "IFNA", cat: L, desc: "Retorna un valor alternatiu si l'expressió és #N/A.",
    args: ["valor", "valor_si_na"], min: 2, max: 2,
    lazy: (n, ctx) => {
      const r = evalSafe(ctx, n[0]);
      const v = isRef(r) || isMatrix(r) ? ctx.scalar(r) : r;
      return v instanceof FErr && v.code === "#N/A" ? (isMissing(n[1]) ? 0 : ctx.evalNode(n[1])) : r;
    },
  },
  {
    name: "SWITCH", cat: L, desc: "Compara una expressió amb una llista de valors i retorna el resultat corresponent.",
    args: ["expressió", "valor1", "resultat1", "[valor2]", "[resultat2]", "…", "[per_defecte]"], min: 3, max: 254,
    lazy: (n, ctx) => {
      const v = ctx.scalar(ctx.evalNode(n[0]));
      if (v instanceof FErr) throw v;
      let i = 1;
      for (; i + 1 < n.length; i += 2) {
        const c = ctx.scalar(ctx.evalNode(n[i]));
        if (c instanceof FErr) throw c;
        if ((typeof c === typeof v || c === null || v === null) && compare(v, c) === 0) return ctx.evalNode(n[i + 1]);
      }
      if (i < n.length) return ctx.evalNode(n[i]);
      throw ERR.NA;
    },
  },
];
