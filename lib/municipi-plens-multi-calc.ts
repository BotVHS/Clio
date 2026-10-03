/**
 * Anàlisi transversal dels plens — indicadors calculats per Clio (part pura).
 *
 * La transversal (fase MULTI) combina dues capes:
 *   - el JUDICI de la IA (verificació de fets, contradiccions, oportunitats...),
 *     que arriba per MCP i passa per la quarantena;
 *   - les DADES objectives, que calcula aquest mòdul a partir de les anàlisis
 *     de ple acceptades (MunicipiPle.analisi), el consistori (grups, regidors
 *     amb historial), els compromisos i el temps de paraula de la transcripció.
 *
 * La IA no envia mai aquests números: es recalculen en directe (la transversal
 * evoluciona encara que no hi hagi cap versió nova de la IA) i se'n congela una
 * còpia (`MunicipiAnalisiProposta.calculat`) quan s'accepta cada versió.
 *
 * Robust a dades parcials: anàlisis v1, plens sense votacions, sense
 * transcripció o sense acta, grups o regidors esborrats...
 * Tests a __tests__/municipi-plens-multi-calc.test.ts.
 */

import { composicioEnData, dataReferenciaPle, grupEnData, GRUP_NO_ADSCRIT, regidorActiuEnData, type Regidor } from "./municipi-grups";
import { periodeEfectiu } from "./municipi-plens";
import { ESTAT_COMPROMIS, normalitzaAnalisi, type AnalisiPle, type EstatCompromis, type SentitVot } from "./municipi-plens-ia";

// ─── Entrada ──────────────────────────────────────────────────────────────────

export interface CalculPle {
  id: string;
  titol: string | null;
  /** ISO */
  dataPle: string | null;
  periodeAny: number | null;
  periodeMes: number | null;
  /** MunicipiPle.analisi (v1 o v2, sense validar); null = sense anàlisi acceptada */
  analisi: unknown;
  teActa: boolean;
  /** Temps de paraula calculat per Clio: regidorId → segons */
  segonsPerRegidor?: Record<string, number> | null;
  /** Temps de paraula per grup EL DIA DEL PLE: grupId → segons */
  segonsPerGrup?: Record<string, number> | null;
}

export interface CalculCompromis {
  id: string;
  numero: number;
  text: string;
  pleId: string;
  grupId: string | null;
  autorRegidorId: string | null;
  estat: string;
  /** YYYY-MM-DD o ISO */
  dataPrevista: string | null;
  /** Data del ple on es va fer (ISO) */
  dataCompromis: string | null;
}

export interface CalculGrup {
  id: string;
  nom: string;
  sigles: string | null;
  govern: boolean;
  propi?: boolean;
}

export interface CalculInput {
  /** Data de càlcul (ISO); per defecte, ara. Decideix els compromisos vençuts. */
  ara?: string;
  grups: CalculGrup[];
  regidors: Regidor[];
  plens: CalculPle[];
  compromisos: CalculCompromis[];
}

// ─── Sortida ──────────────────────────────────────────────────────────────────

export type SentitsCompte = Record<SentitVot, number>;

export interface ScoreGrup {
  grupId: string;
  nom: string;
  govern: boolean;
  propi: boolean;
  /** Escons al darrer ple considerat */
  escons: number;
  /** Punts de l'ordre del dia que proposa el grup */
  propostes: number;
  aprovades: number;
  rebutjades: number;
  /** % aprovades / (aprovades + rebutjades) */
  pctExit: number | null;
  /** Mocions, precs... fora de l'ordre del dia */
  altresPropostes: number;
  vots: SentitsCompte;
  /** % de votacions en què vota com la majoria del govern */
  sintoniaGovern: number | null;
  /** % de votacions en què vota com el nostre grup */
  coincidenciaPropi: number | null;
  /** Índex de Rice mitjà (0 = grup partit per la meitat, 1 = vota en bloc) */
  cohesio: number | null;
  votacionsDividides: number;
  preguntes: number;
  /** Preguntes amb resposta valorada com a satisfactòria / amb valoració */
  preguntesSatisf: number;
  preguntesValorades: number;
  pctPreguntesSatisf: number | null;
  segons: number;
  plensAmbParaula: number;
  /** Mitjana del to (anàlisi de cada ple): −1 … 1 */
  sentiment: number | null;
  /** 0 … 1 */
  confrontacio: number | null;
  compromisos: number;
  compromisosComplerts: number;
  pctCompliment: number | null;
  /** Interaccions (rèpliques, retrets...) que fa i que rep */
  interaccionsFetes: number;
  interaccionsRebudes: number;
}

export interface ScoreRegidor {
  regidorId: string;
  /** És dels nostres (del grup propi o marcat individualment, p. ex. no adscrit) */
  propi?: boolean;
  /** Grup al darrer ple en què apareix */
  grupId: string | null;
  segons: number;
  plensAmbParaula: number;
  preguntesFetes: number;
  preguntesSatisf: number;
  preguntesRebudes: number;
  interaccions: number;
  retrets: number;
  compromisos: number;
  compromisosComplerts: number;
  /** Vots individuals diferents dels del seu grup */
  dissidencies: number;
  sentiment: number | null;
  confrontacio: number | null;
}

export interface ParellaVot {
  a: string;
  b: string;
  /** Votacions en què coincideixen */
  si: number;
  /** Votacions en què hi voten tots dos */
  n: number;
  pct: number | null;
}

export interface FinestraVot {
  /** "2026-T1" o "sense" */
  clau: string;
  label: string;
  plens: number;
  votacions: number;
  parelles: ParellaVot[];
}

export interface CohesioGrup {
  grupId: string;
  rice: number | null;
  /** Votacions amb dades per calcular-la */
  votacions: number;
  dividides: number;
  dissidents: Array<{ regidorId: string; vegades: number; refs: Array<{ pleId: string; inici?: number }> }>;
}

export interface GovernVsOposicio {
  votacions: number;
  unanimitats: number;
  pctUnanimitat: number | null;
  /** Votacions on la majoria del govern i la de l'oposició voten igual */
  coincideixen: number;
  pctCoincidencia: number | null;
  /** Aprovades amb la majoria de l'oposició en contra */
  aprovadesContraOposicio: number;
  propostesGovern: { presentades: number; aprovades: number; pct: number | null };
  propostesOposicio: { presentades: number; aprovades: number; pct: number | null };
  perFinestra: Array<{ clau: string; label: string; votacions: number; pctCoincidencia: number | null; pctUnanimitat: number | null }>;
}

export interface BalancCompromisos {
  total: number;
  perEstat: Record<EstatCompromis, number>;
  /** (complerts + ½ parcials) / avaluats (complerts, parcials, incomplerts) */
  pctCompliment: number | null;
  /** % amb estat final (complert, parcial, incomplert o descartat) */
  pctResolts: number | null;
  perGrup: Array<{ grupId: string | null; total: number; perEstat: Record<EstatCompromis, number>; pctCompliment: number | null; vencuts: number }>;
  vencuts: Array<{ id: string; numero: number; text: string; grupId: string | null; dataPrevista: string; diesRetard: number; estat: EstatCompromis }>;
  /** Oberts que vencen en els propers 60 dies */
  propers: Array<{ id: string; numero: number; text: string; grupId: string | null; dataPrevista: string; diesFalten: number; estat: EstatCompromis }>;
}

export interface KpiClio {
  clau: string;
  titol: string;
  valor: number;
  unitat?: string;
  sentitBo?: "PUJA" | "BAIXA";
  grupId?: string;
}

export interface CalculMulti {
  generatAt: string;
  /** Plens amb anàlisi acceptada, en ordre cronològic */
  plens: Array<{ id: string; titol: string | null; data: string | null; periode: string | null; teActa: boolean; votacions: number }>;
  grupPropiId: string | null;
  /**
   * Regidors «nostres»: els del grup propi i els marcats individualment (p. ex. un
   * no adscrit). Si no hi ha grup propi, el vot «nostre» és el d'aquests regidors.
   */
  regidorsPropisIds: string[];
  scorecardGrups: ScoreGrup[];
  scorecardRegidors: ScoreRegidor[];
  balancCompromisos: BalancCompromisos;
  matriuVotFinestres: { grupIds: string[]; global: ParellaVot[]; finestres: FinestraVot[] };
  cohesioGrups: CohesioGrup[];
  governVsOposicio: GovernVsOposicio;
  mapaTemes: { periodes: string[]; temes: Array<{ tema: string; segons: number; mencions: number; perPeriode: Record<string, number> }> };
  evolucioSentiment: Array<{ pleId: string; data: string | null; global: { sentiment: number | null; confrontacio: number | null }; perGrup: Record<string, { sentiment: number | null; confrontacio: number | null }> }>;
  rendimentPreguntes: Array<{ regidorId: string; rebudes: number; ambResposta: number; satisfactories: number; insatisfactories: number; pctSatisf: number | null }>;
  grafInteraccions: Array<{ de: string; a: string; n: number; retrets: number; confrontacio: number | null }>;
  rankings: {
    regidorsParaula: Array<{ regidorId: string; valor: number }>;
    regidorsPreguntes: Array<{ regidorId: string; valor: number }>;
    regidorsConfrontacio: Array<{ regidorId: string; valor: number }>;
    grupsExit: Array<{ grupId: string; valor: number }>;
    grupsConfrontacio: Array<{ grupId: string; valor: number }>;
  };
  qualitatDades: {
    plens: number;
    plensAmbAnalisi: number;
    plensAmbActa: number;
    plensAmbTranscripcio: number;
    votacions: number;
    votacionsFontActa: number;
    pctFontActa: number | null;
    analisisV1: number;
    primer: string | null;
    darrer: string | null;
  };
  /** Indicadors amb clau estable (per comparar versions i dibuixar-ne l'evolució) */
  kpis: KpiClio[];
}

// ─── Utilitats ────────────────────────────────────────────────────────────────

const RETRETS = new Set(["RETRET", "INTERRUPCIO", "AL·LUSIO"]);

function pctDe(part: number, total: number): number | null {
  return total > 0 ? Math.round((part / total) * 1000) / 10 : null;
}

function arrod(v: number, d = 2): number {
  const f = Math.pow(10, d);
  return Math.round(v * f) / f;
}

class Mitjana {
  s = 0;
  n = 0;
  add(v: unknown) {
    if (typeof v === "number" && Number.isFinite(v)) {
      this.s += v;
      this.n++;
    }
  }
  get valor(): number | null {
    return this.n ? arrod(this.s / this.n) : null;
  }
}

function comptesBuits(): SentitsCompte {
  return { FAVOR: 0, CONTRA: 0, ABSTENCIO: 0, ABSENT: 0, DIVIDIT: 0 };
}

function estatsBuits(): Record<EstatCompromis, number> {
  return Object.fromEntries(ESTAT_COMPROMIS.map((e) => [e, 0])) as Record<EstatCompromis, number>;
}

function clauParella(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

const MESOS_CURT = ["gen.", "febr.", "març", "abr.", "maig", "juny", "jul.", "ag.", "set.", "oct.", "nov.", "des."];

function clauTrimestre(any: number, mes: number): string {
  return `${any}-T${Math.ceil(mes / 3)}`;
}

function labelTrimestre(clau: string): string {
  const m = /^(\d{4})-T(\d)$/.exec(clau);
  return m ? `${m[2]}T ${m[1]}` : "Sense data";
}

/** "2026-03" → "març 2026" */
export function labelMes(clau: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(clau);
  return m ? `${MESOS_CURT[Number(m[2]) - 1] ?? m[2]} ${m[1]}` : clau;
}

function textNorm(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
}

/** Diferència en dies (b − a), amb dates YYYY-MM-DD o ISO. */
function diesEntre(a: string, b: string): number {
  const ta = new Date(/^\d{4}-\d{2}-\d{2}$/.test(a) ? `${a}T12:00:00Z` : a).getTime();
  const tb = new Date(/^\d{4}-\d{2}-\d{2}$/.test(b) ? `${b}T12:00:00Z` : b).getTime();
  if (Number.isNaN(ta) || Number.isNaN(tb)) return 0;
  return Math.round((tb - ta) / 86_400_000);
}

/** Sentit majoritari (ponderat), sense absents ni dividits; empat → null. */
function majoria(vots: Array<{ sentit: SentitVot; pes: number }>): SentitVot | null {
  const c: Partial<Record<SentitVot, number>> = {};
  for (const v of vots) {
    if (v.sentit === "ABSENT" || v.sentit === "DIVIDIT") continue;
    c[v.sentit] = (c[v.sentit] ?? 0) + Math.max(1, v.pes);
  }
  const ord = (Object.entries(c) as Array<[SentitVot, number]>).sort((x, y) => y[1] - x[1]);
  if (!ord.length) return null;
  if (ord.length > 1 && ord[0][1] === ord[1][1]) return null;
  return ord[0][0];
}

// ─── Votacions d'una anàlisi ──────────────────────────────────────────────────

interface VotNorm {
  titol: string;
  resultat: string;
  vots: Record<string, SentitVot>;
  votsIndividuals: Record<string, SentitVot>;
  font: string | null;
  inici?: number;
  proposantGrupId: string | null;
  proposantRegidorId: string | null;
}

/** Votacions d'una anàlisi: les dels punts (v2) o, si no n'hi ha, la llista compatible `votacions`. */
export function votacionsDe(a: AnalisiPle): VotNorm[] {
  const delsPunts: VotNorm[] = [];
  for (const p of a.punts ?? []) {
    if (!p.votacio) continue;
    delsPunts.push({
      titol: p.titol,
      resultat: p.votacio.resultat,
      vots: p.votacio.vots ?? {},
      votsIndividuals: p.votacio.votsIndividuals ?? {},
      font: p.votacio.font ?? null,
      inici: p.votacio.inici ?? p.inici,
      proposantGrupId: p.proposantGrupId ?? null,
      proposantRegidorId: p.proposantRegidorId ?? null,
    });
  }
  if (delsPunts.length) return delsPunts;
  return (a.votacions ?? []).map((v) => ({
    titol: v.punt,
    resultat: v.resultat,
    vots: v.vots ?? {},
    votsIndividuals: {},
    font: v.font ?? null,
    inici: v.inici,
    proposantGrupId: null,
    proposantRegidorId: null,
  }));
}

// ─── Càlcul ───────────────────────────────────────────────────────────────────

interface AccGrup {
  propostes: number;
  aprovades: number;
  rebutjades: number;
  altresPropostes: number;
  vots: SentitsCompte;
  sint: { si: number; n: number };
  propi: { si: number; n: number };
  rice: Mitjana;
  dividides: number;
  preguntes: number;
  preguntesSatisf: number;
  preguntesValorades: number;
  segons: number;
  plensAmbParaula: number;
  sentiment: Mitjana;
  confrontacio: Mitjana;
  interaccionsFetes: number;
  interaccionsRebudes: number;
  escons: number;
}

interface AccRegidor {
  grupId: string | null;
  segons: number;
  plensAmbParaula: number;
  preguntesFetes: number;
  preguntesSatisf: number;
  preguntesRebudes: number;
  interaccions: number;
  retrets: number;
  dissidencies: number;
  sentiment: Mitjana;
  confrontacio: Mitjana;
}

export function calcularMulti(input: CalculInput): CalculMulti {
  const ara = input.ara ?? new Date().toISOString();
  const grupsPerId = new Map(input.grups.map((g) => [g.id, g]));
  const governIds = new Set(input.grups.filter((g) => g.govern).map((g) => g.id));
  const propiId = input.grups.find((g) => g.propi)?.id ?? null;
  const regPerId = new Map(input.regidors.map((r) => [r.id, r]));
  // «Nosaltres»: el grup propi i/o regidors marcats (p. ex. no adscrits del nostre espai)
  const regidorsPropis = input.regidors.filter((r) => r.propi || (propiId && r.grupId === propiId));
  const regidorsPropisSols = input.regidors.filter((r) => r.propi);

  // Plens amb anàlisi, en ordre cronològic (període, data, títol)
  const ambData = input.plens.map((p) => {
    const periode = periodeEfectiu({ periodeAny: p.periodeAny, periodeMes: p.periodeMes, dataPle: p.dataPle });
    const ref = dataReferenciaPle({ dataPle: p.dataPle, periodeAny: periode?.any ?? null, periodeMes: periode?.mes ?? null });
    const norm = p.analisi ? normalitzaAnalisi(p.analisi) : null;
    return { p, periode, ref, norm };
  });
  const ordenats = ambData
    .filter((x) => !!x.norm)
    .sort((a, b) => {
      const ka = a.periode ? a.periode.any * 100 + a.periode.mes : 999999;
      const kb = b.periode ? b.periode.any * 100 + b.periode.mes : 999999;
      if (ka !== kb) return ka - kb;
      const da = a.p.dataPle ?? "";
      const db = b.p.dataPle ?? "";
      if (da !== db) return da.localeCompare(db);
      return (a.p.titol ?? "").localeCompare(b.p.titol ?? "", "ca");
    });

  const accG = new Map<string, AccGrup>();
  const grup = (id: string): AccGrup => {
    let a = accG.get(id);
    if (!a) {
      a = {
        propostes: 0, aprovades: 0, rebutjades: 0, altresPropostes: 0, vots: comptesBuits(), sint: { si: 0, n: 0 }, propi: { si: 0, n: 0 },
        rice: new Mitjana(), dividides: 0, preguntes: 0, preguntesSatisf: 0, preguntesValorades: 0, segons: 0, plensAmbParaula: 0,
        sentiment: new Mitjana(), confrontacio: new Mitjana(), interaccionsFetes: 0, interaccionsRebudes: 0, escons: 0,
      };
      accG.set(id, a);
    }
    return a;
  };
  const accR = new Map<string, AccRegidor>();
  const regidor = (id: string, grupId: string | null): AccRegidor => {
    let a = accR.get(id);
    if (!a) {
      a = {
        grupId, segons: 0, plensAmbParaula: 0, preguntesFetes: 0, preguntesSatisf: 0, preguntesRebudes: 0, interaccions: 0, retrets: 0, dissidencies: 0,
        sentiment: new Mitjana(), confrontacio: new Mitjana(),
      };
      accR.set(id, a);
    }
    if (grupId) a.grupId = grupId;
    return a;
  };
  for (const g of input.grups) grup(g.id);

  const parellesGlobal = new Map<string, { si: number; n: number }>();
  const finestres = new Map<string, { plens: Set<string>; votacions: number; parelles: Map<string, { si: number; n: number }>; gvo: { n: number; coinc: number; unan: number } }>();
  const dissidents = new Map<string, Map<string, { vegades: number; refs: Array<{ pleId: string; inici?: number }> }>>();
  const gvo = { votacions: 0, unanimitats: 0, coincideixen: 0, aprovadesContraOposicio: 0, pg: { p: 0, a: 0 }, po: { p: 0, a: 0 } };
  const temes = new Map<string, { tema: string; segons: number; mencions: number; perPeriode: Record<string, number> }>();
  const periodesTemes = new Set<string>();
  const evolucioSentiment: CalculMulti["evolucioSentiment"] = [];
  const preguntesDest = new Map<string, { rebudes: number; ambResposta: number; satisf: number; insatisf: number }>();
  const arestes = new Map<string, { de: string; a: string; n: number; retrets: number; conf: Mitjana }>();
  const qd = { votacions: 0, fontActa: 0, ambTranscripcio: 0, ambActa: 0, v1: 0 };
  const plensOut: CalculMulti["plens"] = [];

  const grupDeRegidor = (rid: string | null | undefined, ref: Date | null): string | null => {
    if (!rid) return null;
    const r = regPerId.get(rid);
    return r ? grupEnData(r, ref) : null;
  };
  /**
   * Vot «nostre» quan no hi ha grup propi: el dels regidors marcats com a propis
   * (vot individual si consta; si no, el del seu grup —o dels no adscrits— aquell dia).
   * Si voten diferent entre ells, DIVIDIT.
   */
  const votNostres = (v: VotNorm, ref: Date | null): SentitVot | undefined => {
    const sentits = new Set<SentitVot>();
    for (const r of regidorsPropisSols) {
      if (!regidorActiuEnData(r, ref)) continue;
      const g = grupEnData(r, ref);
      const s = v.votsIndividuals[r.id] ?? (g ? v.vots[g] : undefined);
      if (s && s !== "ABSENT") sentits.add(s);
    }
    if (!sentits.size) return undefined;
    return sentits.size === 1 ? Array.from(sentits)[0] : "DIVIDIT";
  };
  const aresta = (de: string | null, a: string | null): { n: number; retrets: number; conf: Mitjana } | null => {
    if (!de || !a || de === a) return null;
    const k = `${de}>${a}`;
    let e = arestes.get(k);
    if (!e) {
      e = { de, a, n: 0, retrets: 0, conf: new Mitjana() };
      arestes.set(k, e);
    }
    return e;
  };

  let darrerRef: Date | null = null;
  for (const { p, periode, ref, norm } of ordenats) {
    const a = norm!.analisi;
    if (norm!.v1) qd.v1++;
    if (p.teActa) qd.ambActa++;
    darrerRef = ref ?? darrerRef;
    const comp = composicioEnData(input.regidors, ref);
    const clauMes = periode ? `${periode.any}-${String(periode.mes).padStart(2, "0")}` : null;
    const clauF = periode ? clauTrimestre(periode.any, periode.mes) : "sense";
    let f = finestres.get(clauF);
    if (!f) {
      f = { plens: new Set(), votacions: 0, parelles: new Map(), gvo: { n: 0, coinc: 0, unan: 0 } };
      finestres.set(clauF, f);
    }
    f.plens.add(p.id);

    // Temps de paraula (Clio)
    if (p.segonsPerGrup && Object.keys(p.segonsPerGrup).length) qd.ambTranscripcio++;
    for (const [gid, s] of Object.entries(p.segonsPerGrup ?? {})) {
      if (!grupsPerId.has(gid) && gid !== GRUP_NO_ADSCRIT) continue;
      const g = grup(gid);
      g.segons += s;
      if (s > 0) g.plensAmbParaula++;
    }
    for (const [rid, s] of Object.entries(p.segonsPerRegidor ?? {})) {
      if (!regPerId.has(rid)) continue;
      const r = regidor(rid, grupDeRegidor(rid, ref));
      r.segons += s;
      if (s > 0) r.plensAmbParaula++;
    }

    // Votacions
    const vots = votacionsDe(a);
    plensOut.push({ id: p.id, titol: p.titol, data: p.dataPle, periode: clauMes, teActa: p.teActa, votacions: vots.length });
    for (const v of vots) {
      qd.votacions++;
      if (v.font === "ACTA" || v.font === "AMBDUES") qd.fontActa++;
      f.votacions++;
      const entrades = Object.entries(v.vots) as Array<[string, SentitVot]>;
      for (const [gid, s] of entrades) grup(gid).vots[s] = (grup(gid).vots[s] ?? 0) + 1;

      // Proposant i resultat
      const prop = v.proposantGrupId ?? grupDeRegidor(v.proposantRegidorId, ref);
      if (prop) {
        const g = grup(prop);
        g.propostes++;
        if (v.resultat === "APROVAT") g.aprovades++;
        if (v.resultat === "REBUTJAT") g.rebutjades++;
        const pg = governIds.has(prop) ? gvo.pg : gvo.po;
        pg.p++;
        if (v.resultat === "APROVAT") pg.a++;
      }

      // Govern vs oposició (ponderat per escons)
      const govVots = entrades.filter(([g]) => governIds.has(g)).map(([g, s]) => ({ sentit: s, pes: comp[g] ?? 1 }));
      const opoVots = entrades.filter(([g]) => !governIds.has(g)).map(([g, s]) => ({ sentit: s, pes: comp[g] ?? 1 }));
      const mGov = majoria(govVots);
      const mOpo = majoria(opoVots);
      const presents = entrades.filter(([, s]) => s !== "ABSENT");
      const unanime = presents.length > 1 && presents.every(([, s]) => s === presents[0][1]) && presents[0][1] !== "DIVIDIT";
      if (presents.length > 0) {
        gvo.votacions++;
        f.gvo.n++;
        if (unanime) {
          gvo.unanimitats++;
          f.gvo.unan++;
        }
        if (mGov && mOpo && mGov === mOpo) {
          gvo.coincideixen++;
          f.gvo.coinc++;
        }
        if (v.resultat === "APROVAT" && mOpo === "CONTRA") gvo.aprovadesContraOposicio++;
      }

      // Sintonia amb el govern i coincidència amb el nostre grup
      const sPropi = propiId ? v.vots[propiId] : votNostres(v, ref);
      for (const [gid, s] of entrades) {
        if (s === "ABSENT" || s === "DIVIDIT") continue;
        if (mGov) {
          grup(gid).sint.n++;
          if (s === mGov) grup(gid).sint.si++;
        }
        if (sPropi && sPropi !== "ABSENT" && sPropi !== "DIVIDIT" && gid !== propiId) {
          grup(gid).propi.n++;
          if (s === sPropi) grup(gid).propi.si++;
        }
      }

      // Coincidència entre parelles
      const valids = entrades.filter(([, s]) => s !== "ABSENT" && s !== "DIVIDIT");
      for (let i = 0; i < valids.length; i++)
        for (let j = i + 1; j < valids.length; j++) {
          const k = clauParella(valids[i][0], valids[j][0]);
          const igual = valids[i][1] === valids[j][1];
          for (const m of [parellesGlobal, f.parelles]) {
            const e = m.get(k) ?? { si: 0, n: 0 };
            e.n++;
            if (igual) e.si++;
            m.set(k, e);
          }
        }

      // Cohesió (Rice) i dissidents
      const indivPerGrup = new Map<string, Array<[string, SentitVot]>>();
      for (const [rid, s] of Object.entries(v.votsIndividuals) as Array<[string, SentitVot]>) {
        const g = grupDeRegidor(rid, ref);
        if (!g) continue;
        const l = indivPerGrup.get(g) ?? [];
        l.push([rid, s]);
        indivPerGrup.set(g, l);
      }
      for (const [gid, s] of entrades) {
        if (s === "ABSENT") continue;
        const indiv = indivPerGrup.get(gid) ?? [];
        if (s === "DIVIDIT") grup(gid).dividides++;
        if (s === "DIVIDIT" && !indiv.length) continue;
        const membres = Math.max(comp[gid] ?? 0, indiv.length);
        const c: Partial<Record<SentitVot, number>> = {};
        for (const [, si] of indiv) if (si !== "ABSENT") c[si] = (c[si] ?? 0) + 1;
        if (s !== "DIVIDIT") c[s] = (c[s] ?? 0) + Math.max(0, membres - indiv.length);
        const presentsG = Object.values(c).reduce((x, y) => x + (y ?? 0), 0);
        if (presentsG <= 0) continue;
        const max = Math.max(...Object.values(c).map((x) => x ?? 0));
        grup(gid).rice.add((2 * max - presentsG) / presentsG);
        for (const [rid, si] of indiv) {
          if (si === "ABSENT" || si === s) continue;
          regidor(rid, gid).dissidencies++;
          let mg = dissidents.get(gid);
          if (!mg) {
            mg = new Map();
            dissidents.set(gid, mg);
          }
          const d = mg.get(rid) ?? { vegades: 0, refs: [] };
          d.vegades++;
          if (d.refs.length < 5) d.refs.push({ pleId: p.id, ...(v.inici != null ? { inici: v.inici } : {}) });
          mg.set(rid, d);
        }
      }
    }

    // Propostes fora de l'ordre del dia
    for (const pr of a.propostes ?? []) {
      const g = pr.grupId ?? grupDeRegidor(pr.regidorId, ref);
      if (g) grup(g).altresPropostes++;
    }

    // Preguntes
    for (const q of a.preguntes ?? []) {
      const gAutor = grupDeRegidor(q.autorRegidorId, ref);
      const valorada = q.respostaSatisfactoria === true || q.respostaSatisfactoria === false;
      if (gAutor) {
        const g = grup(gAutor);
        g.preguntes++;
        if (valorada) g.preguntesValorades++;
        if (q.respostaSatisfactoria === true) g.preguntesSatisf++;
      }
      if (q.autorRegidorId && regPerId.has(q.autorRegidorId)) {
        const r = regidor(q.autorRegidorId, gAutor);
        r.preguntesFetes++;
        if (q.respostaSatisfactoria === true) r.preguntesSatisf++;
      }
      const dest = q.destinatariRegidorId ?? q.respostaRegidorId;
      if (dest) {
        const e = preguntesDest.get(dest) ?? { rebudes: 0, ambResposta: 0, satisf: 0, insatisf: 0 };
        e.rebudes++;
        if (q.resposta || q.respostaRegidorId) e.ambResposta++;
        if (q.respostaSatisfactoria === true) e.satisf++;
        if (q.respostaSatisfactoria === false) e.insatisf++;
        preguntesDest.set(dest, e);
        if (regPerId.has(dest)) regidor(dest, grupDeRegidor(dest, ref)).preguntesRebudes++;
      }
    }

    // Interaccions i confrontacions (qui ataca qui)
    for (const it of a.interaccions ?? []) {
      const de = grupDeRegidor(it.deRegidorId, ref);
      const cap = it.aGrupId ?? grupDeRegidor(it.aRegidorId, ref);
      if (regPerId.has(it.deRegidorId)) {
        const r = regidor(it.deRegidorId, de);
        r.interaccions++;
        if (RETRETS.has(it.tipus)) r.retrets++;
      }
      if (de) grup(de).interaccionsFetes++;
      if (cap) grup(cap).interaccionsRebudes++;
      const e = aresta(de, cap);
      if (e) {
        e.n++;
        if (RETRETS.has(it.tipus)) e.retrets++;
        e.conf.add(it.to?.confrontacio);
      }
    }
    for (const c of a.confrontacions ?? []) {
      const e = aresta(c.grupA, c.grupB);
      if (e) {
        e.n++;
        e.conf.add(c.intensitat);
      }
    }

    // To per grup i regidor
    const sentimentPle: CalculMulti["evolucioSentiment"][number] = {
      pleId: p.id,
      data: p.dataPle,
      global: { sentiment: a.to?.global?.sentiment ?? null, confrontacio: a.to?.global?.confrontacio ?? null },
      perGrup: {},
    };
    for (const [gid, t] of Object.entries(a.to?.perGrup ?? {})) {
      grup(gid).sentiment.add(t.sentiment);
      grup(gid).confrontacio.add(t.confrontacio);
      sentimentPle.perGrup[gid] = { sentiment: t.sentiment ?? null, confrontacio: t.confrontacio ?? null };
    }
    for (const [rid, t] of Object.entries(a.to?.perRegidor ?? {})) {
      if (!regPerId.has(rid)) continue;
      const r = regidor(rid, grupDeRegidor(rid, ref));
      r.sentiment.add(t.sentiment);
      r.confrontacio.add(t.confrontacio);
    }
    if (Object.keys(sentimentPle.perGrup).length || sentimentPle.global.sentiment != null || sentimentPle.global.confrontacio != null) {
      evolucioSentiment.push(sentimentPle);
    }

    // Temes
    for (const t of a.temes ?? []) {
      const k = textNorm(t.titol);
      if (!k) continue;
      const e = temes.get(k) ?? { tema: t.titol.trim(), segons: 0, mencions: 0, perPeriode: {} };
      const s = t.segons ?? (t.inici != null && t.fi != null ? Math.max(0, t.fi - t.inici) : 0);
      e.segons += s;
      e.mencions++;
      const kp = clauMes ?? "sense";
      periodesTemes.add(kp);
      e.perPeriode[kp] = (e.perPeriode[kp] ?? 0) + s;
      temes.set(k, e);
    }
  }

  // Escons al darrer ple
  const compFinal = composicioEnData(input.regidors, darrerRef);
  for (const [gid, n] of Object.entries(compFinal)) if (gid) grup(gid).escons = n;

  // ─── Compromisos ───
  const perEstat = estatsBuits();
  const perGrupComp = new Map<string, { total: number; perEstat: Record<EstatCompromis, number>; vencuts: number }>();
  const vencuts: BalancCompromisos["vencuts"] = [];
  const propers: BalancCompromisos["propers"] = [];
  const avui = ara.slice(0, 10);
  const OBERTS = new Set<string>(["PENDENT_VERIFICACIO", "EN_CURS", "PARCIAL"]);
  for (const k of input.compromisos) {
    const estat = ((ESTAT_COMPROMIS as readonly string[]).includes(k.estat) ? k.estat : "PENDENT_VERIFICACIO") as EstatCompromis;
    perEstat[estat]++;
    const dataRef = k.dataCompromis ? new Date(k.dataCompromis) : null;
    const g = k.grupId ?? grupDeRegidor(k.autorRegidorId, dataRef && !Number.isNaN(dataRef.getTime()) ? dataRef : null);
    const kg = g ?? "";
    const e = perGrupComp.get(kg) ?? { total: 0, perEstat: estatsBuits(), vencuts: 0 };
    e.total++;
    e.perEstat[estat]++;
    if (k.dataPrevista && OBERTS.has(estat)) {
      const dp = k.dataPrevista.slice(0, 10);
      const d = diesEntre(dp, avui);
      if (d > 0) {
        vencuts.push({ id: k.id, numero: k.numero, text: k.text, grupId: g, dataPrevista: dp, diesRetard: d, estat });
        e.vencuts++;
      } else if (-d <= 60) {
        propers.push({ id: k.id, numero: k.numero, text: k.text, grupId: g, dataPrevista: dp, diesFalten: -d, estat });
      }
    }
    perGrupComp.set(kg, e);
  }
  const compliment = (pe: Record<EstatCompromis, number>) => {
    const avaluats = pe.COMPLERT + pe.PARCIAL + pe.INCOMPLERT;
    return avaluats ? Math.round(((pe.COMPLERT + pe.PARCIAL / 2) / avaluats) * 1000) / 10 : null;
  };
  const totalComp = input.compromisos.length;
  const balancCompromisos: BalancCompromisos = {
    total: totalComp,
    perEstat,
    pctCompliment: compliment(perEstat),
    pctResolts: pctDe(perEstat.COMPLERT + perEstat.PARCIAL + perEstat.INCOMPLERT + perEstat.DESCARTAT, totalComp),
    perGrup: Array.from(perGrupComp.entries())
      .map(([gid, e]) => ({ grupId: gid || null, total: e.total, perEstat: e.perEstat, pctCompliment: compliment(e.perEstat), vencuts: e.vencuts }))
      .sort((a, b) => b.total - a.total),
    vencuts: vencuts.sort((a, b) => b.diesRetard - a.diesRetard),
    propers: propers.sort((a, b) => a.diesFalten - b.diesFalten),
  };
  const compPerRegidor = new Map<string, { n: number; ok: number }>();
  for (const k of input.compromisos) {
    if (!k.autorRegidorId) continue;
    const e = compPerRegidor.get(k.autorRegidorId) ?? { n: 0, ok: 0 };
    e.n++;
    if (k.estat === "COMPLERT") e.ok++;
    compPerRegidor.set(k.autorRegidorId, e);
    if (regPerId.has(k.autorRegidorId)) regidor(k.autorRegidorId, null);
  }

  // ─── Sortides ───
  const nomDe = (gid: string) => (gid === GRUP_NO_ADSCRIT ? "No adscrits" : grupsPerId.get(gid)?.sigles || grupsPerId.get(gid)?.nom || gid);
  const scorecardGrups: ScoreGrup[] = Array.from(accG.entries())
    .filter(([gid, a]) => grupsPerId.has(gid) || a.vots.FAVOR + a.vots.CONTRA + a.vots.ABSTENCIO + a.segons > 0)
    .map(([gid, a]) => {
      const pc = perGrupComp.get(gid);
      return {
        grupId: gid,
        nom: nomDe(gid),
        govern: governIds.has(gid),
        propi: gid === propiId,
        escons: a.escons,
        propostes: a.propostes,
        aprovades: a.aprovades,
        rebutjades: a.rebutjades,
        pctExit: pctDe(a.aprovades, a.aprovades + a.rebutjades),
        altresPropostes: a.altresPropostes,
        vots: a.vots,
        sintoniaGovern: pctDe(a.sint.si, a.sint.n),
        coincidenciaPropi: gid === propiId ? null : pctDe(a.propi.si, a.propi.n),
        cohesio: a.rice.valor,
        votacionsDividides: a.dividides,
        preguntes: a.preguntes,
        preguntesSatisf: a.preguntesSatisf,
        preguntesValorades: a.preguntesValorades,
        pctPreguntesSatisf: pctDe(a.preguntesSatisf, a.preguntesValorades),
        segons: Math.round(a.segons),
        plensAmbParaula: a.plensAmbParaula,
        sentiment: a.sentiment.valor,
        confrontacio: a.confrontacio.valor,
        compromisos: pc?.total ?? 0,
        compromisosComplerts: pc?.perEstat.COMPLERT ?? 0,
        pctCompliment: pc ? compliment(pc.perEstat) : null,
        interaccionsFetes: a.interaccionsFetes,
        interaccionsRebudes: a.interaccionsRebudes,
      };
    })
    .sort((a, b) => Number(b.govern) - Number(a.govern) || b.escons - a.escons || a.nom.localeCompare(b.nom, "ca"));

  const scorecardRegidors: ScoreRegidor[] = Array.from(accR.entries())
    .map(([rid, r]) => ({
      regidorId: rid,
      propi: regidorsPropis.some((x) => x.id === rid),
      grupId: r.grupId ?? (regPerId.get(rid) ? grupEnData(regPerId.get(rid)!, darrerRef) : null),
      segons: Math.round(r.segons),
      plensAmbParaula: r.plensAmbParaula,
      preguntesFetes: r.preguntesFetes,
      preguntesSatisf: r.preguntesSatisf,
      preguntesRebudes: r.preguntesRebudes,
      interaccions: r.interaccions,
      retrets: r.retrets,
      compromisos: compPerRegidor.get(rid)?.n ?? 0,
      compromisosComplerts: compPerRegidor.get(rid)?.ok ?? 0,
      dissidencies: r.dissidencies,
      sentiment: r.sentiment.valor,
      confrontacio: r.confrontacio.valor,
    }))
    .sort((a, b) => b.segons - a.segons || b.preguntesFetes - a.preguntesFetes);

  const parelles = (m: Map<string, { si: number; n: number }>): ParellaVot[] =>
    Array.from(m.entries())
      .map(([k, e]) => {
        const [a, b] = k.split("|");
        return { a, b, si: e.si, n: e.n, pct: pctDe(e.si, e.n) };
      })
      .sort((x, y) => (y.pct ?? 0) - (x.pct ?? 0));
  const clausF = Array.from(finestres.keys()).sort((a, b) => (a === "sense" ? 1 : b === "sense" ? -1 : a.localeCompare(b)));
  const grupIdsVot = Array.from(new Set(Array.from(parellesGlobal.keys()).flatMap((k) => k.split("|")))).sort((a, b) => {
    const sa = scorecardGrups.findIndex((g) => g.grupId === a);
    const sb = scorecardGrups.findIndex((g) => g.grupId === b);
    return (sa < 0 ? 999 : sa) - (sb < 0 ? 999 : sb);
  });

  const cohesioGrups: CohesioGrup[] = Array.from(accG.entries())
    .filter(([, a]) => a.rice.n > 0 || a.dividides > 0)
    .map(([gid, a]) => ({
      grupId: gid,
      rice: a.rice.valor,
      votacions: a.rice.n,
      dividides: a.dividides,
      dissidents: Array.from((dissidents.get(gid) ?? new Map<string, { vegades: number; refs: Array<{ pleId: string; inici?: number }> }>()).entries())
        .map(([regidorId, d]) => ({ regidorId, vegades: d.vegades, refs: d.refs }))
        .sort((x, y) => y.vegades - x.vegades),
    }))
    .sort((x, y) => (x.rice ?? 2) - (y.rice ?? 2));

  const temesOrd = Array.from(temes.values())
    .sort((a, b) => b.segons - a.segons || b.mencions - a.mencions || a.tema.localeCompare(b.tema, "ca"))
    .slice(0, 25);

  const rendimentPreguntes = Array.from(preguntesDest.entries())
    .map(([regidorId, e]) => ({
      regidorId,
      rebudes: e.rebudes,
      ambResposta: e.ambResposta,
      satisfactories: e.satisf,
      insatisfactories: e.insatisf,
      pctSatisf: pctDe(e.satisf, e.satisf + e.insatisf),
    }))
    .sort((a, b) => b.rebudes - a.rebudes);

  const grafInteraccions = Array.from(arestes.values())
    .map((e) => ({ de: e.de, a: e.a, n: e.n, retrets: e.retrets, confrontacio: e.conf.valor }))
    .sort((a, b) => b.n - a.n);

  const top = <T,>(xs: T[], valor: (x: T) => number | null, id: (x: T) => string) =>
    xs
      .map((x) => ({ id: id(x), valor: valor(x) }))
      .filter((x): x is { id: string; valor: number } => x.valor != null && x.valor > 0)
      .sort((a, b) => b.valor - a.valor)
      .slice(0, 10);
  const rankings: CalculMulti["rankings"] = {
    regidorsParaula: top(scorecardRegidors, (r) => r.segons, (r) => r.regidorId).map((x) => ({ regidorId: x.id, valor: x.valor })),
    regidorsPreguntes: top(scorecardRegidors, (r) => r.preguntesFetes, (r) => r.regidorId).map((x) => ({ regidorId: x.id, valor: x.valor })),
    regidorsConfrontacio: top(scorecardRegidors, (r) => r.confrontacio, (r) => r.regidorId).map((x) => ({ regidorId: x.id, valor: x.valor })),
    grupsExit: top(scorecardGrups, (g) => (g.propostes ? g.pctExit : null), (g) => g.grupId).map((x) => ({ grupId: x.id, valor: x.valor })),
    grupsConfrontacio: top(scorecardGrups, (g) => g.confrontacio, (g) => g.grupId).map((x) => ({ grupId: x.id, valor: x.valor })),
  };

  const governVsOposicio: GovernVsOposicio = {
    votacions: gvo.votacions,
    unanimitats: gvo.unanimitats,
    pctUnanimitat: pctDe(gvo.unanimitats, gvo.votacions),
    coincideixen: gvo.coincideixen,
    pctCoincidencia: pctDe(gvo.coincideixen, gvo.votacions),
    aprovadesContraOposicio: gvo.aprovadesContraOposicio,
    propostesGovern: { presentades: gvo.pg.p, aprovades: gvo.pg.a, pct: pctDe(gvo.pg.a, gvo.pg.p) },
    propostesOposicio: { presentades: gvo.po.p, aprovades: gvo.po.a, pct: pctDe(gvo.po.a, gvo.po.p) },
    perFinestra: clausF.map((k) => {
      const f = finestres.get(k)!;
      return { clau: k, label: labelTrimestre(k), votacions: f.gvo.n, pctCoincidencia: pctDe(f.gvo.coinc, f.gvo.n), pctUnanimitat: pctDe(f.gvo.unan, f.gvo.n) };
    }),
  };

  // Indicadors amb clau estable
  const kpis: KpiClio[] = [];
  const kpi = (k: KpiClio | null) => k && Number.isFinite(k.valor) && kpis.push(k);
  kpi({ clau: "plens.analitzats", titol: "Plens analitzats", valor: ordenats.length });
  kpi({ clau: "votacions.total", titol: "Votacions", valor: qd.votacions });
  if (governVsOposicio.pctUnanimitat != null) kpi({ clau: "votacions.unanimitat", titol: "Votacions per unanimitat", valor: governVsOposicio.pctUnanimitat, unitat: "%" });
  if (governVsOposicio.pctCoincidencia != null) kpi({ clau: "govern.coincidenciaOposicio", titol: "Govern i oposició voten igual", valor: governVsOposicio.pctCoincidencia, unitat: "%" });
  if (governVsOposicio.propostesOposicio.pct != null) kpi({ clau: "oposicio.exit", titol: "Èxit de les propostes de l'oposició", valor: governVsOposicio.propostesOposicio.pct, unitat: "%" });
  if (balancCompromisos.pctCompliment != null) kpi({ clau: "compromisos.compliment", titol: "Compliment dels compromisos", valor: balancCompromisos.pctCompliment, unitat: "%", sentitBo: "PUJA" });
  kpi({ clau: "compromisos.vencuts", titol: "Compromisos vençuts", valor: vencuts.length, sentitBo: "BAIXA" });
  if (qd.votacions) kpi({ clau: "dades.fontActa", titol: "Votacions contrastades amb l'acta", valor: pctDe(qd.fontActa, qd.votacions) ?? 0, unitat: "%", sentitBo: "PUJA" });
  for (const g of scorecardGrups) {
    if (!grupsPerId.has(g.grupId)) continue;
    if (g.pctExit != null) kpi({ clau: `grup.${g.grupId}.exit`, titol: `Èxit de les propostes · ${g.nom}`, valor: g.pctExit, unitat: "%", grupId: g.grupId, sentitBo: g.propi ? "PUJA" : undefined });
    if (g.sintoniaGovern != null && !g.govern) kpi({ clau: `grup.${g.grupId}.sintonia`, titol: `Sintonia amb el govern · ${g.nom}`, valor: g.sintoniaGovern, unitat: "%", grupId: g.grupId });
    if (g.cohesio != null) kpi({ clau: `grup.${g.grupId}.cohesio`, titol: `Cohesió de vot · ${g.nom}`, valor: Math.round(g.cohesio * 100), unitat: "%", grupId: g.grupId });
    if (g.segons) kpi({ clau: `grup.${g.grupId}.paraula`, titol: `Temps de paraula · ${g.nom}`, valor: Math.round(g.segons / 60), unitat: "min", grupId: g.grupId });
    if (g.pctPreguntesSatisf != null) kpi({ clau: `grup.${g.grupId}.preguntes`, titol: `Preguntes ben respostes · ${g.nom}`, valor: g.pctPreguntesSatisf, unitat: "%", grupId: g.grupId });
  }

  const datesPlens = plensOut.map((p) => p.data).filter((d): d is string => !!d).sort();
  return {
    generatAt: ara,
    plens: plensOut,
    grupPropiId: propiId,
    regidorsPropisIds: regidorsPropis.map((r) => r.id),
    scorecardGrups,
    scorecardRegidors,
    balancCompromisos,
    matriuVotFinestres: {
      grupIds: grupIdsVot,
      global: parelles(parellesGlobal),
      finestres: clausF.map((k) => {
        const f = finestres.get(k)!;
        return { clau: k, label: labelTrimestre(k), plens: f.plens.size, votacions: f.votacions, parelles: parelles(f.parelles) };
      }),
    },
    cohesioGrups,
    governVsOposicio,
    mapaTemes: { periodes: Array.from(periodesTemes).sort((a, b) => (a === "sense" ? 1 : b === "sense" ? -1 : a.localeCompare(b))), temes: temesOrd },
    evolucioSentiment,
    rendimentPreguntes,
    grafInteraccions,
    rankings,
    qualitatDades: {
      plens: input.plens.length,
      plensAmbAnalisi: ordenats.length,
      plensAmbActa: input.plens.filter((p) => p.teActa).length,
      plensAmbTranscripcio: qd.ambTranscripcio,
      votacions: qd.votacions,
      votacionsFontActa: qd.fontActa,
      pctFontActa: pctDe(qd.fontActa, qd.votacions),
      analisisV1: qd.v1,
      primer: datesPlens[0] ?? null,
      darrer: datesPlens[datesPlens.length - 1] ?? null,
    },
    kpis,
  };
}

/** Valor d'un indicador de Clio per clau (null si no hi és). */
export function valorKpiClio(c: Pick<CalculMulti, "kpis"> | null | undefined, clau: string): number | null {
  return c?.kpis?.find((k) => k.clau === clau)?.valor ?? null;
}
