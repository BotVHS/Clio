/**
 * Motor de fórmules del full de càlcul (pur, isomòrfic).
 */
export * from "./types";
export { tokenize, type Token, type RefInfo, type TokType } from "./tokenizer";
export { parseFormula, walk, normalizeFnName } from "./parser";
export { FormulaEngine, BudgetExceeded, cellKey, unKey, cellScalar, scalarToCell, scalarOp } from "./engine";
export * from "./refs";
export { ALL_FUNCTIONS, FUNCTIONS, getFunction, CATEGORY_LABELS, fnSyntax, type FnCategory, type FnSpec } from "./functions";
