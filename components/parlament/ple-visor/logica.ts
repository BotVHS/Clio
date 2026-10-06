/**
 * Lògica pura del visor: ordenació de segments, segment i punt actuals,
 * cerca sense accents, agregacions per orador i enllaços profunds.
 */

import { COLOR_SENSE_GRUP, type IntervencioView, type MarcaPunt } from "../ui/viz";
import type { VisorFont, VisorOrador, VisorPle, VisorPunt, VisorSegment } from "./tipus";

const COLOR_GOVERN = "#475569";

export function colorOrador(o: VisorOrador | undefined): string {
  if (!o) return COLOR_SENSE_GRUP;
  if (o.govern) return COLOR_GOVERN;
  return o.grup?.color ?? COLOR_SENSE_GRUP;
}

/** Ordre global dels segments: per font (ordre de `fonts`) i després per inici. */
export function ordenaSegments(ple: Pick<VisorPle, "fonts" | "segments">): VisorSegment[] {
  const idx = new Map(ple.fonts.map((f, i) => [f.id, i]));
  return [...ple.segments].sort((a, b) => (idx.get(a.fontId) ?? 0) - (idx.get(b.fontId) ?? 0) || a.inici - b.inici);
}

/**
 * Índex (dins de `segs`, ordenats per inici i tots de la mateixa font) del
 * segment que sona al segon `t`; -1 si som en un silenci més llarg que `marge`.
 */
export function segmentA(segs: VisorSegment[], t: number, marge = 2): number {
  let lo = 0;
  let hi = segs.length - 1;
  let res = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (segs[mid].inici <= t + 0.25) {
      res = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  if (res >= 0 && t > segs[res].fi + marge) return -1;
  return res;
}

/** Punts amb marca de temps resolts: inici i fi (el fi és l'inici del següent o el final de la font). */
export interface PuntResolt extends VisorPunt {
  fontIdR: string | null;
  iniciR: number | null;
  fiR: number | null;
}

export function resolPunts(ple: VisorPle, segs: VisorSegment[]): PuntResolt[] {
  const fontDefecte = ple.fonts[0]?.id ?? null;
  const fiFont = new Map<string, number>();
  for (const f of ple.fonts) if (f.durada) fiFont.set(f.id, f.durada);
  for (const s of segs) fiFont.set(s.fontId, Math.max(fiFont.get(s.fontId) ?? 0, s.fi));
  // Si el punt no té inici, el deduïm del primer segment que hi pertany
  const primerSeg = new Map<string, VisorSegment>();
  for (const s of segs) if (s.punt && !primerSeg.has(s.punt)) primerSeg.set(s.punt, s);

  const base = ple.punts.map((p) => {
    const s = primerSeg.get(p.clau);
    const fontIdR = p.fontId ?? (p.inici !== null && p.inici !== undefined ? fontDefecte : s?.fontId ?? null);
    const iniciR = p.inici ?? s?.inici ?? null;
    return { ...p, fontIdR, iniciR, fiR: p.fi ?? null } as PuntResolt;
  });
  for (const p of base) {
    if (p.fiR !== null || p.iniciR === null || !p.fontIdR) continue;
    const seguents = base.filter((q) => q.fontIdR === p.fontIdR && q.iniciR !== null && (q.iniciR as number) > (p.iniciR as number));
    const next = seguents.reduce<number | null>((m, q) => (m === null || (q.iniciR as number) < m ? (q.iniciR as number) : m), null);
    p.fiR = next ?? fiFont.get(p.fontIdR) ?? null;
  }
  return base;
}

/** Punt en curs al segon `t` de la font. */
export function puntA(punts: PuntResolt[], fontId: string, t: number): PuntResolt | null {
  let millor: PuntResolt | null = null;
  for (const p of punts) {
    if (p.fontIdR !== fontId || p.iniciR === null) continue;
    if (p.iniciR <= t + 0.5 && (p.fiR === null || t < p.fiR) && (!millor || (p.iniciR as number) > (millor.iniciR as number))) millor = p;
  }
  return millor;
}

/** Text sense accents i en minúscules, conservant la longitud (per mapar posicions). */
export function plega(s: string): string {
  let out = "";
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    const f = c.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
    out += f.length === 1 ? f : c.toLowerCase().length === 1 ? c.toLowerCase() : c;
  }
  return out;
}

export function coincidencies(text: string, q: string): number[] {
  if (!q) return [];
  const t = plega(text);
  const pos: number[] = [];
  let i = t.indexOf(q);
  while (i !== -1) {
    pos.push(i);
    i = t.indexOf(q, i + q.length);
  }
  return pos;
}

/** Agregat per orador (pestanya Intervencions). */
export interface ResumOrador {
  orador: VisorOrador;
  segments: VisorSegment[];
  total: number;
}

export function resumPerOrador(segs: VisorSegment[], oradors: Map<string, VisorOrador>): ResumOrador[] {
  const m = new Map<string, ResumOrador>();
  for (const s of segs) {
    const o = oradors.get(s.oradorClau) ?? { clau: s.oradorClau, nom: s.oradorClau };
    const r = m.get(o.clau) ?? { orador: o, segments: [], total: 0 };
    r.segments.push(s);
    r.total += Math.max(0, s.fi - s.inici);
    m.set(o.clau, r);
  }
  return Array.from(m.values()).sort((a, b) => b.total - a.total);
}

/** Segments → view model de la línia de temps de la capa viz. */
export function aIntervencions(segs: VisorSegment[], oradors: Map<string, VisorOrador>): IntervencioView[] {
  return segs.map((s) => {
    const o = oradors.get(s.oradorClau);
    return {
      id: s.id,
      inici: s.inici,
      durada: Math.max(1, s.fi - s.inici),
      orador: o?.nom ?? s.oradorClau,
      grup: o?.govern ? null : o?.grup ?? null,
      actuacio: s.actuacio,
      propi: !!o?.propi,
      govern: !!o?.govern,
      carrec: o?.carrec ?? null,
    };
  });
}

export function marquesPunts(punts: PuntResolt[], fontId: string): MarcaPunt[] {
  return punts
    .filter((p) => p.fontIdR === fontId && p.iniciR !== null)
    .sort((a, b) => (a.iniciR as number) - (b.iniciR as number))
    .map((p) => ({ offset: p.iniciR as number, label: etiquetaPunt(p), titol: `${nomPunt(p)}: ${p.titol}` }));
}

/** Número curt d'un punt («3») o «·» si no en té. */
export function etiquetaPunt(p: Pick<VisorPunt, "ordre">): string {
  return p.ordre !== null && p.ordre !== undefined && p.ordre !== "" ? String(p.ordre) : "·";
}

/** «Punt 3» o «Punt sense número». */
export function nomPunt(p: Pick<VisorPunt, "ordre">): string {
  return p.ordre !== null && p.ordre !== undefined && p.ordre !== "" ? `Punt ${p.ordre}` : "Punt sense número";
}

/** «754», «12:34», «1:02:03», «1h2m3s», «90s» → segons (null si no és vàlid). */
export function parseT(v: string | null | undefined): number | null {
  const s = (v ?? "").trim().toLowerCase();
  if (!s) return null;
  if (/^\d+(\.\d+)?s?$/.test(s)) return Math.floor(parseFloat(s));
  const hms = s.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/);
  if (hms && (hms[1] || hms[2] || hms[3])) return Number(hms[1] ?? 0) * 3600 + Number(hms[2] ?? 0) * 60 + Number(hms[3] ?? 0);
  const rel = s.match(/^(?:(\d+):)?(\d{1,2}):(\d{2})$/);
  if (rel) return Number(rel[1] ?? 0) * 3600 + Number(rel[2]) * 60 + Number(rel[3]);
  return null;
}

/** Hora de rellotge d'un segon de la font («16:42») o el temps relatiu («1:02:03»). */
export function etiquetaTemps(font: VisorFont | undefined, t: number, rellotge: boolean): string {
  const rel = formatT(t);
  if (!rellotge || !font?.horaInici) return rel;
  const m = font.horaInici.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (!m) return rel;
  const s = (Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3] ?? 0) + Math.floor(t)) % 86400;
  return `${String(Math.floor(s / 3600)).padStart(2, "0")}:${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}`;
}

/** Segons → «12:34» o «1:02:03». */
export function formatT(seg: number): string {
  const s = Math.max(0, Math.floor(seg));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  const p = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${p(m)}:${p(ss)}` : `${m}:${p(ss)}`;
}

/** Durada humana curta: «45 s», «7 min», «1 h 05 min». */
export function formatDur(seg: number): string {
  const s = Math.max(0, Math.round(seg));
  if (s < 60) return `${s} s`;
  const h = Math.floor(s / 3600);
  const m = Math.round((s % 3600) / 60);
  return h > 0 ? `${h} h ${String(m).padStart(2, "0")} min` : `${m} min`;
}

export function hiHaTranscripcio(segs: VisorSegment[]): boolean {
  return segs.some((s) => !!s.text?.trim());
}

export function prefereixMenysMoviment(): boolean {
  return typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}
