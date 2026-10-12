/**
 * Tipus del motor de fórmules: valors escalars, errors, matrius i referències.
 */

import type { ErrorCode } from "../model";

/** Error de fórmula (#DIV/0!, #N/A…). Es pot retornar o llançar (propagació). */
export class FErr {
  constructor(public readonly code: ErrorCode) {}
  toString() { return this.code; }
}

export const ERR = {
  DIV0: new FErr("#DIV/0!"),
  NA: new FErr("#N/A"),
  NAME: new FErr("#NAME?"),
  NULL: new FErr("#NULL!"),
  NUM: new FErr("#NUM!"),
  REF: new FErr("#REF!"),
  VALUE: new FErr("#VALUE!"),
  CIRC: new FErr("#CIRC!"),
  CALC: new FErr("#CALC!"),
} as const;

const BY_CODE = new Map<string, FErr>(Object.values(ERR).map((e) => [e.code, e]));
BY_CODE.set("#SPILL!", new FErr("#SPILL!"));

export function errFromCode(code: string): FErr {
  return BY_CODE.get(code.toUpperCase()) ?? ERR.VALUE;
}

export type Scalar = number | string | boolean | null | FErr;

export interface Matrix {
  kind: "matrix";
  data: Scalar[][];
}

export interface RangeRef {
  kind: "ref";
  sheet: number;
  r1: number; c1: number; r2: number; c2: number;
}

export type EvalResult = Scalar | Matrix | RangeRef;

export function isMatrix(x: unknown): x is Matrix {
  return typeof x === "object" && x !== null && (x as Matrix).kind === "matrix";
}

export function isRef(x: unknown): x is RangeRef {
  return typeof x === "object" && x !== null && (x as RangeRef).kind === "ref";
}

export function isErr(x: unknown): x is FErr {
  return x instanceof FErr;
}

export function matrix(data: Scalar[][]): Matrix {
  return { kind: "matrix", data };
}

// ─── AST ─────────────────────────────────────────────────────────────────────

export interface RefNode {
  k: "ref";
  sheet?: string;
  /** cell, range, cols (A:C), rows (1:3) */
  kind: "cell" | "range" | "cols" | "rows";
  r1: number; c1: number; r2: number; c2: number;
  ar1: boolean; ac1: boolean; ar2: boolean; ac2: boolean;
}

export type Node =
  | { k: "num"; v: number }
  | { k: "str"; v: string }
  | { k: "bool"; v: boolean }
  | { k: "err"; v: ErrorCode }
  | RefNode
  | { k: "name"; name: string; sheet?: string }
  | { k: "fn"; name: string; args: Node[] }
  | { k: "un"; op: "-" | "+"; a: Node }
  | { k: "pct"; a: Node }
  | { k: "bin"; op: string; a: Node; b: Node }
  | { k: "arr"; rows: Node[][] }
  | { k: "missing" };

/** Error de sintaxi en analitzar una fórmula */
export class FormulaSyntaxError extends Error {
  constructor(message: string, public readonly pos: number) {
    super(message);
  }
}
