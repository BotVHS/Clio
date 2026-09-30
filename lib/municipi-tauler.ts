/**
 * Tauler kanban dels espais municipals — part pura.
 *
 * Sense dependències de BD: la fan servir tant les rutes API com els
 * components del client (colors, etiquetes, ordenació, burndown) i es
 * testeja a __tests__/municipi-tauler.test.ts.
 */

export type SprintEstat = "PLANIFICAT" | "ACTIU" | "TANCAT";
export type TascaPrioritat = "BAIXA" | "MITJANA" | "ALTA" | "URGENT";
export type TascaTipus = "TASCA" | "INCIDENCIA" | "MILLORA" | "INVESTIGACIO";

// ─── Paleta ──────────────────────────────────────────────────────────────────
// Classes Tailwind completes (literals) perquè el purgat de CSS les detecti.

export const COLUMNA_COLORS = ["slate", "blue", "violet", "amber", "orange", "rose", "emerald", "cyan"] as const;
export type ColumnaColor = (typeof COLUMNA_COLORS)[number];

export const COLOR_CLASSES: Record<ColumnaColor, { dot: string; soft: string; text: string; ring: string; bar: string }> = {
  slate: { dot: "bg-slate-400", soft: "bg-slate-50", text: "text-slate-700", ring: "ring-slate-300", bar: "bg-slate-400" },
  blue: { dot: "bg-blue-500", soft: "bg-blue-50", text: "text-blue-700", ring: "ring-blue-300", bar: "bg-blue-500" },
  violet: { dot: "bg-violet-500", soft: "bg-violet-50", text: "text-violet-700", ring: "ring-violet-300", bar: "bg-violet-500" },
  amber: { dot: "bg-amber-500", soft: "bg-amber-50", text: "text-amber-700", ring: "ring-amber-300", bar: "bg-amber-500" },
  orange: { dot: "bg-orange-500", soft: "bg-orange-50", text: "text-orange-700", ring: "ring-orange-300", bar: "bg-orange-500" },
  rose: { dot: "bg-rose-500", soft: "bg-rose-50", text: "text-rose-700", ring: "ring-rose-300", bar: "bg-rose-500" },
  emerald: { dot: "bg-emerald-500", soft: "bg-emerald-50", text: "text-emerald-700", ring: "ring-emerald-300", bar: "bg-emerald-500" },
  cyan: { dot: "bg-cyan-500", soft: "bg-cyan-50", text: "text-cyan-700", ring: "ring-cyan-300", bar: "bg-cyan-500" },
};

export function isColumnaColor(v: unknown): v is ColumnaColor {
  return typeof v === "string" && (COLUMNA_COLORS as readonly string[]).includes(v);
}

export function colorClasses(color: string) {
  return COLOR_CLASSES[isColumnaColor(color) ? color : "slate"];
}

/** Columnes amb què neix el tauler de cada espai. */
export const DEFAULT_COLUMNES: Array<{ nom: string; color: ColumnaColor; finalitza: boolean; limitWip: number | null }> = [
  { nom: "Per fer", color: "slate", finalitza: false, limitWip: null },
  { nom: "En curs", color: "blue", finalitza: false, limitWip: null },
  { nom: "En revisió", color: "violet", finalitza: false, limitWip: null },
  { nom: "Fet", color: "emerald", finalitza: true, limitWip: null },
];

// ─── Prioritat i tipus ───────────────────────────────────────────────────────

export const PRIORITATS: TascaPrioritat[] = ["BAIXA", "MITJANA", "ALTA", "URGENT"];
export const PRIORITAT_META: Record<TascaPrioritat, { label: string; badge: string; dot: string; pes: number }> = {
  BAIXA: { label: "Baixa", badge: "bg-slate-100 text-slate-600", dot: "bg-slate-400", pes: 0 },
  MITJANA: { label: "Mitjana", badge: "bg-sky-50 text-sky-700", dot: "bg-sky-500", pes: 1 },
  ALTA: { label: "Alta", badge: "bg-amber-50 text-amber-700", dot: "bg-amber-500", pes: 2 },
  URGENT: { label: "Urgent", badge: "bg-rose-50 text-rose-700", dot: "bg-rose-500", pes: 3 },
};

export const TIPUS: TascaTipus[] = ["TASCA", "INCIDENCIA", "MILLORA", "INVESTIGACIO"];
export const TIPUS_META: Record<TascaTipus, { label: string; badge: string; accent: string }> = {
  TASCA: { label: "Tasca", badge: "bg-blue-50 text-blue-700", accent: "bg-blue-500" },
  INCIDENCIA: { label: "Incidència", badge: "bg-rose-50 text-rose-700", accent: "bg-rose-500" },
  MILLORA: { label: "Millora", badge: "bg-emerald-50 text-emerald-700", accent: "bg-emerald-500" },
  INVESTIGACIO: { label: "Investigació", badge: "bg-violet-50 text-violet-700", accent: "bg-violet-500" },
};

export function isPrioritat(v: unknown): v is TascaPrioritat {
  return typeof v === "string" && (PRIORITATS as string[]).includes(v);
}
export function isTipus(v: unknown): v is TascaTipus {
  return typeof v === "string" && (TIPUS as string[]).includes(v);
}

/** Colors estables per a etiquetes lliures (hash del text). */
const ETIQUETA_CLASSES = [
  "bg-sky-50 text-sky-700 border-sky-200",
  "bg-violet-50 text-violet-700 border-violet-200",
  "bg-amber-50 text-amber-700 border-amber-200",
  "bg-emerald-50 text-emerald-700 border-emerald-200",
  "bg-rose-50 text-rose-700 border-rose-200",
  "bg-cyan-50 text-cyan-700 border-cyan-200",
  "bg-orange-50 text-orange-700 border-orange-200",
  "bg-fuchsia-50 text-fuchsia-700 border-fuchsia-200",
];
export function etiquetaClasses(text: string): string {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) >>> 0;
  return ETIQUETA_CLASSES[h % ETIQUETA_CLASSES.length];
}

/** Neteja una llista d'etiquetes: retalla, minúscules, sense duplicats, màx. 8 de 30 caràcters. */
export function normalitzaEtiquetes(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const v of raw) {
    if (typeof v !== "string") continue;
    const t = v.trim().toLowerCase().slice(0, 30);
    if (t && !out.includes(t)) out.push(t);
    if (out.length >= 8) break;
  }
  return out;
}

// ─── Claus i avatars ─────────────────────────────────────────────────────────

/** Prefix de les claus de targeta a partir del slug: "sant-cugat" → "SCU", "ripoll" → "RIP". */
export function prefixClau(slug: string): string {
  const parts = slug.split("-").filter(Boolean);
  const raw = parts.length >= 2 ? parts[0][0] + parts[parts.length - 1].slice(0, 2) : (parts[0] ?? "TAS").slice(0, 3);
  return raw.toUpperCase().padEnd(3, "X");
}

export function clauTasca(slug: string, numero: number): string {
  return `${prefixClau(slug)}-${numero}`;
}

export function inicials(nom: string): string {
  const parts = nom.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

const AVATAR_CLASSES = [
  "bg-sky-500", "bg-violet-500", "bg-amber-500", "bg-emerald-500",
  "bg-rose-500", "bg-cyan-600", "bg-orange-500", "bg-indigo-500",
];
export function avatarClasses(id: string): string {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 33 + id.charCodeAt(i)) >>> 0;
  return AVATAR_CLASSES[h % AVATAR_CLASSES.length];
}

// ─── Dates rebudes de l'API ──────────────────────────────────────────────────

/**
 * Cert si `s` és un dia de calendari real "YYYY-MM-DD" (anys 1900-2999). La
 * regex sola deixa passar 2026-13-45 (new Date → Invalid Date, error 500 a la
 * BD) o 2026-02-30 (que JavaScript converteix en silenci en el 2 de març).
 */
export function isDiaValid(s: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (y < 1900 || y > 2999 || mo < 1 || mo > 12 || d < 1) return false;
  return d <= new Date(Date.UTC(y, mo, 0)).getUTCDate();
}

/** Data límit d'una targeta: dia "YYYY-MM-DD" o instant ISO 8601 amb un dia de calendari vàlid. */
export function isDataLimitValida(s: string): boolean {
  if (s.length === 10) return isDiaValid(s);
  return isDiaValid(s.slice(0, 10)) && !Number.isNaN(new Date(s).getTime());
}

// ─── Ordenació fraccionària ──────────────────────────────────────────────────

/**
 * Posició per inserir entre dos veïns (null = extrem). Evita reescriure
 * l'ordre de tota la columna en cada moviment.
 */
export function ordreEntre(abans: number | null, despres: number | null): number {
  if (abans === null && despres === null) return 1000;
  if (abans === null) return (despres as number) - 1000;
  if (despres === null) return abans + 1000;
  return (abans + despres) / 2;
}

/**
 * Ordre per deixar un element a la posició `index` d'una llista ja ordenada
 * (sense comptar-hi l'element que es mou).
 */
export function ordrePerIndex(ordres: number[], index: number): number {
  const i = Math.max(0, Math.min(index, ordres.length));
  return ordreEntre(i > 0 ? ordres[i - 1] : null, i < ordres.length ? ordres[i] : null);
}

// ─── Estadístiques de sprint i burndown ──────────────────────────────────────

export interface TascaStat {
  punts: number | null;
  completadaAt: string | Date | null;
  finalitzada: boolean;
}

export interface SprintStats {
  total: number;
  fetes: number;
  punts: number;
  puntsFets: number;
  /** 0..1 per punts si n'hi ha; si no, per nombre de targetes */
  progres: number;
}

export function sprintStats(tasques: TascaStat[]): SprintStats {
  const total = tasques.length;
  const fetes = tasques.filter((t) => t.finalitzada).length;
  const punts = tasques.reduce((a, t) => a + (t.punts ?? 0), 0);
  const puntsFets = tasques.filter((t) => t.finalitzada).reduce((a, t) => a + (t.punts ?? 0), 0);
  const progres = punts > 0 ? puntsFets / punts : total > 0 ? fetes / total : 0;
  return { total, fetes, punts, puntsFets, progres };
}

export interface BurndownPunt {
  dia: string; // YYYY-MM-DD
  ideal: number;
  real: number | null; // null per als dies futurs
}

function diaISO(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/**
 * Burndown per dies entre inici i fi del sprint. La unitat són els punts; si
 * cap targeta en té, es compten targetes. `avui` limita la línia real.
 */
export function burndown(
  tasques: TascaStat[],
  inici: Date,
  fi: Date,
  avui: Date = new Date()
): { unitat: "punts" | "targetes"; punts: BurndownPunt[] } {
  const perPunts = tasques.some((t) => (t.punts ?? 0) > 0);
  const pes = (t: TascaStat) => (perPunts ? t.punts ?? 0 : 1);
  const total = tasques.reduce((a, t) => a + pes(t), 0);

  const start = new Date(Date.UTC(inici.getUTCFullYear(), inici.getUTCMonth(), inici.getUTCDate()));
  const end = new Date(Date.UTC(fi.getUTCFullYear(), fi.getUTCMonth(), fi.getUTCDate()));
  const dies = Math.max(1, Math.round((end.getTime() - start.getTime()) / 86_400_000));
  const avuiISO = diaISO(avui);

  const punts: BurndownPunt[] = [];
  for (let i = 0; i <= Math.min(dies, 120); i++) {
    const d = new Date(start.getTime() + i * 86_400_000);
    const dISO = diaISO(d);
    const fiDia = d.getTime() + 86_400_000;
    const fet = tasques
      .filter((t) => t.finalitzada && t.completadaAt && new Date(t.completadaAt).getTime() < fiDia)
      .reduce((a, t) => a + pes(t), 0);
    punts.push({
      dia: dISO,
      ideal: Math.round((total - (total * i) / dies) * 10) / 10,
      real: dISO <= avuiISO ? total - fet : null,
    });
  }
  return { unitat: perPunts ? "punts" : "targetes", punts };
}

/** Dies que falten (negatiu si ja ha passat). null si no hi ha data de fi. */
export function diesRestants(dataFi: string | Date | null, avui: Date = new Date()): number | null {
  if (!dataFi) return null;
  const fi = new Date(dataFi);
  const a = Date.UTC(avui.getUTCFullYear(), avui.getUTCMonth(), avui.getUTCDate());
  const b = Date.UTC(fi.getUTCFullYear(), fi.getUTCMonth(), fi.getUTCDate());
  return Math.round((b - a) / 86_400_000);
}

/** Estat visual de la data límit d'una targeta. */
export function estatDataLimit(dataLimit: string | Date | null, finalitzada: boolean, avui: Date = new Date()): "cap" | "vencuda" | "aviat" | "ok" | "feta" {
  if (!dataLimit) return "cap";
  if (finalitzada) return "feta";
  const d = diesRestants(dataLimit, avui) as number;
  if (d < 0) return "vencuda";
  if (d <= 2) return "aviat";
  return "ok";
}

// ─── Tipus de l'API (compartits client/servidor) ─────────────────────────────

export interface MembreTauler {
  id: string;
  name: string;
}

export interface ColumnaDTO {
  id: string;
  nom: string;
  color: string;
  ordre: number;
  limitWip: number | null;
  finalitza: boolean;
}

export interface SprintDTO {
  id: string;
  nom: string;
  objectiu: string | null;
  dataInici: string | null;
  dataFi: string | null;
  estat: SprintEstat;
  iniciatAt: string | null;
  tancatAt: string | null;
}

export interface TascaDTO {
  id: string;
  numero: number;
  titol: string;
  tipus: TascaTipus;
  prioritat: TascaPrioritat;
  punts: number | null;
  etiquetes: string[];
  dataLimit: string | null;
  columnaId: string;
  sprintId: string | null;
  ordre: number;
  completadaAt: string | null;
  createdAt: string;
  assignats: MembreTauler[];
  subtasques: { total: number; fetes: number };
  comentaris: number;
  teDescripcio: boolean;
  /** Té un decret municipal vinculat */
  teDecret: boolean;
  arxivadaAt: string | null;
}

export interface SprintTancatDTO extends SprintDTO {
  stats: SprintStats;
}

export interface TaulerDTO {
  columnes: ColumnaDTO[];
  sprints: SprintDTO[];
  sprintsTancats: SprintTancatDTO[];
  tasques: TascaDTO[];
  membres: MembreTauler[];
}

export interface SubtascaDTO {
  id: string;
  titol: string;
  feta: boolean;
  ordre: number;
  assignat: MembreTauler | null;
}

export interface ComentariDTO {
  id: string;
  text: string;
  createdAt: string;
  autor: MembreTauler | null;
}

export interface ActivitatDTO {
  id: string;
  tipus: string;
  dades: unknown;
  createdAt: string;
  actor: MembreTauler | null;
}

export interface DecretVinculatDTO {
  id: string;
  titol: string;
  numero: string | null;
  data: string;
}

export interface TascaDetallDTO extends TascaDTO {
  descripcio: string | null;
  creador: MembreTauler | null;
  updatedAt: string;
  llistaSubtasques: SubtascaDTO[];
  llistaComentaris: ComentariDTO[];
  /** Historial (més recent primer, fins a 100 entrades) */
  activitat: ActivitatDTO[];
  /** Decret vinculat; null si no n'hi ha o si qui mira no pot veure els decrets (vegeu teDecret) */
  decret: DecretVinculatDTO | null;
  /** Sprint tancat on va quedar la targeta (llavors l'estat i el sprint són només de lectura) */
  sprintTancat: { id: string; nom: string } | null;
}

/** Avís d'assignació del tauler ("t'han assignat RIP-12"). */
export interface AvisDTO {
  id: string;
  createdAt: string;
  actor: MembreTauler | null;
  tasca: { id: string; numero: number; titol: string };
  nou: boolean;
}
