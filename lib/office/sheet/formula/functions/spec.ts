/**
 * Contracte de les funcions de full de càlcul: implementació + metadades en
 * català per al selector de funcions i l'autocompletat.
 */

import type { EvalResult, Node, RangeRef, Scalar } from "../types";

export type FnCategory = "math" | "stats" | "logical" | "lookup" | "text" | "date" | "info" | "financial";

export const CATEGORY_LABELS: Record<FnCategory, string> = {
  math: "Matemàtiques i trigonometria",
  stats: "Estadístiques",
  logical: "Lògiques",
  lookup: "Cerca i referència",
  text: "Text",
  date: "Data i hora",
  info: "Informació",
  financial: "Financeres",
};

/** Context que el motor dona a cada funció */
export interface FnCtx {
  /** Full, fila i columna de la cel·la que s'avalua */
  s: number; r: number; c: number;
  /** Converteix un resultat a escalar (intersecció implícita per a rangs) */
  scalar(x: EvalResult): Scalar;
  /** Converteix a matriu 2D (rangs materialitzats, escalars → 1×1) */
  matrix(x: EvalResult): Scalar[][];
  /** Recorre tots els valors (en rangs només les cel·les amb contingut; `fromRef` indica si ve d'un rang) */
  each(x: EvalResult, cb: (v: Scalar, fromRef: boolean) => void): void;
  /** Valor calculat d'una cel·la */
  cell(s: number, r: number, c: number): Scalar;
  /** Fórmula d'una cel·la (sense "=") */
  formula(s: number, r: number, c: number): string | undefined;
  /** Avalua un node (funcions mandroses: IF, IFERROR…) */
  evalNode(n: Node): EvalResult;
  sheetIndex(name: string): number;
  sheetName(i: number): string;
  /** Converteix un text de referència ("B3", "Full2!A1:C4") en RangeRef (INDIRECT) */
  parseRef(text: string): RangeRef | null;
  /** Fila/columna utilitzades d'un full (per limitar rangs de columnes senceres) */
  usedRows(s: number): number;
  /** Fila amagada pel filtre automàtic (o manualment, si `includeManual`) — SUBTOTAL/AGGREGATE */
  rowHidden(s: number, r: number, includeManual: boolean): boolean;
  usedCols(s: number): number;
}

export interface FnSpec {
  name: string;
  cat: FnCategory;
  /** Descripció en català */
  desc: string;
  /** Noms dels arguments en català; entre [] els opcionals; «…» repetibles */
  args: string[];
  min: number;
  max: number;
  fn?: (args: EvalResult[], ctx: FnCtx) => EvalResult;
  /** Funcions que avaluen els arguments sota demanda */
  lazy?: (nodes: Node[], ctx: FnCtx) => EvalResult;
  volatile?: boolean;
}

export function def(name: string, cat: FnCategory, desc: string, args: string[], fn: FnSpec["fn"], opts: Partial<FnSpec> = {}): FnSpec {
  const required = args.filter((a) => !a.startsWith("[") && a !== "…").length;
  const variadic = args.includes("…");
  return { name, cat, desc, args, min: opts.min ?? required, max: opts.max ?? (variadic ? 255 : args.length), fn, ...opts };
}

/** Sintaxi llegible: SUM(nombre1, [nombre2], …) */
export function fnSyntax(spec: FnSpec): string {
  return `${spec.name}(${spec.args.join(", ")})`;
}
