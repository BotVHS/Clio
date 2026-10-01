/**
 * Estadístiques dels plens municipals — càlculs purs (sense React ni BD).
 *
 * Entrada: `PlensEstadistiquesDataset` (GET /plens/estadistiques) + un filtre.
 * Sortida: tot el que pinta la pestanya «Estadístiques». Tests a
 * __tests__/municipi-plens-stats.test.ts.
 *
 * Definicions (es mostren també a la UI):
 *   - Temps de paraula d'un torn = fi − inici (segons, mai negatiu).
 *   - Torn = bloc continu d'un mateix parlant (vegeu `tornsEfectius`).
 *   - Intervenció = torn ≥ `llindarIntervencio` segons (20 s per defecte);
 *     la resta són interjeccions (moderació, "gràcies", rèpliques curtes).
 *   - Ritme = paraules / minut; només es calcula amb ≥ 60 s de mostra.
 *   - Assistència activa = % de plens seleccionats en què el regidor té ≥ 1 torn.
 *   - Escons = regidors actius amb grup real i rol ≠ ALTRES.
 *   - % temps entre grups = temps del grup / temps de tots els grups reals
 *     (sense "no identificat", "sense grup" ni "altres"), comparable amb % escons.
 *
 * Filtre: el rang de dates i la selecció de plens trien els plens; els grups,
 * "Altres" i "no identificat" trien quins torns es compten. La cobertura
 * (qualitat de dades) es calcula sempre sobre tots els torns dels plens triats.
 */

import type { GrupMunicipal, PleAnalisiIA, PleEstadistic, PlensEstadistiquesDataset, Regidor, TornEstadistic } from "./municipi-grups";

// ─── Claus i constants ────────────────────────────────────────────────────────

/** Torns sense regidor atribuït. */
export const CLAU_NO_ID = "__noid";
/** Regidors sense grup municipal (rol ≠ ALTRES). */
export const CLAU_SENSE_GRUP = "__sense_grup";
/** Rol ALTRES (secretaria, intervenció...) sense grup. */
export const CLAU_ALTRES = "__altres";

export const COLOR_NO_ID = "#94a3b8";
export const COLOR_SENSE_GRUP = "#64748b";
export const COLOR_ALTRES = "#a8a29e";

export const LLINDAR_INTERVENCIO_PER_DEFECTE = 20;
/** Mínim de segons per calcular un ritme (paraules/minut) fiable. */
export const MIN_SEGONS_RITME = 60;
/** Per sota d'aquests torns, les mitjanes es marquen com a mostra petita. */
export const MIN_TORNS_MITJANA = 5;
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
  /** YYYY-MM-DD inclusiu, o null */
  desde: string | null;
  /** YYYY-MM-DD inclusiu, o null */
  fins: string | null;
  /** ids de plens; null = tots els del rang */
  plens: string[] | null;
  /** claus de grup (id o CLAU_SENSE_GRUP / CLAU_ALTRES); null = tots */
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

/** "YYYY-MM-DD" de la data del ple, o null. */
export function dataDia(p: Pick<PleEstadistic, "dataPle">): string | null {
  if (!p.dataPle) return null;
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(p.dataPle);
  return m ? m[1] : null;
}

/** Ordre cronològic: data ascendent, sense data al final, després títol. */
export function ordenarPlens<T extends Pick<PleEstadistic, "dataPle" | "titol" | "id">>(plens: T[]): T[] {
  return [...plens].sort((a, b) => {
    const da = dataDia(a);
    const db = dataDia(b);
    if (da && db && da !== db) return da < db ? -1 : 1;
    if (da && !db) return -1;
    if (!da && db) return 1;
    return (a.titol ?? a.id).localeCompare(b.titol ?? b.id, "ca");
  });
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
  /** És un grup municipal de veritat (no "sense grup"/"altres"/"no identificat") */
  real: boolean;
  grup: GrupMunicipal | null;
}

export interface ContextEstadistiques {
  grups: GrupInfo[];
  grupPerClau: Map<string, GrupInfo>;
  regidorPerId: Map<string, Regidor>;
  /** regidorId → clau de grup */
  clauDeRegidor: Map<string, string>;
}

export const GRUP_NO_ID: GrupInfo = {
  clau: CLAU_NO_ID, nom: "No identificat", sigles: "?", color: COLOR_NO_ID, govern: null, ordre: 10_002, real: false, grup: null,
};

export function construirContext(dataset: Pick<PlensEstadistiquesDataset, "grups" | "regidors">): ContextEstadistiques {
  const grups: GrupInfo[] = [...dataset.grups]
    .sort((a, b) => a.ordre - b.ordre || a.nom.localeCompare(b.nom, "ca"))
    .map((g) => ({ clau: g.id, nom: g.nom, sigles: g.sigles, color: g.color, govern: g.govern, ordre: g.ordre, real: true, grup: g }));
  const ids = new Set(grups.map((g) => g.clau));
  const clauDeRegidor = new Map<string, string>();
  const regidorPerId = new Map<string, Regidor>();
  let senseGrup = false;
  let altres = false;
  for (const r of dataset.regidors) {
    regidorPerId.set(r.id, r);
    let clau: string;
    if (r.grupId && ids.has(r.grupId)) clau = r.grupId;
    else if (r.rol === "ALTRES") {
      clau = CLAU_ALTRES;
      altres = true;
    } else {
      clau = CLAU_SENSE_GRUP;
      senseGrup = true;
    }
    clauDeRegidor.set(r.id, clau);
  }
  if (senseGrup)
    grups.push({ clau: CLAU_SENSE_GRUP, nom: "Sense grup", sigles: null, color: COLOR_SENSE_GRUP, govern: null, ordre: 10_000, real: false, grup: null });
  if (altres)
    grups.push({ clau: CLAU_ALTRES, nom: "Altres (secretaria...)", sigles: null, color: COLOR_ALTRES, govern: null, ordre: 10_001, real: false, grup: null });
  const grupPerClau = new Map(grups.map((g) => [g.clau, g]));
  grupPerClau.set(CLAU_NO_ID, GRUP_NO_ID);
  return { grups, grupPerClau, regidorPerId, clauDeRegidor };
}

export function etiquetaGrup(g: Pick<GrupInfo, "nom" | "sigles">): string {
  return g.sigles || g.nom;
}

// ─── Selecció ─────────────────────────────────────────────────────────────────

/** Plens que passen el rang de dates i la selecció explícita, en ordre cronològic. */
export function seleccionarPlens(plens: PleEstadistic[], f: FiltreEstadistiques): PleEstadistic[] {
  const sel = f.plens ? new Set(f.plens) : null;
  const out = plens.filter((p) => {
    if (sel && !sel.has(p.id)) return false;
    if (f.desde || f.fins) {
      const d = dataDia(p);
      if (!d) return false;
      if (f.desde && d < f.desde) return false;
      if (f.fins && d > f.fins) return false;
    }
    return true;
  });
  return ordenarPlens(out);
}

/**
 * Clau de grup del torn si es compta amb aquest filtre, o null si s'exclou.
 * Un regidorId desconegut (regidor eliminat) es tracta com a no identificat.
 */
export function clauTorn(t: Pick<TornEstadistic, "r">, ctx: ContextEstadistiques, f: FiltreEstadistiques, grupsSel: Set<string> | null): string | null {
  const reg = t.r ? ctx.regidorPerId.get(t.r) : undefined;
  if (!reg) return f.incloureNoIdentificat ? CLAU_NO_ID : null;
  if (!f.incloureAltres && reg.rol === "ALTRES") return null;
  const clau = ctx.clauDeRegidor.get(reg.id) ?? CLAU_SENSE_GRUP;
  if (grupsSel && !grupsSel.has(clau)) return null;
  return clau;
}

/** El regidor entra al conjunt considerat (per llistar també els que no parlen). */
export function regidorConsiderat(r: Regidor, ctx: ContextEstadistiques, f: FiltreEstadistiques, grupsSel: Set<string> | null): boolean {
  if (!f.incloureAltres && r.rol === "ALTRES") return false;
  if (grupsSel && !grupsSel.has(ctx.clauDeRegidor.get(r.id) ?? CLAU_SENSE_GRUP)) return false;
  return true;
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

export interface RegidorStats {
  regidor: Regidor;
  clauGrup: string;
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
  plensAmbParaula: number;
  /** % de plens seleccionats amb ≥ 1 torn */
  assistenciaActiva: number;
  segonsPerPle: number;
  mostraPetita: boolean;
  vegadesPrimer: number;
  vegadesUltim: number;
}

export interface GrupStats {
  info: GrupInfo;
  segons: number;
  /** % sobre el temps considerat (inclou no identificat si s'inclou) */
  pctTemps: number;
  /** % sobre el temps de grups reals (només grups reals; null per a pseudo-categories) */
  pctTempsGrups: number | null;
  torns: number;
  intervencions: number;
  interjeccions: number;
  paraules: number;
  /** Regidors del grup en el conjunt considerat (actius o que han parlat) */
  membres: number;
  escons: number;
  pctEscons: number | null;
  /** pctTempsGrups − pctEscons (punts percentuals); null si no aplica */
  representacio: number | null;
  segonsPerMembre: number | null;
  mitjanaTorn: number;
  regidorsAmbParaula: number;
}

export interface BlocGovern {
  segons: number;
  torns: number;
  intervencions: number;
  escons: number;
  regidors: number;
}

export interface GovernOposicio {
  govern: BlocGovern;
  oposicio: BlocGovern;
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
  data: string | null;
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
  grupDominant: { clau: string; pct: number } | null;
  primer: string | null;
  ultim: string | null;
}

export interface TornDestacat {
  pleId: string;
  pleTitol: string | null;
  data: string | null;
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
  plensSenseData: number;
  /** Torns amb regidorId que ja no existeix */
  tornsRegidorDesconegut: number;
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
  primer: number;
  ultim: number;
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

/** Calcula totes les estadístiques en una sola passada pels torns dels plens triats. */
export function calcularEstadistiques(dataset: PlensEstadistiquesDataset, filtre: FiltreEstadistiques, ctxIn?: ContextEstadistiques): Estadistiques {
  const ctx = ctxIn ?? construirContext(dataset);
  const f = filtre;
  const llindar = Math.max(0, f.llindarIntervencio);
  const grupsSel = f.grups ? new Set(f.grups) : null;
  const plensSel = seleccionarPlens(dataset.plens, f);

  const accR = new Map<string, AccRegidor>();
  const accG = new Map<string, AccGrup>();
  const nouR = (): AccRegidor => ({ segons: 0, torns: 0, intervencions: 0, paraules: 0, durades: [], max: 0, maxPle: null, maxInici: null, plens: 0, primer: 0, ultim: 0 });
  const nouG = (): AccGrup => ({ segons: 0, torns: 0, intervencions: 0, paraules: 0 });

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

  const plensStats: PleStats[] = [];

  for (const ple of plensSel) {
    const dur = duradaPle(ple);
    segonsPlens += dur;
    if (!dataDia(ple)) plensSenseData++;
    const ps: PleStats = {
      ple, data: dataDia(ple), durada: dur, segonsParlats: 0, segonsConsiderats: 0, segonsNoIdentificat: 0, pctIdentificat: 0,
      torns: ple.torns.length, tornsConsiderats: 0, parlants: 0, regidorsAmbParaula: 0, perGrup: {}, perRegidor: {}, grupDominant: null, primer: null, ultim: null,
    };
    const parlants = new Set<string>();
    for (const t of ple.torns) {
      const d = duradaTorn(t);
      segonsParlats += d;
      ps.segonsParlats += d;
      const reg = t.r ? ctx.regidorPerId.get(t.r) : undefined;
      if (t.r && !reg) tornsDesconeguts++;
      if (reg) {
        segonsIdentificats += d;
        parlants.add(`r:${reg.id}`);
      } else {
        ps.segonsNoIdentificat += d;
        tornsNoId++;
        parlants.add(`k:${t.k ?? "?"}`);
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
        const a = accR.get(reg.id) ?? nouR();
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
        accR.set(reg.id, a);
        const pr = (ps.perRegidor[reg.id] ??= { s: 0, t: 0, p: 0 });
        pr.s += d;
        pr.t++;
        pr.p += t.p;
        if (ps.primer === null) ps.primer = reg.id;
        ps.ultim = reg.id;
      }

      if (top.length < TOP_TORNS || d > topMin) {
        top.push({ pleId: ple.id, pleTitol: ple.titol, data: ps.data, regidorId: reg?.id ?? null, speaker: t.k, clauGrup: clau, inici: t.s, durada: d, paraules: t.p });
        if (top.length > TOP_TORNS * 2) {
          top.sort((x, y) => y.durada - x.durada);
          top.length = TOP_TORNS;
        }
        topMin = top.length >= TOP_TORNS ? Math.min(...top.map((x) => x.durada)) : 0;
      }
    }
    ps.parlants = parlants.size;
    ps.pctIdentificat = pct(ps.segonsParlats - ps.segonsNoIdentificat, ps.segonsParlats);
    for (const rid of Object.keys(ps.perRegidor)) {
      const a = accR.get(rid);
      if (a) a.plens++;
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
  }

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

  // Regidors
  const regidors: RegidorStats[] = [];
  for (const r of Array.from(ctx.regidorPerId.values())) {
    const a = accR.get(r.id);
    // Llista els actius encara que no hagin parlat ("mai no parlen"); els inactius només si tenen torns
    if (!regidorConsiderat(r, ctx, f, grupsSel) || (!a && !r.actiu)) continue;
    const x = a ?? nouR();
    regidors.push({
      regidor: r,
      clauGrup: ctx.clauDeRegidor.get(r.id) ?? CLAU_SENSE_GRUP,
      segons: x.segons,
      pctTemps: pct(x.segons, segonsConsiderats),
      torns: x.torns,
      intervencions: x.intervencions,
      interjeccions: x.torns - x.intervencions,
      paraules: x.paraules,
      ritme: x.segons >= MIN_SEGONS_RITME ? x.paraules / (x.segons / 60) : null,
      mitjanaTorn: x.torns ? x.segons / x.torns : 0,
      medianaTorn: mediana(x.durades),
      maxTorn: x.max,
      maxTornPle: x.maxPle,
      maxTornInici: x.maxInici,
      plensAmbParaula: x.plens,
      assistenciaActiva: pct(x.plens, nPlens),
      segonsPerPle: nPlens ? x.segons / nPlens : 0,
      mostraPetita: x.torns < MIN_TORNS_MITJANA,
      vegadesPrimer: x.primer,
      vegadesUltim: x.ultim,
    });
  }
  regidors.sort((a, b) => b.segons - a.segons || a.regidor.nom.localeCompare(b.regidor.nom, "ca"));

  // Grups
  let escons = 0;
  const esconsPerGrup = new Map<string, number>();
  const membresPerGrup = new Map<string, number>();
  const ambParaulaPerGrup = new Map<string, number>();
  for (const r of Array.from(ctx.regidorPerId.values())) {
    const clau = ctx.clauDeRegidor.get(r.id) ?? CLAU_SENSE_GRUP;
    const info = ctx.grupPerClau.get(clau);
    if (r.actiu && r.rol !== "ALTRES" && info?.real && (!grupsSel || grupsSel.has(clau))) {
      esconsPerGrup.set(clau, (esconsPerGrup.get(clau) ?? 0) + 1);
      escons++;
    }
  }
  for (const rs of regidors) {
    membresPerGrup.set(rs.clauGrup, (membresPerGrup.get(rs.clauGrup) ?? 0) + 1);
    if (rs.torns > 0) ambParaulaPerGrup.set(rs.clauGrup, (ambParaulaPerGrup.get(rs.clauGrup) ?? 0) + 1);
  }
  let segonsGrupsReals = 0;
  accG.forEach((g, clau) => {
    if (ctx.grupPerClau.get(clau)?.real) segonsGrupsReals += g.segons;
  });

  const grups: GrupStats[] = [];
  for (const info of ctx.grups) {
    if (grupsSel && !grupsSel.has(info.clau)) continue;
    if (!f.incloureAltres && info.clau === CLAU_ALTRES) continue;
    const g = accG.get(info.clau) ?? nouG();
    const membres = membresPerGrup.get(info.clau) ?? 0;
    if (!info.real && g.torns === 0 && membres === 0) continue;
    if (info.real && info.grup && !info.grup.actiu && g.torns === 0) continue;
    const e = esconsPerGrup.get(info.clau) ?? 0;
    const pctTempsGrups = info.real ? pct(g.segons, segonsGrupsReals) : null;
    const pctEscons = info.real ? pct(e, escons) : null;
    grups.push({
      info,
      segons: g.segons,
      pctTemps: pct(g.segons, segonsConsiderats),
      pctTempsGrups,
      torns: g.torns,
      intervencions: g.intervencions,
      interjeccions: g.torns - g.intervencions,
      paraules: g.paraules,
      membres,
      escons: e,
      pctEscons,
      representacio: info.real && escons > 0 && segonsGrupsReals > 0 ? (pctTempsGrups ?? 0) - (pctEscons ?? 0) : null,
      segonsPerMembre: membres > 0 ? g.segons / membres : null,
      mitjanaTorn: g.torns ? g.segons / g.torns : 0,
      regidorsAmbParaula: ambParaulaPerGrup.get(info.clau) ?? 0,
    });
  }

  const noIdAcc = accG.get(CLAU_NO_ID) ?? nouG();
  const noIdentificat = { segons: noIdAcc.segons, torns: noIdAcc.torns, paraules: noIdAcc.paraules, pctTemps: pct(noIdAcc.segons, segonsConsiderats) };

  // Govern / oposició
  const bloc = (): BlocGovern => ({ segons: 0, torns: 0, intervencions: 0, escons: 0, regidors: 0 });
  const go: GovernOposicio = { govern: bloc(), oposicio: bloc(), altres: { segons: 0, torns: 0 }, noIdentificat: { segons: noIdAcc.segons, torns: noIdAcc.torns } };
  for (const g of grups) {
    if (g.info.real) {
      const b = g.info.govern ? go.govern : go.oposicio;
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
      tornsRegidorDesconegut: tornsDesconeguts,
    },
  };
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
 * Els torns no identificats o exclosos pel filtre es descarten (no trenquen la cadena).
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
    let prev: string | null = null;
    for (const t of ple.torns) {
      if (duradaTorn(t) < opcions.minDurada) continue;
      const clau = clauTorn(t, ctx, f, grupsSel);
      if (clau === null || !t.r) continue;
      const reg = ctx.regidorPerId.get(t.r)!;
      if (opcions.ometrePresidencia && reg.rol === "ALCALDE") continue;
      if (prev && prev !== reg.id) {
        const i = idx.get(ctx.clauDeRegidor.get(prev) ?? CLAU_SENSE_GRUP);
        const j = idx.get(clau);
        if (i !== undefined && j !== undefined) {
          comptes[i][j]++;
          total++;
          const k = prev < reg.id ? `${prev}|${reg.id}` : `${reg.id}|${prev}`;
          parelles.set(k, (parelles.get(k) ?? 0) + 1);
        }
      }
      prev = reg.id;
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
  pleId: string;
  data: string | null;
  titol: string | null;
  segons: number;
  torns: number;
  /** % del temps considerat del ple */
  pct: number;
}

export function evolucioRegidor(stats: Pick<Estadistiques, "plens">, regidorId: string): PuntEvolucio[] {
  return stats.plens.map((p) => {
    const r = p.perRegidor[regidorId];
    return { pleId: p.ple.id, data: p.data, titol: p.ple.titol, segons: r?.s ?? 0, torns: r?.t ?? 0, pct: pct(r?.s ?? 0, p.segonsConsiderats) };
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
