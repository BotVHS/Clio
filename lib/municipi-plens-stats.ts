/**
 * Estadístiques dels plens municipals — càlculs purs (sense React ni BD).
 *
 * Entrada: `PlensEstadistiquesDataset` (GET /plens/estadistiques) + un filtre.
 * Sortida: tot el que pinta la pestanya «Estadístiques». Tests a
 * __tests__/municipi-plens-stats.test.ts.
 *
 * Model temporal: el PERÍODE (mes/any al qual correspon el ple, ja resolt pel
 * servidor a `periodeAny`/`periodeMes`), no la data de celebració. El ple
 * d'agost celebrat el 30 de juliol compta per a l'agost. Ordre cronològic:
 * període, després data de celebració, després títol; sense període al final.
 *
 * Historial del consistori: el grup de cada torn és `t.g` (grup del regidor EL
 * DIA DEL PLE), mai el grup actual. Els escons surten de `ple.composicio`
 * (escons per grup aquell dia). El mandat (dataAlta–dataBaixa) decideix en
 * quins plens "hi era" cada regidor.
 *
 * Definicions (es mostren també a la UI):
 *   - Temps de paraula d'un torn = fi − inici (segons, mai negatiu).
 *   - Torn = bloc continu d'un mateix parlant (vegeu `tornsEfectius`).
 *   - Intervenció = torn ≥ `llindarIntervencio` segons (20 s per defecte);
 *     la resta són interjeccions (moderació, "gràcies", rèpliques curtes).
 *   - Ritme = paraules / minut; només es calcula amb ≥ 60 s de mostra.
 *   - Assistència activa = plens del seu mandat en què té ≥ 1 torn / plens
 *     seleccionats del seu mandat (no sobre tots els plens: substituts i baixes).
 *   - Escons d'un grup = mitjana dels escons de `composicio` als plens triats;
 *     % escons = escons ponderats per la durada de cada ple (escó·temps).
 *   - Categories amb escons = grups reals + "No adscrits". % temps entre grups
 *     = temps de la categoria / temps de totes les categories amb escons;
 *     representació = % temps entre grups − % escons (punts percentuals).
 *
 * Filtre: el rang de períodes i la selecció de plens trien els plens; els
 * grups, "Altres" i "no identificat" trien quins torns es compten. La
 * cobertura (qualitat de dades) es calcula sempre sobre tots els torns.
 */

import {
  GRUP_NO_ADSCRIT,
  composicioEnData,
  dataReferenciaPle,
  grupEnData,
  regidorActiuEnData,
  type GrupMunicipal,
  type PleAnalisiIA,
  type PleEstadistic,
  type PlensEstadistiquesDataset,
  type Regidor,
  type TornEstadistic,
} from "./municipi-grups";
import { clauPeriode, formatPeriode, periodeEfectiu, type Periode } from "./municipi-plens";

// ─── Claus i constants ────────────────────────────────────────────────────────

/** Torns sense regidor atribuït. */
export const CLAU_NO_ID = "__noid";
/** Regidors sense grup municipal (rol ≠ ALTRES) o d'un grup esborrat. */
export const CLAU_SENSE_GRUP = "__sense_grup";
/** Rol ALTRES (secretaria, intervenció...) sense grup. */
export const CLAU_ALTRES = "__altres";
/** Regidors no adscrits (han deixat el grup però conserven l'acta). */
export const CLAU_NO_ADSCRIT = GRUP_NO_ADSCRIT;

export const COLOR_NO_ID = "#94a3b8";
export const COLOR_SENSE_GRUP = "#64748b";
export const COLOR_ALTRES = "#a8a29e";
export const COLOR_NO_ADSCRIT = "#374151";

export const LLINDAR_INTERVENCIO_PER_DEFECTE = 20;
/** Mínim de segons per calcular un ritme (paraules/minut) fiable. */
export const MIN_SEGONS_RITME = 60;
/** Per sota d'aquests torns, les mitjanes es marquen com a mostra petita. */
export const MIN_TORNS_MITJANA = 5;
/** Per sota d'aquests plens, les comparacions per ple es marquen com a mostra petita. */
export const MIN_PLENS_COMPARACIO = 3;
/** Nombre de franges de la posició relativa dins del ple. */
export const FRANGES_POSICIO = 10;

/** Límits (s) de l'histograma de durades de torn. L'última franja és oberta. */
export const FRANGES_DURADA: readonly { min: number; max: number | null; label: string }[] = [
  { min: 0, max: 5, label: "< 5 s" },
  { min: 5, max: 10, label: "5–10 s" },
  { min: 10, max: 20, label: "10–20 s" },
  { min: 20, max: 30, label: "20–30 s" },
  { min: 30, max: 60, label: "30–60 s" },
  { min: 60, max: 120, label: "1–2 min" },
  { min: 120, max: 300, label: "2–5 min" },
  { min: 300, max: 600, label: "5–10 min" },
  { min: 600, max: null, label: "≥ 10 min" },
];

// ─── Filtre ───────────────────────────────────────────────────────────────────

export interface FiltreEstadistiques {
  /** Període inicial inclusiu "YYYY-MM" (clauPeriode), o null */
  desde: string | null;
  /** Període final inclusiu "YYYY-MM", o null */
  fins: string | null;
  /** ids de plens; null = tots els del rang */
  plens: string[] | null;
  /** claus de grup (id, CLAU_NO_ADSCRIT, CLAU_SENSE_GRUP, CLAU_ALTRES); null = tots */
  grups: string[] | null;
  /** Compta els regidors amb rol ALTRES (secretaria, intervenció...) */
  incloureAltres: boolean;
  /** Compta els torns no identificats (temps total, quotes per grup) */
  incloureNoIdentificat: boolean;
  /** Segons mínims perquè un torn sigui una "intervenció" */
  llindarIntervencio: number;
}

export const FILTRE_PER_DEFECTE: FiltreEstadistiques = {
  desde: null,
  fins: null,
  plens: null,
  grups: null,
  incloureAltres: true,
  incloureNoIdentificat: true,
  llindarIntervencio: LLINDAR_INTERVENCIO_PER_DEFECTE,
};

export function filtreActiu(f: FiltreEstadistiques): boolean {
  return (
    !!f.desde ||
    !!f.fins ||
    f.plens !== null ||
    f.grups !== null ||
    f.incloureAltres !== FILTRE_PER_DEFECTE.incloureAltres ||
    f.incloureNoIdentificat !== FILTRE_PER_DEFECTE.incloureNoIdentificat ||
    f.llindarIntervencio !== FILTRE_PER_DEFECTE.llindarIntervencio
  );
}

// ─── Utilitats bàsiques ──────────────────────────────────────────────────────

export function duradaTorn(t: Pick<TornEstadistic, "s" | "e">): number {
  return Math.max(0, t.e - t.s);
}

/** Durada del ple: la declarada o, si no n'hi ha, el final de l'últim torn. */
export function duradaPle(p: Pick<PleEstadistic, "duradaSegons" | "torns">): number {
  if (p.duradaSegons && p.duradaSegons > 0) return p.duradaSegons;
  let max = 0;
  for (const t of p.torns) if (t.e > max) max = t.e;
  return max;
}

/** "YYYY-MM-DD" de la data de celebració, o null. */
export function dataDia(p: Pick<PleEstadistic, "dataPle">): string | null {
  if (!p.dataPle) return null;
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(p.dataPle);
  return m ? m[1] : null;
}

type AmbPeriode = Pick<PleEstadistic, "dataPle"> & Partial<Pick<PleEstadistic, "periodeAny" | "periodeMes">>;

/** Període (mes/any al qual correspon) del ple; null si no se sap. */
export function periodePle(p: AmbPeriode): Periode | null {
  return periodeEfectiu({ periodeAny: p.periodeAny ?? null, periodeMes: p.periodeMes ?? null, dataPle: p.dataPle });
}

/** "YYYY-MM" del període del ple, o null. */
export function clauPeriodePle(p: AmbPeriode): string | null {
  const per = periodePle(p);
  return per ? clauPeriode(per) : null;
}

/** "2026-08" → { any: 2026, mes: 8 } (null si no és vàlida). */
export function periodeDeClau(clau: string | null | undefined): Periode | null {
  const m = clau ? /^(\d{4})-(\d{2})$/.exec(clau) : null;
  if (!m) return null;
  const mes = Number(m[2]);
  return mes >= 1 && mes <= 12 ? { any: Number(m[1]), mes } : null;
}

/** Suma (o resta) mesos a un període. */
export function sumarMesos(p: Periode, n: number): Periode {
  const idx = p.any * 12 + (p.mes - 1) + n;
  return { any: Math.floor(idx / 12), mes: (((idx % 12) + 12) % 12) + 1 };
}

/** Ordre cronològic: període, data de celebració, títol; sense període al final. */
export function ordenarPlens<T extends AmbPeriode & Pick<PleEstadistic, "titol" | "id">>(plens: T[]): T[] {
  const claus = new Map(plens.map((p) => [p, clauPeriodePle(p)]));
  return [...plens].sort((a, b) => {
    const pa = claus.get(a) ?? null;
    const pb = claus.get(b) ?? null;
    if (pa && pb && pa !== pb) return pa < pb ? -1 : 1;
    if (pa && !pb) return -1;
    if (!pa && pb) return 1;
    const da = dataDia(a);
    const db = dataDia(b);
    if (da && db && da !== db) return da < db ? -1 : 1;
    if (da && !db) return -1;
    if (!da && db) return 1;
    return (a.titol ?? a.id).localeCompare(b.titol ?? b.id, "ca");
  });
}

/** Anys (de període) amb algun ple, de més recent a més antic. */
export function anysDisponibles(plens: AmbPeriode[]): number[] {
  const s = new Set<number>();
  for (const p of plens) {
    const per = periodePle(p);
    if (per) s.add(per.any);
  }
  return Array.from(s).sort((a, b) => b - a);
}

/** Rang "un any sencer" de períodes. */
export function rangAny(any: number): { desde: string; fins: string } {
  return { desde: `${any}-01`, fins: `${any}-12` };
}

/**
 * "Últims 12 mesos" en períodes: del mes d'avui − 11 en endavant (sense límit
 * superior, perquè un ple d'un període futur — el d'agost celebrat al juliol —
 * també hi entri).
 */
export function rangUltims12Mesos(avui: Date): { desde: string; fins: null } {
  const ara: Periode = { any: avui.getFullYear(), mes: avui.getMonth() + 1 };
  return { desde: clauPeriode(sumarMesos(ara, -11)), fins: null };
}

/** Enllaç al visor del ple en un segon concret. */
export function hrefMoment(basePath: string, pleId: string, segons?: number | null): string {
  const base = `${basePath}/plens/${encodeURIComponent(pleId)}`;
  return segons == null ? base : `${base}?t=${Math.max(0, Math.floor(segons))}`;
}

export function pct(part: number, total: number): number {
  return total > 0 ? (part / total) * 100 : 0;
}

/** Mediana (0 si buit). */
export function mediana(valors: number[]): number {
  if (valors.length === 0) return 0;
  const v = [...valors].sort((a, b) => a - b);
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

// ─── Context de grups ─────────────────────────────────────────────────────────

export interface GrupInfo {
  clau: string;
  nom: string;
  sigles: string | null;
  color: string;
  /** null per a les pseudo-categories */
  govern: boolean | null;
  ordre: number;
  /** És un grup municipal de veritat (no "no adscrits"/"sense grup"/"altres"/"no identificat") */
  real: boolean;
  /** Ocupa escons i entra a la comparació temps/escons (grups reals i no adscrits) */
  ambEscons: boolean;
  grup: GrupMunicipal | null;
}

export interface ContextEstadistiques {
  grups: GrupInfo[];
  grupPerClau: Map<string, GrupInfo>;
  regidorPerId: Map<string, Regidor>;
  /** regidorId → clau del grup ACTUAL (només per a etiquetes; les estadístiques fan servir t.g) */
  clauDeRegidor: Map<string, string>;
  /** ids dels grups municipals reals */
  grupsReals: Set<string>;
}

export const GRUP_NO_ID: GrupInfo = {
  clau: CLAU_NO_ID, nom: "No identificat", sigles: "?", color: COLOR_NO_ID, govern: null, ordre: 10_003, real: false, ambEscons: false, grup: null,
};
export const GRUP_NO_ADSCRIT_INFO: GrupInfo = {
  clau: CLAU_NO_ADSCRIT, nom: "No adscrits", sigles: "No adscr.", color: COLOR_NO_ADSCRIT, govern: null, ordre: 9_999, real: false, ambEscons: true, grup: null,
};
const GRUP_SENSE_GRUP_INFO: GrupInfo = {
  clau: CLAU_SENSE_GRUP, nom: "Sense grup", sigles: null, color: COLOR_SENSE_GRUP, govern: null, ordre: 10_000, real: false, ambEscons: false, grup: null,
};
const GRUP_ALTRES_INFO: GrupInfo = {
  clau: CLAU_ALTRES, nom: "Altres (secretaria...)", sigles: null, color: COLOR_ALTRES, govern: null, ordre: 10_001, real: false, ambEscons: false, grup: null,
};

/**
 * Clau d'estadística a partir d'un grup "en brut" (t.g, grupEnData o clau de
 * composicio): grupId conegut, CLAU_NO_ADSCRIT, o CLAU_ALTRES / CLAU_SENSE_GRUP.
 */
export function clauDeGrup(g: string | null | undefined, rol: Regidor["rol"] | null, grupsIds: Set<string> | Map<string, unknown>): string {
  if (g === GRUP_NO_ADSCRIT) return CLAU_NO_ADSCRIT;
  if (g && grupsIds.has(g)) return g;
  return rol === "ALTRES" ? CLAU_ALTRES : CLAU_SENSE_GRUP;
}

export function construirContext(dataset: Pick<PlensEstadistiquesDataset, "grups" | "regidors"> & { plens?: PleEstadistic[] }): ContextEstadistiques {
  const grups: GrupInfo[] = [...dataset.grups]
    .sort((a, b) => a.ordre - b.ordre || a.nom.localeCompare(b.nom, "ca"))
    .map((g) => ({ clau: g.id, nom: g.nom, sigles: g.sigles, color: g.color, govern: g.govern, ordre: g.ordre, real: true, ambEscons: true, grup: g }));
  const ids = new Set(grups.map((g) => g.clau));
  const clauDeRegidor = new Map<string, string>();
  const regidorPerId = new Map<string, Regidor>();
  const presents = new Set<string>();
  for (const r of dataset.regidors) {
    regidorPerId.set(r.id, r);
    const clau = clauDeGrup(r.noAdscrit ? GRUP_NO_ADSCRIT : r.grupId, r.rol, ids);
    clauDeRegidor.set(r.id, clau);
    presents.add(clau);
    for (const a of r.adscripcions ?? []) presents.add(clauDeGrup(a.tipus === "NO_ADSCRIT" ? GRUP_NO_ADSCRIT : a.tipus === "SENSE_GRUP" ? null : a.grupId, r.rol, ids));
  }
  for (const p of dataset.plens ?? []) {
    for (const t of p.torns) {
      const r = t.r ? regidorPerId.get(t.r) : undefined;
      if (r && t.g !== undefined) presents.add(clauDeGrup(t.g, r.rol, ids));
    }
  }
  if (presents.has(CLAU_NO_ADSCRIT)) grups.push(GRUP_NO_ADSCRIT_INFO);
  if (presents.has(CLAU_SENSE_GRUP)) grups.push(GRUP_SENSE_GRUP_INFO);
  if (presents.has(CLAU_ALTRES)) grups.push(GRUP_ALTRES_INFO);
  const grupPerClau = new Map(grups.map((g) => [g.clau, g]));
  grupPerClau.set(CLAU_NO_ID, GRUP_NO_ID);
  if (!grupPerClau.has(CLAU_NO_ADSCRIT)) grupPerClau.set(CLAU_NO_ADSCRIT, GRUP_NO_ADSCRIT_INFO);
  if (!grupPerClau.has(CLAU_SENSE_GRUP)) grupPerClau.set(CLAU_SENSE_GRUP, GRUP_SENSE_GRUP_INFO);
  if (!grupPerClau.has(CLAU_ALTRES)) grupPerClau.set(CLAU_ALTRES, GRUP_ALTRES_INFO);
  return { grups, grupPerClau, regidorPerId, clauDeRegidor, grupsReals: ids };
}

export function etiquetaGrup(g: Pick<GrupInfo, "nom" | "sigles">): string {
  return g.sigles || g.nom;
}

/**
 * Mandat conegut? Un regidor inactiu sense data de baixa (dades antigues) no
 * té mandat conegut: no es compta com a present en cap ple per defecte.
 */
export function mandatConegut(r: Pick<Regidor, "actiu" | "dataBaixa">): boolean {
  return r.actiu || !!r.dataBaixa;
}

/** Tenia l'acta el dia del ple (segons dataAlta–dataBaixa)? */
export function regidorEnPle(r: Regidor, ref: Date | null): boolean {
  return mandatConegut(r) && regidorActiuEnData(r, ref);
}

// ─── Selecció ─────────────────────────────────────────────────────────────────

/**
 * Plens que passen el rang de períodes i la selecció explícita, en ordre
 * cronològic. Amb un rang actiu, els plens sense període queden fora.
 */
export function seleccionarPlens(plens: PleEstadistic[], f: Pick<FiltreEstadistiques, "desde" | "fins" | "plens">): PleEstadistic[] {
  const sel = f.plens ? new Set(f.plens) : null;
  const out = plens.filter((p) => {
    if (sel && !sel.has(p.id)) return false;
    if (f.desde || f.fins) {
      const c = clauPeriodePle(p);
      if (!c) return false;
      if (f.desde && c < f.desde) return false;
      if (f.fins && c > f.fins) return false;
    }
    return true;
  });
  return ordenarPlens(out);
}

/**
 * Clau de grup del torn si es compta amb aquest filtre, o null si s'exclou.
 * El grup és `t.g` (el del dia del ple). Un regidorId desconegut (regidor
 * eliminat) es tracta com a no identificat.
 */
export function clauTorn(
  t: Pick<TornEstadistic, "r"> & { g?: string | null },
  ctx: ContextEstadistiques,
  f: Pick<FiltreEstadistiques, "incloureAltres" | "incloureNoIdentificat">,
  grupsSel: Set<string> | null
): string | null {
  const reg = t.r ? ctx.regidorPerId.get(t.r) : undefined;
  if (!reg) return f.incloureNoIdentificat ? CLAU_NO_ID : null;
  if (!f.incloureAltres && reg.rol === "ALTRES") return null;
  // Compatibilitat: un dataset sense `g` (versió antiga) fa servir el grup actual
  const clau = t.g === undefined ? ctx.clauDeRegidor.get(reg.id) ?? CLAU_SENSE_GRUP : clauDeGrup(t.g, reg.rol, ctx.grupsReals);
  if (grupsSel && !grupsSel.has(clau)) return null;
  return clau;
}

// ─── Tipus de resultat ───────────────────────────────────────────────────────

export interface Kpis {
  plens: number;
  /** Suma de la durada dels plens (s) */
  segonsPlens: number;
  /** Temps de paraula transcrit (tots els torns dels plens triats, sense filtre de grup) */
  segonsParlats: number;
  /** Del temps parlat, l'atribuït a algun regidor */
  segonsIdentificats: number;
  /** % segonsIdentificats / segonsParlats */
  cobertura: number;
  /** Comptes sobre els torns considerats pel filtre */
  torns: number;
  intervencions: number;
  paraules: number;
  segonsConsiderats: number;
  mitjanaDuradaPle: number;
  regidorsAmbParaula: number;
  regidorsConsiderats: number;
}

export interface TramGrupRegidor {
  clau: string;
  segons: number;
  torns: number;
  /** Plens del mandat en què era d'aquest grup */
  plens: number;
  /** Primer i darrer període (clau "YYYY-MM") amb aquest grup a la selecció */
  primer: string | null;
  darrer: string | null;
}

export interface RegidorStats {
  regidor: Regidor;
  /** Grup del darrer ple seleccionat del seu mandat (o l'actual si no n'hi ha) */
  clauGrup: string;
  /** Grups pels quals ha estat/parlat a la selecció, en ordre cronològic ("JxP → No adscrit") */
  trajectoria: string[];
  /** Temps i torns per grup (ordre de `trajectoria`) */
  perGrup: TramGrupRegidor[];
  segons: number;
  /** % sobre el temps considerat */
  pctTemps: number;
  torns: number;
  intervencions: number;
  interjeccions: number;
  paraules: number;
  /** paraules/minut, null si mostra < MIN_SEGONS_RITME */
  ritme: number | null;
  mitjanaTorn: number;
  medianaTorn: number;
  maxTorn: number;
  /** Ple i inici del torn més llarg */
  maxTornPle: string | null;
  maxTornInici: number | null;
  /** Plens seleccionats amb ≥ 1 torn (tots) */
  plensAmbParaula: number;
  /** Plens seleccionats dins del seu mandat (denominador de l'assistència) */
  plensMandat: number;
  /** Plens del mandat amb ≥ 1 torn */
  plensAmbParaulaMandat: number;
  /** % plensAmbParaulaMandat / plensMandat */
  assistenciaActiva: number;
  /** Temps / plens del mandat */
  segonsPerPle: number;
  /** Inactiu sense data de baixa: el denominador és tot el període */
  mandatDesconegut: boolean;
  mostraPetita: boolean;
  vegadesPrimer: number;
  vegadesUltim: number;
}

export interface GrupStats {
  info: GrupInfo;
  segons: number;
  /** % sobre el temps considerat (inclou no identificat si s'inclou) */
  pctTemps: number;
  /** % sobre el temps de les categories amb escons; null per a les altres */
  pctTempsGrups: number | null;
  torns: number;
  intervencions: number;
  interjeccions: number;
  paraules: number;
  /** Regidors diferents que han estat al grup en algun ple seleccionat (o hi han parlat) */
  membres: number;
  /** Escons mitjans als plens seleccionats (composicio de cada ple) */
  escons: number;
  /** % d'escons ponderat per la durada dels plens; null si no aplica */
  pctEscons: number | null;
  /** pctTempsGrups − pctEscons (punts percentuals); null si no aplica */
  representacio: number | null;
  /** Temps per escó mitjà (normalitza la mida del grup); null sense escons */
  segonsPerEsco: number | null;
  mitjanaTorn: number;
  regidorsAmbParaula: number;
}

export interface BlocGovern {
  segons: number;
  torns: number;
  intervencions: number;
  /** Escons mitjans */
  escons: number;
  regidors: number;
}

export interface GovernOposicio {
  govern: BlocGovern;
  oposicio: BlocGovern;
  noAdscrits: BlocGovern;
  /** sense grup + altres */
  altres: { segons: number; torns: number };
  noIdentificat: { segons: number; torns: number };
}

export interface PresidenciaStats {
  regidors: Regidor[];
  segons: number;
  torns: number;
  intervencions: number;
  interjeccions: number;
  mitjanaTorn: number;
  /** % sobre el temps considerat */
  pctTemps: number;
  /** % sobre els torns considerats */
  pctTorns: number;
  /** temps presidència / temps de la resta de regidors identificats */
  ratioResta: number | null;
  tornsPerPle: number;
  /** % de torns de la presidència que són interjeccions (indicador de moderació) */
  pctModeracio: number;
}

export interface PleStats {
  ple: PleEstadistic;
  /** Data de celebració "YYYY-MM-DD" */
  data: string | null;
  /** Període al qual correspon */
  periode: Periode | null;
  /** Data de referència per a l'historial (ms) — celebració o dia 15 del període */
  dataRef: number | null;
  durada: number;
  segonsParlats: number;
  segonsConsiderats: number;
  segonsNoIdentificat: number;
  pctIdentificat: number;
  torns: number;
  tornsConsiderats: number;
  /** Parlants diferents (regidors + parlants de la diarització sense regidor) */
  parlants: number;
  regidorsAmbParaula: number;
  perGrup: Record<string, number>;
  perRegidor: Record<string, { s: number; t: number; p: number }>;
  /** Regidors amb l'acta el dia del ple → clau del seu grup aquell dia */
  mandat: Record<string, string>;
  /** Escons per clau d'estadística aquell dia */
  escons: Record<string, number>;
  grupDominant: { clau: string; pct: number } | null;
  primer: string | null;
  ultim: string | null;
}

export interface TornDestacat {
  pleId: string;
  pleTitol: string | null;
  data: string | null;
  periode: Periode | null;
  regidorId: string | null;
  speaker: string | null;
  clauGrup: string;
  inici: number;
  durada: number;
  paraules: number;
}

export interface FrangaDurada {
  label: string;
  min: number;
  max: number | null;
  torns: number;
  segons: number;
  perGrup: Record<string, number>;
}

export interface QualitatDades {
  segonsNoIdentificat: number;
  pctNoIdentificat: number;
  tornsNoIdentificat: number;
  plensAmbPendents: { ple: PleEstadistic; parlantsSenseAssignar: number; pctNoIdentificat: number; segonsNoIdentificat: number }[];
  plensSenseTorns: PleEstadistic[];
  /** Plens seleccionats sense data de celebració */
  plensSenseData: number;
  /** Plens seleccionats sense període */
  plensSensePeriode: number;
  /** Plens del dataset sense període que el rang de períodes ha deixat fora */
  sensePeriodeExclosos: number;
  /** Torns amb regidorId que ja no existeix */
  tornsRegidorDesconegut: number;
  /** Plens seleccionats sense cap escó conegut (sense regidors amb mandat aquell dia) */
  plensSenseComposicio: number;
}

export interface Estadistiques {
  ctx: ContextEstadistiques;
  filtre: FiltreEstadistiques;
  plens: PleStats[];
  kpis: Kpis;
  regidors: RegidorStats[];
  grups: GrupStats[];
  noIdentificat: { segons: number; torns: number; paraules: number; pctTemps: number };
  governOposicio: GovernOposicio;
  presidencia: PresidenciaStats | null;
  topTorns: TornDestacat[];
  histograma: FrangaDurada[];
  /** clau de grup → segons per franja de posició (FRANGES_POSICIO) */
  posicio: Record<string, number[]>;
  qualitat: QualitatDades;
}

// ─── Càlcul principal ────────────────────────────────────────────────────────

interface AccRegidor {
  segons: number;
  torns: number;
  intervencions: number;
  paraules: number;
  durades: number[];
  max: number;
  maxPle: string | null;
  maxInici: number | null;
  plens: number;
  plensMandat: number;
  plensAmbParaulaMandat: number;
  primer: number;
  ultim: number;
  trajectoria: string[];
  perGrup: Map<string, TramGrupRegidor>;
}

interface AccGrup {
  segons: number;
  torns: number;
  intervencions: number;
  paraules: number;
}

function frangaDurada(d: number): number {
  for (let i = FRANGES_DURADA.length - 1; i >= 0; i--) if (d >= FRANGES_DURADA[i].min) return i;
  return 0;
}

const TOP_TORNS = 25;

/** Escons per clau d'estadística a partir de `composicio` (o calculats si el ple no en porta). */
function esconsDelPle(ple: PleEstadistic, ref: Date | null, ctx: ContextEstadistiques, regidors: Regidor[]): Record<string, number> {
  const comp = ple.composicio ?? composicioEnData(regidors, ref);
  const out: Record<string, number> = {};
  for (const [k, n] of Object.entries(comp)) {
    if (!n) continue;
    const clau = k === "" ? CLAU_SENSE_GRUP : clauDeGrup(k, null, ctx.grupsReals);
    out[clau] = (out[clau] ?? 0) + n;
  }
  return out;
}

/** Calcula totes les estadístiques en una sola passada pels torns dels plens triats. */
export function calcularEstadistiques(dataset: PlensEstadistiquesDataset, filtre: FiltreEstadistiques, ctxIn?: ContextEstadistiques): Estadistiques {
  const ctx = ctxIn ?? construirContext(dataset);
  const f = filtre;
  const llindar = Math.max(0, f.llindarIntervencio);
  const grupsSel = f.grups ? new Set(f.grups) : null;
  const plensSel = seleccionarPlens(dataset.plens, f);
  const regidorsArr = Array.from(ctx.regidorPerId.values());
  const grupsReals = ctx.grupsReals;

  const accR = new Map<string, AccRegidor>();
  const accG = new Map<string, AccGrup>();
  const nouR = (): AccRegidor => ({
    segons: 0, torns: 0, intervencions: 0, paraules: 0, durades: [], max: 0, maxPle: null, maxInici: null, plens: 0, plensMandat: 0, plensAmbParaulaMandat: 0,
    primer: 0, ultim: 0, trajectoria: [], perGrup: new Map(),
  });
  const getR = (id: string): AccRegidor => {
    let a = accR.get(id);
    if (!a) accR.set(id, (a = nouR()));
    return a;
  };
  const nouG = (): AccGrup => ({ segons: 0, torns: 0, intervencions: 0, paraules: 0 });
  const tram = (a: AccRegidor, clau: string, periode: string | null): TramGrupRegidor => {
    let x = a.perGrup.get(clau);
    if (!x) a.perGrup.set(clau, (x = { clau, segons: 0, torns: 0, plens: 0, primer: null, darrer: null }));
    if (periode) {
      if (!x.primer || periode < x.primer) x.primer = periode;
      if (!x.darrer || periode > x.darrer) x.darrer = periode;
    }
    if (a.trajectoria[a.trajectoria.length - 1] !== clau) a.trajectoria.push(clau);
    return x;
  };

  const histograma: FrangaDurada[] = FRANGES_DURADA.map((b) => ({ label: b.label, min: b.min, max: b.max, torns: 0, segons: 0, perGrup: {} }));
  const posicio: Record<string, number[]> = {};
  const top: TornDestacat[] = [];
  let topMin = 0;

  let segonsParlats = 0;
  let segonsIdentificats = 0;
  let segonsPlens = 0;
  let tornsNoId = 0;
  let tornsDesconeguts = 0;
  let plensSenseData = 0;
  let plensSensePeriode = 0;
  let plensSenseComposicio = 0;

  // Escons: suma (per a la mitjana) i escó·temps (per al %)
  const sumaEscons = new Map<string, number>();
  const esconsTemps = new Map<string, number>();
  let plensAmbEscons = 0;
  let pesTotal = 0;
  const membres = new Map<string, Set<string>>();
  const parlants = new Map<string, Set<string>>();
  const afegir = (m: Map<string, Set<string>>, k: string, id: string) => {
    let s = m.get(k);
    if (!s) m.set(k, (s = new Set()));
    s.add(id);
  };

  const plensStats: PleStats[] = [];
  const totesDurades = plensSel.map(duradaPle);
  const ponderarPerDurada = totesDurades.some((d) => d > 0);

  plensSel.forEach((ple, iPle) => {
    const dur = totesDurades[iPle];
    segonsPlens += dur;
    const per = periodePle(ple);
    const clauPer = per ? clauPeriode(per) : null;
    if (!dataDia(ple)) plensSenseData++;
    if (!per) plensSensePeriode++;
    const ref = dataReferenciaPle({ dataPle: ple.dataPle, periodeAny: per?.any ?? null, periodeMes: per?.mes ?? null });

    // Mandat i grup de cada regidor aquell dia
    const mandat: Record<string, string> = {};
    for (const r of regidorsArr) {
      if (!regidorEnPle(r, ref)) continue;
      const clau = clauDeGrup(grupEnData(r, ref), r.rol, grupsReals);
      mandat[r.id] = clau;
      afegir(membres, clau, r.id);
      const a = getR(r.id);
      // Amb filtre de grups, el denominador són els plens en què era d'un grup triat
      if (!grupsSel || grupsSel.has(clau)) a.plensMandat++;
      tram(a, clau, clauPer).plens++;
    }

    // Escons del dia
    const escons = esconsDelPle(ple, ref, ctx, regidorsArr);
    const pes = ponderarPerDurada ? dur : 1;
    for (const [clau, n] of Object.entries(escons)) {
      if (!ctx.grupPerClau.get(clau)?.ambEscons) continue;
      if (grupsSel && !grupsSel.has(clau)) continue;
      sumaEscons.set(clau, (sumaEscons.get(clau) ?? 0) + n);
      esconsTemps.set(clau, (esconsTemps.get(clau) ?? 0) + n * pes);
      pesTotal += n * pes;
    }
    if (Object.keys(escons).length) plensAmbEscons++;
    else plensSenseComposicio++;

    const ps: PleStats = {
      ple, data: dataDia(ple), periode: per, dataRef: ref ? ref.getTime() : null, durada: dur, segonsParlats: 0, segonsConsiderats: 0, segonsNoIdentificat: 0, pctIdentificat: 0,
      torns: ple.torns.length, tornsConsiderats: 0, parlants: 0, regidorsAmbParaula: 0, perGrup: {}, perRegidor: {}, mandat, escons, grupDominant: null, primer: null, ultim: null,
    };
    const parlantsPle = new Set<string>();
    for (const t of ple.torns) {
      const d = duradaTorn(t);
      segonsParlats += d;
      ps.segonsParlats += d;
      const reg = t.r ? ctx.regidorPerId.get(t.r) : undefined;
      if (t.r && !reg) tornsDesconeguts++;
      if (reg) {
        segonsIdentificats += d;
        parlantsPle.add(`r:${reg.id}`);
      } else {
        ps.segonsNoIdentificat += d;
        tornsNoId++;
        parlantsPle.add(`k:${t.k ?? "?"}`);
      }
      const clau = clauTorn(t, ctx, f, grupsSel);
      if (clau === null) continue;

      const esInterv = d >= llindar;
      ps.segonsConsiderats += d;
      ps.tornsConsiderats++;
      ps.perGrup[clau] = (ps.perGrup[clau] ?? 0) + d;

      const g = accG.get(clau) ?? nouG();
      g.segons += d;
      g.torns++;
      g.paraules += t.p;
      if (esInterv) g.intervencions++;
      accG.set(clau, g);

      const hb = histograma[frangaDurada(d)];
      hb.torns++;
      hb.segons += d;
      hb.perGrup[clau] = (hb.perGrup[clau] ?? 0) + 1;

      if (dur > 0) {
        const rel = Math.min(0.999999, Math.max(0, (t.s + t.e) / 2 / dur));
        const fr = (posicio[clau] ??= new Array(FRANGES_POSICIO).fill(0));
        fr[Math.floor(rel * FRANGES_POSICIO)] += d;
      }

      if (reg) {
        const a = getR(reg.id);
        a.segons += d;
        a.torns++;
        a.paraules += t.p;
        a.durades.push(d);
        if (esInterv) a.intervencions++;
        if (d > a.max) {
          a.max = d;
          a.maxPle = ple.id;
          a.maxInici = t.s;
        }
        const tg = tram(a, clau, clauPer);
        tg.segons += d;
        tg.torns++;
        afegir(parlants, clau, reg.id);
        afegir(membres, clau, reg.id);
        const pr = (ps.perRegidor[reg.id] ??= { s: 0, t: 0, p: 0 });
        pr.s += d;
        pr.t++;
        pr.p += t.p;
        if (ps.primer === null) ps.primer = reg.id;
        ps.ultim = reg.id;
      }

      if (top.length < TOP_TORNS || d > topMin) {
        top.push({ pleId: ple.id, pleTitol: ple.titol, data: ps.data, periode: per, regidorId: reg?.id ?? null, speaker: t.k, clauGrup: clau, inici: t.s, durada: d, paraules: t.p });
        if (top.length > TOP_TORNS * 2) {
          top.sort((x, y) => y.durada - x.durada);
          top.length = TOP_TORNS;
        }
        topMin = top.length >= TOP_TORNS ? Math.min(...top.map((x) => x.durada)) : 0;
      }
    }
    ps.parlants = parlantsPle.size;
    ps.pctIdentificat = pct(ps.segonsParlats - ps.segonsNoIdentificat, ps.segonsParlats);
    for (const rid of Object.keys(ps.perRegidor)) {
      const a = accR.get(rid);
      if (!a) continue;
      a.plens++;
      if (rid in mandat && (!grupsSel || grupsSel.has(mandat[rid]))) a.plensAmbParaulaMandat++;
    }
    ps.regidorsAmbParaula = Object.keys(ps.perRegidor).length;
    if (ps.primer) accR.get(ps.primer)!.primer++;
    if (ps.ultim) accR.get(ps.ultim)!.ultim++;
    let dom: { clau: string; pct: number } | null = null;
    for (const [clau, s] of Object.entries(ps.perGrup)) {
      if (clau === CLAU_NO_ID) continue;
      const p = pct(s, ps.segonsConsiderats);
      if (!dom || p > dom.pct) dom = { clau, pct: p };
    }
    ps.grupDominant = dom;
    plensStats.push(ps);
  });

  top.sort((x, y) => y.durada - x.durada);
  top.length = Math.min(top.length, TOP_TORNS);

  const nPlens = plensSel.length;
  let segonsConsiderats = 0;
  let tornsConsiderats = 0;
  let paraulesConsiderades = 0;
  let intervencionsConsiderades = 0;
  accG.forEach((g) => {
    segonsConsiderats += g.segons;
    tornsConsiderats += g.torns;
    paraulesConsiderades += g.paraules;
    intervencionsConsiderades += g.intervencions;
  });

  // Regidors: els que han parlat o tenien l'acta en algun ple seleccionat
  const regidors: RegidorStats[] = [];
  for (const r of regidorsArr) {
    if (!f.incloureAltres && r.rol === "ALTRES") continue;
    const a = accR.get(r.id);
    if (!a || (a.torns === 0 && a.plensMandat === 0)) continue;
    const trajectoria = grupsSel ? a.trajectoria.filter((c) => grupsSel.has(c)) : a.trajectoria;
    if (grupsSel && trajectoria.length === 0) continue;
    // Elimina repeticions consecutives que hagin quedat en filtrar
    const traj = trajectoria.filter((c, i) => i === 0 || trajectoria[i - 1] !== c);
    const desconegut = !mandatConegut(r);
    const plensMandat = desconegut ? nPlens : a.plensMandat;
    const ambParaulaMandat = desconegut ? a.plens : a.plensAmbParaulaMandat;
    const perGrup = Array.from(new Set(traj)).map((c) => a.perGrup.get(c)!).filter(Boolean);
    regidors.push({
      regidor: r,
      clauGrup: traj[traj.length - 1] ?? ctx.clauDeRegidor.get(r.id) ?? CLAU_SENSE_GRUP,
      trajectoria: traj,
      perGrup,
      segons: a.segons,
      pctTemps: pct(a.segons, segonsConsiderats),
      torns: a.torns,
      intervencions: a.intervencions,
      interjeccions: a.torns - a.intervencions,
      paraules: a.paraules,
      ritme: a.segons >= MIN_SEGONS_RITME ? a.paraules / (a.segons / 60) : null,
      mitjanaTorn: a.torns ? a.segons / a.torns : 0,
      medianaTorn: mediana(a.durades),
      maxTorn: a.max,
      maxTornPle: a.maxPle,
      maxTornInici: a.maxInici,
      plensAmbParaula: a.plens,
      plensMandat,
      plensAmbParaulaMandat: ambParaulaMandat,
      assistenciaActiva: pct(ambParaulaMandat, plensMandat),
      segonsPerPle: plensMandat ? a.segons / plensMandat : 0,
      mandatDesconegut: desconegut,
      mostraPetita: a.torns < MIN_TORNS_MITJANA,
      vegadesPrimer: a.primer,
      vegadesUltim: a.ultim,
    });
  }
  regidors.sort((a, b) => b.segons - a.segons || a.regidor.nom.localeCompare(b.regidor.nom, "ca"));

  // Grups
  let segonsAmbEscons = 0;
  accG.forEach((g, clau) => {
    if (ctx.grupPerClau.get(clau)?.ambEscons) segonsAmbEscons += g.segons;
  });
  const consideratsIds = new Set(regidors.map((r) => r.regidor.id));
  const comptar = (m: Map<string, Set<string>>, clau: string) => {
    let n = 0;
    m.get(clau)?.forEach((id) => {
      if (consideratsIds.has(id)) n++;
    });
    return n;
  };

  const grups: GrupStats[] = [];
  for (const info of ctx.grups) {
    if (grupsSel && !grupsSel.has(info.clau)) continue;
    if (!f.incloureAltres && info.clau === CLAU_ALTRES) continue;
    const g = accG.get(info.clau) ?? nouG();
    const nMembres = comptar(membres, info.clau);
    const escons = plensAmbEscons ? (sumaEscons.get(info.clau) ?? 0) / plensAmbEscons : 0;
    if (g.torns === 0 && nMembres === 0 && escons === 0) continue;
    const pctTempsGrups = info.ambEscons ? pct(g.segons, segonsAmbEscons) : null;
    const pctEscons = info.ambEscons && pesTotal > 0 ? pct(esconsTemps.get(info.clau) ?? 0, pesTotal) : null;
    grups.push({
      info,
      segons: g.segons,
      pctTemps: pct(g.segons, segonsConsiderats),
      pctTempsGrups,
      torns: g.torns,
      intervencions: g.intervencions,
      interjeccions: g.torns - g.intervencions,
      paraules: g.paraules,
      membres: nMembres,
      escons,
      pctEscons,
      representacio: info.ambEscons && pctEscons !== null && segonsAmbEscons > 0 ? (pctTempsGrups ?? 0) - pctEscons : null,
      segonsPerEsco: escons > 0 ? g.segons / escons : null,
      mitjanaTorn: g.torns ? g.segons / g.torns : 0,
      regidorsAmbParaula: comptar(parlants, info.clau),
    });
  }

  const noIdAcc = accG.get(CLAU_NO_ID) ?? nouG();
  const noIdentificat = { segons: noIdAcc.segons, torns: noIdAcc.torns, paraules: noIdAcc.paraules, pctTemps: pct(noIdAcc.segons, segonsConsiderats) };

  // Govern / oposició / no adscrits
  const bloc = (): BlocGovern => ({ segons: 0, torns: 0, intervencions: 0, escons: 0, regidors: 0 });
  const go: GovernOposicio = {
    govern: bloc(), oposicio: bloc(), noAdscrits: bloc(), altres: { segons: 0, torns: 0 }, noIdentificat: { segons: noIdAcc.segons, torns: noIdAcc.torns },
  };
  for (const g of grups) {
    if (g.info.real || g.info.clau === CLAU_NO_ADSCRIT) {
      const b = g.info.clau === CLAU_NO_ADSCRIT ? go.noAdscrits : g.info.govern ? go.govern : go.oposicio;
      b.segons += g.segons;
      b.torns += g.torns;
      b.intervencions += g.intervencions;
      b.escons += g.escons;
      b.regidors += g.membres;
    } else {
      go.altres.segons += g.segons;
      go.altres.torns += g.torns;
    }
  }

  // Presidència (rol ALCALDE)
  const alcaldes = regidors.filter((r) => r.regidor.rol === "ALCALDE");
  let presidencia: PresidenciaStats | null = null;
  if (alcaldes.length) {
    const s = alcaldes.reduce((acc, r) => acc + r.segons, 0);
    const t = alcaldes.reduce((acc, r) => acc + r.torns, 0);
    const iv = alcaldes.reduce((acc, r) => acc + r.intervencions, 0);
    const segonsRestaIdentificats = segonsConsiderats - noIdAcc.segons - s;
    presidencia = {
      regidors: alcaldes.map((a) => a.regidor),
      segons: s,
      torns: t,
      intervencions: iv,
      interjeccions: t - iv,
      mitjanaTorn: t ? s / t : 0,
      pctTemps: pct(s, segonsConsiderats),
      pctTorns: pct(t, tornsConsiderats),
      ratioResta: segonsRestaIdentificats > 0 ? s / segonsRestaIdentificats : null,
      tornsPerPle: nPlens ? t / nPlens : 0,
      pctModeracio: pct(t - iv, t),
    };
  }

  // Qualitat
  const plensAmbPendents = plensStats
    .filter((p) => p.ple.parlantsSenseAssignar > 0 || p.segonsNoIdentificat > 0)
    .map((p) => ({
      ple: p.ple,
      parlantsSenseAssignar: p.ple.parlantsSenseAssignar,
      segonsNoIdentificat: p.segonsNoIdentificat,
      pctNoIdentificat: pct(p.segonsNoIdentificat, p.segonsParlats),
    }))
    .sort((a, b) => b.segonsNoIdentificat - a.segonsNoIdentificat);
  const segonsNoIdTotal = segonsParlats - segonsIdentificats;
  const selPlens = f.plens ? new Set(f.plens) : null;
  const sensePeriodeExclosos = f.desde || f.fins ? dataset.plens.filter((p) => (!selPlens || selPlens.has(p.id)) && !periodePle(p)).length : 0;

  const kpis: Kpis = {
    plens: nPlens,
    segonsPlens,
    segonsParlats,
    segonsIdentificats,
    cobertura: pct(segonsIdentificats, segonsParlats),
    torns: tornsConsiderats,
    intervencions: intervencionsConsiderades,
    paraules: paraulesConsiderades,
    segonsConsiderats,
    mitjanaDuradaPle: nPlens ? segonsPlens / nPlens : 0,
    regidorsAmbParaula: regidors.filter((r) => r.torns > 0).length,
    regidorsConsiderats: regidors.length,
  };

  return {
    ctx,
    filtre: f,
    plens: plensStats,
    kpis,
    regidors,
    grups,
    noIdentificat,
    governOposicio: go,
    presidencia,
    topTorns: top,
    histograma,
    posicio,
    qualitat: {
      segonsNoIdentificat: segonsNoIdTotal,
      pctNoIdentificat: pct(segonsNoIdTotal, segonsParlats),
      tornsNoIdentificat: tornsNoId,
      plensAmbPendents,
      plensSenseTorns: plensSel.filter((p) => p.torns.length === 0),
      plensSenseData,
      plensSensePeriode,
      sensePeriodeExclosos,
      tornsRegidorDesconegut: tornsDesconeguts,
      plensSenseComposicio,
    },
  };
}

// ─── Agregació temporal (ple / mes / trimestre / any) ─────────────────────────

export type NivellAgregacio = "ple" | "mes" | "trimestre" | "any";

export interface BlocTemporal {
  key: string;
  /** "ag. 2026", "T3 2026", "2026" (per ple: període curt) */
  label: string;
  /** Text llarg per a tooltip/aria */
  detall: string;
  /** Cap ple en aquest interval (forat del calendari) */
  buit: boolean;
  plens: PleStats[];
  durada: number;
  segonsParlats: number;
  segonsConsiderats: number;
  segonsNoIdentificat: number;
  tornsConsiderats: number;
  pctIdentificat: number;
  perGrup: Record<string, number>;
  perRegidor: Record<string, { s: number; t: number; p: number }>;
  /** regidorId → plens del bloc dins del seu mandat */
  mandat: Record<string, number>;
  /** Regidors diferents amb algun torn al bloc */
  regidorsAmbParaula: number;
}

function clauBloc(p: Periode, nivell: Exclude<NivellAgregacio, "ple">): string {
  if (nivell === "any") return String(p.any);
  if (nivell === "trimestre") return `${p.any}-T${Math.ceil(p.mes / 3)}`;
  return clauPeriode(p);
}

function labelBloc(clau: string, nivell: Exclude<NivellAgregacio, "ple">): { label: string; detall: string } {
  if (nivell === "any") return { label: clau, detall: `Any ${clau}` };
  if (nivell === "trimestre") {
    const [any, t] = clau.split("-T");
    return { label: `T${t} ${any}`, detall: `${t}r trimestre de ${any}` };
  }
  const p = periodeDeClau(clau);
  return { label: formatPeriode(p, true), detall: formatPeriode(p) };
}

/** Totes les claus de bloc entre dues (inclusives), per mostrar els forats del calendari. */
function clausEntre(a: Periode, b: Periode, nivell: Exclude<NivellAgregacio, "ple">): string[] {
  const out: string[] = [];
  const pas = nivell === "any" ? 12 : nivell === "trimestre" ? 3 : 1;
  let p: Periode = nivell === "any" ? { any: a.any, mes: 1 } : nivell === "trimestre" ? { any: a.any, mes: Math.floor((a.mes - 1) / 3) * 3 + 1 } : a;
  const fi = clauBloc(b, nivell);
  for (let i = 0; i < 2000; i++) {
    const c = clauBloc(p, nivell);
    out.push(c);
    if (c === fi) break;
    p = sumarMesos(p, pas);
  }
  return out;
}

/**
 * Agrega els plens seleccionats per ple, mes, trimestre o any (de període).
 * Per mes/trimestre/any, els plens sense període no entren (`sensePeriode`) i
 * els intervals sense cap ple apareixen com a blocs buits.
 */
export function agregarPerTemps(plens: PleStats[], nivell: NivellAgregacio): { blocs: BlocTemporal[]; sensePeriode: number } {
  const nouBloc = (key: string, label: string, detall: string): BlocTemporal => ({
    key, label, detall, buit: true, plens: [], durada: 0, segonsParlats: 0, segonsConsiderats: 0, segonsNoIdentificat: 0, tornsConsiderats: 0, pctIdentificat: 0,
    perGrup: {}, perRegidor: {}, mandat: {}, regidorsAmbParaula: 0,
  });
  const sumar = (b: BlocTemporal, p: PleStats) => {
    b.buit = false;
    b.plens.push(p);
    b.durada += p.durada;
    b.segonsParlats += p.segonsParlats;
    b.segonsConsiderats += p.segonsConsiderats;
    b.segonsNoIdentificat += p.segonsNoIdentificat;
    b.tornsConsiderats += p.tornsConsiderats;
    for (const [k, v] of Object.entries(p.perGrup)) b.perGrup[k] = (b.perGrup[k] ?? 0) + v;
    for (const [k, v] of Object.entries(p.perRegidor)) {
      const x = (b.perRegidor[k] ??= { s: 0, t: 0, p: 0 });
      x.s += v.s;
      x.t += v.t;
      x.p += v.p;
    }
    for (const k of Object.keys(p.mandat)) b.mandat[k] = (b.mandat[k] ?? 0) + 1;
  };
  const tancar = (b: BlocTemporal) => {
    b.pctIdentificat = pct(b.segonsParlats - b.segonsNoIdentificat, b.segonsParlats);
    b.regidorsAmbParaula = Object.keys(b.perRegidor).length;
    return b;
  };

  if (nivell === "ple") {
    const vistos = new Map<string, number>();
    const blocs = plens.map((p) => {
      const base = p.periode ? formatPeriode(p.periode, true) : (p.ple.titol ?? "Sense període").slice(0, 14);
      const n = (vistos.get(base) ?? 0) + 1;
      vistos.set(base, n);
      const b = nouBloc(p.ple.id, n > 1 ? `${base} (${n})` : base, `${formatPeriode(p.periode)}${p.ple.titol ? ` · ${p.ple.titol}` : ""}`);
      sumar(b, p);
      return tancar(b);
    });
    // Marca també el primer d'un període repetit
    const repetits = new Set(Array.from(vistos.entries()).filter(([, n]) => n > 1).map(([k]) => k));
    for (const b of blocs) if (repetits.has(b.label)) b.label = `${b.label} (1)`;
    return { blocs, sensePeriode: plens.filter((p) => !p.periode).length };
  }

  const ambPeriode = plens.filter((p) => p.periode);
  const sensePeriode = plens.length - ambPeriode.length;
  if (ambPeriode.length === 0) return { blocs: [], sensePeriode };
  let min = ambPeriode[0].periode!;
  let max = min;
  for (const p of ambPeriode) {
    if (clauPeriode(p.periode!) < clauPeriode(min)) min = p.periode!;
    if (clauPeriode(p.periode!) > clauPeriode(max)) max = p.periode!;
  }
  const blocs = new Map<string, BlocTemporal>();
  for (const k of clausEntre(min, max, nivell)) {
    const { label, detall } = labelBloc(k, nivell);
    blocs.set(k, nouBloc(k, label, detall));
  }
  for (const p of ambPeriode) sumar(blocs.get(clauBloc(p.periode!, nivell))!, p);
  return { blocs: Array.from(blocs.values()).map(tancar), sensePeriode };
}

// ─── Mapa de calor mes × any ─────────────────────────────────────────────────

export interface CelaMensual {
  plens: number;
  /** Durada dels plens (s) */
  segonsPle: number;
  /** Temps de paraula considerat pel filtre (s) */
  segonsConsiderats: number;
}

export function mapaCalorMensual(plens: PleStats[]): { anys: number[]; celes: CelaMensual[][]; sensePeriode: number } {
  const perAny = new Map<number, CelaMensual[]>();
  let sensePeriode = 0;
  for (const p of plens) {
    if (!p.periode) {
      sensePeriode++;
      continue;
    }
    let fila = perAny.get(p.periode.any);
    if (!fila) perAny.set(p.periode.any, (fila = Array.from({ length: 12 }, () => ({ plens: 0, segonsPle: 0, segonsConsiderats: 0 }))));
    const c = fila[p.periode.mes - 1];
    c.plens++;
    c.segonsPle += p.durada;
    c.segonsConsiderats += p.segonsConsiderats;
  }
  const anys = Array.from(perAny.keys()).sort((a, b) => a - b);
  if (anys.length) {
    // Anys intermedis sense cap ple també es mostren (zeros explícits)
    for (let a = anys[0]; a <= anys[anys.length - 1]; a++)
      if (!perAny.has(a)) perAny.set(a, Array.from({ length: 12 }, () => ({ plens: 0, segonsPle: 0, segonsConsiderats: 0 })));
  }
  const totsAnys = Array.from(perAny.keys()).sort((a, b) => a - b);
  return { anys: totsAnys, celes: totsAnys.map((a) => perAny.get(a)!), sensePeriode };
}

// ─── Comparació interanual ───────────────────────────────────────────────────

export interface ValorInteranual {
  plens: number;
  segons: number;
  /** % del temps considerat del període */
  pct: number;
  /** segons / plens (per regidor: plens del mandat) */
  segonsPerPle: number;
}

export interface ComparativaInteranual {
  any: number;
  anyAnterior: number;
  /** Mesos comparats (1..mesFi) */
  mesFi: number;
  plensActual: number;
  plensAnterior: number;
  segonsPlensActual: number;
  segonsPlensAnterior: number;
  grups: { clau: string; actual: ValorInteranual; anterior: ValorInteranual; difPp: number }[];
  regidors: { regidor: Regidor; clauActual: string | null; clauAnterior: string | null; actual: ValorInteranual; anterior: ValorInteranual; mostraPetita: boolean }[];
}

/**
 * Compara `any` amb l'any anterior en els MATEIXOS mesos (de gener fins al
 * darrer mes de període amb ple de `any`). Ignora el rang de períodes i la
 * selecció de plens del filtre; respecta els filtres de torns (grups, altres,
 * no identificat). null si `any` no té plens.
 */
export function comparativaInteranual(dataset: PlensEstadistiquesDataset, filtre: FiltreEstadistiques, any: number, ctxIn?: ContextEstadistiques): ComparativaInteranual | null {
  let mesFi = 0;
  for (const p of dataset.plens) {
    const per = periodePle(p);
    if (per && per.any === any && per.mes > mesFi) mesFi = per.mes;
  }
  if (!mesFi) return null;
  const ctx = ctxIn ?? construirContext(dataset);
  const fi = String(mesFi).padStart(2, "0");
  const a = calcularEstadistiques(dataset, { ...filtre, plens: null, desde: `${any}-01`, fins: `${any}-${fi}` }, ctx);
  const b = calcularEstadistiques(dataset, { ...filtre, plens: null, desde: `${any - 1}-01`, fins: `${any - 1}-${fi}` }, ctx);

  const vGrup = (st: Estadistiques, clau: string): ValorInteranual => {
    const g = st.grups.find((x) => x.info.clau === clau);
    const s = clau === CLAU_NO_ID ? st.noIdentificat.segons : g?.segons ?? 0;
    return { plens: st.kpis.plens, segons: s, pct: pct(s, st.kpis.segonsConsiderats), segonsPerPle: st.kpis.plens ? s / st.kpis.plens : 0 };
  };
  const claus: string[] = [];
  for (const g of ctx.grups) if (a.grups.some((x) => x.info.clau === g.clau && x.segons > 0) || b.grups.some((x) => x.info.clau === g.clau && x.segons > 0)) claus.push(g.clau);
  if (a.noIdentificat.segons > 0 || b.noIdentificat.segons > 0) claus.push(CLAU_NO_ID);
  const grups = claus.map((clau) => {
    const actual = vGrup(a, clau);
    const anterior = vGrup(b, clau);
    return { clau, actual, anterior, difPp: actual.pct - anterior.pct };
  });

  const ids = new Set<string>();
  for (const r of [...a.regidors, ...b.regidors]) if (r.torns > 0) ids.add(r.regidor.id);
  const vReg = (st: Estadistiques, id: string): { v: ValorInteranual; clau: string | null } => {
    const r = st.regidors.find((x) => x.regidor.id === id);
    return {
      v: { plens: r?.plensMandat ?? 0, segons: r?.segons ?? 0, pct: r?.pctTemps ?? 0, segonsPerPle: r?.segonsPerPle ?? 0 },
      clau: r && r.plensMandat + r.torns > 0 ? r.clauGrup : null,
    };
  };
  const regidors = Array.from(ids)
    .map((id) => {
      const x = vReg(a, id);
      const y = vReg(b, id);
      return {
        regidor: ctx.regidorPerId.get(id)!,
        clauActual: x.clau,
        clauAnterior: y.clau,
        actual: x.v,
        anterior: y.v,
        mostraPetita: x.v.plens < MIN_PLENS_COMPARACIO || y.v.plens < MIN_PLENS_COMPARACIO,
      };
    })
    .sort((r1, r2) => r2.actual.segons + r2.anterior.segons - (r1.actual.segons + r1.anterior.segons));

  return {
    any, anyAnterior: any - 1, mesFi,
    plensActual: a.kpis.plens, plensAnterior: b.kpis.plens,
    segonsPlensActual: a.kpis.segonsPlens, segonsPlensAnterior: b.kpis.segonsPlens,
    grups, regidors,
  };
}

// ─── Canvis al consistori ────────────────────────────────────────────────────

export interface Relleu {
  /** Qui deixa l'acta (null si no consta) */
  sortint: Regidor | null;
  entrant: Regidor;
  /** Data del relleu (ISO): alta de l'entrant o baixa del sortint */
  data: string | null;
  motiu: string | null;
  clauGrup: string;
}

export interface CanviGrup {
  regidor: Regidor;
  /** Data (ISO) a partir de la qual és al grup nou */
  data: string;
  de: string;
  a: string;
}

export interface Baixa {
  regidor: Regidor;
  data: string;
  motiu: string | null;
}

/** Relleus (substitueixId), canvis de grup (historial d'adscripcions) i baixes sense substitut, de més recent a més antic. */
export function canvisConsistori(ctx: ContextEstadistiques): { relleus: Relleu[]; canvisGrup: CanviGrup[]; baixesSenseSubstitut: Baixa[] } {
  const reals = new Set(ctx.grups.filter((g) => g.real).map((g) => g.clau));
  const regs = Array.from(ctx.regidorPerId.values());
  const relleus: Relleu[] = [];
  const substituits = new Set<string>();
  for (const r of regs) {
    if (!r.substitueixId) continue;
    const sortint = ctx.regidorPerId.get(r.substitueixId) ?? null;
    substituits.add(r.substitueixId);
    const data = r.dataAlta ?? sortint?.dataBaixa ?? null;
    const ref = data ? new Date(data) : null;
    relleus.push({ sortint, entrant: r, data, motiu: sortint?.motiuBaixa ?? null, clauGrup: clauDeGrup(grupEnData(r, ref), r.rol, reals) });
  }
  const canvisGrup: CanviGrup[] = [];
  for (const r of regs) {
    const trams = [...(r.adscripcions ?? [])].sort((x, y) => (x.desde ?? "").localeCompare(y.desde ?? ""));
    let prev: string | null = null;
    for (const t of trams) {
      const clau = clauDeGrup(t.tipus === "NO_ADSCRIT" ? GRUP_NO_ADSCRIT : t.tipus === "SENSE_GRUP" ? null : t.grupId, r.rol, reals);
      if (prev !== null && clau !== prev && t.desde) canvisGrup.push({ regidor: r, data: t.desde, de: prev, a: clau });
      prev = clau;
    }
  }
  const baixesSenseSubstitut: Baixa[] = regs
    .filter((r) => r.dataBaixa && !substituits.has(r.id))
    .map((r) => ({ regidor: r, data: r.dataBaixa!, motiu: r.motiuBaixa }));
  const desc = (x: string | null, y: string | null) => (y ?? "").localeCompare(x ?? "");
  relleus.sort((x, y) => desc(x.data, y.data));
  canvisGrup.sort((x, y) => desc(x.data, y.data));
  baixesSenseSubstitut.sort((x, y) => desc(x.data, y.data));
  return { relleus, canvisGrup, baixesSenseSubstitut };
}

export interface TramAbansDespres {
  /** Plens seleccionats del seu mandat en aquest tram */
  plens: number;
  plensAmbParaula: number;
  segons: number;
  torns: number;
  segonsPerPle: number;
  /** % mitjà del temps considerat de cada ple (mitjana de les quotes per ple) */
  pctMitja: number;
  /** % plensAmbParaula / plens */
  assistencia: number;
  mostraPetita: boolean;
}

/**
 * Activitat d'un regidor abans i després d'una data (p. ex. un canvi de grup),
 * sobre els plens seleccionats del seu mandat. Plens sense data de referència: fora.
 */
export function abansDespres(stats: Pick<Estadistiques, "plens">, regidorId: string, dataIso: string): { abans: TramAbansDespres; despres: TramAbansDespres } {
  const tall = new Date(dataIso).getTime();
  const acc = () => ({ plens: 0, plensAmbParaula: 0, segons: 0, torns: 0, sumaPct: 0 });
  const a = acc();
  const d = acc();
  for (const p of stats.plens) {
    if (p.dataRef === null || !(regidorId in p.mandat)) continue;
    const x = p.dataRef < tall ? a : d;
    const r = p.perRegidor[regidorId];
    x.plens++;
    if (r) {
      x.plensAmbParaula++;
      x.segons += r.s;
      x.torns += r.t;
      x.sumaPct += pct(r.s, p.segonsConsiderats);
    }
  }
  const fer = (x: ReturnType<typeof acc>): TramAbansDespres => ({
    plens: x.plens,
    plensAmbParaula: x.plensAmbParaula,
    segons: x.segons,
    torns: x.torns,
    segonsPerPle: x.plens ? x.segons / x.plens : 0,
    pctMitja: x.plens ? x.sumaPct / x.plens : 0,
    assistencia: pct(x.plensAmbParaula, x.plens),
    mostraPetita: x.plens < MIN_PLENS_COMPARACIO,
  });
  return { abans: fer(a), despres: fer(d) };
}

// ─── Rèpliques (qui parla després de qui) ────────────────────────────────────

export interface OpcionsRepliques {
  /** Salta els torns de la presidència: connecta qui parla abans i després de l'alcaldia */
  ometrePresidencia: boolean;
  /** Ignora els torns més curts que això (soroll, "gràcies") */
  minDurada: number;
}

export interface MatriuRepliques {
  /** claus de grup en ordre (files = qui parla, columnes = qui respon) */
  claus: string[];
  /** comptes[i][j] = vegades que `claus[j]` parla just després de `claus[i]` */
  comptes: number[][];
  total: number;
  /** Parelles de regidors més freqüents (A → B), sense direcció repetida */
  parelles: { de: string; a: string; n: number }[];
}

/**
 * Transicions entre torns consecutius de regidors diferents dins d'un mateix ple.
 * El grup de cada torn és el del dia del ple (t.g). Els torns no identificats o
 * exclosos pel filtre es descarten (no trenquen la cadena).
 */
export function matriuRepliques(
  dataset: PlensEstadistiquesDataset,
  filtre: FiltreEstadistiques,
  opcions: OpcionsRepliques,
  ctxIn?: ContextEstadistiques
): MatriuRepliques {
  const ctx = ctxIn ?? construirContext(dataset);
  const grupsSel = filtre.grups ? new Set(filtre.grups) : null;
  const f = { ...filtre, incloureNoIdentificat: false };
  const idx = new Map<string, number>();
  const claus: string[] = [];
  for (const g of ctx.grups) {
    if (grupsSel && !grupsSel.has(g.clau)) continue;
    if (!filtre.incloureAltres && g.clau === CLAU_ALTRES) continue;
    idx.set(g.clau, claus.length);
    claus.push(g.clau);
  }
  const comptes = claus.map(() => claus.map(() => 0));
  const parelles = new Map<string, number>();
  let total = 0;
  for (const ple of seleccionarPlens(dataset.plens, filtre)) {
    let prev: { id: string; clau: string } | null = null;
    for (const t of ple.torns) {
      if (duradaTorn(t) < opcions.minDurada) continue;
      const clau = clauTorn(t, ctx, f, grupsSel);
      if (clau === null || !t.r) continue;
      const reg = ctx.regidorPerId.get(t.r)!;
      if (opcions.ometrePresidencia && reg.rol === "ALCALDE") continue;
      if (prev && prev.id !== reg.id) {
        const i = idx.get(prev.clau);
        const j = idx.get(clau);
        if (i !== undefined && j !== undefined) {
          comptes[i][j]++;
          total++;
          const k = prev.id < reg.id ? `${prev.id}|${reg.id}` : `${reg.id}|${prev.id}`;
          parelles.set(k, (parelles.get(k) ?? 0) + 1);
        }
      }
      prev = { id: reg.id, clau };
    }
  }
  const llista = Array.from(parelles.entries())
    .map(([k, n]) => {
      const [de, a] = k.split("|");
      return { de, a, n };
    })
    .sort((x, y) => y.n - x.n)
    .slice(0, 15);
  return { claus, comptes, total, parelles: llista };
}

// ─── Evolució d'un regidor ───────────────────────────────────────────────────

export interface PuntEvolucio {
  key: string;
  label: string;
  segons: number;
  torns: number;
  /** % del temps considerat del bloc */
  pct: number;
  /** Plens del bloc dins del seu mandat (0 = no era regidor/a: no és un zero real) */
  plensMandat: number;
  /** Segons per ple del mandat */
  segonsPerPle: number;
}

/** Sèrie d'un regidor sobre blocs temporals (vegeu agregarPerTemps). */
export function evolucioRegidor(blocs: Pick<BlocTemporal, "key" | "label" | "perRegidor" | "segonsConsiderats" | "mandat">[], regidorId: string): PuntEvolucio[] {
  return blocs.map((b) => {
    const r = b.perRegidor[regidorId];
    const m = b.mandat[regidorId] ?? 0;
    return { key: b.key, label: b.label, segons: r?.s ?? 0, torns: r?.t ?? 0, pct: pct(r?.s ?? 0, b.segonsConsiderats), plensMandat: m, segonsPerPle: m ? (r?.s ?? 0) / m : 0 };
  });
}

// ─── Anàlisi IA (votacions, acords, temes) — punt d'extensió ─────────────────

export type SentitVot = "FAVOR" | "CONTRA" | "ABSTENCIO" | "ABSENT";
export const SENTITS_VOT: readonly SentitVot[] = ["FAVOR", "CONTRA", "ABSTENCIO", "ABSENT"];

export interface VotacionsAgregades {
  plensAmbAnalisi: number;
  votacions: number;
  resultats: Record<PleAnalisiIA["votacions"][number]["resultat"], number>;
  /** grupId → comptes per sentit */
  perGrup: Record<string, Record<SentitVot, number>>;
  /** grupId → % de votacions en què vota igual que la majoria del govern (només votacions on el grup i el govern voten) */
  sintoniaGovern: Record<string, number | null>;
  /** "a|b" (a<b) → % de coincidència entre dos grups quan tots dos voten */
  coincidencia: Record<string, number>;
  acords: number;
  temes: { titol: string; n: number }[];
}

/** Agrega les anàlisis IA dels plens; tolera `analisi` null (retorna zeros). */
export function agregarVotacions(plens: Pick<PleEstadistic, "analisi">[], grups: Pick<GrupMunicipal, "id" | "govern">[]): VotacionsAgregades {
  const out: VotacionsAgregades = {
    plensAmbAnalisi: 0, votacions: 0, resultats: { APROVAT: 0, REBUTJAT: 0, RETIRAT: 0, ALTRE: 0 }, perGrup: {}, sintoniaGovern: {}, coincidencia: {}, acords: 0, temes: [],
  };
  const governIds = new Set(grups.filter((g) => g.govern).map((g) => g.id));
  const sint: Record<string, { si: number; n: number }> = {};
  const coinc: Record<string, { si: number; n: number }> = {};
  const temes = new Map<string, { titol: string; n: number }>();
  for (const p of plens) {
    const a = p.analisi;
    if (!a) continue;
    out.plensAmbAnalisi++;
    out.acords += a.acords?.length ?? 0;
    for (const t of a.temes ?? []) {
      const k = t.titol.trim().toLowerCase();
      if (!k) continue;
      const e = temes.get(k) ?? { titol: t.titol.trim(), n: 0 };
      e.n++;
      temes.set(k, e);
    }
    for (const v of a.votacions ?? []) {
      out.votacions++;
      out.resultats[v.resultat] = (out.resultats[v.resultat] ?? 0) + 1;
      const vots = Object.entries(v.vots ?? {});
      for (const [gid, sentit] of vots) {
        const c = (out.perGrup[gid] ??= { FAVOR: 0, CONTRA: 0, ABSTENCIO: 0, ABSENT: 0 });
        c[sentit]++;
      }
      // Majoria del govern (entre els grups de govern que voten)
      const compt: Partial<Record<SentitVot, number>> = {};
      for (const [gid, s] of vots) if (governIds.has(gid) && s !== "ABSENT") compt[s] = (compt[s] ?? 0) + 1;
      const majoria = (Object.entries(compt) as [SentitVot, number][]).sort((x, y) => y[1] - x[1])[0]?.[0];
      for (const [gid, s] of vots) {
        if (s === "ABSENT" || !majoria) continue;
        const e = (sint[gid] ??= { si: 0, n: 0 });
        e.n++;
        if (s === majoria) e.si++;
      }
      const presents = vots.filter(([, s]) => s !== "ABSENT");
      for (let i = 0; i < presents.length; i++)
        for (let j = i + 1; j < presents.length; j++) {
          const [a1, s1] = presents[i];
          const [a2, s2] = presents[j];
          const k = a1 < a2 ? `${a1}|${a2}` : `${a2}|${a1}`;
          const e = (coinc[k] ??= { si: 0, n: 0 });
          e.n++;
          if (s1 === s2) e.si++;
        }
    }
  }
  for (const [gid, e] of Object.entries(sint)) out.sintoniaGovern[gid] = e.n ? pct(e.si, e.n) : null;
  for (const [k, e] of Object.entries(coinc)) out.coincidencia[k] = pct(e.si, e.n);
  out.temes = Array.from(temes.values()).sort((a, b) => b.n - a.n || a.titol.localeCompare(b.titol, "ca"));
  return out;
}

// ─── Format i exportació ─────────────────────────────────────────────────────

/** 5400 → "1 h 30 min"; 95 → "1 min 35 s"; 12 → "12 s". */
export function formatDurada(segons: number): string {
  const s = Math.max(0, Math.round(segons));
  if (s < 60) return `${s} s`;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h > 0) return m ? `${h} h ${m} min` : `${h} h`;
  const r = s % 60;
  return r && m < 10 ? `${m} min ${r} s` : `${m} min`;
}

/** Hores amb un decimal en format català: 5400 → "1,5". */
export function formatHores(segons: number): string {
  return (segons / 3600).toLocaleString("ca-ES", { maximumFractionDigits: 1, minimumFractionDigits: segons > 0 && segons < 36000 ? 1 : 0 });
}

export function formatNum(n: number, decimals = 0): string {
  return n.toLocaleString("ca-ES", { maximumFractionDigits: decimals, minimumFractionDigits: decimals });
}

/** Escons mitjans: enter si ho és, si no amb un decimal ("4,5"). */
export function formatEscons(n: number): string {
  return Number.isInteger(Math.round(n * 10) / 10) ? formatNum(Math.round(n)) : formatNum(n, 1);
}

export function formatPct(n: number, decimals = 0): string {
  return `${n.toLocaleString("ca-ES", { maximumFractionDigits: decimals, minimumFractionDigits: decimals })} %`;
}

function csvCel(v: unknown): string {
  if (v === null || v === undefined) return "";
  const s = typeof v === "number" ? (Number.isFinite(v) ? String(Math.round(v * 100) / 100).replace(".", ",") : "") : String(v);
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** CSV amb separador ";" i coma decimal (Excel en català/castellà). Comença amb BOM. */
export function aCsv(capcalera: string[], files: unknown[][]): string {
  return "﻿" + [capcalera, ...files].map((f) => f.map(csvCel).join(";")).join("\r\n");
}
