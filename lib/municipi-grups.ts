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
  /** És el nostre grup (oportunitats i vulnerabilitats de l'anàlisi IA). Només n'hi hauria d'haver un. */
  propi?: boolean;
  descripcio: string | null;
  web: string | null;
  ordre: number;
  actiu: boolean;
}

/** Tram de l'historial de grups d'un regidor (dates ISO; desde inclòs, fins exclòs, null = obert). */
export interface Adscripcio {
  id: string;
  grupId: string | null;
  tipus: "GRUP" | "NO_ADSCRIT" | "SENSE_GRUP";
  desde: string | null;
  fins: string | null;
  notes: string | null;
}

export interface Regidor {
  id: string;
  /** Grup ACTUAL (l'historial és a `adscripcions`) */
  grupId: string | null;
  /** Actualment no adscrit/a (ha deixat el grup però conserva l'acta) */
  noAdscrit: boolean;
  /** És dels nostres (independentment del grup: útil per als no adscrits) */
  propi?: boolean;
  /** Presa de possessió (ISO) — null = des de l'inici */
  dataAlta: string | null;
  /** Baixa de l'acta (ISO) — null = encara és regidor/a */
  dataBaixa: string | null;
  motiuBaixa: string | null;
  /** Regidor/a a qui va substituir (qui li va deixar l'acta) */
  substitueixId: string | null;
  /** Historial de grups, ordenat per data */
  adscripcions: Adscripcio[];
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
 * DELETE /api/municipi/{slug}/plens/regidors/{id}    → { ok }                    (plens.eliminar)
 * DELETE /api/municipi/{slug}/plens/grups/{id}        → { ok }                    (plens.eliminar)
 *
 * Canvis al consistori (plens EDIT):
 * POST /api/municipi/{slug}/plens/regidors/{id}/relleu      body RelleuInput      → RelleuResponse
 *      El regidor deixa l'acta en `data`; es crea (o s'enllaça) qui l'agafa.
 * POST /api/municipi/{slug}/plens/regidors/{id}/canvi-grup  body CanviGrupInput   → Regidor
 *      Canvi de grup o pas a no adscrit a partir de `data` (l'historial es conserva).
 * POST /api/municipi/{slug}/plens/regidors/{id}/reatribuir  body ReatribuirInput  → { plens, segments }
 *      Passa a aquest regidor els torns assignats a `desDe` en els plens anteriors a `finsData`
 *      (p. ex. torns del regidor antic que s'havien atribuït per error al seu substitut).
 * PUT  /api/municipi/{slug}/plens/regidors/{id}/adscripcions body { adscripcions: AdscripcioInput[] } → Regidor
 *      Correcció manual de tot l'historial de grups.
 */
export interface RelleuInput {
  /** "YYYY-MM-DD": darrer dia és el dia anterior; el substitut hi és des d'aquest dia */
  data: string;
  motiu?: string | null;
  /** Regidor ja existent que agafa l'acta, o dades per crear-lo */
  substitutId?: string | null;
  substitut?: RegidorInput | null;
  /** Passa al regidor antic els torns del substitut en plens anteriors a `data` (per defecte true) */
  reatribuirAnteriors?: boolean;
}
export interface RelleuResponse {
  sortint: Regidor;
  entrant: Regidor | null;
  reatribuits: { plens: number; segments: number };
}
export interface CanviGrupInput {
  data: string;
  /** null amb noAdscrit=true → no adscrit; null amb noAdscrit=false → sense grup */
  grupId: string | null;
  noAdscrit?: boolean;
  notes?: string | null;
}
export interface ReatribuirInput {
  /** Regidor a qui ara estan assignats els torns */
  desDe: string;
  /** "YYYY-MM-DD": només plens anteriors a aquesta data (exclosa) */
  finsData: string;
}
export interface AdscripcioInput {
  grupId: string | null;
  tipus: Adscripcio["tipus"];
  desde: string | null;
  fins: string | null;
  notes?: string | null;
}
export interface GrupsResponse {
  grups: GrupMunicipal[];
  regidors: Regidor[];
}

export interface GrupInput {
  nom: string;
  sigles?: string | null;
  color?: string;
  govern?: boolean;
  propi?: boolean;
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
  propi?: boolean;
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

// ─── Historial del consistori ─────────────────────────────────────────────────

/** Clau de grup per als regidors no adscrits (no és cap id real). */
export const GRUP_NO_ADSCRIT = "__no_adscrit";

function dataDe(v: string | Date | null | undefined): number | null {
  if (!v) return null;
  const t = (typeof v === "string" ? new Date(v) : v).getTime();
  return isNaN(t) ? null : t;
}

/**
 * Data de referència d'un ple per a l'historial: la data de celebració o, si no
 * en té, el dia 15 del mes al qual correspon.
 */
export function dataReferenciaPle(p: { dataPle: string | null; periodeAny?: number | null; periodeMes?: number | null }): Date | null {
  if (p.dataPle) {
    const d = new Date(p.dataPle);
    if (!isNaN(d.getTime())) return d;
  }
  if (p.periodeAny && p.periodeMes) return new Date(Date.UTC(p.periodeAny, p.periodeMes - 1, 15, 12));
  return null;
}

/** Era regidor/a (tenia l'acta) en aquesta data? Sense data → segons `actiu`. */
export function regidorActiuEnData(r: Pick<Regidor, "dataAlta" | "dataBaixa" | "actiu">, data: Date | null): boolean {
  if (!data) return r.actiu;
  const t = data.getTime();
  const alta = dataDe(r.dataAlta);
  const baixa = dataDe(r.dataBaixa);
  // Inactiu sense data de baixa (dades antigues): no se sap quan va plegar; no compta
  // com a escó en cap data (cal posar-li la data de baixa)
  if (!r.actiu && baixa === null) return false;
  if (alta !== null && t < alta) return false;
  if (baixa !== null && t >= baixa) return false;
  return true;
}

/**
 * Grup al qual pertanyia el regidor en una data: id del grup, GRUP_NO_ADSCRIT,
 * o null (sense grup). Sense historial (o sense data), el grup actual.
 */
export function grupEnData(r: Pick<Regidor, "grupId" | "noAdscrit" | "adscripcions">, data: Date | null): string | null {
  const actual = r.noAdscrit ? GRUP_NO_ADSCRIT : r.grupId;
  if (!data || !r.adscripcions?.length) return actual;
  const t = data.getTime();
  const tram = r.adscripcions.find((a) => {
    const d = dataDe(a.desde);
    const f = dataDe(a.fins);
    return (d === null || t >= d) && (f === null || t < f);
  });
  if (!tram) return actual;
  return tram.tipus === "NO_ADSCRIT" ? GRUP_NO_ADSCRIT : tram.tipus === "SENSE_GRUP" ? null : tram.grupId;
}

/**
 * Escons per grup en una data (regidors amb acta aquell dia, rol ≠ ALTRES).
 * Claus: grupId, GRUP_NO_ADSCRIT o "" (sense grup).
 */
export function composicioEnData(regidors: Regidor[], data: Date | null): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of regidors) {
    if (r.rol === "ALTRES" || !regidorActiuEnData(r, data)) continue;
    const g = grupEnData(r, data) ?? "";
    out[g] = (out[g] ?? 0) + 1;
  }
  return out;
}

/**
 * Regidors ordenats per triar-los en un ple d'una data: primer els que tenien
 * l'acta aquell dia, després la resta (antics o posteriors).
 */
export function regidorsPerData(regidors: Regidor[], data: Date | null): { enCarrec: Regidor[]; altres: Regidor[] } {
  const enCarrec: Regidor[] = [];
  const altres: Regidor[] = [];
  for (const r of regidors) (regidorActiuEnData(r, data) ? enCarrec : altres).push(r);
  return { enCarrec, altres };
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
  /**
   * Grup del regidor EL DIA DEL PLE (historial): grupId, GRUP_NO_ADSCRIT, o
   * null (sense grup / no identificat). Les estadístiques per grup fan servir
   * aquest camp, no el grup actual del regidor.
   */
  g: string | null;
}

export interface PleEstadistic {
  id: string;
  titol: string | null;
  youtubeId: string;
  /** Data de celebració (ISO) */
  dataPle: string | null;
  /** Mes/any al qual correspon (ja resolt: explícit o el de dataPle; null si no se sap) */
  periodeAny: number | null;
  periodeMes: number | null;
  descripcio: string | null;
  /** Escons per grup el dia del ple (claus: grupId, GRUP_NO_ADSCRIT, "" = sense grup) */
  composicio: Record<string, number>;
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
  segmentsRegidors: MapaSegments,
  /** Grup de cada regidor el dia del ple (vegeu grupEnData); sense mapa, null */
  grupDe: (regidorId: string) => string | null = () => null
): { torns: TornEstadistic[]; parlantsSenseAssignar: number } {
  const torns = tornsEfectius(t.segments, parlantsRegidors, segmentsRegidors).map((x) => ({
    s: Math.round(x.start * 10) / 10,
    e: Math.round(x.end * 10) / 10,
    r: x.regidorId,
    k: x.speaker,
    p: x.paraules,
    g: x.regidorId ? grupDe(x.regidorId) : null,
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
