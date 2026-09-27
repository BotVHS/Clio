/**
 * Detector de dades personals (RGPD) — funcions PURES, sense dependències.
 *
 * Les dades d'un partit polític són categoria especial (art. 9 RGPD: opinions
 * polítiques, afiliació). Aquest mòdul detecta amb expressions regulars +
 * validació (lletra de control, mòdul 97…) els identificadors personals més
 * habituals en documents en català/castellà:
 *
 *   DNI / NIE (lletra de control), CIF (dígit/lletra de control), IBAN (mod 97),
 *   telèfons espanyols (+34, prefixos 6/7/8/9), correus electrònics, adreces
 *   postals (via + número + CP de 5 xifres), dates de naixement (a prop de
 *   "naixement"/"nascut"…) i paraules clau de categoria especial (afiliació,
 *   salut).
 *
 * `detectPii` retorna només resums {tipus, count, samples} amb les mostres
 * EMMASCARADES (mai valors en clar): és el que es desa a DriveNode.dadesPersonals.
 * `findPii` retorna les coincidències completes (amb valor) per a la proposta
 * d'anonimització, que es mostra NOMÉS a qui ja pot veure el document.
 */

export type PiiTipus =
  | "DNI"
  | "NIE"
  | "CIF"
  | "IBAN"
  | "TELEFON"
  | "EMAIL"
  | "ADRECA"
  | "DATA_NAIXEMENT"
  | "AFILIACIO"
  | "SALUT"
  | "NOM_PERSONA";

export const PII_TIPUS: readonly PiiTipus[] = [
  "DNI", "NIE", "CIF", "IBAN", "TELEFON", "EMAIL", "ADRECA", "DATA_NAIXEMENT", "AFILIACIO", "SALUT", "NOM_PERSONA",
];

/** Etiquetes en català per a la UI. */
export const PII_ETIQUETES: Record<PiiTipus, string> = {
  DNI: "DNI",
  NIE: "NIE",
  CIF: "CIF",
  IBAN: "IBAN",
  TELEFON: "Telèfon",
  EMAIL: "Correu electrònic",
  ADRECA: "Adreça postal",
  DATA_NAIXEMENT: "Data de naixement",
  AFILIACIO: "Afiliació política",
  SALUT: "Dades de salut",
  NOM_PERSONA: "Nom de persona",
};

/**
 * Tipus que són indicadors de CATEGORIA ESPECIAL (art. 9): paraules clau, no
 * identificadors. A la proposta d'anonimització es mostren però per defecte
 * es mantenen (amagar "militant" no anonimitza res; el que cal és amagar
 * de QUI es parla).
 */
export const PII_CATEGORIA_ESPECIAL: ReadonlySet<PiiTipus> = new Set<PiiTipus>(["AFILIACIO", "SALUT"]);

export interface PiiMatch {
  tipus: PiiTipus;
  /** Valor exacte tal com apareix al text */
  valor: string;
  /** Posició (índex de caràcter) dins el text */
  index: number;
}

export interface PiiResum {
  tipus: PiiTipus;
  count: number;
  /** Com a molt MAX_SAMPLES mostres, sempre emmascarades */
  samples: string[];
}

export const MAX_SAMPLES = 3;

// ─── Validadors ─────────────────────────────────────────────────────────────

const DNI_LLETRES = "TRWAGMYFPDXBNJZSQVHLCKE";

/** DNI: 8 xifres + lletra de control (mòdul 23). Accepta punts/guions/espais. */
export function isValidDni(input: string): boolean {
  const s = input.replace(/[\s.-]/g, "").toUpperCase();
  const m = /^(\d{8})([A-Z])$/.exec(s);
  if (!m) return false;
  return DNI_LLETRES[Number(m[1]) % 23] === m[2];
}

/** NIE: X/Y/Z + 7 xifres + lletra de control (X=0, Y=1, Z=2). */
export function isValidNie(input: string): boolean {
  const s = input.replace(/[\s.-]/g, "").toUpperCase();
  const m = /^([XYZ])(\d{7})([A-Z])$/.exec(s);
  if (!m) return false;
  const prefix = { X: "0", Y: "1", Z: "2" }[m[1] as "X" | "Y" | "Z"];
  return DNI_LLETRES[Number(prefix + m[2]) % 23] === m[3];
}

/**
 * CIF (persones jurídiques): lletra d'organització + 7 xifres + control
 * (xifra o lletra segons el tipus d'entitat).
 */
export function isValidCif(input: string): boolean {
  const s = input.replace(/[\s.-]/g, "").toUpperCase();
  const m = /^([ABCDEFGHJNPQRSUVW])(\d{7})([0-9A-J])$/.exec(s);
  if (!m) return false;
  const digits = m[2];
  let sum = 0;
  for (let i = 0; i < 7; i++) {
    const d = Number(digits[i]);
    if (i % 2 === 0) {
      // Posicions senars (1,3,5,7): es dobla i se sumen les xifres
      const dbl = d * 2;
      sum += Math.floor(dbl / 10) + (dbl % 10);
    } else {
      sum += d;
    }
  }
  const controlDigit = (10 - (sum % 10)) % 10;
  const controlLetter = "JABCDEFGHI"[controlDigit];
  const c = m[3];
  const org = m[1];
  if ("PQRSNW".includes(org)) return c === controlLetter;
  if ("ABEH".includes(org)) return c === String(controlDigit);
  return c === String(controlDigit) || c === controlLetter;
}

/** Longituds d'IBAN dels països més habituals (la resta: 15–34). */
const IBAN_LENGTHS: Record<string, number> = {
  ES: 24, AD: 24, FR: 27, PT: 25, DE: 22, IT: 27, GB: 22, BE: 16, NL: 18, IE: 22, CH: 21, AT: 20, LU: 20,
};

/** IBAN: país + control + BBAN, validat amb mòdul 97 (ISO 13616). */
export function isValidIban(input: string): boolean {
  const s = input.replace(/[\s-]/g, "").toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(s)) return false;
  const expected = IBAN_LENGTHS[s.slice(0, 2)];
  if (expected ? s.length !== expected : s.length < 15 || s.length > 34) return false;
  const rearranged = s.slice(4) + s.slice(0, 4);
  let rem = 0;
  for (const ch of rearranged) {
    const code = ch.charCodeAt(0);
    const val = code >= 65 ? String(code - 55) : ch; // A=10 … Z=35
    for (const d of val) rem = (rem * 10 + Number(d)) % 97;
  }
  return rem === 1;
}

/**
 * Telèfon espanyol: 9 xifres començant per 6, 7, 8 o 9 (amb prefix +34/0034
 * opcional). Els 7x vàlids són mòbils 71–74; els 80x/90x són serveis
 * (tarificació especial / gratuïts), no telèfons de persones.
 */
export function isValidSpanishPhone(input: string): boolean {
  let s = input.replace(/[\s.()-]/g, "");
  if (s.startsWith("+34")) s = s.slice(3);
  else if (s.startsWith("0034")) s = s.slice(4);
  if (!/^[6789]\d{8}$/.test(s)) return false;
  if (s[0] === "7" && !"1234".includes(s[1])) return false;
  if ((s[0] === "8" || s[0] === "9") && s[1] === "0") return false;
  return true;
}

function isPlausibleDate(d: number, m: number, y: number): boolean {
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const year = y < 100 ? (y > 30 ? 1900 + y : 2000 + y) : y;
  if (year < 1900 || year > 2100) return false;
  const dim = new Date(Date.UTC(year, m, 0)).getUTCDate();
  return d <= dim;
}

// ─── Expressions regulars ───────────────────────────────────────────────────

const RE_EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,24}\b/g;
// IBAN: grups de 4 separats per espais opcionals
const RE_IBAN = /\b[A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]{4}){2,7}(?:[ ]?[A-Z0-9]{1,4})?\b/gi;
const RE_DNI = /(?<![\w])\d{2}\.?\d{3}\.?\d{3}[\s-]?[A-Za-z](?![\w])/g;
const RE_NIE = /(?<![\w])[XYZxyz][\s-]?\d{7}[\s-]?[A-Za-z](?![\w])/g;
const RE_CIF = /(?<![\w])[ABCDEFGHJNPQRSUVW][\s-]?\d{7}[0-9A-J](?![\w])/g;
// Telèfon: prefix opcional + 9 xifres amb separadors opcionals (espai, punt, guió)
const RE_TELEFON = /(?<![\w+])(?:(?:\+|00)34[\s.-]?)?[6789](?:[\s.-]?\d){8}(?![\w])/g;

const VIES = [
  "carrer", "c/", "c\\.", "avinguda", "avda\\.?", "av\\.", "passeig", "pg\\.", "plaça", "pl\\.", "rambla",
  "ronda", "travessera", "via", "camí", "passatge", "ptge\\.", "calle", "avenida", "paseo", "plaza",
];
// Via + nom + número + (resta de línia curta) + CP (01000–52999)
const RE_ADRECA = new RegExp(
  `(?<![\\p{L}])(?:${VIES.join("|")})\\s*[^\\n\\d]{2,60}?,?\\s*(?:n[úu]m\\.?|nº|n\\.º)?\\s*\\d{1,4}[^\\n]{0,60}?(?<!\\d)(?:0[1-9]|[1-4]\\d|5[0-2])\\d{3}(?!\\d)`,
  "giu"
);

const RE_DATA = String.raw`(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4}|\d{2})(?!\d)`;
const MESOS =
  "gener|febrer|març|abril|maig|juny|juliol|agost|setembre|octubre|novembre|desembre|" +
  "enero|febrero|marzo|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre";
const RE_DATA_TEXT = String.raw`(\d{1,2})\s+(?:de\s+|d')?(${MESOS})\s+(?:de\s+)?(\d{4})`;
const RE_NAIXEMENT = new RegExp(
  String.raw`(?:naixement|nascut|nascuda|neix|nacimiento|nacido|nacida|data\s+naix\.?|d\.\s?n\.)[^\n\d]{0,40}?(?<data>${RE_DATA}|${RE_DATA_TEXT})`,
  "giu"
);

// Paraules clau de categoria especial (art. 9 RGPD)
const KW_AFILIACIO = [
  "afiliat", "afiliada", "afiliats", "afiliades", "afiliació", "afiliacio", "militant", "militants",
  "militància", "carnet del partit", "quota d'afiliat", "quota d'afiliació", "afiliado", "afiliada", "afiliación",
  "simpatitzant", "simpatitzants",
];
const KW_SALUT = [
  "diagnòstic", "diagnostic", "diagnosticat", "diagnosticada", "diagnóstico", "malaltia", "malalties", "enfermedad",
  "discapacitat", "discapacidad", "baixa mèdica", "baixa per malaltia", "baja médica", "tractament mèdic",
  "medicació", "medicación", "embaràs", "embarassada", "embarazo", "historial clínic", "historia clínica",
  "trastorn", "trastorno", "psiquiàtric", "psiquiátrico", "vih", "càncer", "cáncer", "grau de discapacitat",
];

function keywordRegex(words: string[]): RegExp {
  const sorted = Array.from(new Set(words)).sort((a, b) => b.length - a.length);
  const esc = sorted.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/'/g, "['’]"));
  return new RegExp(`(?<![\\p{L}\\p{N}])(?:${esc.join("|")})(?![\\p{L}\\p{N}])`, "giu");
}
const RE_AFILIACIO = keywordRegex(KW_AFILIACIO);
const RE_SALUT = keywordRegex(KW_SALUT);

// ─── Detecció ───────────────────────────────────────────────────────────────

interface Range { start: number; end: number }

function overlaps(ranges: Range[], start: number, end: number): boolean {
  return ranges.some((r) => start < r.end && end > r.start);
}

/**
 * Totes les coincidències (amb valor) ordenades per posició. Els tipus
 * s'avaluen per prioritat i un tros de text ja reclamat (p. ex. les xifres
 * d'un IBAN) no pot tornar a comptar com a telèfon o DNI.
 * `maxChars`: límit de text analitzat (documents enormes).
 */
export function findPii(text: string, maxChars = 2_000_000): PiiMatch[] {
  if (!text) return [];
  const src = text.length > maxChars ? text.slice(0, maxChars) : text;
  const out: PiiMatch[] = [];
  const taken: Range[] = [];

  const run = (re: RegExp, tipus: PiiTipus, valid?: (v: string, m: RegExpExecArray) => boolean, pick?: (m: RegExpExecArray) => { valor: string; index: number }) => {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(src)) !== null) {
      if (m[0].length === 0) { re.lastIndex++; continue; }
      const picked = pick ? pick(m) : { valor: m[0].trim(), index: m.index + (m[0].length - m[0].trimStart().length) };
      if (!picked.valor) continue;
      const start = picked.index;
      const end = start + picked.valor.length;
      if (overlaps(taken, start, end)) continue;
      if (valid && !valid(picked.valor, m)) continue;
      taken.push({ start, end });
      out.push({ tipus, valor: picked.valor, index: start });
    }
  };

  run(RE_EMAIL, "EMAIL");
  run(RE_IBAN, "IBAN", (v) => isValidIban(v));
  run(RE_NIE, "NIE", (v) => isValidNie(v));
  run(RE_DNI, "DNI", (v) => isValidDni(v));
  run(RE_CIF, "CIF", (v) => isValidCif(v));
  run(RE_TELEFON, "TELEFON", (v) => isValidSpanishPhone(v));
  run(RE_NAIXEMENT, "DATA_NAIXEMENT", (_v, m) => {
    // Grups: 1 = data sencera; 2-4 = dd/mm/aaaa; 5-7 = "d de mes de aaaa"
    if (m[2]) return isPlausibleDate(Number(m[2]), Number(m[3]), Number(m[4]));
    return Number(m[5]) >= 1 && Number(m[5]) <= 31 && Number(m[7]) >= 1900 && Number(m[7]) <= 2100;
  }, (m) => {
    // Només la data (no la paraula "naixement"): és al final de la coincidència
    const valor = m.groups?.data ?? m[0];
    return { valor, index: m.index + m[0].length - valor.length };
  });
  run(RE_ADRECA, "ADRECA");
  run(RE_AFILIACIO, "AFILIACIO");
  run(RE_SALUT, "SALUT");

  return out.sort((a, b) => a.index - b.index);
}

// ─── Emmascarament ──────────────────────────────────────────────────────────

function stars(n: number): string {
  return "*".repeat(Math.max(0, n));
}

/** Versió emmascarada d'un valor per mostrar-lo sense revelar-lo. */
export function maskValue(tipus: PiiTipus, valor: string): string {
  const v = valor.trim();
  switch (tipus) {
    case "DNI":
    case "NIE":
    case "CIF": {
      const s = v.replace(/[\s.-]/g, "");
      return s.slice(0, 1) + stars(s.length - 2) + s.slice(-1);
    }
    case "IBAN": {
      const s = v.replace(/\s/g, "").toUpperCase();
      return `${s.slice(0, 4)} ${stars(4)} ${stars(4)} ${s.slice(-4)}`;
    }
    case "TELEFON": {
      const digits = v.replace(/\D/g, "");
      return stars(digits.length - 2) + digits.slice(-2);
    }
    case "EMAIL": {
      const [local, domain = ""] = v.split("@");
      const tld = domain.includes(".") ? domain.slice(domain.lastIndexOf(".")) : "";
      return `${local.slice(0, 1)}***@***${tld}`;
    }
    case "ADRECA": {
      const first = v.split(/\s+/)[0] ?? "";
      const cp = /(\d{5})(?!.*\d{5})/.exec(v)?.[1];
      return `${first} *** ${cp ? cp.slice(0, 2) + "***" : ""}`.trim();
    }
    case "DATA_NAIXEMENT":
      return "**/**/****";
    case "AFILIACIO":
    case "SALUT":
      // Paraula clau (no és un identificador): es mostra tal qual, en minúscules
      return v.toLowerCase();
    case "NOM_PERSONA": {
      return v.split(/\s+/).map((w) => w.slice(0, 1) + "***").join(" ");
    }
  }
}

/**
 * Resum per tipus (recompte + mostres emmascarades, sense duplicats).
 * És l'únic format que es desa a la BD.
 */
export function summarizePii(matches: PiiMatch[]): PiiResum[] {
  const map = new Map<PiiTipus, PiiResum>();
  for (const m of matches) {
    let r = map.get(m.tipus);
    if (!r) { r = { tipus: m.tipus, count: 0, samples: [] }; map.set(m.tipus, r); }
    r.count++;
    if (r.samples.length < MAX_SAMPLES) {
      const masked = maskValue(m.tipus, m.valor);
      if (!r.samples.includes(masked)) r.samples.push(masked);
    }
  }
  return PII_TIPUS.filter((t) => map.has(t)).map((t) => map.get(t)!);
}

export function detectPii(text: string): PiiResum[] {
  return summarizePii(findPii(text));
}

/**
 * Valors únics (per tipus + valor) per a la revisió d'anonimització, amb el
 * nombre d'aparicions i l'acció suggerida.
 */
export interface PiiPropostaItem {
  tipus: PiiTipus;
  valor: string;
  count: number;
  accioSuggerida: "ocultar" | "mantenir";
}

export function uniquePiiItems(matches: PiiMatch[]): PiiPropostaItem[] {
  const map = new Map<string, PiiPropostaItem>();
  for (const m of matches) {
    const key = PII_CATEGORIA_ESPECIAL.has(m.tipus) ? `${m.tipus}\u0000${m.valor.toLowerCase()}` : `${m.tipus}\u0000${m.valor}`;
    const cur = map.get(key);
    if (cur) cur.count++;
    else map.set(key, {
      tipus: m.tipus,
      valor: m.valor,
      count: 1,
      accioSuggerida: PII_CATEGORIA_ESPECIAL.has(m.tipus) ? "mantenir" : "ocultar",
    });
  }
  return Array.from(map.values());
}

// ─── Format desat a DriveNode.dadesPersonals ────────────────────────────────

export interface DadesPersonalsInfo {
  /** Versió del detector (per reprocessar si canvien les regles) */
  v: 1;
  detectatAt: string;
  total: number;
  categoriaEspecial: boolean;
  tipus: PiiResum[];
}

export function buildDadesPersonalsInfo(text: string | null | undefined, now = new Date()): DadesPersonalsInfo | null {
  const resum = text ? detectPii(text) : [];
  if (!resum.length) return null;
  return {
    v: 1,
    detectatAt: now.toISOString(),
    total: resum.reduce((a, r) => a + r.count, 0),
    categoriaEspecial: resum.some((r) => PII_CATEGORIA_ESPECIAL.has(r.tipus)),
    tipus: resum,
  };
}

/** Lectura defensiva del JSON desat (pot venir de qualsevol versió). */
export function parseDadesPersonals(raw: unknown): DadesPersonalsInfo | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Partial<DadesPersonalsInfo>;
  if (!Array.isArray(o.tipus) || !o.tipus.length) return null;
  const tipus = o.tipus
    .filter((t): t is PiiResum => !!t && typeof t === "object" && PII_TIPUS.includes((t as PiiResum).tipus))
    .map((t) => ({
      tipus: t.tipus,
      count: Number(t.count) || 0,
      samples: Array.isArray(t.samples) ? t.samples.filter((s) => typeof s === "string").slice(0, MAX_SAMPLES) : [],
    }));
  if (!tipus.length) return null;
  return {
    v: 1,
    detectatAt: typeof o.detectatAt === "string" ? o.detectatAt : new Date(0).toISOString(),
    total: tipus.reduce((a, r) => a + r.count, 0),
    categoriaEspecial: tipus.some((r) => PII_CATEGORIA_ESPECIAL.has(r.tipus)),
    tipus,
  };
}
