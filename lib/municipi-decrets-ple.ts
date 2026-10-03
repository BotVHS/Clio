/**
 * Creuament dels decrets d'alcaldia amb els plens — part pura (sense BD).
 *
 *  1. Candidats: acords APROVATS del ple (anàlisis acceptades: `acords` i
 *     `punts` amb acord) i compromisos (MunicipiCompromis, qualsevol estat).
 *  2. Preselecció determinista: solapament lèxic (tokens normalitzats, pesats
 *     per IDF) + similitud d'embeddings quan n'hi ha → els ~12 acords i ~12
 *     compromisos més propers, amb una referència curta (A1…, C1…).
 *  3. El model omple `relacionsPle` només amb relacions reals (CONTRADIU,
 *     COMPLEIX, DESENVOLUPA, RELACIONAT); aquí es valida (referències
 *     inexistents fora) i se sincronitza l'alerta CONTRADIU_ACORD_PLE.
 *  4. Les relacions amb compromisos s'afegeixen al seu `seguiment` com a
 *     suggeriments IA (fase DECRET) — regla a `aplicarRelacioASeguiment`.
 *
 * La part de servidor (BD, embeddings, cua) és a municipi-decrets-ple-server.ts.
 */

import {
  REGLES_RELACIONS_PLE,
  TIPUS_RELACIO_PLE,
  TIPUS_RELACIO_PLE_LABEL,
  normalitzaText,
  type AlertaIA,
  type AnalisiDecretIA,
  type TipusRelacioPle,
} from "./municipi-decrets-ia";
import { normalitzaAnalisi, type EntradaSeguiment, type EstatCompromis } from "./municipi-plens-ia";

export type RelacioPle = AnalisiDecretIA["relacionsPle"][number];

// ─── Candidats ────────────────────────────────────────────────────────────────

export interface CandidatPle {
  tipus: "ACORD" | "COMPROMIS";
  /** Clau estable: `${pleId}#a3` / `${pleId}#p5` (acords) o l'id del compromís */
  clau: string;
  pleId: string;
  compromisId: string | null;
  /** Data del ple (YYYY-MM-DD) */
  data: string | null;
  /** Títol del punt o tema del compromís */
  titol: string | null;
  /** Text de l'acord o del compromís */
  text: string;
  /** Estat del compromís */
  estat: string | null;
  numero: number | null;
}

/** Candidat preseleccionat, amb la referència curta del prompt (A1…, C1…). */
export interface CandidatRef extends CandidatPle {
  ref: string;
  score: number;
}

export interface PleAmbAnalisi {
  id: string;
  titol: string | null;
  dataPle: Date | string | null;
  periodeAny?: number | null;
  periodeMes?: number | null;
  analisi: unknown;
}

function diaDe(d: Date | string | null | undefined): string | null {
  if (!d) return null;
  const s = typeof d === "string" ? d : d.toISOString();
  return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null;
}

function dataPle(p: PleAmbAnalisi): string | null {
  return diaDe(p.dataPle) ?? (p.periodeAny && p.periodeMes ? `${p.periodeAny}-${String(p.periodeMes).padStart(2, "0")}-01` : null);
}

const clauText = (s: string) => normalitzaText(s).replace(/[^a-z0-9]+/g, " ").trim().slice(0, 160);

/**
 * Acords aprovats d'un ple a partir de la seva anàlisi acceptada: els punts amb
 * acord (votació APROVAT o sense votació registrada) i la llista `acords`
 * (sense duplicar els que ja surten als punts).
 */
export function extreureAcordsPle(p: PleAmbAnalisi): CandidatPle[] {
  const n = normalitzaAnalisi(p.analisi);
  if (!n) return [];
  const a = n.analisi;
  const data = dataPle(p);
  const out: CandidatPle[] = [];
  const vistos = new Set<string>();
  (a.punts ?? []).forEach((pt, i) => {
    const acord = pt.acord?.trim();
    if (!acord) return;
    const resultat = pt.votacio?.resultat;
    if (resultat && resultat !== "APROVAT") return;
    const k = clauText(acord);
    if (!k || vistos.has(k)) return;
    vistos.add(k);
    out.push({ tipus: "ACORD", clau: `${p.id}#p${i}`, pleId: p.id, compromisId: null, data, titol: pt.titol ?? null, text: acord, estat: null, numero: null });
  });
  // Votacions rebutjades: els `acords` que hi corresponen no són acords aprovats
  const rebutjats = new Set(
    [...(a.votacions ?? []).filter((v) => v.resultat !== "APROVAT").map((v) => clauText(v.punt)),
     ...(a.punts ?? []).filter((pt) => pt.votacio && pt.votacio.resultat !== "APROVAT").map((pt) => clauText(pt.titol))]
  );
  (a.acords ?? []).forEach((ac, i) => {
    const text = ac.text?.trim();
    if (!text) return;
    const k = clauText(text);
    if (!k || vistos.has(k)) return;
    if (ac.punt && rebutjats.has(clauText(ac.punt))) return;
    vistos.add(k);
    out.push({ tipus: "ACORD", clau: `${p.id}#a${i}`, pleId: p.id, compromisId: null, data, titol: ac.punt?.trim() || null, text, estat: null, numero: null });
  });
  return out;
}

export function candidatDeCompromis(k: {
  id: string;
  numero: number;
  pleId: string;
  text: string;
  tema: string | null;
  estat: string;
  dataPle?: Date | string | null;
}): CandidatPle {
  return {
    tipus: "COMPROMIS", clau: k.id, pleId: k.pleId, compromisId: k.id, data: diaDe(k.dataPle ?? null),
    titol: k.tema, text: k.text, estat: k.estat, numero: k.numero,
  };
}

/** Text del candidat per a l'embedding (i per a la memòria cau). */
export function textCandidat(c: CandidatPle): string {
  return [c.titol, c.text].filter(Boolean).join(". ").slice(0, 1200);
}

// ─── Puntuació ────────────────────────────────────────────────────────────────

const STOP = new Set(
  (
    "aquest aquesta aquests aquestes aquell aquella altres altre amb sense sobre entre també perquè però doncs mentre segons cada molt molta molts moltes " +
    "tots totes tota tant tanta quan quin quina quins quines dels les els una uns unes per pels que qui com on han hem heu són seran sigui siguin " +
    "ajuntament municipal municipals decret decrets alcaldia alcalde alcaldessa regidor regidora regidoria acord acords aprovar aprova aprovacio " +
    "ple plens punt punts resolc resolucio primer segon tercer quart article d'acord donar compte notificar interessat interessats expedient " +
    "the and data dia mes any anys euros import"
  ).split(" ")
);

/** Arrel simple (prefix de 6 lletres): prou per a plurals i flexió en català. */
function arrel(w: string): string {
  return w.length > 6 ? w.slice(0, 6) : w;
}

/** Tokens significatius normalitzats (sense accents, ni mots buits, ni números). */
export function tokensClau(text: string | null | undefined): Set<string> {
  const out = new Set<string>();
  for (const w of normalitzaText(text).split(/[^a-z0-9]+/)) {
    if (w.length < 4 || /^\d+$/.test(w) || STOP.has(w)) continue;
    out.add(arrel(w));
  }
  return out;
}

export interface DecretCreuament {
  titol: string;
  resum?: string | null;
  temes?: string[];
  etiquetes?: string[];
  /** Inici del text (si encara no hi ha resum) */
  extracte?: string | null;
  /** YYYY-MM-DD o Date: els plens posteriors al decret no hi poden tenir relació */
  data?: Date | string | null;
}

export function textDecretCreuament(d: DecretCreuament): string {
  return [d.titol, d.resum, ...(d.temes ?? []), ...(d.etiquetes ?? []), d.resum ? null : d.extracte?.slice(0, 2500)]
    .filter(Boolean)
    .join(" \n ");
}

export interface CandidatPuntuat {
  c: CandidatPle;
  lexic: number;
  /** Similitud de cosinus (null sense embeddings) */
  sim: number | null;
  score: number;
}

function cos(a: ArrayLike<number>, b: ArrayLike<number>): number {
  const n = Math.min(a.length, b.length);
  if (!n) return 0;
  let d = 0, na = 0, nb = 0;
  for (let i = 0; i < n; i++) {
    d += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na && nb ? d / Math.sqrt(na * nb) : 0;
}

/**
 * Puntua cada candidat contra el decret:
 *  - lèxic: cosinus de conjunts de tokens pesats per IDF (sobre els candidats),
 *    0..1;
 *  - semàntic (si hi ha embeddings del decret i del candidat): similitud
 *    relativa a la distribució dels candidats ((sim − mitjana) / (màx − mitjana)),
 *    perquè cada model d'embeddings té una escala diferent;
 *  - score = 0,55·lèxic + 0,45·semàntic (o només lèxic).
 * Exclou els candidats de plens posteriors al decret.
 */
export function puntuarCandidatsPle(
  decret: DecretCreuament,
  candidats: CandidatPle[],
  opts: { embDecret?: ArrayLike<number> | null; embs?: Map<string, ArrayLike<number>> } = {}
): CandidatPuntuat[] {
  const dataDecret = diaDe(decret.data ?? null);
  const valids = candidats.filter((c) => !dataDecret || !c.data || c.data <= dataDecret);
  if (!valids.length) return [];

  const tD = tokensClau(textDecretCreuament(decret));
  const tC = valids.map((c) => tokensClau(textCandidat(c)));
  const df = new Map<string, number>();
  for (const s of tC) for (const t of Array.from(s)) df.set(t, (df.get(t) ?? 0) + 1);
  const N = valids.length;
  const w = (t: string) => Math.log(1 + N / (df.get(t) ?? 0.5));
  let normD = 0;
  for (const t of Array.from(tD)) normD += w(t) ** 2;
  normD = Math.sqrt(normD);

  const sims: (number | null)[] = valids.map((c) => {
    const e = opts.embs?.get(c.clau);
    return opts.embDecret && e ? cos(opts.embDecret, e) : null;
  });
  const ambSim = sims.filter((s): s is number => s != null);
  const mitjana = ambSim.length ? ambSim.reduce((s, x) => s + x, 0) / ambSim.length : 0;
  const max = ambSim.length ? Math.max(...ambSim) : 0;

  return valids.map((c, i) => {
    let comu = 0, normC = 0;
    for (const t of Array.from(tC[i])) {
      const x = w(t) ** 2;
      normC += x;
      if (tD.has(t)) comu += x;
    }
    const lexic = normD && normC ? comu / (normD * Math.sqrt(normC)) : 0;
    const sim = sims[i];
    const rel = sim != null && ambSim.length >= 2 && max > mitjana ? Math.max(0, (sim - mitjana) / (max - mitjana)) : sim != null && ambSim.length === 1 ? Math.max(0, sim) : 0;
    const score = sim != null ? 0.55 * lexic + 0.45 * rel : lexic;
    return { c, lexic: Math.round(lexic * 1000) / 1000, sim, score: Math.round(score * 1000) / 1000 };
  });
}

/**
 * Els millors acords i compromisos (per separat), amb un mínim de rellevància:
 * cal alguna coincidència lèxica o una similitud semàntica clarament alta.
 */
export function seleccionarCandidatsPle(
  puntuats: CandidatPuntuat[],
  opts: { maxAcords?: number; maxCompromisos?: number; minScore?: number } = {}
): CandidatRef[] {
  const min = opts.minScore ?? 0.06;
  const ok = puntuats
    .filter((p) => p.score >= min && (p.lexic > 0.03 || (p.sim != null && p.score >= 0.3)))
    .sort((a, b) => b.score - a.score || (b.c.data ?? "").localeCompare(a.c.data ?? ""));
  const acords = ok.filter((p) => p.c.tipus === "ACORD").slice(0, opts.maxAcords ?? 12);
  const compromisos = ok.filter((p) => p.c.tipus === "COMPROMIS").slice(0, opts.maxCompromisos ?? 12);
  return [
    ...acords.map((p, i) => ({ ...p.c, ref: `A${i + 1}`, score: p.score })),
    ...compromisos.map((p, i) => ({ ...p.c, ref: `C${i + 1}`, score: p.score })),
  ];
}

const curt = (s: string | null | undefined, n: number) => {
  const t = (s ?? "").replace(/\s+/g, " ").trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};

/** Bloc del prompt amb els candidats (una línia compacta per candidat). */
export function blocCandidatsPle(sel: CandidatRef[]): string {
  if (!sel.length) return "ACORDS DEL PLE I COMPROMISOS CANDIDATS: cap de rellevant (\"relacionsPle\": []).";
  const l: string[] = [];
  const acords = sel.filter((c) => c.tipus === "ACORD");
  const comp = sel.filter((c) => c.tipus === "COMPROMIS");
  if (acords.length) {
    l.push("ACORDS APROVATS PEL PLE (candidats preseleccionats per Clio; la majoria NO hi tindran relació):");
    for (const c of acords) l.push(`[${c.ref}] ${c.data ?? "s/d"}${c.titol ? ` · ${curt(c.titol, 140)}` : ""} · Acord: ${curt(c.text, 420)}`);
  }
  if (comp.length) {
    l.push("COMPROMISOS DEL GOVERN EN PLENS (candidats preseleccionats; la majoria NO hi tindran relació):");
    for (const c of comp)
      l.push(`[${c.ref}] Compromís #${c.numero ?? "?"} · ple ${c.data ?? "s/d"} · estat ${c.estat ?? "?"}${c.titol ? ` · ${curt(c.titol, 80)}` : ""} · ${curt(c.text, 420)}`);
  }
  return l.join("\n");
}

// ─── Validació de la sortida del model ───────────────────────────────────────

const ORDRE_RELACIO: Record<TipusRelacioPle, number> = { CONTRADIU: 4, COMPLEIX: 3, DESENVOLUPA: 2, RELACIONAT: 1 };

function relacioDe(v: unknown): TipusRelacioPle | null {
  if (typeof v !== "string") return null;
  const k = normalitzaText(v).toUpperCase().replace(/[^A-Z]+/g, "_").replace(/^_|_$/g, "");
  if ((TIPUS_RELACIO_PLE as readonly string[]).includes(k)) return k as TipusRelacioPle;
  if (/^CONTRA/.test(k)) return "CONTRADIU";
  if (/^COMPL/.test(k)) return "COMPLEIX";
  if (/^(DESENVOLUP|EXECUT)/.test(k)) return "DESENVOLUPA";
  if (/^RELACION/.test(k)) return "RELACIONAT";
  return null;
}

function trobarCandidat(r: Record<string, unknown>, sel: CandidatRef[]): CandidatRef | null {
  const ref = typeof r.ref === "string" ? r.ref.replace(/[\[\]\s]/g, "").toUpperCase() : null;
  if (ref) {
    const c = sel.find((x) => x.ref === ref);
    if (c) return c;
  }
  // El model a vegades torna l'id de Clio en lloc de la referència
  const cid = typeof r.compromisId === "string" ? r.compromisId.trim() : null;
  if (cid) {
    const c = sel.find((x) => x.compromisId === cid || x.ref === cid.toUpperCase());
    if (c) return c;
  }
  return null;
}

/**
 * Valida i normalitza `relacionsPle` del model contra els candidats enviats:
 * referències inexistents fora, una relació per candidat (la més forta),
 * CONTRADIU només amb explicació, gravetat només per a CONTRADIU.
 */
export function normalitzarRelacionsPle(raw: unknown, sel: CandidatRef[]): RelacioPle[] {
  if (!Array.isArray(raw) || !sel.length) return [];
  const perClau = new Map<string, RelacioPle & { _ordre: number }>();
  for (const x of raw) {
    if (!x || typeof x !== "object") continue;
    const r = x as Record<string, unknown>;
    const c = trobarCandidat(r, sel);
    if (!c) continue;
    const relacio = relacioDe(r.relacio ?? r.tipusRelacio);
    if (!relacio) continue;
    const explicacio = typeof r.explicacio === "string" ? r.explicacio.replace(/\s+/g, " ").trim().slice(0, 800) : "";
    if (relacio === "CONTRADIU" && explicacio.length < 20) continue;
    const g = typeof r.gravetat === "number" ? r.gravetat : parseInt(String(r.gravetat ?? ""), 10);
    const gravetat = relacio === "CONTRADIU" ? (Number.isFinite(g) ? Math.min(3, Math.max(1, Math.round(g))) : 2) : null;
    const nova = {
      tipus: c.tipus, relacio, pleId: c.pleId, compromisId: c.compromisId,
      referencia: curt(c.titol ? `${c.titol}: ${c.text}` : c.text, 600), explicacio, gravetat, _ordre: ORDRE_RELACIO[relacio],
    };
    const prev = perClau.get(c.clau);
    if (!prev || nova._ordre > prev._ordre) perClau.set(c.clau, nova);
  }
  return Array.from(perClau.values())
    .sort((a, b) => b._ordre - a._ordre)
    .slice(0, 12)
    .map((r): RelacioPle => ({
      tipus: r.tipus, relacio: r.relacio, pleId: r.pleId, compromisId: r.compromisId,
      referencia: r.referencia, explicacio: r.explicacio, gravetat: r.gravetat,
    }));
}

/** Garanteix una alerta CONTRADIU_ACORD_PLE per a cada contradicció validada (sense duplicar-les). */
export function sincronitzarAlertesContradiccio(alertes: AlertaIA[], relacions: RelacioPle[]): AlertaIA[] {
  const contradiccions = relacions.filter((r) => r.relacio === "CONTRADIU");
  const existents = alertes.filter((a) => a.tipus === "CONTRADIU_ACORD_PLE").length;
  const out = [...alertes];
  for (const r of contradiccions.slice(existents)) {
    out.push({
      tipus: "CONTRADIU_ACORD_PLE",
      descripcio: `Contradiu ${r.tipus === "ACORD" ? "un acord del ple" : "un compromís del govern"} («${curt(r.referencia, 160)}»): ${r.explicacio}`.slice(0, 500),
      gravetat: r.gravetat ?? 2,
    });
  }
  return out.slice(0, 12);
}

/** Aplica les relacions validades a una anàlisi (i n'ajusta les alertes). */
export function ambRelacionsPle(a: AnalisiDecretIA, relacions: RelacioPle[]): AnalisiDecretIA {
  return { ...a, relacionsPle: relacions, alertes: sincronitzarAlertesContradiccio(a.alertes, relacions) };
}

/**
 * Problemes greus de la sortida del model (per demanar-ne una correcció): camps
 * obligatoris absents, referències inexistents als candidats, CONTRADIU sense
 * explicació. Llista buida = vàlida.
 */
export function problemesSortida(json: Record<string, unknown> | null, sel: CandidatRef[], opts: { nomesRelacions?: boolean } = {}): string[] {
  if (!json) return ["La resposta no és un objecte JSON vàlid."];
  const p: string[] = [];
  if (!opts.nomesRelacions) {
    if (typeof json.resum !== "string" || json.resum.trim().length < 20) p.push('Falta "resum" (2-4 frases).');
    if (typeof json.titol !== "string" || !json.titol.trim()) p.push('Falta "titol".');
    if (typeof json.categoria !== "string" || !json.categoria.trim()) p.push('Falta "categoria" (un dels identificadors de la llista).');
    if (json.rellevancia == null || !Number.isFinite(Number(json.rellevancia))) p.push('"rellevancia" ha de ser un número de l\'1 al 5.');
    for (const k of ["beneficiaris", "imports", "alertes"]) if (json[k] != null && !Array.isArray(json[k])) p.push(`"${k}" ha de ser una llista.`);
  }
  const rel = json.relacionsPle;
  if (rel != null && !Array.isArray(rel)) p.push('"relacionsPle" ha de ser una llista.');
  if (Array.isArray(rel)) {
    const refs = new Set(sel.map((c) => c.ref));
    for (const x of rel) {
      const r = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
      const ref = typeof r.ref === "string" ? r.ref.replace(/[\[\]\s]/g, "").toUpperCase() : "";
      if (!refs.has(ref) && !(typeof r.compromisId === "string" && sel.some((c) => c.compromisId === r.compromisId))) {
        p.push(`relacionsPle: la referència "${String(r.ref ?? "")}" no existeix (només: ${Array.from(refs).join(", ") || "cap"}).`);
      } else if (!relacioDe(r.relacio)) {
        p.push(`relacionsPle ${ref}: "relacio" ha de ser ${TIPUS_RELACIO_PLE.join(" | ")}.`);
      } else if (relacioDe(r.relacio) === "CONTRADIU" && (typeof r.explicacio !== "string" || r.explicacio.trim().length < 20)) {
        p.push(`relacionsPle ${ref}: una CONTRADICCIÓ necessita una "explicacio" concreta (què acordà el ple i en què se n'aparta el decret).`);
      }
    }
  }
  return p.slice(0, 10);
}

/** Missatge de correcció per al reintent amb retroacció. */
export function missatgeCorreccio(problemes: string[]): string {
  return `La teva resposta anterior té aquests problemes:\n${problemes.map((x) => `- ${x}`).join("\n")}\n\nTorna a respondre amb l'objecte JSON COMPLET i corregit (només JSON, sense text fora).`;
}

// ─── Creuament lleuger (només resum + candidats) ──────────────────────────────

export const SYSTEM_CREUAMENT = `Ets un analista expert en administració local catalana. Reps la FITXA d'un decret d'alcaldia (ja analitzat) i una llista d'acords del ple i compromisos del govern preseleccionats. Decideix amb quins hi té una relació real.

Respon ÚNICAMENT amb un objecte JSON:
{"relacionsPle": [{"ref": "A1", "relacio": "DESENVOLUPA", "explicacio": "...", "gravetat": null}]}

${REGLES_RELACIONS_PLE.replace(/^RELACIONS AMB EL PLE \("relacionsPle"\): /, "")}

Exemple: {"relacionsPle": [{"ref": "C2", "relacio": "DESENVOLUPA", "explicacio": "El decret adjudica la redacció del projecte del nou pavelló que l'alcaldessa es va comprometre a licitar.", "gravetat": null}]}
Sense cap relació real: {"relacionsPle": []}. Tot en català.`;

export function promptCreuament(
  d: { titol: string; numero: string | null; data: string; resum: string | null; categoria: string | null; importTotal: number | null; beneficiaris: string[]; temes: string[] },
  sel: CandidatRef[]
): string {
  const l = [
    "DECRET:",
    `${d.numero ? `${d.numero} · ` : ""}${d.data} · ${d.titol}`,
    d.categoria ? `Categoria: ${d.categoria}` : null,
    d.resum ? `Resum: ${curt(d.resum, 1500)}` : null,
    d.importTotal != null ? `Import: ${d.importTotal} €` : null,
    d.beneficiaris.length ? `Beneficiaris: ${d.beneficiaris.slice(0, 5).join(", ")}` : null,
    d.temes.length ? `Temes: ${d.temes.join(", ")}` : null,
    "",
    blocCandidatsPle(sel),
    "",
    'Retorna només {"relacionsPle": [...]}.',
  ];
  return l.filter((x) => x != null).join("\n");
}

// ─── Seguiment dels compromisos ───────────────────────────────────────────────

export interface DecretSeguiment {
  id: string;
  numero: string | null;
  /** YYYY-MM-DD */
  data: string;
  titol: string;
}

export interface ResultatSeguiment {
  seguiment: EntradaSeguiment[];
  /** Estat nou del compromís (null: no canvia) */
  estat: EstatCompromis | null;
  canviat: boolean;
}

function estatEntrada(relacio: TipusRelacioPle, actual: string): EstatCompromis {
  if (relacio === "DESENVOLUPA") return "EN_CURS";
  if (relacio === "COMPLEIX") return "COMPLERT";
  return actual as EstatCompromis;
}

/**
 * Sincronitza l'historial d'un compromís amb la relació (o l'absència de
 * relació) que l'anàlisi d'un decret hi ha trobat. Regles:
 *  - Una sola entrada per decret (origen IA, fase DECRET, decretId): si ja n'hi
 *    ha una d'idèntica no es toca (idempotent); si ha canviat, se substitueix;
 *    si la relació ja no hi és, s'elimina.
 *  - DESENVOLUPA: entrada EN_CURS; si el compromís és PENDENT_VERIFICACIO passa
 *    a EN_CURS (excepte si hi ha una entrada MANUAL posterior a la data del decret).
 *  - COMPLEIX: entrada COMPLERT com a suggeriment; l'estat NO canvia (ho
 *    confirmen les persones o l'anàlisi transversal).
 *  - CONTRADIU / RELACIONAT: només historial, amb l'estat actual.
 */
export function aplicarRelacioASeguiment(
  compromis: { estat: string; seguiment: unknown },
  rel: Pick<RelacioPle, "relacio" | "explicacio"> | null,
  decret: DecretSeguiment,
  ara: Date = new Date()
): ResultatSeguiment {
  const hist = (Array.isArray(compromis.seguiment) ? compromis.seguiment : []) as EntradaSeguiment[];
  const previa = hist.find((e) => e && e.fase === "DECRET" && e.decretId === decret.id) ?? null;
  const sense = hist.filter((e) => !(e && e.fase === "DECRET" && e.decretId === decret.id));

  if (!rel) {
    return { seguiment: previa ? sense : hist, estat: null, canviat: !!previa };
  }

  const estatNou = estatEntrada(rel.relacio, compromis.estat);
  const etiqueta = rel.relacio === "COMPLEIX" ? "Possible compliment (suggeriment)" : TIPUS_RELACIO_PLE_LABEL[rel.relacio];
  const nota = `${etiqueta} · Decret ${decret.numero ? `${decret.numero} ` : ""}(${decret.data}) «${curt(decret.titol, 160)}»${rel.explicacio ? `: ${rel.explicacio}` : ""}`.slice(0, 1000);

  const manualPosterior = hist.some((e) => e && e.origen === "MANUAL" && typeof e.data === "string" && e.data.slice(0, 10) > decret.data);
  const estat: EstatCompromis | null =
    rel.relacio === "DESENVOLUPA" && compromis.estat === "PENDENT_VERIFICACIO" && !manualPosterior ? "EN_CURS" : null;

  if (previa && previa.estat === estatNou && previa.nota === nota) {
    return { seguiment: hist, estat, canviat: !!estat };
  }
  const entrada: EntradaSeguiment = {
    data: ara.toISOString(),
    estat: estatNou,
    nota,
    pleId: null,
    inici: null,
    cita: null,
    origen: "IA",
    autor: null,
    fase: "DECRET",
    decretId: decret.id,
  };
  return { seguiment: [...sense, entrada], estat, canviat: true };
}
