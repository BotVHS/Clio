/**
 * Historial d'activitat de les targetes del tauler municipal — part pura.
 *
 * Les rutes API fan una "instantània" de la targeta abans i després de cada
 * canvi i `diffActivitat` en treu els esdeveniments a desar
 * (MunicipiTascaActivitat). Els noms (columna, sprint, persones, decret) es
 * desen com a text perquè l'historial es pugui llegir encara que després es
 * reanomenin o s'eliminin. Sense dependències de BD: s'importa també des del
 * client (textos de l'historial) i es testeja a __tests__/municipi-activitat.test.ts.
 */

import { PRIORITAT_META, TIPUS_META, isPrioritat, isTipus, ordrePerIndex, type MembreTauler } from "./municipi-tauler";

export const ACTIVITAT_TIPUS = [
  "CREADA",
  "ESTAT",
  "SPRINT",
  "ASSIGNAT",
  "DESASSIGNAT",
  "PRIORITAT",
  "TIPUS",
  "PUNTS",
  "DATA_LIMIT",
  "TITOL",
  "DECRET",
  "ARXIVADA",
  "DESARXIVADA",
  "DUPLICADA",
  "DE_SUBTASCA",
] as const;
export type ActivitatTipus = (typeof ACTIVITAT_TIPUS)[number];

export function isActivitatTipus(v: unknown): v is ActivitatTipus {
  return typeof v === "string" && (ACTIVITAT_TIPUS as readonly string[]).includes(v);
}

/** Estat d'una targeta rellevant per a l'historial. */
export interface TascaSnapshot {
  titol: string;
  columna: { id: string; nom: string };
  sprint: { id: string; nom: string } | null;
  prioritat: string;
  tipus: string;
  punts: number | null;
  /** YYYY-MM-DD o null */
  dataLimit: string | null;
  assignats: MembreTauler[];
  decret: { id: string; titol: string } | null;
}

/** Valor abans/després (text llegible; null = sense valor / backlog). */
export interface CanviDades {
  de?: string | number | null;
  a?: string | number | null;
  nom?: string;
  numero?: number;
}

export interface ActivitatNova {
  tipus: ActivitatTipus;
  dades?: CanviDades;
  /** Persona afectada (ASSIGNAT/DESASSIGNAT) */
  usuariId?: string | null;
}

export function diaISO(d: Date | string | null | undefined): string | null {
  if (!d) return null;
  const x = typeof d === "string" ? new Date(d) : d;
  return Number.isNaN(x.getTime()) ? null : x.toISOString().slice(0, 10);
}

/**
 * Esdeveniments que separen dues instantànies. L'ordre de sortida és estable
 * (estat, sprint, assignacions, camps) perquè l'historial es llegeixi igual
 * encara que es desin en el mateix instant.
 */
export function diffActivitat(abans: TascaSnapshot, despres: TascaSnapshot): ActivitatNova[] {
  const out: ActivitatNova[] = [];
  if (abans.columna.id !== despres.columna.id) {
    out.push({ tipus: "ESTAT", dades: { de: abans.columna.nom, a: despres.columna.nom } });
  }
  if ((abans.sprint?.id ?? null) !== (despres.sprint?.id ?? null)) {
    out.push({ tipus: "SPRINT", dades: { de: abans.sprint?.nom ?? null, a: despres.sprint?.nom ?? null } });
  }
  const idsAbans = new Set(abans.assignats.map((m) => m.id));
  const idsDespres = new Set(despres.assignats.map((m) => m.id));
  for (const m of despres.assignats) {
    if (!idsAbans.has(m.id)) out.push({ tipus: "ASSIGNAT", usuariId: m.id, dades: { nom: m.name } });
  }
  for (const m of abans.assignats) {
    if (!idsDespres.has(m.id)) out.push({ tipus: "DESASSIGNAT", usuariId: m.id, dades: { nom: m.name } });
  }
  if (abans.prioritat !== despres.prioritat) out.push({ tipus: "PRIORITAT", dades: { de: abans.prioritat, a: despres.prioritat } });
  if (abans.tipus !== despres.tipus) out.push({ tipus: "TIPUS", dades: { de: abans.tipus, a: despres.tipus } });
  if (abans.punts !== despres.punts) out.push({ tipus: "PUNTS", dades: { de: abans.punts, a: despres.punts } });
  if (abans.dataLimit !== despres.dataLimit) out.push({ tipus: "DATA_LIMIT", dades: { de: abans.dataLimit, a: despres.dataLimit } });
  if (abans.titol !== despres.titol) out.push({ tipus: "TITOL", dades: { de: abans.titol, a: despres.titol } });
  if ((abans.decret?.id ?? null) !== (despres.decret?.id ?? null)) {
    out.push({ tipus: "DECRET", dades: { de: abans.decret?.titol ?? null, a: despres.decret?.titol ?? null } });
  }
  return out;
}

// ─── Textos ──────────────────────────────────────────────────────────────────

function cometes(v: string | number | null | undefined): string {
  return `«${v}»`;
}

function etiquetaPrioritat(v: unknown): string {
  return isPrioritat(v) ? PRIORITAT_META[v].label.toLowerCase() : String(v ?? "—");
}

function etiquetaTipus(v: unknown): string {
  return isTipus(v) ? TIPUS_META[v].label.toLowerCase() : String(v ?? "—");
}

function etiquetaDia(v: unknown): string {
  if (typeof v !== "string") return "—";
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return v;
  return d.toLocaleDateString("ca-ES", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });
}

/**
 * Frase de l'historial sense el subjecte ("ha mogut la targeta..."): la UI hi
 * posa davant el nom de qui ho ha fet. Tolera dades malformades (JSON de BD).
 */
export function descriuActivitat(tipus: string, dadesRaw: unknown): string {
  const d = (dadesRaw && typeof dadesRaw === "object" ? dadesRaw : {}) as CanviDades;
  switch (tipus) {
    case "CREADA":
      return "ha creat la targeta";
    case "ESTAT":
      return `ha mogut la targeta de ${cometes(d.de)} a ${cometes(d.a)}`;
    case "SPRINT":
      if (!d.a) return `ha tret la targeta de ${cometes(d.de)} i l'ha tornat al backlog`;
      if (!d.de) return `ha planificat la targeta a ${cometes(d.a)}`;
      return `ha mogut la targeta de ${cometes(d.de)} a ${cometes(d.a)}`;
    case "ASSIGNAT":
      return `ha assignat la targeta a ${d.nom ?? "una persona"}`;
    case "DESASSIGNAT":
      return `ha tret ${d.nom ?? "una persona"} de la targeta`;
    case "PRIORITAT":
      return `ha canviat la prioritat de ${etiquetaPrioritat(d.de)} a ${etiquetaPrioritat(d.a)}`;
    case "TIPUS":
      return `ha canviat el tipus de ${etiquetaTipus(d.de)} a ${etiquetaTipus(d.a)}`;
    case "PUNTS":
      if (d.a == null) return "ha tret l'estimació de punts";
      return d.de == null ? `ha estimat la targeta en ${d.a} punts` : `ha canviat l'estimació de ${d.de} a ${d.a} punts`;
    case "DATA_LIMIT":
      if (!d.a) return "ha tret la data límit";
      return d.de ? `ha canviat la data límit del ${etiquetaDia(d.de)} al ${etiquetaDia(d.a)}` : `ha posat data límit el ${etiquetaDia(d.a)}`;
    case "TITOL":
      return `ha canviat el títol (abans: ${cometes(d.de)})`;
    case "DECRET":
      if (!d.a) return `ha desvinculat el decret ${cometes(d.de)}`;
      return `ha vinculat el decret ${cometes(d.a)}`;
    case "ARXIVADA":
      return "ha arxivat la targeta";
    case "DESARXIVADA":
      return "ha recuperat la targeta de l'arxiu";
    case "DUPLICADA":
      return typeof d.numero === "number" ? `ha creat la targeta duplicant-ne una altra (#${d.numero})` : "ha creat la targeta duplicant-ne una altra";
    case "DE_SUBTASCA":
      return typeof d.numero === "number" ? `ha convertit en targeta una subtasca de #${d.numero}` : "ha convertit una subtasca en targeta";
    default:
      return "ha modificat la targeta";
  }
}

// ─── Cerca i filtres del tauler ──────────────────────────────────────────────

/**
 * Coincidència de la cerca del tauler. Una clau ("RIP-12", "rip12", "#12")
 * busca exactament aquell número; un número sol ("12") troba la targeta 12 i
 * també els títols que el contenen; la resta, text al títol o a les etiquetes.
 */
export function coincideixCerca(
  t: { numero: number; titol: string; etiquetes: string[] },
  qRaw: string,
  prefix: string
): boolean {
  const q = qRaw.trim().toLowerCase();
  if (!q) return true;
  const p = prefix.toLowerCase();
  const clau = q.match(/^(?:([a-z]{2,6})\s*-?\s*|#)(\d{1,7})$/);
  if (clau && (clau[1] === undefined || clau[1] === p)) return t.numero === Number(clau[2]);
  if (/^\d{1,7}$/.test(q) && t.numero === Number(q)) return true;
  return t.titol.toLowerCase().includes(q) || t.etiquetes.some((e) => e.includes(q));
}

/** La targeta té data límit passada i no està completada. */
export function esVencuda(dataLimit: string | null, finalitzada: boolean, avui: Date = new Date()): boolean {
  if (!dataLimit || finalitzada) return false;
  const a = diaISO(avui) as string;
  const d = diaISO(dataLimit);
  return d !== null && d < a;
}

/** Títol de la còpia d'una targeta (dins del límit de 200 caràcters). */
export function titolCopia(titol: string): string {
  const sufix = " (còpia)";
  const base = titol.endsWith(sufix) ? titol : titol.slice(0, 200 - sufix.length) + sufix;
  return base.slice(0, 200);
}

/** Desplaça un element una posició (-1 amunt, +1 avall) i retorna el nou ordre fraccionari, o null si ja és a l'extrem. */
export function ordreDesplacat(ordres: number[], index: number, dir: -1 | 1): number | null {
  const desti = index + dir;
  if (index < 0 || index >= ordres.length || desti < 0 || desti >= ordres.length) return null;
  return ordrePerIndex(ordres.filter((_, i) => i !== index), desti);
}
