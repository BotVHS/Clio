/**
 * Grups municipals, regidors i atribució dels torns dels plens — part pura.
 *
 * S'importa des del client (pestanya Grups municipals, visor de la
 * transcripció, Estadístiques) i del servidor (dataset d'estadístiques).
 * Tests a __tests__/municipi-grups.test.ts.
 *
 * Atribució d'un segment de la transcripció a un regidor:
 *   1. segmentsRegidors[índex]   (correcció manual d'uns torns concrets)
 *   2. parlantsRegidors[speaker] (parlant de la diarització → regidor)
 *   3. cap (parlant no identificat)
 * Un valor "" a segmentsRegidors força "no identificat" encara que el parlant
 * tingui regidor (p. ex. un torn del públic mal atribuït).
 */

import type { PleSegment, PleTranscripcio } from "./municipi-plens";

export const REGIDOR_ROLS = ["ALCALDE", "TINENT", "REGIDOR", "ALTRES"] as const;
export type RegidorRol = (typeof REGIDOR_ROLS)[number];

export const REGIDOR_ROL_LABEL: Record<RegidorRol, string> = {
  ALCALDE: "Alcaldia",
  TINENT: "Tinència d'alcaldia",
  REGIDOR: "Regidor/a",
  ALTRES: "Altres (secretaria, intervenció...)",
};

/** Ordre de presentació per rol. */
export const REGIDOR_ROL_ORDRE: Record<RegidorRol, number> = { ALCALDE: 0, TINENT: 1, REGIDOR: 2, ALTRES: 3 };

// ─── Contracte de l'API ───────────────────────────────────────────────────────

export interface GrupMunicipal {
  id: string;
  nom: string;
  sigles: string | null;
  /** #rrggbb */
  color: string;
  govern: boolean;
  descripcio: string | null;
  web: string | null;
  ordre: number;
  actiu: boolean;
}

export interface Regidor {
  id: string;
  grupId: string | null;
  nom: string;
  rol: RegidorRol;
  carrec: string | null;
  portaveu: boolean;
  delegacions: string | null;
  foto: string | null;
  email: string | null;
  actiu: boolean;
  ordre: number;
}

/**
 * GET    /api/municipi/{slug}/plens/grups            → GrupsResponse          (plens VIEW)
 * POST   /api/municipi/{slug}/plens/grups            body GrupInput           (plens EDIT) → GrupMunicipal
 * PATCH  /api/municipi/{slug}/plens/grups/{id}       body Partial<GrupInput>  → GrupMunicipal
 * DELETE /api/municipi/{slug}/plens/grups/{id}       (els regidors queden sense grup) → { ok }
 * POST   /api/municipi/{slug}/plens/regidors         body RegidorInput        → Regidor
 * PATCH  /api/municipi/{slug}/plens/regidors/{id}    body Partial<RegidorInput> → Regidor
 * DELETE /api/municipi/{slug}/plens/regidors/{id}    → { ok }
 */
export interface GrupsResponse {
  grups: GrupMunicipal[];
  regidors: Regidor[];
}

export interface GrupInput {
  nom: string;
  sigles?: string | null;
  color?: string;
  govern?: boolean;
  descripcio?: string | null;
  web?: string | null;
  ordre?: number;
  actiu?: boolean;
}

export interface RegidorInput {
  nom: string;
  grupId?: string | null;
  rol?: RegidorRol;
  carrec?: string | null;
  portaveu?: boolean;
  delegacions?: string | null;
  foto?: string | null;
  email?: string | null;
  actiu?: boolean;
  ordre?: number;
}

/**
 * Assignació de parlants (PATCH /api/municipi/{slug}/plens/{id}), camps opcionals:
 *   parlantsRegidors:  { "SPEAKER_00": "<regidorId>" | null }   — fusiona; null treu l'assignació
 *   assignarSegments:  { indexs: number[], regidorId: string | null | "" }
 *        regidorId = id → força aquests segments a aquest regidor
 *        regidorId = "" → força "no identificat"
 *        regidorId = null → treu la correcció (torna a l'assignació del parlant)
 */
export interface AssignarSegmentsInput {
  indexs: number[];
  regidorId: string | null;
}

/** Anàlisi del ple amb IA — reservat per a una fase futura (votacions, acords, temes...). */
export interface PleAnalisiIA {
  versio: 1;
  model: string | null;
  resum: string | null;
  temes: Array<{ titol: string; inici?: number; fi?: number }>;
  votacions: Array<{
    punt: string;
    resultat: "APROVAT" | "REBUTJAT" | "RETIRAT" | "ALTRE";
    /** grupId → sentit del vot */
    vots: Record<string, "FAVOR" | "CONTRA" | "ABSTENCIO" | "ABSENT">;
    inici?: number;
  }>;
  acords: Array<{ text: string; inici?: number }>;
}

// ─── Atribució dels segments ──────────────────────────────────────────────────

export type MapaParlants = Record<string, string>;
export type MapaSegments = Record<string, string>;

/** Normalitza un JSON guardat a un mapa string → string. */
export function mapaDe(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) if (typeof v === "string") out[k] = v;
  return out;
}

/** Regidor atribuït a un segment (null = no identificat). */
export function regidorDelSegment(
  index: number,
  seg: Pick<PleSegment, "speaker">,
  parlantsRegidors: MapaParlants,
  segmentsRegidors: MapaSegments
): string | null {
  const forcat = segmentsRegidors[String(index)];
  if (forcat !== undefined) return forcat || null;
  return seg.speaker ? parlantsRegidors[seg.speaker] || null : null;
}

export interface TornEfectiu {
  /** Regidor atribuït (null = no identificat) */
  regidorId: string | null;
  /** Parlant de la diarització del primer segment */
  speaker: string | null;
  start: number;
  end: number;
  text: string;
  paraules: number;
  /** Índexs dels segments originals */
  segments: number[];
}

export function comptarParaules(text: string): number {
  const t = text.trim();
  return t ? t.split(/\s+/).length : 0;
}

/**
 * Agrupa els segments en torns de paraula segons el regidor atribuït (i, si no
 * n'hi ha, segons el parlant de la diarització). Una pausa > maxPausa segons
 * talla el torn.
 */
export function tornsEfectius(
  segments: PleSegment[],
  parlantsRegidors: MapaParlants,
  segmentsRegidors: MapaSegments,
  maxPausa = 4
): TornEfectiu[] {
  const torns: TornEfectiu[] = [];
  segments.forEach((seg, i) => {
    const text = seg.text.trim();
    if (!text) return;
    const regidorId = regidorDelSegment(i, seg, parlantsRegidors, segmentsRegidors);
    const clau = regidorId ?? `spk:${seg.speaker ?? "?"}`;
    const last = torns[torns.length - 1];
    const lastClau = last ? last.regidorId ?? `spk:${last.speaker ?? "?"}` : null;
    if (last && lastClau === clau && seg.start - last.end <= maxPausa) {
      last.text += ` ${text}`;
      last.end = Math.max(last.end, seg.end);
      last.paraules += comptarParaules(text);
      last.segments.push(i);
    } else {
      torns.push({ regidorId, speaker: seg.speaker, start: seg.start, end: seg.end, text, paraules: comptarParaules(text), segments: [i] });
    }
  });
  return torns;
}

// ─── Dataset d'estadístiques ──────────────────────────────────────────────────

/** Torn compacte per a les estadístiques (claus curtes: el dataset pot tenir desenes de milers de torns). */
export interface TornEstadistic {
  /** inici (s) */
  s: number;
  /** fi (s) */
  e: number;
  /** regidorId o null */
  r: string | null;
  /** speaker de la diarització o null */
  k: string | null;
  /** paraules */
  p: number;
}

export interface PleEstadistic {
  id: string;
  titol: string | null;
  youtubeId: string;
  /** ISO */
  dataPle: string | null;
  duradaSegons: number | null;
  idioma: string | null;
  diaritzat: boolean;
  /** Parlants de la diarització que encara no tenen regidor assignat */
  parlantsSenseAssignar: number;
  torns: TornEstadistic[];
  analisi: PleAnalisiIA | null;
}

/** GET /api/municipi/{slug}/plens/estadistiques (plens VIEW) — només plens COMPLETAT. */
export interface PlensEstadistiquesDataset {
  generatAt: string;
  grups: GrupMunicipal[];
  regidors: Regidor[];
  plens: PleEstadistic[];
}

/** Construeix la part estadística d'un ple a partir de la transcripció i les assignacions. */
export function pleATornsEstadistics(
  t: PleTranscripcio,
  parlantsRegidors: MapaParlants,
  segmentsRegidors: MapaSegments
): { torns: TornEstadistic[]; parlantsSenseAssignar: number } {
  const torns = tornsEfectius(t.segments, parlantsRegidors, segmentsRegidors).map((x) => ({
    s: Math.round(x.start * 10) / 10,
    e: Math.round(x.end * 10) / 10,
    r: x.regidorId,
    k: x.speaker,
    p: x.paraules,
  }));
  const speakers = new Set(t.segments.map((s) => s.speaker).filter((s): s is string => !!s));
  let senseAssignar = 0;
  speakers.forEach((s) => {
    if (!parlantsRegidors[s]) senseAssignar++;
  });
  return { torns, parlantsSenseAssignar: senseAssignar };
}

const HEX_RE = /^#[0-9a-f]{6}$/i;
export function esColorValid(c: unknown): c is string {
  return typeof c === "string" && HEX_RE.test(c);
}

/** Paleta suggerida per a grups nous. */
export const COLORS_GRUPS = ["#0f4c81", "#c2410c", "#15803d", "#7c3aed", "#b91c1c", "#0e7490", "#a16207", "#be185d", "#4d7c0f", "#334155"];
