/**
 * Fitxa IA d'un document del Drive — part pura (sense BD ni LLM).
 *
 *  - Esquema zod de la resposta del model i parser tolerant amb el JSON "fluix"
 *    dels models petits d'Ollama (tanques ```json, text abans/després, comes
 *    finals, cometes tipogràfiques, claus alternatives, arrays com a text...).
 *  - Normalització de noms (municipis i persones) i coincidències amb els
 *    registres de Clio (Municipi + MunicipiSinonim, ParlamentPerson) sense LLM.
 *
 * Es pot importar des del client (tipus i URLs) i es testeja a
 * __tests__/drive-fitxa.test.ts. La part amb BD/LLM és a lib/drive-fitxa.ts.
 */

import { z } from "zod";

export const FITXA_VERSIO = 1;
export const MAX_PUNTS_CLAU = 3;
export const MAX_ENTITATS = 15;
const MAX_TEXT = 200;

// ─── Esquema de la resposta del model ────────────────────────────────────────

function cleanText(v: unknown, max = MAX_TEXT): string | null {
  if (v == null) return null;
  if (typeof v === "number" || typeof v === "boolean") v = String(v);
  if (typeof v !== "string") return null;
  const t = v.replace(/\s+/g, " ").trim();
  if (!t) return null;
  // Valors "buits" típics dels models petits
  if (/^(null|none|n\/?a|desconegut|desconeguda|unknown|-+|—|\?+|cap|ninguno|ninguna)$/i.test(t)) return null;
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

/** Array de textos a partir de: array, text separat per comes/punts i comes, o objectes {nom}. */
function cleanList(v: unknown, max: number, itemMax = MAX_TEXT, splitComma = true): string[] {
  let items: unknown[];
  if (Array.isArray(v)) items = v;
  else if (typeof v === "string") items = v.split(splitComma ? /[;\n]|,(?![^(]*\))/ : /[;\n]/);
  else return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of items) {
    const val =
      raw && typeof raw === "object" && !Array.isArray(raw)
        ? (raw as Record<string, unknown>).nom ?? (raw as Record<string, unknown>).name ?? (raw as Record<string, unknown>).text
        : raw;
    const t = cleanText(val, itemMax);
    if (!t) continue;
    const t2 = t.replace(/^[-•*\d.)\s]+/, "").trim();
    if (!t2) continue;
    const key = t2.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(t2);
    if (out.length >= max) break;
  }
  return out;
}

const textField = z.unknown().transform((v) => cleanText(v));
const listField = (max: number, itemMax = MAX_TEXT, splitComma = true) =>
  z.unknown().transform((v) => cleanList(v, max, itemMax, splitComma));

export const fitxaLLMSchema = z.object({
  tipusDocument: textField,
  autorOGrup: textField,
  data: textField,
  puntsClau: listField(MAX_PUNTS_CLAU, 300, false),
  persones: listField(MAX_ENTITATS),
  organitzacions: listField(MAX_ENTITATS),
  municipis: listField(MAX_ENTITATS),
});

export type FitxaExtreta = z.infer<typeof fitxaLLMSchema>;

/** Claus alternatives que fan servir els models (en minúscules, sense separadors). */
const KEY_ALIASES: Record<keyof FitxaExtreta, string[]> = {
  tipusDocument: ["tipusdocument", "tipus", "tipusdedocument", "tipodocumento", "tipo", "documenttype", "type"],
  autorOGrup: ["autorogrup", "autor", "autorgrup", "grup", "autororgrupo", "author", "autorgrupo"],
  data: ["data", "fecha", "date", "datadocument"],
  puntsClau: ["puntsclau", "punts", "puntosclave", "keypoints", "resum", "punts_clau"],
  persones: ["persones", "personas", "people", "persons", "noms"],
  organitzacions: ["organitzacions", "organizaciones", "organizations", "entitats", "organismes"],
  municipis: ["municipis", "municipios", "municipalities", "poblacions", "ajuntaments", "localitats"],
};

function normalizeKey(k: string): string {
  return k.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z]/g, "");
}

/** Reanomena les claus alternatives a les canòniques. */
export function canonicalizeKeys(obj: Record<string, unknown>): Record<string, unknown> {
  const byNorm = new Map<string, unknown>();
  for (const [k, v] of Object.entries(obj)) byNorm.set(normalizeKey(k), v);
  const out: Record<string, unknown> = {};
  for (const [canon, aliases] of Object.entries(KEY_ALIASES)) {
    for (const a of [normalizeKey(canon), ...aliases]) {
      if (byNorm.has(a)) { out[canon] = byNorm.get(a); break; }
    }
  }
  return out;
}

/**
 * Extreu el primer objecte JSON d'una resposta de model i el repara si cal.
 * Retorna null si no s'hi troba cap objecte.
 */
export function parseLooseJsonObject(raw: string | null | undefined): Record<string, unknown> | null {
  if (!raw) return null;
  let s = raw
    .replace(/^\uFEFF/, "")
    .replace(/```(?:json)?/gi, "")
    .replace(/[\u201C\u201D\u00AB\u00BB]/g, '"')
    .trim();
  const start = s.indexOf("{");
  if (start < 0) return null;
  // Tall a la clau de tancament que equilibra (respectant cadenes)
  let depth = 0, inStr = false, esc = false, end = -1;
  for (let i = start; i < s.length; i++) {
    const c = s[i];
    if (inStr) {
      if (esc) esc = false;
      else if (c === "\\") esc = true;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') inStr = true;
    else if (c === "{") depth++;
    else if (c === "}") { depth--; if (depth === 0) { end = i; break; } }
  }
  s = end >= 0 ? s.slice(start, end + 1) : s.slice(start) + "}".repeat(Math.max(depth, 1));
  const attempts = [
    s,
    s.replace(/,\s*([}\]])/g, "$1"),
    s.replace(/,\s*([}\]])/g, "$1").replace(/([{,]\s*)([A-Za-z_][A-Za-z0-9_]*)\s*:/g, '$1"$2":'),
    s
      .replace(/,\s*([}\]])/g, "$1")
      .replace(/([{,]\s*)([A-Za-z_][A-Za-z0-9_]*)\s*:/g, '$1"$2":')
      .replace(/'([^'"\\]*)'/g, '"$1"'),
  ];
  for (const a of attempts) {
    try {
      const v = JSON.parse(a);
      if (v && typeof v === "object" && !Array.isArray(v)) return v as Record<string, unknown>;
    } catch {
      // següent intent
    }
  }
  return null;
}

/** Resposta del model → fitxa validada (null si no és aprofitable). */
export function parseFitxaResponse(raw: string | null | undefined): FitxaExtreta | null {
  const obj = parseLooseJsonObject(raw);
  if (!obj) return null;
  // Alguns models l'embolcallen: {"fitxa": {...}}
  const inner =
    Object.keys(obj).length === 1 && obj[Object.keys(obj)[0]] && typeof obj[Object.keys(obj)[0]] === "object" && !Array.isArray(obj[Object.keys(obj)[0]])
      ? (obj[Object.keys(obj)[0]] as Record<string, unknown>)
      : obj;
  const parsed = fitxaLLMSchema.safeParse(canonicalizeKeys(inner));
  if (!parsed.success) return null;
  const f = parsed.data;
  const empty =
    !f.tipusDocument && !f.autorOGrup && !f.data && !f.puntsClau.length &&
    !f.persones.length && !f.organitzacions.length && !f.municipis.length;
  return empty ? null : f;
}

/** Prompt únic (un sol crida LLM per document). */
export function buildFitxaPrompt(nom: string, text: string, resum?: string | null): string {
  return `Ets un assistent que analitza documents polítics i administratius en català i castellà.
Llegeix el document i respon ÚNICAMENT amb un JSON vàlid (sense cap altre text) amb aquest format exacte:
{"tipusDocument":"p. ex. acta, moció, informe, nota de premsa, decret, correu, pressupost...","autorOGrup":"persona, grup parlamentari o entitat autora (o null)","data":"data del document en format AAAA-MM-DD si apareix (o null)","puntsClau":["punt clau 1","punt clau 2","punt clau 3"],"persones":["noms complets de persones esmentades"],"organitzacions":["partits, institucions, entitats, empreses"],"municipis":["municipis de Catalunya esmentats"]}
Regles: exactament 3 punts clau breus en català; no inventis res que no surti al text; llistes buides si no n'hi ha.

NOM DEL FITXER: ${nom}
${resum ? `RESUM: ${resum}\n` : ""}TEXT:
${text}`;
}

// ─── Normalització i coincidències ──────────────────────────────────────────

/** Minúscules, sense accents ni puntuació, espais col·lapsats. "L’Hospitalet" → "l hospitalet". */
export function normalizeNom(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/l·l/g, "ll")
    .replace(/[’`´‘]/g, "'")
    .replace(/[^a-z0-9ñç']+/g, " ")
    .replace(/'/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const ARTICLES = new Set(["el", "la", "els", "les", "l", "lo", "los", "las"]);
const PREFIXOS_MUNICIPI = [
  "ajuntament de", "ajuntament d", "ajuntament del", "ajuntament dels", "ayuntamiento de",
  "municipi de", "municipi d", "municipio de", "vila de", "ciutat de", "poble de", "terme municipal de",
];

/**
 * Variants de clau d'un nom de municipi: normalitzat, sense article inicial i
 * amb la forma "Bisbal d'Empordà, la" girada ("la bisbal d emporda").
 */
export function municipiKeys(nom: string): string[] {
  const keys = new Set<string>();
  const add = (s: string) => {
    const n = normalizeNom(s);
    if (!n) return;
    keys.add(n);
    const parts = n.split(" ");
    if (parts.length > 1 && ARTICLES.has(parts[0])) keys.add(parts.slice(1).join(" "));
  };
  add(nom);
  const m = nom.match(/^(.*),\s*(el|la|els|les|l'|l’|lo)\s*$/i);
  if (m) add(`${m[2]} ${m[1]}`);
  // "Sant Cugat del Vallès (Vallès Occidental)" → sense parèntesi
  const noParen = nom.replace(/\s*\([^)]*\)\s*/g, " ").trim();
  if (noParen && noParen !== nom) add(noParen);
  return Array.from(keys);
}

/** Text extret pel model → variants de clau a buscar (treu "Ajuntament de ..."). */
export function municipiQueryKeys(text: string): string[] {
  const n = normalizeNom(text);
  const variants = [text];
  for (const p of PREFIXOS_MUNICIPI) {
    const np = normalizeNom(p);
    if (n.startsWith(np + " ")) variants.push(n.slice(np.length + 1));
  }
  return Array.from(new Set(variants.flatMap(municipiKeys)));
}

export interface MunicipiRef { id: string; nom: string }
export interface MunicipiIndex { byKey: Map<string, MunicipiRef[]> }

/** Índex clau normalitzada → municipis (noms oficials + sinònims). */
export function buildMunicipiIndex(
  municipis: ReadonlyArray<{ id: string; nom: string }>,
  sinonims: ReadonlyArray<{ nom: string; municipiId: string }>
): MunicipiIndex {
  const byId = new Map(municipis.map((m) => [m.id, m]));
  const byKey = new Map<string, MunicipiRef[]>();
  const put = (key: string, ref: MunicipiRef) => {
    const arr = byKey.get(key) ?? [];
    if (!arr.some((r) => r.id === ref.id)) arr.push(ref);
    byKey.set(key, arr);
  };
  for (const m of municipis) for (const k of municipiKeys(m.nom)) put(k, { id: m.id, nom: m.nom });
  for (const s of sinonims) {
    const m = byId.get(s.municipiId);
    if (m) for (const k of municipiKeys(s.nom)) put(k, { id: m.id, nom: m.nom });
  }
  return { byKey };
}

export interface CoincidenciaMunicipi { text: string; municipiId: string; nom: string }

/**
 * Coincidències exactes (per clau normalitzada). Un nom ambigu (p. ex. el
 * mateix municipi a dues comarques diferents amb id diferent) no es vincula.
 */
export function matchMunicipis(noms: readonly string[], index: MunicipiIndex): CoincidenciaMunicipi[] {
  const out: CoincidenciaMunicipi[] = [];
  const seen = new Set<string>();
  for (const text of noms) {
    let found: MunicipiRef | null = null;
    for (const k of municipiQueryKeys(text)) {
      const refs = index.byKey.get(k);
      if (refs && refs.length === 1) { found = refs[0]; break; }
    }
    if (found && !seen.has(found.id)) {
      seen.add(found.id);
      out.push({ text, municipiId: found.id, nom: found.nom });
    }
  }
  return out;
}

export interface PersonaRef { id: string; nom: string; codiPersona: string }
export interface CoincidenciaPersona { text: string; personId: string; nom: string; codiPersona: string }

/** Tokens d'un nom de persona; "Cognoms, Nom" → "Nom Cognoms". */
export function personaTokens(nom: string): string[] {
  const m = nom.match(/^([^,]+),\s*(.+)$/);
  const ordered = m ? `${m[2]} ${m[1]}` : nom;
  return normalizeNom(ordered)
    .split(" ")
    .filter((t) => t.length > 1 && !["i", "y", "de", "del", "dels", "sr", "sra", "hble", "molt", "honorable", "diputat", "diputada", "conseller", "consellera"].includes(t));
}

/**
 * Coincidències amb diputats: el nom extret (≥ 2 paraules significatives) ha
 * d'estar contingut dins el nom del diputat (o a l'inrevés) i ser únic.
 */
export function matchPersones(noms: readonly string[], persones: readonly PersonaRef[]): CoincidenciaPersona[] {
  const indexed = persones.map((p) => ({ p, tokens: new Set(personaTokens(p.nom)), key: personaTokens(p.nom).join(" ") }));
  const out: CoincidenciaPersona[] = [];
  const seen = new Set<string>();
  for (const text of noms) {
    const q = personaTokens(text);
    if (q.length < 2) continue;
    const key = q.join(" ");
    let cands = indexed.filter((x) => x.key === key);
    if (!cands.length) {
      cands = indexed.filter((x) => {
        const small = q.length <= x.tokens.size ? q : Array.from(x.tokens);
        const big = q.length <= x.tokens.size ? x.tokens : new Set(q);
        return small.length >= 2 && small.every((t) => big.has(t));
      });
    }
    if (cands.length !== 1) continue;
    const { p } = cands[0];
    if (seen.has(p.id)) continue;
    seen.add(p.id);
    out.push({ text, personId: p.id, nom: p.nom, codiPersona: p.codiPersona });
  }
  return out;
}

// ─── Fitxa desada (DriveNode.fitxaIA) ────────────────────────────────────────

export interface FitxaIA extends FitxaExtreta {
  versio: number;
  coincidencies: {
    municipis: CoincidenciaMunicipi[];
    persones: CoincidenciaPersona[];
  };
  model: string | null;
  generatAt: string;
}

/** Llegeix el Json desat (tolerant amb versions antigues o valors corruptes). */
export function readFitxaIA(v: unknown): FitxaIA | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  const base = fitxaLLMSchema.safeParse(o);
  if (!base.success) return null;
  const c = (o.coincidencies && typeof o.coincidencies === "object" ? o.coincidencies : {}) as Record<string, unknown>;
  const arr = <T,>(x: unknown, ok: (e: Record<string, unknown>) => boolean): T[] =>
    Array.isArray(x) ? (x.filter((e) => e && typeof e === "object" && ok(e as Record<string, unknown>)) as T[]) : [];
  return {
    ...base.data,
    versio: typeof o.versio === "number" ? o.versio : FITXA_VERSIO,
    coincidencies: {
      municipis: arr<CoincidenciaMunicipi>(c.municipis, (e) => typeof e.municipiId === "string" && typeof e.nom === "string"),
      persones: arr<CoincidenciaPersona>(c.persones, (e) => typeof e.personId === "string" && typeof e.nom === "string"),
    },
    model: typeof o.model === "string" ? o.model : null,
    generatAt: typeof o.generatAt === "string" ? o.generatAt : "",
  };
}

/** Enllaç d'una entitat de la fitxa: cerca d'arxius sobre aquell nom. */
export function entitatCercaUrl(nom: string): string {
  return `/arxius/cerca?${new URLSearchParams({ q: nom }).toString()}`;
}
