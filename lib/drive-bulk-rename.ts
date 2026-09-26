/**
 * Motor de reanomenament massiu del Drive (lògica pura, client + servidor).
 * El fa servir POST /api/drive/bulk (op "rename") i la previsualització en
 * viu de components/drive/DriveBulkRenameModal.tsx: tots dos calculen
 * exactament els mateixos noms. Testejat a __tests__/drive-bulk-rename.test.ts.
 *
 * Patró (per defecte "{nom}"): text amb fitxes
 *   {nom}             nom actual sense extensió
 *   {n}               número d'ordre (comença a `inici`, per defecte 1)
 *   {n:03}            número d'ordre amb zeros a l'esquerra (3 xifres)
 *   {data:YYYY-MM-DD} data del node (formats: YYYY, YY, MM, DD, HH, mm)
 *   {ext}             extensió sense punt ("pdf"; buida si no en té)
 * Si el patró no fa servir {ext}, l'extensió original es conserva sola.
 *
 * Després del patró s'aplica el cerca/substitueix (text literal o expressió
 * regular) sobre el nom sense extensió. El resultat es valida amb
 * validateNodeName (separadors, caràcters de control, extensions bloquejades)
 * i les col·lisions (dins del lot o amb germans existents) es resolen afegint
 * " (2)", " (3)"... abans de l'extensió.
 */
import { validateNodeName, MAX_FILENAME_LENGTH } from "./drive-upload";

export const MAX_BULK_IDS = 500;
export const MAX_PATTERN_LEN = 255;
export const MAX_FIND_LEN = 200;

export interface BulkRenameOptions {
  /** Patró amb fitxes; buit o absent = "{nom}" */
  patro?: string;
  /** Text (o expressió regular) a cercar dins el nom sense extensió */
  cerca?: string;
  /** Text de substitució (amb regex admet $1, $2...) */
  substitueix?: string;
  /** Interpreta `cerca` com a expressió regular */
  regex?: boolean;
  /** Distingeix majúscules i minúscules en cercar (per defecte no) */
  majuscules?: boolean;
  /** Primer número de {n} (per defecte 1) */
  inici?: number;
}

export interface BulkRenameItem {
  id: string;
  nom: string;
  tipus: "FITXER" | "CARPETA";
  /** Data que fa servir {data:...} (ISO o Date) */
  data?: string | Date | null;
  /** Carpeta pare (per detectar col·lisions entre germans); null = arrel */
  parentId?: string | null;
}

export interface BulkRenameResult {
  id: string;
  antic: string;
  /** Nom final (amb el sufix de col·lisió si n'hi ha); null si hi ha error */
  nou: string | null;
  /** Cert si el nom canvia */
  canvia: boolean;
  /** S'ha afegit un sufix per evitar un nom repetit */
  colisio?: boolean;
  error?: string;
}

/** Separa nom i extensió (".pdf"). Les carpetes i els fitxers ocults no en tenen. */
export function splitExt(nom: string, tipus: "FITXER" | "CARPETA"): { base: string; ext: string } {
  if (tipus === "CARPETA") return { base: nom, ext: "" };
  const idx = nom.lastIndexOf(".");
  if (idx <= 0 || idx === nom.length - 1) return { base: nom, ext: "" };
  return { base: nom.slice(0, idx), ext: nom.slice(idx) };
}

const pad = (v: number, len = 2) => String(v).padStart(len, "0");

/** Formata una data amb YYYY, YY, MM, DD, HH, mm (hora local). */
export function formatPatternDate(d: Date, fmt: string): string {
  if (Number.isNaN(d.getTime())) return "";
  return fmt.replace(/YYYY|YY|MM|DD|HH|mm/g, (tok) => {
    switch (tok) {
      case "YYYY": return String(d.getFullYear());
      case "YY": return pad(d.getFullYear() % 100);
      case "MM": return pad(d.getMonth() + 1);
      case "DD": return pad(d.getDate());
      case "HH": return pad(d.getHours());
      default: return pad(d.getMinutes());
    }
  });
}

const TOKEN_RE = /\{(nom|ext|n(?::(\d{1,2}))?|data(?::([^{}]{1,40}))?)\}/g;

/** Aplica el patró a un element. `index` és 0-based dins del lot. */
export function applyPattern(
  patro: string,
  item: BulkRenameItem,
  index: number,
  inici = 1
): { nom: string; usaExt: boolean } {
  const { base, ext } = splitExt(item.nom, item.tipus);
  let usaExt = false;
  const num = inici + index;
  // Sense extensió, "{nom}.{ext}" no ha de deixar un punt final penjant
  const src = ext ? patro : patro.replace(/\.\{ext\}/g, "{ext}");
  const out = src.replace(TOKEN_RE, (_m, tok: string, width?: string, fmt?: string) => {
    if (tok === "nom") return base;
    if (tok === "ext") { usaExt = true; return ext.replace(/^\./, ""); }
    if (tok.startsWith("n")) return width ? String(num).padStart(Number(width), "0") : String(num);
    const d = item.data ? new Date(item.data) : null;
    return d ? formatPatternDate(d, fmt || "YYYY-MM-DD") : "";
  });
  return { nom: out, usaExt };
}

/**
 * Rebutja expressions regulars amb risc de backtracking catastròfic (ReDoS):
 * quantificadors niuats ("(a+)+", "(a*)*", "(a|a)+"...) i referències enrere.
 * Heurística conservadora: prefereix rebutjar un patró vàlid que penjar el servidor.
 */
export function unsafeRegexReason(src: string): string | null {
  if (src.length > MAX_FIND_LEN) return "Expressió regular massa llarga";
  if (/\\[1-9]|\\k</.test(src)) return "No s'admeten referències enrere a l'expressió regular";
  // Grup que conté un quantificador i que al seu torn va quantificat
  if (/\([^()]*[+*}][^()]*\)\s*[+*{]/.test(src)) return "Expressió regular massa complexa (quantificadors niuats)";
  if (/\([^()]*\|[^()]*\)\s*[+*{]/.test(src)) return "Expressió regular massa complexa (alternatives repetides)";
  return null;
}

/** Construeix la funció de cerca/substitució (o un error de validació). */
export function buildReplacer(opts: BulkRenameOptions): { fn: (s: string) => string } | { error: string } {
  const cerca = opts.cerca ?? "";
  const subst = opts.substitueix ?? "";
  if (!cerca) return { fn: (s) => s };
  if (cerca.length > MAX_FIND_LEN || subst.length > MAX_PATTERN_LEN) return { error: "Text de cerca massa llarg" };
  const flags = opts.majuscules ? "g" : "gi";
  if (opts.regex) {
    const unsafe = unsafeRegexReason(cerca);
    if (unsafe) return { error: unsafe };
    let re: RegExp;
    try { re = new RegExp(cerca, flags); } catch { return { error: "Expressió regular no vàlida" }; }
    return { fn: (s) => s.replace(re, subst) };
  }
  const escaped = cerca.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(escaped, flags);
  // Substitució literal (sense interpretar $1, $&...)
  return { fn: (s) => s.replace(re, () => subst) };
}

/** Valida les opcions (independentment dels elements). */
export function validateRenameOptions(opts: BulkRenameOptions): string | null {
  if (opts.patro !== undefined && typeof opts.patro !== "string") return "Patró no vàlid";
  if ((opts.patro ?? "").length > MAX_PATTERN_LEN) return "Patró massa llarg";
  if (opts.cerca !== undefined && typeof opts.cerca !== "string") return "Text de cerca no vàlid";
  if (opts.substitueix !== undefined && typeof opts.substitueix !== "string") return "Text de substitució no vàlid";
  if (opts.inici !== undefined && (!Number.isSafeInteger(opts.inici) || opts.inici < 0 || opts.inici > 1_000_000)) {
    return "Número inicial no vàlid";
  }
  const r = buildReplacer(opts);
  if ("error" in r) return r.error;
  return null;
}

const lc = (s: string) => s.toLocaleLowerCase("ca");

/** "informe.pdf" + 2 → "informe (2).pdf" */
function withSuffix(nom: string, tipus: "FITXER" | "CARPETA", k: number): string {
  const { base, ext } = splitExt(nom, tipus);
  return `${base} (${k})${ext}`;
}

/**
 * Calcula els noms nous d'un lot. `siblingNames`: parentId ("" = arrel) →
 * noms (qualsevol majúscula) dels germans que NO formen part del lot.
 * Els elements del lot que no canvien reserven el seu nom actual.
 */
export function computeBulkRename(
  items: readonly BulkRenameItem[],
  opts: BulkRenameOptions,
  siblingNames: ReadonlyMap<string, Iterable<string>> = new Map()
): BulkRenameResult[] {
  const optErr = validateRenameOptions(opts);
  const replacer = buildReplacer(opts);
  const patro = (opts.patro ?? "").trim() ? (opts.patro as string) : "{nom}";
  const inici = opts.inici ?? 1;

  // Noms ocupats per carpeta pare (minúscules)
  const taken = new Map<string, Set<string>>();
  const takenFor = (parentId: string | null | undefined) => {
    const key = parentId ?? "";
    let set = taken.get(key);
    if (!set) {
      set = new Set(Array.from(siblingNames.get(key) ?? [], lc));
      taken.set(key, set);
    }
    return set;
  };

  // 1a passada: noms candidats
  type Draft = { item: BulkRenameItem; error: string } | { item: BulkRenameItem; candidate: string };
  const drafts = items.map((item, i): Draft => {
    if (optErr || "error" in replacer) return { item, error: optErr ?? "Opcions no vàlides" };
    const { nom: fromPattern, usaExt } = applyPattern(patro, item, i, inici);
    const { ext } = splitExt(item.nom, item.tipus);
    // Cerca/substitueix sobre el nom sense extensió (si l'extensió no la posa el patró)
    let candidate: string;
    if (usaExt || !ext) candidate = replacer.fn(fromPattern);
    else {
      const base = replacer.fn(fromPattern).trim();
      if (!base) return { item, error: "El nom no pot quedar buit" };
      candidate = base + ext;
    }
    candidate = candidate.trim();
    const err = validateNodeName(candidate, item.tipus);
    if (err) return { item, error: err };
    return { item, candidate };
  });

  // Els que no canvien (o fallen) conserven el seu nom: el reserven primer
  for (const d of drafts) {
    if (!("candidate" in d) || d.candidate === d.item.nom) takenFor(d.item.parentId).add(lc(d.item.nom));
  }

  return drafts.map((d) => {
    if (!("candidate" in d)) {
      return { id: d.item.id, antic: d.item.nom, nou: null, canvia: false, error: d.error };
    }
    const set = takenFor(d.item.parentId);
    if (d.candidate === d.item.nom) return { id: d.item.id, antic: d.item.nom, nou: d.item.nom, canvia: false };
    let finalNom = d.candidate;
    let colisio = false;
    // Un canvi només de majúscules del mateix element no és una col·lisió
    const own = lc(d.item.nom);
    for (let k = 2; set.has(lc(finalNom)) && lc(finalNom) !== own; k++) {
      finalNom = withSuffix(d.candidate, d.item.tipus, k);
      colisio = true;
      if (k > 9999) break;
    }
    if (finalNom.length > MAX_FILENAME_LENGTH) {
      return { id: d.item.id, antic: d.item.nom, nou: null, canvia: false, error: "Nom massa llarg (màxim 255 caràcters)" };
    }
    set.add(lc(finalNom));
    return { id: d.item.id, antic: d.item.nom, nou: finalNom, canvia: finalNom !== d.item.nom, ...(colisio ? { colisio } : {}) };
  });
}
