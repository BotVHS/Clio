/**
 * Fitxa personal d'un regidor/a — agregació pura (client + servidor).
 *
 * Reuneix en un sol objecte tot el que Clio sap d'un membre del consistori a
 * partir dels plens transcrits i de les anàlisis IA acceptades:
 *
 *   - Dades automàtiques (calculades per Clio): assistència activa, temps de
 *     paraula total i per ple, rànquing dins del consistori, quota del temps del
 *     seu grup, temps per tema (solapament dels seus torns amb els temes de
 *     l'anàlisi), paraules clau (freqüència relativa respecte de la resta).
 *   - Dades de les anàlisis IA per ple (MunicipiPle.analisi): vots i
 *     trencaments de disciplina, preguntes, interaccions i to, posicions,
 *     propostes, contradiccions.
 *   - Dades de la transversal vigent: verificació de fets, contradiccions
 *     transversals, cites clau, alertes i indicadors que l'esmenten.
 *   - Cronologia d'activitat (alta, canvis de grup, plens, baixa).
 *
 * Totes les evidències porten `pleId` + `inici` (segons) perquè la UI enllaci
 * al moment del vídeo (`/plens/{pleId}?t={inici}`).
 *
 * Contracte de l'API:
 *   GET /api/municipi/{slug}/plens/regidors/{id}/fitxa → FitxaResponse (plens VIEW)
 *
 * Tests a __tests__/municipi-regidor-fitxa.test.ts.
 */

import {
  dataReferenciaPle,
  grupEnData,
  GRUP_NO_ADSCRIT,
  regidorActiuEnData,
  type Adscripcio,
  type GrupMunicipal,
  type Regidor,
} from "./municipi-grups";
import { periodeEfectiu } from "./municipi-plens";
import {
  ESTAT_COMPROMIS,
  normalitzaAnalisi,
  VEREDICTE,
  type AnalisiMultiV2,
  type AnalisiPle,
  type EstatCompromis,
  type SentitVot,
  type Veredicte,
} from "./municipi-plens-ia";
import { votacionsDe } from "./municipi-plens-multi-calc";

// ─── Entrada ──────────────────────────────────────────────────────────────────

/** Torn compacte (com TornEstadistic) amb el text opcional. */
export interface FitxaTorn {
  /** inici (s) */
  s: number;
  /** fi (s) */
  e: number;
  /** regidorId o null (no identificat) */
  r: string | null;
  /** Grup del parlant el dia del ple (grupId, GRUP_NO_ADSCRIT o null) */
  g: string | null;
  /** paraules */
  p: number;
}

export interface FitxaPleInput {
  id: string;
  titol: string | null;
  /** ISO */
  dataPle: string | null;
  periodeAny: number | null;
  periodeMes: number | null;
  duradaSegons: number | null;
  /** Tots els torns del ple (de tothom), en ordre */
  torns: FitxaTorn[];
  /** MunicipiPle.analisi (v1 o v2, sense validar); null = sense anàlisi acceptada */
  analisi: unknown;
}

export interface FitxaCompromisInput {
  id: string;
  numero: number;
  text: string;
  pleId: string;
  estat: string;
  tipus: string;
  tema: string | null;
  /** YYYY-MM-DD */
  dataPrevista: string | null;
  inici: number | null;
  cita: string | null;
}

export interface FitxaInput {
  regidorId: string;
  grups: GrupMunicipal[];
  regidors: Regidor[];
  /** Plens transcrits (COMPLETAT), en qualsevol ordre */
  plens: FitxaPleInput[];
  /** Compromisos registrats amb aquest regidor com a autor */
  compromisos: FitxaCompromisInput[];
  /** Transversal vigent normalitzada (normalitzaMulti) o null */
  multi: AnalisiMultiV2 | null;
  /** Textos dels torns per a les paraules clau: els seus i els de la resta */
  textos?: { propis: string[]; altres: string[] };
  /** Segons mínims perquè un torn compti com a intervenció (per defecte 20) */
  llindarIntervencio?: number;
  /** ISO (per defecte, ara) */
  ara?: string;
}

// ─── Sortida ──────────────────────────────────────────────────────────────────

export interface RefMoment {
  pleId: string;
  inici?: number | null;
  cita?: string | null;
}

export interface ToMitja {
  sentiment: number | null;
  confrontacio: number | null;
  formalitat: number | null;
  carregaEmocional: number | null;
}

export interface FitxaPuntSerie {
  pleId: string;
  titol: string | null;
  /** ISO de la data de celebració */
  data: string | null;
  /** "YYYY-MM" */
  periode: string | null;
  /** Tenia l'acta el dia del ple */
  enMandat: boolean;
  /** Grup el dia del ple (grupId, GRUP_NO_ADSCRIT o null) */
  grupId: string | null;
  segons: number;
  torns: number;
  intervencions: number;
  paraules: number;
  /** % del temps identificat del ple */
  pctPle: number;
  /** Posició per temps entre els regidors que hi van parlar (1 = qui més); null si no hi va parlar */
  posicio: number | null;
  parlants: number;
  /** Inici del primer torn (s) */
  primerTorn: number | null;
  teAnalisi: boolean;
  to: ToMitja | null;
}

export interface Rang {
  posicio: number;
  de: number;
}

export interface FitxaActivitat {
  plensTotals: number;
  plensMandat: number;
  plensAmbParaula: number;
  /** % plens del mandat amb almenys un torn */
  assistenciaActiva: number | null;
  segons: number;
  segonsPerPle: number;
  torns: number;
  intervencions: number;
  interjeccions: number;
  paraules: number;
  /** paraules/minut (null amb menys d'un minut) */
  ritme: number | null;
  mitjanaTorn: number;
  tornMesLlarg: { pleId: string; inici: number; durada: number } | null;
  /** Rànquing per temps total i per temps per ple del mandat (rol ≠ ALTRES) */
  rangTemps: Rang | null;
  rangPerPle: Rang | null;
  /** Mitjana de segons per ple dels regidors del consistori (comparació) */
  mitjanaConsistoriPerPle: number;
  /** % del temps del seu grup (els dies en què n'era) que és seu */
  pctTempsGrup: number | null;
  /** % del temps identificat dels plens del seu mandat */
  pctTempsConsistori: number | null;
}

export type SentitsCompte = Record<SentitVot, number>;

export interface FitxaTrencament {
  pleId: string;
  punt: string;
  inici: number | null;
  resultat: string;
  sentitGrup: SentitVot;
  sentitPropi: SentitVot;
  grupId: string | null;
}

export interface FitxaVots {
  /** Votacions amb un sentit conegut per a aquest regidor */
  votacions: number;
  perSentit: SentitsCompte;
  /** Sentit tret del vot individual (no del grup) */
  individuals: number;
  trencaments: FitxaTrencament[];
  /** % de vots igual que el grup (sense absències) */
  coincidenciaGrup: number | null;
  /** Darreres votacions (més recents primer, màx. 40) */
  darreres: Array<{ pleId: string; punt: string; inici: number | null; resultat: string; sentit: SentitVot; individual: boolean }>;
}

export interface FitxaPregunta {
  pleId: string;
  pregunta: string;
  /** L'altra persona: destinatari (fetes) o autor (rebudes) */
  altreRegidorId: string | null;
  resposta: string | null;
  satisfactoria: boolean | null;
  inici: number | null;
  respostaInici: number | null;
}

export interface FitxaPreguntes {
  fetes: FitxaPregunta[];
  rebudes: FitxaPregunta[];
  /** % satisfactòries sobre les valorades */
  pctSatisfFetes: number | null;
  pctSatisfRebudes: number | null;
}

export interface FitxaRelacio {
  /** regidorId o grupId */
  id: string;
  esGrup: boolean;
  n: number;
  /** Retrets, interrupcions i al·lusions */
  retrets: number;
  acords: number;
  perTipus: Record<string, number>;
  confrontacio: number | null;
  sentiment: number | null;
}

export interface FitxaInteraccio {
  pleId: string;
  inici: number | null;
  cita: string | null;
  tipus: string;
  direccio: "FETA" | "REBUDA";
  altreRegidorId: string | null;
  altreGrupId: string | null;
  confrontacio: number | null;
  sentiment: number | null;
}

export interface FitxaInteraccions {
  fetes: number;
  rebudes: number;
  /** Interaccions adreçades al seu grup (no a ell/a directament) */
  rebudesGrup: number;
  perTipusFetes: Record<string, number>;
  perTipusRebudes: Record<string, number>;
  /** A qui s'adreça */
  objectius: FitxaRelacio[];
  /** Qui se li adreça */
  origens: FitxaRelacio[];
  items: FitxaInteraccio[];
}

export interface FitxaTema {
  tema: string;
  segons: number;
  plens: number;
}

export interface FitxaPosicio {
  pleId: string;
  punt: string;
  tipus: string | null;
  postura: string;
  arguments: string[];
  cita: string | null;
  inici: number | null;
}

export interface FitxaProposta {
  pleId: string;
  titol: string;
  tipus: string | null;
  resultat: string | null;
  inici: number | null;
}

export interface FitxaCompromis extends FitxaCompromisInput {
  estat: EstatCompromis;
  /** Vençut i encara obert */
  vencut: boolean;
}

export interface FitxaContradiccio {
  origen: "PLE" | "TRANSVERSAL";
  titol: string;
  tipus: string | null;
  gravetat: number | null;
  explotable: boolean;
  nota: string | null;
  a: RefMoment & { text?: string | null };
  b: (RefMoment & { text?: string | null }) | null;
}

export interface FitxaVerificacio {
  afirmacio: string;
  veredicte: Veredicte;
  confianca: number;
  tipus: string;
  tema: string | null;
  evidencia: string;
  dadaCorrecta: string | null;
  ref: RefMoment;
}

export interface FitxaEsdeveniment {
  /** ISO (null = sense data) */
  data: string | null;
  tipus: "ALTA" | "BAIXA" | "CANVI_GRUP" | "RELLEU" | "PLE";
  titol: string;
  pleId?: string;
  /** Fets breus ("12 min de paraula", "2 preguntes"...) */
  fets: string[];
  /** Moment destacat del ple (primer torn) */
  inici?: number | null;
  /** Hi ha algun element que mereix atenció (trencament, contradicció) */
  destacat?: boolean;
}

export interface FitxaRegidor {
  generatAt: string;
  regidorId: string;
  /** Grup actual (grupId, GRUP_NO_ADSCRIT o null) */
  grupActual: string | null;
  /** El grup actual és de govern (null si no en té) */
  govern: boolean | null;
  /** Historial de grups (cronològic). Sense historial: un sol tram amb l'actual */
  trajectoria: Array<Pick<Adscripcio, "grupId" | "tipus" | "desde" | "fins" | "notes">>;
  substitueix: { id: string; nom: string } | null;
  substitut: { id: string; nom: string; dataAlta: string | null } | null;
  activitat: FitxaActivitat;
  serie: FitxaPuntSerie[];
  vots: FitxaVots;
  preguntes: FitxaPreguntes;
  interaccions: FitxaInteraccions;
  temes: FitxaTema[];
  to: ToMitja & { plens: number };
  paraulesClau: Array<{ terme: string; n: number }>;
  posicions: FitxaPosicio[];
  perPostura: Record<string, number>;
  propostes: FitxaProposta[];
  anuncis: Array<{ pleId: string; text: string; inici: number | null }>;
  compromisos: {
    items: FitxaCompromis[];
    perEstat: Record<EstatCompromis, number>;
    /** (complerts + ½ parcials) / avaluats */
    pctCompliment: number | null;
  };
  contradiccions: FitxaContradiccio[];
  verificacions: { perVeredicte: Record<Veredicte, number>; items: FitxaVerificacio[] };
  citesClau: Array<{ cita: string; tema: string; us: string; impacte: number; ref: RefMoment }>;
  /** Alertes i novetats de la transversal que l'esmenten */
  alertes: Array<{ tipus: string; nivell: string | null; text: string; refs: RefMoment[] }>;
  /** Oportunitats de la transversal adreçades contra aquest regidor */
  oportunitats: Array<{ titol: string; tipus: string; tema: string; prioritat: string; accio: string; refs: RefMoment[] }>;
  /** Indicadors de la transversal (IA) propis del regidor */
  indicadors: Array<{ clau: string; titol: string; unitat: string | null; serie: Array<{ pleId: string; valor: number }> }>;
  cronologia: FitxaEsdeveniment[];
  qualitat: {
    plensAmbAnalisi: number;
    plensMandatAmbAnalisi: number;
    transversal: { disponible: boolean; dataTall: string | null; plens: number };
  };
}

/** Ple resumit per a la UI (títols dels enllaços). */
export interface FitxaPleResum {
  id: string;
  titol: string | null;
  dataPle: string | null;
  periodeAny: number | null;
  periodeMes: number | null;
  youtubeId: string;
  /** YOUTUBE | DIRECTE (absent = YouTube) */
  font?: string;
  youtubeUrl?: string;
}

export interface FitxaResponse {
  fitxa: FitxaRegidor;
  regidor: Regidor;
  grups: GrupMunicipal[];
  /** Tot el consistori (noms i colors de les relacions) */
  regidors: Regidor[];
  plens: FitxaPleResum[];
  permisos: {
    /** Administrador del municipi: adjunta i esborra documents */
    admin: boolean;
    /** Pot llançar l'anàlisi de personalitat (només administrador) */
    potAnalitzar: boolean;
    /** Pot veure l'anàlisi de personalitat (permís plens.personalitat o administrador) */
    potVeurePerfil: boolean;
  };
}

// ─── Utilitats ────────────────────────────────────────────────────────────────

export const LLINDAR_INTERVENCIO = 20;
const RETRETS = new Set(["RETRET", "INTERRUPCIO", "AL·LUSIO"]);
const MAX_ITEMS = 200;

function arrod(v: number, d = 1): number {
  const f = 10 ** d;
  return Math.round(v * f) / f;
}

function pctDe(part: number, total: number): number | null {
  return total > 0 ? arrod((part / total) * 100) : null;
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
    return this.n ? arrod(this.s / this.n, 3) : null;
  }
}

function comptesVot(): SentitsCompte {
  return { FAVOR: 0, CONTRA: 0, ABSTENCIO: 0, ABSENT: 0, DIVIDIT: 0 };
}

function num(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function clauTema(t: string): string {
  return t.trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ");
}

interface PleOrdenat {
  p: FitxaPleInput;
  ref: Date | null;
  periode: string | null;
  analisi: AnalisiPle | null;
  enMandat: boolean;
  grupId: string | null;
}

/** Tenia l'acta el dia del ple? (inactiu sense data de baixa → mandat desconegut: no compta) */
export function enMandatEnData(r: Regidor, ref: Date | null): boolean {
  if (!r.actiu && !r.dataBaixa) return false;
  return regidorActiuEnData(r, ref);
}

/** Ordena els plens cronològicament (període, data, títol) i en resol la data de referència. */
function ordenar(plens: FitxaPleInput[], r: Regidor): PleOrdenat[] {
  return plens
    .map((p) => {
      const per = periodeEfectiu({ periodeAny: p.periodeAny, periodeMes: p.periodeMes, dataPle: p.dataPle });
      const ref = dataReferenciaPle({ dataPle: p.dataPle, periodeAny: per?.any ?? null, periodeMes: per?.mes ?? null });
      const norm = p.analisi ? normalitzaAnalisi(p.analisi) : null;
      return {
        p,
        ref,
        periode: per ? `${per.any}-${String(per.mes).padStart(2, "0")}` : null,
        analisi: norm?.analisi ?? null,
        enMandat: enMandatEnData(r, ref),
        grupId: grupEnData(r, ref),
      };
    })
    .sort((a, b) => {
      const ka = a.periode ?? "9999-99";
      const kb = b.periode ?? "9999-99";
      if (ka !== kb) return ka < kb ? -1 : 1;
      const da = a.p.dataPle ?? "";
      const db = b.p.dataPle ?? "";
      if (da !== db) return da < db ? -1 : 1;
      return (a.p.titol ?? "").localeCompare(b.p.titol ?? "", "ca");
    });
}

// ─── Paraules clau ────────────────────────────────────────────────────────────

/** Paraules buides (català i castellà) que no aporten res com a paraula clau. */
const STOP = new Set(
  (
    "aquest aquesta aquests aquestes aquell aquella aquells aquelles això allò també perquè però doncs llavors molt molta molts moltes " +
    "tant tanta tants tantes tots totes tota tothom cada altre altra altres altres mateix mateixa mateixos mateixes sobre entre durant " +
    "després abans sense contra fins des de del dels les els una uns unes amb per com que qui què quan quin quina quins quines " +
    "on més menys també estem estan estat estava eren seran serà sigui siguin fer fem fan feta fets fent hem han hagi hagut haver " +
    "podem poden pot podria podríem volem volen vol voldria creiem crec diem dir diu dit sabem saben sap vostè vostès nosaltres " +
    "vosaltres ells elles ella nostre nostra nostres vostre vostra vostres seu seva seus seves meu meva gràcies moltes bé bona bon " +
    "senyor senyora senyors senyores regidor regidora regidors regidores alcalde alcaldessa president presidenta punt punts ple " +
    "gracias muchas porque pero también este esta estos estas ese esa eso aquí allí ahora entonces nosotros ustedes usted señor señora " +
    "tenim tenen té tenir tenia teníem anar anem van vaig vas vam vau aleshores ara avui aquí allà així només sempre mai encara " +
    "quant quanta quants quantes molt gaire cap algun alguna alguns algunes res cosa coses vegada vegades tema temes manera dins " +
    "fora sota damunt davant darrere cosa està estàs estic estaven fins hauria hauríem haurien seria serien sigui fora tenim acord favor tres nova dues quatre cinc primer primera segon segona"
  ).split(/\s+/)
);

function tokens(text: string): string[] {
  return (text.toLowerCase().match(/[a-zà-ÿ·]+(?:['’][a-zà-ÿ·]+)?/g) ?? [])
    .map((t) => t.replace(/^[a-z]['’]/, ""))
    .filter((t) => t.length >= 4 && !STOP.has(t));
}

/**
 * Paraules que aquest regidor fa servir més que la resta (log-odds amb
 * suavitzat): mínim 3 aparicions. Retorna fins a `max` termes.
 */
export function paraulesClau(propis: string[], altres: string[], max = 25): Array<{ terme: string; n: number }> {
  const fp = new Map<string, number>();
  const fa = new Map<string, number>();
  let np = 0;
  let na = 0;
  for (const t of propis) for (const w of tokens(t)) { fp.set(w, (fp.get(w) ?? 0) + 1); np++; }
  for (const t of altres) for (const w of tokens(t)) { fa.set(w, (fa.get(w) ?? 0) + 1); na++; }
  if (!np) return [];
  const v = new Set(Array.from(fp.keys()).concat(Array.from(fa.keys()))).size || 1;
  const out: Array<{ terme: string; n: number; score: number }> = [];
  fp.forEach((n, w) => {
    if (n < 3) return;
    const pp = (n + 1) / (np + v);
    const pa = ((fa.get(w) ?? 0) + 1) / (na + v);
    const lo = Math.log(pp / pa);
    if (lo <= 0) return;
    out.push({ terme: w, n, score: lo * Math.log(1 + n) });
  });
  return out
    .sort((a, b) => b.score - a.score || b.n - a.n || a.terme.localeCompare(b.terme, "ca"))
    .slice(0, max)
    .map(({ terme, n }) => ({ terme, n }));
}

// ─── Càlcul principal ────────────────────────────────────────────────────────

/** Calcula la fitxa d'un regidor. Llança si el regidor no és a `regidors`. */
export function calcularFitxa(input: FitxaInput): FitxaRegidor {
  const llindar = input.llindarIntervencio ?? LLINDAR_INTERVENCIO;
  const ara = input.ara ?? new Date().toISOString();
  const rid = input.regidorId;
  const regPerId = new Map(input.regidors.map((r) => [r.id, r]));
  const r = regPerId.get(rid);
  if (!r) throw new Error(`Regidor desconegut: ${rid}`);
  const grupsPerId = new Map(input.grups.map((g) => [g.id, g]));
  const grupActual = r.noAdscrit ? GRUP_NO_ADSCRIT : r.grupId;
  const plens = ordenar(input.plens, r);

  // ── Temps de paraula ──
  const serie: FitxaPuntSerie[] = [];
  /** regidorId → { segons, plensMandat } per al rànquing */
  const totals = new Map<string, { segons: number; plensMandat: number }>();
  const comparables = input.regidors.filter((x) => x.rol !== "ALTRES");
  let segons = 0, torns = 0, intervencions = 0, paraules = 0, plensMandat = 0, plensAmbParaula = 0, plensAmbParaulaMandat = 0;
  let segonsGrup = 0, segonsPropisGrup = 0, segonsConsistori = 0, segonsPropisMandat = 0;
  let mesLlarg: FitxaActivitat["tornMesLlarg"] = null;

  for (const x of plens) {
    const { p, ref } = x;
    for (const c of comparables) {
      if (!enMandatEnData(c, ref)) continue;
      const t = totals.get(c.id) ?? { segons: 0, plensMandat: 0 };
      t.plensMandat++;
      totals.set(c.id, t);
    }
    const perReg = new Map<string, number>();
    let identificat = 0;
    let s = 0, n = 0, inter = 0, par = 0;
    let primer: number | null = null;
    let segGrupPle = 0;
    for (const t of p.torns) {
      const d = Math.max(0, t.e - t.s);
      if (t.r && regPerId.has(t.r)) {
        identificat += d;
        perReg.set(t.r, (perReg.get(t.r) ?? 0) + d);
        const tot = totals.get(t.r);
        if (tot) tot.segons += d;
        if (x.grupId && t.g === x.grupId) segGrupPle += d;
      }
      if (t.r !== rid) continue;
      s += d;
      n++;
      par += t.p;
      if (d >= llindar) inter++;
      if (primer === null) primer = t.s;
      if (!mesLlarg || d > mesLlarg.durada) mesLlarg = { pleId: p.id, inici: t.s, durada: arrod(d) };
    }
    const ordre = Array.from(perReg.entries()).filter(([id]) => regPerId.get(id)?.rol !== "ALTRES").sort((a, b) => b[1] - a[1]);
    const pos = ordre.findIndex(([id]) => id === rid);
    const toR = x.analisi?.to?.perRegidor?.[rid];
    serie.push({
      pleId: p.id,
      titol: p.titol,
      data: p.dataPle,
      periode: x.periode,
      enMandat: x.enMandat,
      grupId: x.grupId,
      segons: arrod(s),
      torns: n,
      intervencions: inter,
      paraules: par,
      pctPle: identificat > 0 ? arrod((s / identificat) * 100) : 0,
      posicio: pos >= 0 ? pos + 1 : null,
      parlants: ordre.length,
      primerTorn: primer,
      teAnalisi: !!x.analisi,
      to: toR
        ? { sentiment: num(toR.sentiment), confrontacio: num(toR.confrontacio), formalitat: num(toR.formalitat), carregaEmocional: num(toR.carregaEmocional) }
        : null,
    });
    segons += s;
    torns += n;
    intervencions += inter;
    paraules += par;
    if (n > 0) plensAmbParaula++;
    if (x.enMandat) {
      plensMandat++;
      if (n > 0) plensAmbParaulaMandat++;
      segonsConsistori += identificat;
      segonsPropisMandat += s;
      if (x.grupId) {
        segonsGrup += segGrupPle;
        segonsPropisGrup += s;
      }
    }
  }

  const rang = (val: (t: { segons: number; plensMandat: number }) => number): Rang | null => {
    const llista = Array.from(totals.entries()).filter(([, t]) => t.plensMandat > 0);
    if (!llista.some(([id]) => id === rid)) return null;
    llista.sort((a, b) => val(b[1]) - val(a[1]) || a[0].localeCompare(b[0]));
    return { posicio: llista.findIndex(([id]) => id === rid) + 1, de: llista.length };
  };
  const perPleCons = Array.from(totals.values()).filter((t) => t.plensMandat > 0);
  const activitat: FitxaActivitat = {
    plensTotals: plens.length,
    plensMandat,
    plensAmbParaula,
    assistenciaActiva: pctDe(plensAmbParaulaMandat, plensMandat),
    segons: arrod(segons),
    segonsPerPle: plensMandat ? arrod(segonsPropisMandat / plensMandat) : 0,
    torns,
    intervencions,
    interjeccions: torns - intervencions,
    paraules,
    ritme: segons >= 60 ? arrod(paraules / (segons / 60)) : null,
    mitjanaTorn: torns ? arrod(segons / torns) : 0,
    tornMesLlarg: mesLlarg,
    rangTemps: rang((t) => t.segons),
    rangPerPle: rang((t) => t.segons / t.plensMandat),
    mitjanaConsistoriPerPle: perPleCons.length ? arrod(perPleCons.reduce((a, t) => a + t.segons / t.plensMandat, 0) / perPleCons.length) : 0,
    pctTempsGrup: segonsGrup > 0 ? arrod((segonsPropisGrup / segonsGrup) * 100) : null,
    pctTempsConsistori: pctDe(segonsPropisMandat, segonsConsistori),
  };

  // ── Anàlisis per ple ──
  const vots: FitxaVots = { votacions: 0, perSentit: comptesVot(), individuals: 0, trencaments: [], coincidenciaGrup: null, darreres: [] };
  let coincideix = 0, comparats = 0;
  const preguntes: FitxaPreguntes = { fetes: [], rebudes: [], pctSatisfFetes: null, pctSatisfRebudes: null };
  const inter: FitxaInteraccions = { fetes: 0, rebudes: 0, rebudesGrup: 0, perTipusFetes: {}, perTipusRebudes: {}, objectius: [], origens: [], items: [] };
  const objectius = new Map<string, FitxaRelacio & { conf: Mitjana; sent: Mitjana }>();
  const origens = new Map<string, FitxaRelacio & { conf: Mitjana; sent: Mitjana }>();
  const relacio = (m: typeof objectius, id: string, esGrup: boolean) => {
    const k = `${esGrup ? "g" : "r"}:${id}`;
    let e = m.get(k);
    if (!e) {
      e = { id, esGrup, n: 0, retrets: 0, acords: 0, perTipus: {}, confrontacio: null, sentiment: null, conf: new Mitjana(), sent: new Mitjana() };
      m.set(k, e);
    }
    return e;
  };
  const temes = new Map<string, { tema: string; segons: number; plens: Set<string> }>();
  const to = { sentiment: new Mitjana(), confrontacio: new Mitjana(), formalitat: new Mitjana(), carregaEmocional: new Mitjana(), plens: 0 };
  const posicions: FitxaPosicio[] = [];
  const perPostura: Record<string, number> = {};
  const propostes: FitxaProposta[] = [];
  const anuncis: FitxaRegidor["anuncis"] = [];
  const contradiccions: FitxaContradiccio[] = [];
  const cronologia: FitxaEsdeveniment[] = [];
  let plensAmbAnalisi = 0, plensMandatAmbAnalisi = 0;
  const trencamentsPerPle = new Map<string, number>();

  for (let i = 0; i < plens.length; i++) {
    const x = plens[i];
    const { p, analisi: a, ref } = x;
    const pt = serie[i];
    const fets: string[] = [];
    let destacat = false;
    if (a) {
      plensAmbAnalisi++;
      if (x.enMandat) plensMandatAmbAnalisi++;
      const grupDe = (id: string | null | undefined): string | null => {
        const q = id ? regPerId.get(id) : undefined;
        return q ? grupEnData(q, ref) : null;
      };

      // Vots
      if (x.enMandat) {
        for (const v of votacionsDe(a)) {
          const ind = v.votsIndividuals[rid] as SentitVot | undefined;
          const deGrup = x.grupId ? (v.vots[x.grupId] as SentitVot | undefined) : undefined;
          const sentit = ind ?? (deGrup && deGrup !== "DIVIDIT" ? deGrup : undefined);
          if (v.proposantRegidorId === rid) propostes.push({ pleId: p.id, titol: v.titol, tipus: null, resultat: v.resultat, inici: v.inici ?? null });
          if (!sentit) continue;
          vots.votacions++;
          vots.perSentit[sentit]++;
          if (ind) vots.individuals++;
          vots.darreres.push({ pleId: p.id, punt: v.titol, inici: v.inici ?? null, resultat: v.resultat, sentit, individual: !!ind });
          if (deGrup && deGrup !== "DIVIDIT" && deGrup !== "ABSENT" && sentit !== "ABSENT") {
            comparats++;
            if (sentit === deGrup) coincideix++;
          }
          if (ind && deGrup && ind !== "ABSENT" && ind !== deGrup) {
            vots.trencaments.push({ pleId: p.id, punt: v.titol, inici: v.inici ?? null, resultat: v.resultat, sentitGrup: deGrup, sentitPropi: ind, grupId: x.grupId });
            trencamentsPerPle.set(p.id, (trencamentsPerPle.get(p.id) ?? 0) + 1);
          }
        }
      }

      // Punts proposats (sense votació) i posicions
      for (const punt of a.punts ?? []) {
        if (punt.proposantRegidorId === rid && !punt.votacio) {
          propostes.push({ pleId: p.id, titol: punt.titol, tipus: punt.tipus ?? null, resultat: null, inici: punt.inici ?? null });
        } else if (punt.proposantRegidorId === rid) {
          const ja = propostes.find((q) => q.pleId === p.id && q.titol === punt.titol);
          if (ja) ja.tipus = punt.tipus ?? null;
        }
        for (const ps of punt.posicions ?? []) {
          if (ps.regidorId !== rid) continue;
          posicions.push({ pleId: p.id, punt: punt.titol, tipus: punt.tipus ?? null, postura: ps.postura, arguments: ps.arguments ?? [], cita: ps.cita ?? null, inici: ps.inici ?? punt.inici ?? null });
          perPostura[ps.postura] = (perPostura[ps.postura] ?? 0) + 1;
        }
      }
      for (const pr of a.propostes ?? []) {
        if (pr.regidorId === rid) propostes.push({ pleId: p.id, titol: pr.titol, tipus: pr.tipus ?? null, resultat: null, inici: pr.inici ?? null });
      }
      for (const an of a.anuncis ?? []) if (an.autorRegidorId === rid) anuncis.push({ pleId: p.id, text: an.text, inici: an.inici ?? null });

      // Preguntes
      let nPreg = 0;
      for (const q of a.preguntes ?? []) {
        const dest = q.destinatariRegidorId ?? q.respostaRegidorId ?? null;
        if (q.autorRegidorId === rid) {
          nPreg++;
          preguntes.fetes.push({ pleId: p.id, pregunta: q.pregunta, altreRegidorId: dest, resposta: q.resposta ?? null, satisfactoria: q.respostaSatisfactoria ?? null, inici: q.inici ?? null, respostaInici: q.respostaInici ?? null });
        } else if (dest === rid) {
          preguntes.rebudes.push({ pleId: p.id, pregunta: q.pregunta, altreRegidorId: q.autorRegidorId ?? null, resposta: q.resposta ?? null, satisfactoria: q.respostaSatisfactoria ?? null, inici: q.inici ?? null, respostaInici: q.respostaInici ?? null });
        }
      }
      if (nPreg) fets.push(`${nPreg} ${nPreg === 1 ? "pregunta" : "preguntes"}`);

      // Interaccions
      for (const it of a.interaccions ?? []) {
        const conf = num(it.to?.confrontacio);
        const sent = num(it.to?.sentiment);
        const esRetret = RETRETS.has(it.tipus);
        if (it.deRegidorId === rid) {
          inter.fetes++;
          inter.perTipusFetes[it.tipus] = (inter.perTipusFetes[it.tipus] ?? 0) + 1;
          const target = it.aRegidorId ? { id: it.aRegidorId, g: false } : it.aGrupId ? { id: it.aGrupId, g: true } : null;
          if (target) {
            const e = relacio(objectius, target.id, target.g);
            e.n++;
            e.perTipus[it.tipus] = (e.perTipus[it.tipus] ?? 0) + 1;
            if (esRetret) e.retrets++;
            if (it.tipus === "ACORD") e.acords++;
            e.conf.add(conf);
            e.sent.add(sent);
          }
          inter.items.push({ pleId: p.id, inici: it.inici ?? null, cita: it.cita ?? null, tipus: it.tipus, direccio: "FETA", altreRegidorId: it.aRegidorId ?? null, altreGrupId: it.aGrupId ?? null, confrontacio: conf, sentiment: sent });
        } else if (it.aRegidorId === rid || (!it.aRegidorId && it.aGrupId && x.grupId && it.aGrupId === x.grupId)) {
          const directa = it.aRegidorId === rid;
          if (directa) inter.rebudes++;
          else inter.rebudesGrup++;
          if (!directa) continue;
          inter.perTipusRebudes[it.tipus] = (inter.perTipusRebudes[it.tipus] ?? 0) + 1;
          const e = relacio(origens, it.deRegidorId, false);
          e.n++;
          e.perTipus[it.tipus] = (e.perTipus[it.tipus] ?? 0) + 1;
          if (esRetret) e.retrets++;
          if (it.tipus === "ACORD") e.acords++;
          e.conf.add(conf);
          e.sent.add(sent);
          inter.items.push({ pleId: p.id, inici: it.inici ?? null, cita: it.cita ?? null, tipus: it.tipus, direccio: "REBUDA", altreRegidorId: it.deRegidorId, altreGrupId: grupDe(it.deRegidorId), confrontacio: conf, sentiment: sent });
        }
      }

      // Temes: solapament dels seus torns amb la finestra de cada tema
      const fiPle = p.duradaSegons ?? p.torns[p.torns.length - 1]?.e ?? 0;
      const ambInici = (a.temes ?? []).filter((t) => typeof t.inici === "number").sort((m, n) => (m.inici ?? 0) - (n.inici ?? 0));
      const propis = p.torns.filter((t) => t.r === rid);
      ambInici.forEach((t, k) => {
        const ini = t.inici ?? 0;
        const fi = typeof t.fi === "number" && t.fi > ini ? t.fi : ambInici[k + 1]?.inici ?? fiPle;
        let sol = 0;
        for (const tr of propis) sol += Math.max(0, Math.min(tr.e, fi) - Math.max(tr.s, ini));
        if (sol <= 0) return;
        const c = clauTema(t.titol);
        const e = temes.get(c) ?? { tema: t.titol.trim(), segons: 0, plens: new Set<string>() };
        e.segons += sol;
        e.plens.add(p.id);
        temes.set(c, e);
      });

      // To
      const toR = a.to?.perRegidor?.[rid];
      if (toR) {
        to.plens++;
        to.sentiment.add(toR.sentiment);
        to.confrontacio.add(toR.confrontacio);
        to.formalitat.add(toR.formalitat);
        to.carregaEmocional.add(toR.carregaEmocional);
      }

      // Contradiccions del ple
      for (const c of a.contradiccions ?? []) {
        if (c.regidorId !== rid) continue;
        destacat = true;
        contradiccions.push({
          origen: "PLE",
          titol: c.descripcio,
          tipus: null,
          gravetat: null,
          explotable: false,
          nota: null,
          a: { pleId: p.id, inici: c.inici1 ?? null, text: c.cita1 ?? null },
          b: c.cita2 || c.inici2 != null ? { pleId: p.id, inici: c.inici2 ?? null, text: c.cita2 ?? null } : null,
        });
      }
    }

    // Cronologia: un esdeveniment per ple del mandat (o on hi va parlar)
    if (x.enMandat || pt.torns > 0) {
      if (pt.segons > 0) fets.unshift(`${Math.max(1, Math.round(pt.segons / 60))} min de paraula`);
      else if (x.enMandat) fets.unshift("Sense intervencions");
      const tr = trencamentsPerPle.get(p.id) ?? 0;
      if (tr) {
        fets.push(`${tr} ${tr === 1 ? "vot diferent del grup" : "vots diferents del grup"}`);
        destacat = true;
      }
      const nComp = input.compromisos.filter((c) => c.pleId === p.id).length;
      if (nComp) fets.push(`${nComp} ${nComp === 1 ? "compromís" : "compromisos"}`);
      const nProp = propostes.filter((q) => q.pleId === p.id).length;
      if (nProp) fets.push(`${nProp} ${nProp === 1 ? "proposta" : "propostes"}`);
      cronologia.push({
        data: p.dataPle ?? (x.ref ? x.ref.toISOString() : null),
        tipus: "PLE",
        titol: p.titol || "Ple",
        pleId: p.id,
        fets,
        inici: pt.primerTorn,
        destacat,
      });
    }
  }

  vots.coincidenciaGrup = pctDe(coincideix, comparats);
  vots.darreres = vots.darreres.slice(-40).reverse();
  vots.trencaments.reverse();
  const valorades = (l: FitxaPregunta[]) => l.filter((q) => q.satisfactoria === true || q.satisfactoria === false);
  preguntes.pctSatisfFetes = pctDe(preguntes.fetes.filter((q) => q.satisfactoria === true).length, valorades(preguntes.fetes).length);
  preguntes.pctSatisfRebudes = pctDe(preguntes.rebudes.filter((q) => q.satisfactoria === true).length, valorades(preguntes.rebudes).length);
  preguntes.fetes = preguntes.fetes.reverse().slice(0, MAX_ITEMS);
  preguntes.rebudes = preguntes.rebudes.reverse().slice(0, MAX_ITEMS);
  const tancaRel = (m: typeof objectius): FitxaRelacio[] =>
    Array.from(m.values())
      .map(({ conf, sent, ...e }) => ({ ...e, confrontacio: conf.valor, sentiment: sent.valor }))
      .sort((a, b) => b.n - a.n || b.retrets - a.retrets);
  inter.objectius = tancaRel(objectius);
  inter.origens = tancaRel(origens);
  inter.items = inter.items.reverse().slice(0, MAX_ITEMS);

  // ── Compromisos ──
  const perEstat = Object.fromEntries(ESTAT_COMPROMIS.map((e) => [e, 0])) as Record<EstatCompromis, number>;
  const avui = ara.slice(0, 10);
  const compromisos: FitxaCompromis[] = input.compromisos.map((c) => {
    const estat = ((ESTAT_COMPROMIS as readonly string[]).includes(c.estat) ? c.estat : "PENDENT_VERIFICACIO") as EstatCompromis;
    perEstat[estat]++;
    const obert = estat === "PENDENT_VERIFICACIO" || estat === "EN_CURS";
    return { ...c, estat, vencut: obert && !!c.dataPrevista && c.dataPrevista < avui };
  });
  compromisos.sort((a, b) => b.numero - a.numero);
  const avaluats = perEstat.COMPLERT + perEstat.PARCIAL + perEstat.INCOMPLERT;

  // ── Transversal ──
  const m = input.multi;
  const verifPerVeredicte = Object.fromEntries(VEREDICTE.map((v) => [v, 0])) as Record<Veredicte, number>;
  const verificacions: FitxaVerificacio[] = [];
  const citesClau: FitxaRegidor["citesClau"] = [];
  const alertes: FitxaRegidor["alertes"] = [];
  const oportunitats: FitxaRegidor["oportunitats"] = [];
  const indicadors: FitxaRegidor["indicadors"] = [];
  if (m) {
    for (const v of m.verificacions ?? []) {
      if (v.autorRegidorId !== rid) continue;
      verifPerVeredicte[v.veredicte] = (verifPerVeredicte[v.veredicte] ?? 0) + 1;
      verificacions.push({
        afirmacio: v.afirmacio, veredicte: v.veredicte, confianca: v.confianca, tipus: v.tipus, tema: v.tema ?? null,
        evidencia: v.evidencia, dadaCorrecta: v.dadaCorrecta ?? null, ref: { pleId: v.ref.pleId, inici: v.ref.inici ?? null, cita: v.ref.cita ?? null },
      });
    }
    for (const c of m.contradiccionsTransversals ?? []) {
      if (c.regidorId !== rid) continue;
      contradiccions.push({
        origen: "TRANSVERSAL",
        titol: c.tema,
        tipus: c.tipus,
        gravetat: c.gravetat,
        explotable: !!c.explotable,
        nota: c.nota ?? null,
        a: { pleId: c.abans.pleId, inici: c.abans.inici ?? null, cita: c.abans.cita ?? null, text: c.abans.text },
        b: { pleId: c.despres.pleId, inici: c.despres.inici ?? null, cita: c.despres.cita ?? null, text: c.despres.text },
      });
    }
    for (const c of m.citesClau ?? []) {
      if (c.regidorId !== rid) continue;
      citesClau.push({ cita: c.cita, tema: c.tema, us: c.us, impacte: c.impacte, ref: { pleId: c.ref.pleId, inici: c.ref.inici ?? null, cita: c.ref.cita ?? null } });
    }
    const aRefs = (l: Array<{ pleId: string; inici?: number; cita?: string }> | undefined): RefMoment[] =>
      (l ?? []).map((x) => ({ pleId: x.pleId, inici: x.inici ?? null, cita: x.cita ?? null }));
    for (const al of m.alertes ?? []) if (al.regidorIds?.includes(rid)) alertes.push({ tipus: al.tipus, nivell: al.nivell, text: al.text, refs: aRefs(al.refs) });
    for (const n of m.novetats ?? []) {
      if (n.regidorIds?.includes(rid)) alertes.push({ tipus: n.tipus, nivell: null, text: n.descripcio ? `${n.titol}: ${n.descripcio}` : n.titol, refs: aRefs(n.refs) });
    }
    for (const o of m.oportunitats ?? []) {
      if (o.contraRegidorId === rid) oportunitats.push({ titol: o.titol, tipus: o.tipus, tema: o.tema, prioritat: o.prioritat, accio: o.accioSuggerida, refs: aRefs(o.refs) });
    }
    for (const ind of m.indicadors ?? []) {
      if (ind.regidorId === rid) indicadors.push({ clau: ind.clau, titol: ind.titol, unitat: ind.unitat ?? null, serie: ind.serie.map((s) => ({ pleId: s.pleId, valor: s.valor })) });
    }
    for (const k of m.kpis ?? []) {
      if (k.regidorId === rid) indicadors.push({ clau: k.clau, titol: k.titol, unitat: k.unitat ?? null, serie: [] });
    }
  }
  citesClau.sort((a, b) => b.impacte - a.impacte);
  contradiccions.sort((a, b) => (b.gravetat ?? 0.5) - (a.gravetat ?? 0.5));

  // ── Trajectòria i cronologia del consistori ──
  const trajectoria: FitxaRegidor["trajectoria"] = r.adscripcions.length
    ? r.adscripcions.map((a) => ({ grupId: a.grupId, tipus: a.tipus, desde: a.desde, fins: a.fins, notes: a.notes }))
    : [{ grupId: r.noAdscrit ? null : r.grupId, tipus: r.noAdscrit ? "NO_ADSCRIT" : r.grupId ? "GRUP" : "SENSE_GRUP", desde: r.dataAlta, fins: r.dataBaixa, notes: null }];
  const nomGrup = (a: { grupId: string | null; tipus: string }) =>
    a.tipus === "NO_ADSCRIT" ? "No adscrit/a" : a.tipus === "SENSE_GRUP" || !a.grupId ? "Sense grup" : (grupsPerId.get(a.grupId)?.sigles || grupsPerId.get(a.grupId)?.nom) ?? "Grup desconegut";
  const substitueixR = r.substitueixId ? regPerId.get(r.substitueixId) : undefined;
  const substitutR = input.regidors.find((x) => x.substitueixId === r.id);
  if (r.dataAlta) {
    cronologia.push({
      data: r.dataAlta,
      tipus: substitueixR ? "RELLEU" : "ALTA",
      titol: substitueixR ? `Pren possessió de l'acta (substitueix ${substitueixR.nom})` : "Pren possessió de l'acta",
      fets: [],
    });
  }
  r.adscripcions.forEach((a, k) => {
    if (k === 0 || !a.desde) return;
    cronologia.push({ data: a.desde, tipus: "CANVI_GRUP", titol: `Passa a ${nomGrup(a)}`, fets: a.notes ? [a.notes] : [], destacat: true });
  });
  if (r.dataBaixa) {
    cronologia.push({
      data: r.dataBaixa,
      tipus: "BAIXA",
      titol: substitutR ? `Deixa l'acta (el/la substitueix ${substitutR.nom})` : "Deixa l'acta",
      fets: r.motiuBaixa ? [r.motiuBaixa] : [],
    });
  }
  cronologia.sort((a, b) => (a.data ?? "9999").localeCompare(b.data ?? "9999"));

  return {
    generatAt: ara,
    regidorId: rid,
    grupActual,
    govern: grupActual && grupActual !== GRUP_NO_ADSCRIT ? grupsPerId.get(grupActual)?.govern ?? null : null,
    trajectoria,
    substitueix: substitueixR ? { id: substitueixR.id, nom: substitueixR.nom } : null,
    substitut: substitutR ? { id: substitutR.id, nom: substitutR.nom, dataAlta: substitutR.dataAlta } : null,
    activitat,
    serie,
    vots,
    preguntes,
    interaccions: inter,
    temes: Array.from(temes.values())
      .map((t) => ({ tema: t.tema, segons: arrod(t.segons), plens: t.plens.size }))
      .sort((a, b) => b.segons - a.segons)
      .slice(0, 40),
    to: { sentiment: to.sentiment.valor, confrontacio: to.confrontacio.valor, formalitat: to.formalitat.valor, carregaEmocional: to.carregaEmocional.valor, plens: to.plens },
    paraulesClau: input.textos ? paraulesClau(input.textos.propis, input.textos.altres) : [],
    posicions: posicions.reverse().slice(0, MAX_ITEMS),
    perPostura,
    propostes: propostes.reverse().slice(0, MAX_ITEMS),
    anuncis: anuncis.reverse().slice(0, MAX_ITEMS),
    compromisos: {
      items: compromisos,
      perEstat,
      pctCompliment: avaluats ? arrod(((perEstat.COMPLERT + perEstat.PARCIAL / 2) / avaluats) * 100) : null,
    },
    contradiccions,
    verificacions: { perVeredicte: verifPerVeredicte, items: verificacions },
    citesClau,
    alertes,
    oportunitats,
    indicadors,
    cronologia,
    qualitat: {
      plensAmbAnalisi,
      plensMandatAmbAnalisi,
      transversal: { disponible: !!m, dataTall: m?.dataTall || null, plens: m?.pleIds.length ?? 0 },
    },
  };
}

/** Enllaç al moment del vídeo d'un ple. */
export function hrefMomentPle(basePath: string, pleId: string, inici?: number | null): string {
  const base = `${basePath}/plens/${encodeURIComponent(pleId)}`;
  return inici == null || !Number.isFinite(inici) ? base : `${base}?t=${Math.max(0, Math.floor(inici))}`;
}

/** Ruta de la fitxa d'un regidor. */
export function hrefFitxaRegidor(basePath: string, regidorId: string): string {
  return `${basePath}/plens/regidors/${encodeURIComponent(regidorId)}`;
}
