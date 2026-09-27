/**
 * Comparació de textos (part PURA, testejada a __tests__/drive-compare.test.ts).
 *
 *  1. Es divideix cada text en paràgrafs.
 *  2. S'alineen els paràgrafs (diffArrays sobre el text normalitzat).
 *  3. Els blocs eliminat+afegit contigus s'aparellen per semblança (programació
 *     dinàmica monòtona): parelles semblants → "canviat" amb diff per paraules.
 *
 * També conté el prompt i la normalització de la resposta de l'explicació IA.
 */

import { diffArrays, diffWordsWithSpace } from "diff";

// ─── Límits ───────────────────────────────────────────────────────────────────

/** Caràcters màxims de text per banda que es comparen */
export const COMPARE_MAX_CHARS = 300_000;
/** Paràgrafs màxims per banda */
export const COMPARE_MAX_PARAGRAPHS = 4_000;
/** Paràgrafs més llargs no es comparen paraula a paraula */
export const WORD_DIFF_MAX_CHARS = 12_000;
/** Semblança mínima perquè dos paràgrafs es considerin "el mateix, canviat" */
export const PAIR_MIN_SIMILARITY = 0.35;
/** Mida màxima de la matriu d'aparellament (n×m) abans de caure a l'aparellament per índex */
const PAIR_MAX_CELLS = 40_000;

// ─── Tipus ────────────────────────────────────────────────────────────────────

export type HunkTipus = "igual" | "afegit" | "eliminat" | "canviat";

/** Tros d'un diff per paraules: "=" comú, "-" només a A, "+" només a B */
export interface DiffPart {
  t: "=" | "-" | "+";
  v: string;
}

export interface CompareHunk {
  tipus: HunkTipus;
  /** Paràgraf a A (null si és afegit) */
  a: string | null;
  /** Paràgraf a B (null si és eliminat) */
  b: string | null;
  /** Diff per paraules (només "canviat") */
  parts?: DiffPart[];
}

export interface CompareStats {
  iguals: number;
  afegits: number;
  eliminats: number;
  canviats: number;
}

export interface CompareTextResult {
  hunks: CompareHunk[];
  stats: CompareStats;
  /** true si algun dels textos s'ha retallat pels límits */
  truncated: boolean;
}

// ─── Paràgrafs ────────────────────────────────────────────────────────────────

/** Clau de comparació d'un paràgraf: espais col·lapsats */
export function normalizeParagraph(p: string): string {
  return p.replace(/\s+/g, " ").trim();
}

/**
 * Divideix un text en paràgrafs. Es parteix per línies en blanc; si el text
 * gairebé no en té (típic de PDFs o TXT línia a línia), es parteix per línies.
 */
export function splitParagraphs(text: string): string[] {
  const t = text.replace(/\r\n?/g, "\n").replace(/\u00a0/g, " ");
  const byBlank = t.split(/\n[ \t]*\n+/).map((p) => p.trim()).filter(Boolean);
  const lines = t.split("\n").map((l) => l.trim()).filter(Boolean);
  // Molt poques línies en blanc respecte a les línies → per línies
  const paras = byBlank.length * 4 < lines.length && lines.length > 8 ? lines : byBlank;
  return paras.filter((p) => normalizeParagraph(p).length > 0);
}

function capText(text: string): { text: string; truncated: boolean } {
  return text.length > COMPARE_MAX_CHARS
    ? { text: text.slice(0, COMPARE_MAX_CHARS), truncated: true }
    : { text, truncated: false };
}

// ─── Semblança ────────────────────────────────────────────────────────────────

function wordBag(s: string): Map<string, number> {
  const m = new Map<string, number>();
  for (const w of s.toLowerCase().match(new RegExp("[\\p{L}\\p{N}]+", "gu")) ?? []) m.set(w, (m.get(w) ?? 0) + 1);
  return m;
}

/** Coeficient de Dice sobre multiconjunts de paraules (0..1) */
export function paragraphSimilarity(a: string, b: string): number {
  if (a === b) return 1;
  const ba = wordBag(a);
  const bb = wordBag(b);
  let na = 0;
  let nb = 0;
  let common = 0;
  ba.forEach((c) => (na += c));
  bb.forEach((c, w) => {
    nb += c;
    common += Math.min(c, ba.get(w) ?? 0);
  });
  if (na + nb === 0) return a.trim() === b.trim() ? 1 : 0;
  return (2 * common) / (na + nb);
}

/**
 * Aparella (en ordre) paràgrafs eliminats i afegits maximitzant la semblança
 * total. Retorna les parelles [i, j] (índexs dins de `removed`/`added`).
 */
export function pairParagraphs(removed: string[], added: string[]): Array<[number, number]> {
  const n = removed.length;
  const m = added.length;
  if (!n || !m) return [];
  if (n * m > PAIR_MAX_CELLS) {
    // Massa gran: aparellament per posició quan s'assemblen prou
    const out: Array<[number, number]> = [];
    for (let k = 0; k < Math.min(n, m); k++) {
      if (paragraphSimilarity(removed[k], added[k]) >= PAIR_MIN_SIMILARITY) out.push([k, k]);
    }
    return out;
  }
  const sim: number[][] = removed.map((r) => added.map((a) => paragraphSimilarity(r, a)));
  // dp[i][j] = millor puntuació amb removed[i..] i added[j..]
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      let best = Math.max(dp[i + 1][j], dp[i][j + 1]);
      const s = sim[i][j];
      if (s >= PAIR_MIN_SIMILARITY) best = Math.max(best, s + dp[i + 1][j + 1]);
      dp[i][j] = best;
    }
  }
  const out: Array<[number, number]> = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    const s = sim[i][j];
    if (s >= PAIR_MIN_SIMILARITY && Math.abs(dp[i][j] - (s + dp[i + 1][j + 1])) < 1e-9) {
      out.push([i, j]);
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      i++;
    } else {
      j++;
    }
  }
  return out;
}

// ─── Diff per paraules ────────────────────────────────────────────────────────

export function wordDiff(a: string, b: string): DiffPart[] {
  if (a.length > WORD_DIFF_MAX_CHARS || b.length > WORD_DIFF_MAX_CHARS) {
    return [
      { t: "-", v: a },
      { t: "+", v: b },
    ];
  }
  const out: DiffPart[] = [];
  for (const c of diffWordsWithSpace(a, b)) {
    const t: DiffPart["t"] = c.added ? "+" : c.removed ? "-" : "=";
    const last = out[out.length - 1];
    if (last && last.t === t) last.v += c.value;
    else out.push({ t, v: c.value });
  }
  return out;
}

// ─── Comparació ───────────────────────────────────────────────────────────────

function emitBlock(removed: string[], added: string[], out: CompareHunk[]): void {
  const pairs = pairParagraphs(removed, added);
  let i = 0;
  let j = 0;
  const flushTo = (pi: number, pj: number) => {
    while (i < pi) out.push({ tipus: "eliminat", a: removed[i++], b: null });
    while (j < pj) out.push({ tipus: "afegit", a: null, b: added[j++] });
  };
  for (const [pi, pj] of pairs) {
    flushTo(pi, pj);
    const a = removed[i++];
    const b = added[j++];
    if (normalizeParagraph(a) === normalizeParagraph(b)) out.push({ tipus: "igual", a, b });
    else out.push({ tipus: "canviat", a, b, parts: wordDiff(a, b) });
  }
  flushTo(removed.length, added.length);
}

/** Compara dos textos plans i en retorna els blocs alineats per paràgraf. */
export function compareTexts(textA: string, textB: string): CompareTextResult {
  const ca = capText(textA ?? "");
  const cb = capText(textB ?? "");
  let parasA = splitParagraphs(ca.text);
  let parasB = splitParagraphs(cb.text);
  let truncated = ca.truncated || cb.truncated;
  if (parasA.length > COMPARE_MAX_PARAGRAPHS) {
    parasA = parasA.slice(0, COMPARE_MAX_PARAGRAPHS);
    truncated = true;
  }
  if (parasB.length > COMPARE_MAX_PARAGRAPHS) {
    parasB = parasB.slice(0, COMPARE_MAX_PARAGRAPHS);
    truncated = true;
  }

  const keysA = parasA.map(normalizeParagraph);
  const keysB = parasB.map(normalizeParagraph);
  const hunks: CompareHunk[] = [];
  let ia = 0;
  let ib = 0;
  let removed: string[] = [];
  let added: string[] = [];
  const flush = () => {
    if (removed.length || added.length) emitBlock(removed, added, hunks);
    removed = [];
    added = [];
  };
  for (const ch of diffArrays(keysA, keysB)) {
    const count = ch.count ?? ch.value.length;
    if (ch.removed) {
      removed.push(...parasA.slice(ia, ia + count));
      ia += count;
    } else if (ch.added) {
      added.push(...parasB.slice(ib, ib + count));
      ib += count;
    } else {
      flush();
      for (let k = 0; k < count; k++) hunks.push({ tipus: "igual", a: parasA[ia + k], b: parasB[ib + k] });
      ia += count;
      ib += count;
    }
  }
  flush();

  const stats: CompareStats = { iguals: 0, afegits: 0, eliminats: 0, canviats: 0 };
  for (const h of hunks) {
    if (h.tipus === "igual") stats.iguals++;
    else if (h.tipus === "afegit") stats.afegits++;
    else if (h.tipus === "eliminat") stats.eliminats++;
    else stats.canviats++;
  }
  return { hunks, stats, truncated };
}

// ─── Explicació IA ────────────────────────────────────────────────────────────

export type CanviTipus = "compromis" | "xifra" | "termini" | "to" | "altre";
const CANVI_TIPUS: readonly CanviTipus[] = ["compromis", "xifra", "termini", "to", "altre"];

export interface CanviSubstancial {
  tipus: CanviTipus;
  abans: string;
  despres: string;
  valoracio: string;
}

export interface ExplicacioCanvis {
  resum: string;
  canvisSubstancials: CanviSubstancial[];
  veredicte: string;
}

/** Caràcters màxims de canvis enviats al model */
export const EXPLICA_MAX_CHARS = 24_000;
const EXPLICA_MAX_PARA = 1_500;

export const EXPLICA_SYSTEM = `Ets un analista polític expert que assessora un grup parlamentari a Catalunya. Compares dues versions d'un text (una proposta, una moció, un acord, un programa…) i n'expliques el SIGNIFICAT POLÍTIC dels canvis, no només què ha canviat.

Fixa't especialment en:
- Compromisos: verbs i modalitat ("es garantirà" → "s'estudiarà" = rebaixa del compromís; "podrà" vs "haurà de"; condicionals nous com "si les disponibilitats pressupostàries ho permeten").
- Xifres: imports, percentatges, places, quantitats (augment o retallada).
- Terminis: dates, calendaris, "immediatament" vs "al llarg de la legislatura".
- To i marc: adjectius, subjectes (qui ho fa), responsabilitats diluïdes, termes carregats.
Ignora canvis purament formals (ortografia, puntuació, format) llevat que alterin el sentit.

Respon ÚNICAMENT amb un JSON vàlid, en català, amb aquest format exacte:
{"resum":"2-4 frases amb el balanç general dels canvis","canvisSubstancials":[{"tipus":"compromis|xifra|termini|to|altre","abans":"fragment literal breu de la versió A","despres":"fragment literal breu de la versió B","valoracio":"què significa políticament aquest canvi"}],"veredicte":"una frase: el text s'ha endurit, suavitzat, ampliat, retallat… respecte a A"}
Si no hi ha canvis substancials, retorna "canvisSubstancials": [] i digues-ho al resum.`;

function clip(s: string, max: number): string {
  return s.length > max ? s.slice(0, max) + "…" : s;
}

/**
 * Prompt amb NOMÉS els blocs canviats (afegit/eliminat/canviat).
 * Retorna null si no hi ha cap canvi.
 */
export function buildExplicaPrompt(
  hunks: CompareHunk[],
  noms: { a: string; b: string },
  maxChars = EXPLICA_MAX_CHARS
): { prompt: string; truncated: boolean } | null {
  const blocks: string[] = [];
  let total = 0;
  let truncated = false;
  let n = 0;
  for (const h of hunks) {
    if (h.tipus === "igual") continue;
    n++;
    let block: string;
    if (h.tipus === "afegit") block = `[${n}] AFEGIT a B:\n${clip(h.b ?? "", EXPLICA_MAX_PARA)}`;
    else if (h.tipus === "eliminat") block = `[${n}] ELIMINAT de A:\n${clip(h.a ?? "", EXPLICA_MAX_PARA)}`;
    else block = `[${n}] CANVIAT:\nABANS (A): ${clip(h.a ?? "", EXPLICA_MAX_PARA)}\nDESPRÉS (B): ${clip(h.b ?? "", EXPLICA_MAX_PARA)}`;
    if (total + block.length > maxChars) {
      truncated = true;
      break;
    }
    blocks.push(block);
    total += block.length + 2;
  }
  if (!blocks.length) return null;
  const prompt = `Versió A: "${noms.a}"
Versió B: "${noms.b}"

Aquests són els fragments que canvien entre A i B (la resta del text és idèntica)${truncated ? " — llista retallada per mida" : ""}:

${blocks.join("\n\n")}

Analitza el significat polític d'aquests canvis i respon amb el JSON indicat.`;
  return { prompt, truncated };
}

function str(v: unknown, max = 2_000): string {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

/** Valida/normalitza la resposta del model. Null si no té el format mínim. */
export function normalizeExplicacio(data: unknown): ExplicacioCanvis | null {
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  const d = data as Record<string, unknown>;
  const resum = str(d.resum, 4_000);
  const veredicte = str(d.veredicte, 1_000);
  const raw = Array.isArray(d.canvisSubstancials) ? d.canvisSubstancials : [];
  const canvisSubstancials: CanviSubstancial[] = [];
  for (const c of raw.slice(0, 50)) {
    if (!c || typeof c !== "object") continue;
    const o = c as Record<string, unknown>;
    const t = str(o.tipus, 30).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    const tipus = (CANVI_TIPUS as readonly string[]).includes(t) ? (t as CanviTipus) : "altre";
    const item = { tipus, abans: str(o.abans), despres: str(o.despres), valoracio: str(o.valoracio) };
    if (item.abans || item.despres || item.valoracio) canvisSubstancials.push(item);
  }
  if (!resum && !veredicte && !canvisSubstancials.length) return null;
  return { resum, canvisSubstancials, veredicte };
}
