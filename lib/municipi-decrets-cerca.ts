/**
 * Cerca IA sobre els decrets d'alcaldia — contracte i part pura (client + servidor).
 *
 * Pensada per a preguntes quantitatives i de tendència ("quants decrets van
 * sobre robatoris amb violència", "quant s'ha gastat en festes el 2026",
 * "quina problemàtica creix més", "quines empreses reben més contractes menors"):
 *
 *  1. Entendre: el model converteix la pregunta en un criteri verificable
 *     (tipus de resposta, categories, paraules clau, dates, agrupació).
 *  2. Candidats: similitud semàntica (embeddings habituals de Clio) sobre TOTS
 *     els decrets de l'espai ∪ coincidències literals (títol, resum, temes,
 *     fets, beneficiaris) ∪ categories, filtrats per dates.
 *  3. Verificació: el model revisa els candidats per lots de fitxes compactes i
 *     retorna només els que compleixen el criteri → recompte exacte (verificat).
 *  4. Agregació determinista (comptes per període/categoria, €, beneficiaris) i
 *     tendències a partir dels camps estructurats de l'anàlisi.
 *  5. Resposta redactada pel model amb les xifres del pas 4 i cites [REF:id].
 *
 * POST {apiBase}/decrets/cerca-ia  body { query }  → NDJSON (CercaDecretsEvent)
 */

import { categoriaInfo, CATEGORIA_IDS, normalitzaCategoria, normalitzaText, fmtEuros, type AnalisiDecretIA, type CategoriaDecret } from "./municipi-decrets-ia";
import { cosineSimilarity } from "./vector-math";
import { isoDia, type AgruparPer, type FilaDecret, type GrupCompte, type BeneficiariAgregat, type Tendencia } from "./municipi-decrets-stats";

// ─── Contracte ────────────────────────────────────────────────────────────────

export const TIPUS_CONSULTA = ["RECOMPTE", "TENDENCIA", "LLISTA", "IMPORT", "RESPOSTA"] as const;
export type TipusConsulta = (typeof TIPUS_CONSULTA)[number];

export interface EntesaConsulta {
  tipus: TipusConsulta;
  /** Què fa que un decret coincideixi (verificable decret a decret) */
  criteri: string;
  semanticQuery: string;
  paraulesClau: string[];
  categories: CategoriaDecret[];
  desde: string | null; // YYYY-MM-DD
  fins: string | null;
  agruparPer: AgruparPer | null;
}

export interface DecretHit {
  id: string;
  titol: string;
  numero: string | null;
  data: string;
  categoria: string | null;
  importTotal: number | null;
  rellevancia: number | null;
  numAlertes: number;
  resum: string | null;
  /** 0..1 (similitud combinada) */
  score: number;
  /** Confirmat pel model en la verificació */
  verificat: boolean;
}

export interface EstadistiquesCerca {
  /** Decrets que compleixen el criteri (verificats si `verificat`) */
  total: number;
  euros: number;
  verificat: boolean;
  /** Candidats revisats pel model / candidats totals */
  revisats: number;
  candidats: number;
  /** Decrets de l'espai considerats (després del filtre de dates) */
  universe: number;
  agruparPer: AgruparPer | null;
  grups: GrupCompte[];
  topBeneficiaris: Pick<BeneficiariAgregat, "clau" | "nom" | "n" | "euros" | "contractesMenors" | "riscFraccionament">[];
  tendencies: Tendencia[];
  finestres: { recent: [string, string]; anterior: [string, string] } | null;
}

export type PasCerca = "understanding" | "searching" | "verifying" | "aggregating" | "interpreting";

export type CercaDecretsEvent =
  | { type: "step"; step: PasCerca; msg: string; progres?: { fet: number; total: number } }
  | { type: "understood"; entesa: EntesaConsulta; model: string }
  | { type: "stats"; stats: EstadistiquesCerca }
  | { type: "hits"; hits: DecretHit[] }
  | { type: "done"; answer: string; hits: DecretHit[]; stats: EstadistiquesCerca | null }
  | { type: "error"; msg: string };

export const PREGUNTES_EXEMPLE = [
  "Quina és la problemàtica més creixent que reflecteixen els decrets?",
  "Quants decrets van sobre robatoris o furts amb violència?",
  "Quant s'ha gastat en festes el 2026?",
  "Quines empreses reben més contractes menors?",
  "Hi ha indicis de fraccionament de contractes?",
  "Quins decrets d'urgència s'han signat aquest any i per què?",
];

// ─── Pas 1: entendre ──────────────────────────────────────────────────────────

export function promptEntendre(avui: string): string {
  return `Ets l'analitzador de consultes d'un cercador sobre els DECRETS D'ALCALDIA d'un ajuntament català. Cada decret té una anàlisi estructurada: categoria, temes, imports, beneficiaris, contracte menor, fets (furts, robatoris, ocupacions, incivisme, accidents...), alertes i rellevància. Avui és ${avui}.

Respon ÚNICAMENT amb un objecte JSON:
{
  "tipus": "RECOMPTE (quants...) | TENDENCIA (què creix, evolució, problemàtica creixent) | LLISTA (quins decrets...) | IMPORT (quant s'ha gastat/pagat...) | RESPOSTA (pregunta oberta)",
  "criteri": "condició precisa i verificable que ha de complir un decret per comptar (en català)",
  "semanticQuery": "la consulta ampliada amb sinònims i conceptes relacionats (1-2 frases)",
  "paraulesClau": ["fins a 10 paraules o arrels per a cerca literal, incloent sinònims (p. ex. 'furt', 'robatori', 'sostracció')"],
  "categories": ["categories pertinents d'aquesta llista, o [] si no n'hi ha cap clara: ${CATEGORIA_IDS.join(", ")}"],
  "desde": "YYYY-MM-DD o null",
  "fins": "YYYY-MM-DD o null",
  "agruparPer": "mes | trimestre | any | categoria | beneficiari | null"
}

Exemples:
- "quant s'ha gastat en festes el 2026" → {"tipus":"IMPORT","criteri":"El decret aprova o adjudica despesa per a festes, festa major o actes festius","categories":["CULTURA_ESPORTS_FESTES"],"paraulesClau":["festa","festes","festa major","revetlla","concert","pirotècnia"],"desde":"2026-01-01","fins":"2026-12-31","agruparPer":"mes",...}
- "quants van sobre robatoris o furts amb violència" → {"tipus":"RECOMPTE","criteri":"El decret tracta d'un furt o robatori, especialment amb violència o intimidació","categories":["SEGURETAT_CIUTADANA","SANCIONS"],"paraulesClau":["robatori","furt","violència","intimidació","sostracció"],"agruparPer":"mes",...}
- "quines empreses reben més contractes menors" → {"tipus":"LLISTA","criteri":"Contracte menor adjudicat a una empresa","categories":["CONTRACTACIO"],"agruparPer":"beneficiari",...}
- "quina és la problemàtica més creixent" → {"tipus":"TENDENCIA","criteri":"","categories":[],"agruparPer":"mes",...}`;
}

function strArr(v: unknown, max: number): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && !!x.trim()).map((x) => x.trim()).slice(0, max) : [];
}

function diaValid(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const m = v.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return /^\d{4}$/.test(v) ? `${v}-01-01` : null;
  return v;
}

/** Normalitza la interpretació del model (o en fa una de mínima si no n'hi ha). */
export function parseEntesa(json: Record<string, unknown> | null, query: string): EntesaConsulta {
  const o = json ?? {};
  const tipus = typeof o.tipus === "string" && (TIPUS_CONSULTA as readonly string[]).includes(o.tipus.toUpperCase()) ? (o.tipus.toUpperCase() as TipusConsulta) : "RESPOSTA";
  const categories = Array.from(new Set(strArr(o.categories, 6).map(normalitzaCategoria).filter((c) => c !== "ALTRES")));
  let desde = diaValid(o.desde);
  let fins = diaValid(o.fins);
  if (fins && /^\d{4}-01-01$/.test(fins) && typeof o.fins === "string" && /^\d{4}$/.test(o.fins)) fins = `${o.fins}-12-31`;
  if (desde && fins && desde > fins) [desde, fins] = [fins, desde];
  const ag = typeof o.agruparPer === "string" ? o.agruparPer.toLowerCase() : null;
  const agruparPer = ag && ["mes", "trimestre", "any", "categoria", "beneficiari"].includes(ag) ? (ag as AgruparPer) : null;
  const paraules = strArr(o.paraulesClau, 12);
  return {
    tipus,
    criteri: typeof o.criteri === "string" && o.criteri.trim() ? o.criteri.trim().slice(0, 400) : query,
    semanticQuery: typeof o.semanticQuery === "string" && o.semanticQuery.trim() ? o.semanticQuery.trim().slice(0, 500) : query,
    paraulesClau: paraules.length ? paraules : paraulesDeConsulta(query),
    categories,
    desde,
    fins,
    agruparPer,
  };
}

const STOP = new Set(
  "quin quina quins quines quant quanta quants quantes que què com on qui per amb sense els les del dels una uns unes van han hem són sobre aquest aquesta aquests decrets decret ajuntament reflecteixen".split(" ")
);

/** Paraules significatives de la consulta (sense accents ni mots buits). */
export function paraulesDeConsulta(q: string): string[] {
  return Array.from(new Set(normalitzaText(q).split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !STOP.has(w)))).slice(0, 10);
}

// ─── Pas 2: candidats ─────────────────────────────────────────────────────────

export interface FilaCerca extends FilaDecret {
  resum: string | null;
  tags: string[];
  embedding: number[] | null;
}

export interface Candidat {
  fila: FilaCerca;
  score: number;
  sim: number;
  literal: number;
  perCategoria: boolean;
}

export function dinsDates(data: Date | string, desde: string | null, fins: string | null): boolean {
  const d = isoDia(data);
  return (!desde || d >= desde) && (!fins || d <= fins);
}

/** Text normalitzat on es busquen les paraules clau. */
export function textLiteral(f: FilaCerca): string {
  const a = f.ia;
  return normalitzaText(
    [
      f.titol, f.resum, ...(f.tags ?? []), ...(f.temesPrincipals ?? []),
      a?.subcategoria, ...(a?.fets ?? []).map((x) => `${x.tipus} ${x.descripcio}`),
      ...(a?.beneficiaris ?? []).map((b) => b.nom), a?.procediment, ...(a?.ubicacions ?? []),
    ]
      .filter(Boolean)
      .join(" | ")
  );
}

const CLASSES_ACCENTS: Record<string, string> = {
  a: "[aàáâä]", e: "[eèéêë]", i: "[iìíîï]", o: "[oòóôö]", u: "[uùúûü]", c: "[cç]", n: "[nñ]",
};

/**
 * Patró POSIX (Postgres `~*`) que troba un terme normalitzat (normalitzaText)
 * dins del text original, sense distingir accents, majúscules ni la ela
 * geminada: "violencia" troba "Violència", "collaboracio" troba "col·laboració".
 * Serveix per preseleccionar a la BD els candidats literals (després es
 * confirmen amb textLiteral).
 */
export function patroAccents(terme: string): string {
  const t = normalitzaText(terme);
  let out = "";
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (ch === "l" && t[i + 1] === "l") {
      out += "l[·.]?l";
      i++;
    } else if (CLASSES_ACCENTS[ch]) out += CLASSES_ACCENTS[ch];
    else if (/\s/.test(ch)) out += "[[:space:][:punct:]]+";
    else if (/[a-z0-9]/.test(ch)) out += ch;
    else out += `\\${ch}`;
  }
  return out;
}

/**
 * Llindar adaptatiu de similitud: depèn de la distribució (cada model
 * d'embeddings té una escala diferent). Es queda amb els que destaquen
 * (mitjana + 1 desviació) i a prop del millor.
 */
export function llindarAdaptatiu(sims: number[]): number {
  if (!sims.length) return 1;
  const n = sims.length;
  const mitjana = sims.reduce((s, x) => s + x, 0) / n;
  const desv = Math.sqrt(sims.reduce((s, x) => s + (x - mitjana) ** 2, 0) / n);
  const max = sims.reduce((m, x) => (x > m ? x : m), -1);
  return llindarDeEstadistics(mitjana, desv, max);
}

/** El mateix llindar a partir dels estadístics (calculats en línia, sense guardar les similituds). */
export function llindarDeEstadistics(mitjana: number, desviacio: number, max: number): number {
  return Math.min(max, Math.max(mitjana + desviacio, max - 0.18));
}

/**
 * Candidats d'una consulta: semàntics (llindar adaptatiu + els `minSemantics`
 * millors), literals (paraules clau) i per categoria, dins de les dates.
 */
export function seleccionarCandidats(
  files: FilaCerca[],
  entesa: EntesaConsulta,
  qEmb: number[] | null,
  opts: { max?: number; minSemantics?: number } = {}
): { candidats: Candidat[]; universe: number } {
  const max = opts.max ?? 400;
  const minSem = opts.minSemantics ?? 25;
  const univers = files.filter((f) => dinsDates(f.data, entesa.desde, entesa.fins));
  const termes = Array.from(new Set(entesa.paraulesClau.map(normalitzaText).filter((t) => t.length >= 3)));
  const cats = new Set<string>(entesa.categories);

  const sims = univers.map((f) => (qEmb && f.embedding?.length ? cosineSimilarity(qEmb, f.embedding) : 0));
  const ambEmb = sims.filter((_, i) => qEmb && univers[i].embedding?.length);
  const llindar = qEmb && ambEmb.length ? llindarAdaptatiu(ambEmb) : Infinity;
  const topSem = new Set(
    sims
      .map((s, i) => ({ s, i }))
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s)
      .slice(0, minSem)
      .map((x) => x.i)
  );

  const out: Candidat[] = [];
  univers.forEach((f, i) => {
    const text = termes.length ? textLiteral(f) : "";
    const literal = termes.filter((t) => text.includes(t)).length;
    const perCategoria = cats.size > 0 && !!f.categoria && cats.has(f.categoria);
    const sim = sims[i];
    const semantic = sim >= llindar || topSem.has(i);
    if (!semantic && !literal && !perCategoria) return;
    const score = Math.max(0, sim) + Math.min(0.3, 0.1 * literal) + (perCategoria ? 0.15 : 0);
    out.push({ fila: f, score, sim, literal, perCategoria });
  });
  out.sort((a, b) => b.score - a.score);
  return { candidats: out.slice(0, max), universe: univers.length };
}

// ─── Pas 3: verificació ───────────────────────────────────────────────────────

export const SYSTEM_VERIFICAR = `Ets un verificador rigorós. Reps un CRITERI i una llista de fitxes de decrets d'alcaldia (ID entre claudàtors). Decideix, decret a decret, quins compleixen el criteri segons la informació de la fitxa (no suposis el que no hi consta).

Respon ÚNICAMENT amb un JSON: {"ids": ["id1", "id2", ...]} amb els ID que SÍ el compleixen ([] si cap).`;

/** Fitxa compacta d'un decret per a la verificació (una línia, ~300-600 caràcters). */
export function fitxaCompacta(f: FilaCerca): string {
  const a = f.ia;
  const parts = [
    `[${f.id}]`,
    isoDia(f.data),
    a ? categoriaInfo(a.categoria).label + (a.subcategoria ? ` / ${a.subcategoria}` : "") : f.categoria ?? "sense analitzar",
    f.titol.slice(0, 160),
  ];
  const resum = (a?.resum || f.resum || "").replace(/\s+/g, " ").slice(0, 260);
  if (resum) parts.push(`Resum: ${resum}`);
  if (a?.fets.length) parts.push(`Fets: ${a.fets.slice(0, 4).map((x) => `${x.tipus}${x.descripcio ? ` (${x.descripcio.slice(0, 80)})` : ""}`).join("; ")}`);
  const ben = a?.beneficiaris.filter((b) => b.tipus !== "PERSONA_FISICA").slice(0, 3).map((b) => b.nom);
  if (ben?.length) parts.push(`Beneficiaris: ${ben.join(", ")}`);
  if (a?.contracteMenor) parts.push("Contracte menor");
  if (a?.urgencia) parts.push("Urgència");
  const imp = f.importTotal ?? a?.importTotal;
  if (imp != null) parts.push(`Import: ${fmtEuros(imp, 2)}`);
  return parts.join(" | ");
}

export function promptVerificar(criteri: string, lot: FilaCerca[]): string {
  return `CRITERI: ${criteri}\n\nFITXES (${lot.length}):\n${lot.map(fitxaCompacta).join("\n")}\n\nRetorna {"ids": [...]} amb els que compleixen el criteri.`;
}

/** Ids verificats (només els que eren al lot: el model no pot afegir-ne). */
export function parseIdsVerificats(json: Record<string, unknown> | null, valids: string[]): string[] {
  const ok = new Set(valids);
  const ids = Array.isArray(json?.ids) ? (json!.ids as unknown[]) : [];
  return Array.from(new Set(ids.filter((x): x is string => typeof x === "string").map((x) => x.replace(/^\[|\]$/g, "").trim()).filter((x) => ok.has(x))));
}

export function trossos<T>(arr: T[], mida: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += mida) out.push(arr.slice(i, i + mida));
  return out;
}

// ─── Pas 5: resposta ──────────────────────────────────────────────────────────

export const SYSTEM_RESPOSTA = `Ets un analista municipal rigorós que assessora regidors i assessors de l'oposició sobre els decrets d'alcaldia d'un ajuntament. Respon en CATALÀ.

REGLES:
1. Les XIFRES (recomptes, imports, percentatges, rànquings) han de sortir EXCLUSIVAMENT de l'apartat "DADES CALCULADES". No en calculis ni n'inventis d'altres.
2. Quan el recompte és verificat, digues-ho ("N decrets verificats d'entre M candidats revisats"); si la cobertura és parcial, adverteix-ho.
3. Cita els decrets amb [REF:id] just després de l'afirmació (només ID dels decrets llistats).
4. Sigues concís: un paràgraf de resposta directa, després punts breus amb el detall (per període, empreses, exemples) i, si escau, una línia "Per fiscalitzar:" amb 1-2 accions.
5. Si no hi ha prou dades, digues-ho clarament. No facis valoracions partidistes; fets i dades.`;

export function contextResposta(
  query: string,
  entesa: EntesaConsulta,
  stats: EstadistiquesCerca | null,
  exemples: FilaCerca[]
): string {
  const l: string[] = [`PREGUNTA: ${query}`, `INTERPRETACIÓ: ${entesa.tipus} — ${entesa.criteri}`];
  if (entesa.desde || entesa.fins) l.push(`PERÍODE: ${entesa.desde ?? "inici"} — ${entesa.fins ?? "avui"}`);
  l.push("\nDADES CALCULADES:");
  if (stats) {
    l.push(
      `- Decrets que compleixen el criteri: ${stats.total}${stats.verificat ? ` (verificats un a un pel model; ${stats.revisats} candidats revisats de ${stats.candidats}; univers ${stats.universe} decrets)` : ` (estimació per similitud; univers ${stats.universe} decrets)`}`
    );
    if (stats.euros) l.push(`- Import total: ${fmtEuros(stats.euros, 2)}`);
    if (stats.grups.length) {
      l.push(`- Per ${stats.agruparPer}:`);
      for (const g of stats.grups.slice(0, 24)) l.push(`  · ${g.label}: ${g.n} decrets${g.euros ? `, ${fmtEuros(g.euros, 2)}` : ""}`);
    }
    if (stats.topBeneficiaris.length) {
      l.push("- Principals beneficiaris (persones jurídiques):");
      for (const b of stats.topBeneficiaris.slice(0, 10))
        l.push(`  · ${b.nom}: ${b.n} decrets, ${fmtEuros(b.euros, 2)}, ${b.contractesMenors} contractes menors${b.riscFraccionament ? " — RISC DE FRACCIONAMENT" : ""}`);
    }
    if (stats.tendencies.length && stats.finestres) {
      l.push(`- Tendències (decrets ${stats.finestres.recent[0]}…${stats.finestres.recent[1]} vs. ${stats.finestres.anterior[0]}…${stats.finestres.anterior[1]}):`);
      for (const t of stats.tendencies.slice(0, 12)) {
        const pct = t.creixement == null ? "nou" : `${t.creixement >= 0 ? "+" : ""}${Math.round(t.creixement * 100)} %`;
        l.push(`  · [${t.dimensio}] ${t.label}: ${t.anterior} → ${t.recent} (${pct})`);
      }
    }
  } else {
    l.push("- (sense agregació)");
  }
  l.push(`\nDECRETS (${exemples.length} exemples més rellevants; cita'ls amb [REF:id]):`);
  for (const f of exemples) l.push(fitxaCompacta(f).replace(/^\[([^\]]+)\]/, "ID: $1 |"));
  return l.join("\n");
}

// ─── Utilitats per a la UI ────────────────────────────────────────────────────

export function hitDe(c: { fila: FilaCerca; score: number }, verificat: boolean): DecretHit {
  const f = c.fila;
  return {
    id: f.id,
    titol: f.titol,
    numero: f.numero,
    data: isoDia(f.data),
    categoria: f.categoria,
    importTotal: f.importTotal,
    rellevancia: f.rellevancia,
    numAlertes: f.numAlertes,
    resum: (f.ia?.resum || f.resum || "").slice(0, 300) || null,
    score: Math.round(Math.min(1, c.score) * 1000) / 1000,
    verificat,
  };
}

export type { AnalisiDecretIA };
