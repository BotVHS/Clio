/**
 * Suggeriment d'etiquetes del Drive (lògica pura, sense BD). Testejat a
 * __tests__/drive-tags.test.ts.
 *
 * Les paraules clau que genera la IA (`paraulesClauIA`) es mapegen sobre les
 * etiquetes que ja es fan servir a l'espai de treball, perquè el vocabulari
 * no es fragmenti ("Pressupostos", "pressupost", "pressupóst"...). Dues
 * etiquetes coincideixen si, un cop normalitzades (minúscules, sense accents),
 * són iguals, tenen la mateixa arrel (stemming simple de plurals) o estan a
 * distància de Levenshtein ≤ 1 (només paraules prou llargues).
 */

/** Màxim d'etiquetes existents suggerides */
export const MAX_TAGS_EXISTENTS = 5;
/** Màxim de paraules clau noves (sense cap etiqueta equivalent) suggerides */
export const MAX_TAGS_NOUS = 2;
/** Longitud màxima d'una etiqueta (mateix límit que PUT /api/drive/nodes/[id]) */
export const MAX_TAG_LEN = 100;

/** Minúscules, sense accents ni puntuació als extrems, espais col·lapsats. */
export function normalizeTag(tag: string): string {
  return tag
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/l·l/g, "ll")
    .replace(/[\s_]+/g, " ")
    // Treu la puntuació dels extrems (conserva lletres llatines i dígits)
    .replace(/^[^a-z0-9À-ɏ]+|[^a-z0-9À-ɏ]+$/g, "")
    .trim();
}

/**
 * Arrel simple d'una paraula (català/castellà/anglès): treu plurals i la vocal
 * final àtona perquè "pressupost"/"pressupostos", "llei"/"lleis",
 * "proposta"/"propostes" comparteixin arrel. No pretén ser un stemmer complet.
 */
function stemWord(w: string): string {
  if (w.length <= 3) return w;
  let s = w;
  if (s.length > 5 && /(os|es)$/.test(s)) s = s.slice(0, -2);
  else if (s.length > 3 && s.endsWith("s")) s = s.slice(0, -1);
  if (s.length > 4 && /[aeo]$/.test(s)) s = s.slice(0, -1);
  return s;
}

/** Arrel d'una etiqueta normalitzada (paraula a paraula). */
export function stemTag(tag: string): string {
  return normalizeTag(tag).split(" ").map(stemWord).join(" ");
}

/** Distància de Levenshtein amb tall: retorna `max + 1` si la supera. */
export function levenshtein(a: string, b: string, max = Infinity): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      cur.push(v);
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}

/**
 * Grau de coincidència entre dues etiquetes: 3 = iguals normalitzades,
 * 2 = mateixa arrel, 1 = Levenshtein ≤ 1, 0 = cap.
 */
export function tagMatchScore(a: string, b: string): number {
  const na = normalizeTag(a);
  const nb = normalizeTag(b);
  if (!na || !nb) return 0;
  if (na === nb) return 3;
  if (stemTag(na) === stemTag(nb)) return 2;
  // Levenshtein només per a paraules prou llargues ("iva"/"ira" no són el mateix)
  if (Math.min(na.length, nb.length) >= 5 && levenshtein(na, nb, 1) <= 1) return 1;
  return 0;
}

export function tagsMatch(a: string, b: string): boolean {
  return tagMatchScore(a, b) > 0;
}

/** Etiqueta existent a l'espai de treball amb el nombre de nodes que la fan servir. */
export interface WorkspaceTag {
  tag: string;
  count: number;
}

export interface SuggerirTagsOptions {
  maxExistents?: number;
  maxNous?: number;
}

/**
 * Calcula les etiquetes suggerides per a un node.
 *
 * - Cada paraula clau (en l'ordre de la IA, de més a menys rellevant) es
 *   mapeja a l'etiqueta existent que millor hi coincideix (desempat: la més
 *   usada). Es queden les `maxExistents` primeres.
 * - Les paraules clau sense cap etiqueta equivalent es poden suggerir com a
 *   etiquetes noves (com a molt `maxNous`).
 * - S'exclouen les etiquetes que el node ja té (comparació normalitzada) i
 *   els duplicats.
 */
export function suggerirTags(
  paraulesClau: readonly string[],
  workspaceTags: readonly (WorkspaceTag | string)[],
  nodeTags: readonly string[] = [],
  opts: SuggerirTagsOptions = {}
): string[] {
  const maxExistents = opts.maxExistents ?? MAX_TAGS_EXISTENTS;
  const maxNous = opts.maxNous ?? MAX_TAGS_NOUS;

  // Variants de la mateixa etiqueta ("Lleis"/"lleis"): es queda la més usada
  // i se'n sumen els usos
  const byKey = new Map<string, { tag: string; count: number; best: number }>();
  for (const t of workspaceTags) {
    const wt = typeof t === "string" ? { tag: t, count: 1 } : t;
    const tag = wt.tag?.trim();
    if (!tag) continue;
    const key = normalizeTag(tag);
    if (!key) continue;
    const prev = byKey.get(key);
    if (!prev) byKey.set(key, { tag, count: wt.count, best: wt.count });
    else {
      prev.count += wt.count;
      if (wt.count > prev.best) { prev.tag = tag; prev.best = wt.count; }
    }
  }
  const existents: WorkspaceTag[] = Array.from(byKey.values()).map(({ tag, count }) => ({ tag, count }));

  const ja = nodeTags.map(normalizeTag).filter(Boolean);
  const jaTe = (tag: string) => ja.some((n) => tagsMatch(n, tag));

  const out: string[] = [];
  const outKeys = new Set<string>();
  const nous: string[] = [];
  let nExistents = 0;

  for (const raw of paraulesClau) {
    if (typeof raw !== "string") continue;
    const kw = raw.trim().replace(/\s+/g, " ").slice(0, MAX_TAG_LEN);
    if (!normalizeTag(kw)) continue;

    let best: WorkspaceTag | null = null;
    let bestScore = 0;
    for (const e of existents) {
      const s = tagMatchScore(kw, e.tag);
      if (s > bestScore || (s > 0 && s === bestScore && best && e.count > best.count)) {
        best = e;
        bestScore = s;
      }
    }

    if (best) {
      const key = normalizeTag(best.tag);
      if (outKeys.has(key) || jaTe(best.tag) || nExistents >= maxExistents) continue;
      outKeys.add(key);
      out.push(best.tag);
      nExistents++;
    } else if (!jaTe(kw)) {
      nous.push(kw);
    }
  }

  let nNous = 0;
  for (const kw of nous) {
    if (nNous >= maxNous) break;
    const key = normalizeTag(kw);
    if (outKeys.has(key) || out.some((t) => tagsMatch(t, kw))) continue;
    outKeys.add(key);
    out.push(kw.toLowerCase());
    nNous++;
  }
  return out;
}

/**
 * Aplica una resposta de l'usuari als suggeriments: les acceptades s'afegeixen
 * a `tags` (sense duplicats normalitzats) i surten dels suggeriments; les
 * rebutjades només surten dels suggeriments. Només s'accepten etiquetes que
 * eren realment suggerides.
 */
export function aplicarRespostaTags(
  tags: readonly string[],
  suggerits: readonly string[],
  accepta: readonly string[],
  rebutja: readonly string[] = []
): { tags: string[]; tagsSuggerits: string[] } {
  const acceptaKeys = new Set(accepta.map(normalizeTag));
  const rebutjaKeys = new Set(rebutja.map(normalizeTag));
  const nextTags = [...tags];
  const tagKeys = new Set(tags.map(normalizeTag));
  const pendents: string[] = [];
  for (const s of suggerits) {
    const key = normalizeTag(s);
    if (acceptaKeys.has(key)) {
      if (!tagKeys.has(key)) {
        tagKeys.add(key);
        nextTags.push(s);
      }
    } else if (!rebutjaKeys.has(key)) {
      pendents.push(s);
    }
  }
  return { tags: nextTags, tagsSuggerits: pendents };
}

/** Noms de carpeta que actuen de safata d'entrada (se'n suggereix una carpeta destí). */
export function esCarpetaSafata(nom: string | null | undefined): boolean {
  if (!nom) return false;
  const n = normalizeTag(nom);
  return n === "safata" || n === "inbox" || n === "safata d'entrada" || n === "safata dentrada";
}
