import { DATE_FUNCTIONS } from "./date";
import { FINANCIAL_FUNCTIONS } from "./financial";
import { INFO_FUNCTIONS } from "./info";
import { LOGICAL_FUNCTIONS } from "./logical";
import { LOOKUP_FUNCTIONS } from "./lookup";
import { MATH_FUNCTIONS, SUBTOTAL_TARGETS } from "./math";
import { STATS_FUNCTIONS } from "./stats";
import { TEXT_FUNCTIONS } from "./text";
import type { FnSpec } from "./spec";

export const ALL_FUNCTIONS: FnSpec[] = [
  ...MATH_FUNCTIONS, ...STATS_FUNCTIONS, ...LOGICAL_FUNCTIONS, ...LOOKUP_FUNCTIONS,
  ...TEXT_FUNCTIONS, ...DATE_FUNCTIONS, ...INFO_FUNCTIONS, ...FINANCIAL_FUNCTIONS,
];

export const FUNCTIONS = new Map<string, FnSpec>(ALL_FUNCTIONS.map((f) => [f.name, f]));

for (const n of ["AVERAGE", "COUNT", "COUNTA", "MAX", "MIN", "PRODUCT", "STDEV", "STDEVP", "SUM", "VAR", "VARP"]) {
  const f = FUNCTIONS.get(n);
  if (f) SUBTOTAL_TARGETS.set(n, f);
}

export function getFunction(name: string): FnSpec | undefined {
  return FUNCTIONS.get(name.toUpperCase());
}

export { CATEGORY_LABELS, fnSyntax, type FnCategory, type FnSpec, type FnCtx } from "./spec";
