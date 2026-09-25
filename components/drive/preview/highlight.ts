/**
 * Ressaltat de sintaxi lleuger (sense dependències) basat en un tokenitzador d'una
 * sola passada. Substitueix l'antic enfocament de "regex.replace encadenats sobre
 * HTML", que corrompia la sortida (els `style="color:…"` inserits es tornaven a
 * ressaltar com a strings) i requeria dangerouslySetInnerHTML.
 *
 * Retorna tokens; el component els pinta com a <span> de React (sense HTML cru).
 */

export type TokenType = "plain" | "comment" | "string" | "number" | "keyword" | "literal" | "tag" | "attr" | "key" | "variable";

export interface Token {
  t: TokenType;
  v: string;
}

type Rule = [TokenType, string]; // [tipus, font de la regex]

const STR_DQ = String.raw`"(?:[^"\\\n]|\\.)*"?`;
const STR_SQ = String.raw`'(?:[^'\\\n]|\\.)*'?`;
const STR_BT = String.raw`\x60(?:[^\x60\\]|\\[\s\S])*\x60?`;
const NUM = String.raw`\b(?:0x[0-9a-fA-F]+|\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)\b`;
const C_LINE = String.raw`\/\/[^\n]*`;
const C_BLOCK = String.raw`\/\*[\s\S]*?(?:\*\/|$)`;
const HASH_LINE = String.raw`#[^\n]*`;

function kw(words: string, flags = ""): string {
  return `\\b(?:${words.trim().split(/\s+/).join("|")})\\b${flags}`;
}

const JS_KW = kw(`const let var function return if else for while do switch case break continue class extends
  import export default from as async await try catch finally throw new this super typeof instanceof in of
  void delete yield type interface enum implements declare readonly static private public protected abstract
  namespace keyof satisfies`);
const JS_LIT = kw("true false null undefined NaN Infinity");

const PY_KW = kw(`def class import from return if elif else for while in not and or try except finally raise with
  as lambda pass break continue yield async await global nonlocal is del assert match case`);
const PY_LIT = kw("True False None self");

const SQL_KW = String.raw`\b(?:SELECT|FROM|WHERE|JOIN|LEFT|RIGHT|INNER|OUTER|FULL|CROSS|ON|AND|OR|NOT|IN|IS|NULL|CREATE|TABLE|INSERT|INTO|VALUES|UPDATE|SET|DELETE|DROP|ALTER|ADD|INDEX|UNIQUE|PRIMARY|KEY|FOREIGN|REFERENCES|ORDER|BY|GROUP|HAVING|LIMIT|OFFSET|AS|DISTINCT|COUNT|SUM|AVG|MIN|MAX|CASE|WHEN|THEN|ELSE|END|WITH|RETURNING|IF|EXISTS|DEFAULT|CONSTRAINT|UNION|ALL|LIKE|ILIKE|BETWEEN|ASC|DESC|VIEW|TRIGGER|FUNCTION|BEGIN|COMMIT|ROLLBACK|GRANT|REVOKE)\b`;

const SH_KW = kw("if then else elif fi for while until do done case esac function return in export local readonly source echo exit");

const C_KW = kw(`if else for while do switch case break continue return class struct enum union public private protected
  static final const void int long short float double char bool boolean byte string var let fn func fun def package
  import use using namespace new delete this self super try catch finally throw throws extends implements interface
  trait impl pub mut match where go defer chan select map type typedef sizeof goto async await yield val object
  override virtual abstract sealed data when is as in out ref`);
const C_LIT = kw("true false null nil None undefined");

const LANG_RULES: Record<string, Rule[]> = {
  javascript: [["comment", C_LINE], ["comment", C_BLOCK], ["string", STR_BT], ["string", STR_DQ], ["string", STR_SQ], ["keyword", JS_KW], ["literal", JS_LIT], ["number", NUM]],
  python: [["comment", HASH_LINE], ["string", String.raw`"""[\s\S]*?(?:"""|$)|'''[\s\S]*?(?:'''|$)`], ["string", STR_DQ], ["string", STR_SQ], ["keyword", PY_KW], ["literal", PY_LIT], ["number", NUM]],
  sql: [["comment", String.raw`--[^\n]*`], ["comment", C_BLOCK], ["string", STR_SQ], ["string", STR_DQ], ["keyword", SQL_KW], ["literal", String.raw`\b(?:TRUE|FALSE)\b`], ["number", NUM]],
  json: [["key", String.raw`"(?:[^"\\\n]|\\.)*"(?=\s*:)`], ["string", STR_DQ], ["literal", String.raw`\b(?:true|false|null)\b`], ["number", String.raw`-?\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b`]],
  yaml: [["comment", HASH_LINE], ["key", String.raw`(?:^|(?<=\n))[ \t-]*[\w.\-"' ]+?(?=:(?:\s|$))`], ["string", STR_DQ], ["string", STR_SQ], ["literal", String.raw`\b(?:true|false|null|yes|no|on|off)\b`], ["number", NUM]],
  markup: [["comment", String.raw`<!--[\s\S]*?(?:-->|$)`], ["tag", String.raw`<\/?[A-Za-z][\w:.-]*|\/?>`], ["attr", String.raw`\b[\w:-]+(?==)`], ["string", STR_DQ], ["string", STR_SQ]],
  css: [["comment", C_BLOCK], ["string", STR_DQ], ["string", STR_SQ], ["key", String.raw`[\w-]+(?=\s*:[^{;]*;)`], ["keyword", String.raw`@[\w-]+`], ["number", String.raw`-?\b\d+(?:\.\d+)?(?:px|em|rem|%|vh|vw|s|ms|deg)?\b`], ["literal", String.raw`#[0-9a-fA-F]{3,8}\b`]],
  bash: [["comment", HASH_LINE], ["string", STR_DQ], ["string", STR_SQ], ["variable", String.raw`\$\{[^}]*\}|\$\w+`], ["keyword", SH_KW], ["number", NUM]],
  clike: [["comment", C_LINE], ["comment", C_BLOCK], ["string", STR_DQ], ["string", STR_SQ], ["keyword", C_KW], ["literal", C_LIT], ["number", NUM]],
};

const EXT_LANG: Record<string, string> = {
  js: "javascript", mjs: "javascript", cjs: "javascript", jsx: "javascript", ts: "javascript", tsx: "javascript",
  vue: "markup", svelte: "markup",
  py: "python", sql: "sql", json: "json", jsonc: "javascript",
  yml: "yaml", yaml: "yaml", toml: "yaml", ini: "yaml", conf: "yaml", cfg: "yaml", env: "bash", properties: "yaml",
  xml: "markup", html: "markup", htm: "markup", svg: "markup",
  css: "css", scss: "css", sass: "css", less: "css",
  sh: "bash", bash: "bash", zsh: "bash", ps1: "bash", bat: "bash", dockerfile: "bash", makefile: "bash",
  java: "clike", kt: "clike", kts: "clike", c: "clike", h: "clike", cpp: "clike", hpp: "clike", cc: "clike",
  cs: "clike", go: "clike", rs: "clike", php: "clike", swift: "clike", scala: "clike", dart: "clike",
  gradle: "clike", graphql: "clike", gql: "clike", prisma: "clike", tf: "clike", rb: "python", r: "python", pl: "bash", lua: "clike",
};

/** Etiqueta curta de llenguatge per a la capçalera del visor */
export function languageFor(filename: string): string | null {
  const base = filename.toLowerCase().split("/").pop() ?? "";
  const ext = base.includes(".") ? base.slice(base.lastIndexOf(".") + 1) : base;
  return EXT_LANG[ext] ?? null;
}

const compiled: Record<string, { re: RegExp; types: TokenType[] }> = {};

function compile(lang: string) {
  if (compiled[lang]) return compiled[lang];
  const rules = LANG_RULES[lang];
  // Una sola regex amb grups alternatius: el primer grup que casa decideix el tipus
  const src = rules.map(([, r]) => `(${r})`).join("|");
  const flags = lang === "sql" ? "gi" : "g";
  let re: RegExp;
  try {
    re = new RegExp(src, flags);
  } catch {
    // Motors sense lookbehind (Safari antic): treure'l
    re = new RegExp(src.replace(/\(\?<=[^)]*\)/g, ""), flags);
  }
  compiled[lang] = { re, types: rules.map(([t]) => t) };
  return compiled[lang];
}

/** Mida màxima que es ressalta (la resta es mostra com a text pla) */
export const HIGHLIGHT_LIMIT = 300 * 1024;

export function tokenize(code: string, lang: string | null): Token[] {
  if (!lang || !LANG_RULES[lang] || code.length > HIGHLIGHT_LIMIT) return [{ t: "plain", v: code }];
  const { re, types } = compile(lang);
  re.lastIndex = 0;
  const out: Token[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(code)) !== null) {
    if (m[0] === "") { re.lastIndex++; continue; }
    if (m.index > last) out.push({ t: "plain", v: code.slice(last, m.index) });
    let type: TokenType = "plain";
    for (let g = 1; g < m.length; g++) {
      if (m[g] !== undefined) { type = types[g - 1]; break; }
    }
    out.push({ t: type, v: m[0] });
    last = m.index + m[0].length;
  }
  if (last < code.length) out.push({ t: "plain", v: code.slice(last) });
  return out;
}

/** Colors (tema fosc tipus "Catppuccin") per tipus de token */
export const TOKEN_COLORS: Record<TokenType, string | undefined> = {
  plain: undefined,
  comment: "#7f849c",
  string: "#a6e3a1",
  number: "#fab387",
  keyword: "#cba6f7",
  literal: "#fab387",
  tag: "#89b4fa",
  attr: "#f9e2af",
  key: "#89dceb",
  variable: "#f38ba8",
};
