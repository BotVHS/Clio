/**
 * Analitzador sintàctic de fórmules → AST.
 *
 * Precedència (de més a menys): «:» rang, - unari, %, ^, * /, + -, &, comparacions.
 * Com a Excel, -2^2 = 4 (la negació lliga més que la potència).
 */

import type { ErrorCode } from "../model";
import { tokenize, type Token } from "./tokenizer";
import { FormulaSyntaxError, type Node } from "./types";

const COMPARE = new Set(["=", "<>", "<", ">", "<=", ">="]);

/** Treu prefixos de compatibilitat dels noms de funció (_xlfn., _xlws., _xludf.) */
export function normalizeFnName(name: string): string {
  return name.toUpperCase().replace(/^(?:_XLFN\.|_XLWS\.|_XLUDF\.)+/, "").replace(/^_XLFN\./, "");
}

export function parseFormula(src: string): Node {
  const toks = tokenize(src).filter((t) => t.type !== "ws");
  let pos = 0;
  const peek = (): Token | undefined => toks[pos];
  const next = (): Token | undefined => toks[pos++];
  const fail = (msg: string): never => {
    throw new FormulaSyntaxError(msg, toks[pos]?.start ?? src.length);
  };
  const isOp = (t: Token | undefined, ...ops: string[]) => !!t && t.type === "op" && ops.includes(t.text);

  function parseCompare(): Node {
    let a = parseConcat();
    while (peek() && peek()!.type === "op" && COMPARE.has(peek()!.text)) {
      const op = next()!.text;
      const b = parseConcat();
      a = { k: "bin", op, a, b };
    }
    return a;
  }
  function parseConcat(): Node {
    let a = parseAdd();
    while (isOp(peek(), "&")) { next(); a = { k: "bin", op: "&", a, b: parseAdd() }; }
    return a;
  }
  function parseAdd(): Node {
    let a = parseMul();
    while (isOp(peek(), "+", "-")) { const op = next()!.text; a = { k: "bin", op, a, b: parseMul() }; }
    return a;
  }
  function parseMul(): Node {
    let a = parsePow();
    while (isOp(peek(), "*", "/")) { const op = next()!.text; a = { k: "bin", op, a, b: parsePow() }; }
    return a;
  }
  function parsePow(): Node {
    let a = parsePercent();
    while (isOp(peek(), "^")) { next(); a = { k: "bin", op: "^", a, b: parsePercent() }; }
    return a;
  }
  function parsePercent(): Node {
    let a = parseUnary();
    while (isOp(peek(), "%")) { next(); a = { k: "pct", a }; }
    return a;
  }
  function parseUnary(): Node {
    if (isOp(peek(), "-", "+")) {
      const op = next()!.text as "-" | "+";
      const a = parseUnary();
      if (op === "-" && a.k === "num") return { k: "num", v: -a.v };
      return { k: "un", op, a };
    }
    return parseRangeOp();
  }
  function parseRangeOp(): Node {
    let a = parsePrimary();
    while (isOp(peek(), ":")) { next(); a = { k: "bin", op: ":", a, b: parsePrimary() }; }
    return a;
  }
  function parseArgs(): Node[] {
    const args: Node[] = [];
    if (peek()?.type === "rparen") { next(); return args; }
    for (;;) {
      const t = peek();
      if (!t) fail("Falta un parèntesi de tancament");
      if (t!.type === "sep") { next(); args.push({ k: "missing" }); continue; }
      if (t!.type === "rparen") { next(); args.push({ k: "missing" }); return args; }
      args.push(parseCompare());
      const after = next();
      if (!after) fail("Falta un parèntesi de tancament");
      if (after!.type === "rparen") return args;
      if (after!.type !== "sep") fail(`S'esperava «,» o «)» i hi ha «${after!.text}»`);
      if (peek()?.type === "rparen") { next(); args.push({ k: "missing" }); return args; }
    }
  }
  function parseArray(): Node {
    const rows: Node[][] = [[]];
    for (;;) {
      const t = peek();
      if (!t) fail("Falta «}»");
      if (t!.type === "rbrace") { next(); break; }
      if (t!.type === "sep") { next(); continue; }
      if (t!.type === "rowsep") { next(); rows.push([]); continue; }
      const v = parseUnary();
      if (v.k !== "num" && v.k !== "str" && v.k !== "bool" && v.k !== "err") fail("Les matrius només poden contenir constants");
      rows[rows.length - 1].push(v);
    }
    return { k: "arr", rows };
  }
  function parsePrimary(): Node {
    const t = next();
    if (!t) return fail("Fórmula incompleta");
    switch (t.type) {
      case "num": return { k: "num", v: parseFloat(t.text) };
      case "str": return { k: "str", v: t.text.slice(1, t.text.endsWith('"') && t.text.length > 1 ? -1 : undefined).replace(/""/g, '"') };
      case "bool": return { k: "bool", v: t.text.toUpperCase() === "TRUE" };
      case "err": return { k: "err", v: t.text.toUpperCase() as ErrorCode };
      case "ref": {
        const r = t.ref!;
        return { k: "ref", sheet: r.sheet, kind: r.kind, r1: r.r1, c1: r.c1, r2: r.r2, c2: r.c2, ar1: r.ar1, ac1: r.ac1, ar2: r.ar2, ac2: r.ac2 };
      }
      case "name": {
        const i = t.text.lastIndexOf("!");
        if (i > 0) {
          let sheet = t.text.slice(0, i);
          if (sheet.startsWith("'")) sheet = sheet.slice(1, -1).replace(/''/g, "'");
          return { k: "name", name: t.text.slice(i + 1), sheet };
        }
        return { k: "name", name: t.text };
      }
      case "func": {
        const lp = next();
        if (!lp || lp.type !== "lparen") fail("S'esperava «(»");
        return { k: "fn", name: normalizeFnName(t.text), args: parseArgs() };
      }
      case "lparen": {
        const e = parseCompare();
        if (next()?.type !== "rparen") fail("Falta un parèntesi de tancament");
        return e;
      }
      case "lbrace": return parseArray();
      default:
        return fail(`Element inesperat «${t.text}»`);
    }
  }

  if (!toks.length) return { k: "missing" };
  const node = parseCompare();
  if (pos < toks.length) fail(`Element inesperat «${toks[pos].text}»`);
  return node;
}

/** Recorre l'AST (per recollir referències, funcions…). */
export function walk(node: Node, cb: (n: Node) => void) {
  cb(node);
  switch (node.k) {
    case "fn": node.args.forEach((a) => walk(a, cb)); break;
    case "un": case "pct": walk(node.a, cb); break;
    case "bin": walk(node.a, cb); walk(node.b, cb); break;
    case "arr": node.rows.forEach((r) => r.forEach((x) => walk(x, cb))); break;
    default: break;
  }
}
