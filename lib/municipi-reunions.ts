/**
 * Reunions de l'espai municipal — mòdul PUR (client i servidor): constants,
 * etiquetes, contractes de l'API, validació de les entrades i càlculs sobre la
 * transcripció. La part de servidor és a lib/municipi-reunions-*.ts.
 *
 * Una reunió té tres fases: PREPARACIÓ (fitxa, temes, participants, recursos i
 * anàlisi prèvia), REUNIÓ (acta i/o àudio transcrit amb RunPod, amb els parlants
 * assignats a participants) i CONCLUSIONS (informe IA). Contingut SENSIBLE:
 * res no surt cap a altres mòduls (vegeu __tests__/municipi-reunions-aillament.test.ts).
 */

import { z } from "zod";
import { comptarParaules, mapaDe, tornsEfectius, type TornEfectiu } from "./municipi-grups";
import type { PleSegment, PleTranscripcio } from "./municipi-plens";

// ─── Catàlegs ─────────────────────────────────────────────────────────────────

export const TIPUS_REUNIO = ["GOVERN", "TECNICA", "ENTITAT", "VEINAL", "PREMSA", "PARTIT", "INTERNA", "ALTRE"] as const;
export type TipusReunio = (typeof TIPUS_REUNIO)[number];
export const TIPUS_REUNIO_LABEL: Record<TipusReunio, string> = {
  GOVERN: "Amb el govern",
  TECNICA: "Tècnica",
  ENTITAT: "Amb una entitat",
  VEINAL: "Veïnal",
  PREMSA: "Premsa",
  PARTIT: "De partit",
  INTERNA: "Interna",
  ALTRE: "Altres",
};

export const ESTATS_REUNIO = ["PLANIFICADA", "PREPARADA", "CELEBRADA", "TANCADA", "AJORNADA", "CANCELLADA"] as const;
export type EstatReunio = (typeof ESTATS_REUNIO)[number];
export const ESTAT_REUNIO_LABEL: Record<EstatReunio, string> = {
  PLANIFICADA: "Planificada",
  PREPARADA: "Preparada",
  CELEBRADA: "Celebrada",
  TANCADA: "Tancada",
  AJORNADA: "Ajornada",
  CANCELLADA: "Cancel·lada",
};

export const FORMATS_REUNIO = ["PRESENCIAL", "TELEMATICA", "HIBRIDA", "TELEFONICA"] as const;
export type FormatReunio = (typeof FORMATS_REUNIO)[number];
export const FORMAT_REUNIO_LABEL: Record<FormatReunio, string> = {
  PRESENCIAL: "Presencial",
  TELEMATICA: "Videotrucada",
  HIBRIDA: "Mixta",
  TELEFONICA: "Telèfon",
};

export const CONVOCANTS = ["NOSALTRES", "GOVERN", "ALTRE"] as const;
export const VISIBILITATS = ["EQUIP", "RESTRINGIDA"] as const;
export type VisibilitatReunio = (typeof VISIBILITATS)[number];

export const IDIOMES_REUNIO = ["ca", "es", "auto"] as const;
export const IDIOMA_LABEL: Record<(typeof IDIOMES_REUNIO)[number], string> = { ca: "Català", es: "Castellà", auto: "Detecció automàtica" };

export const PRIORITATS_TEMA = ["ALTA", "MITJANA", "BAIXA"] as const;
export type PrioritatTema = (typeof PRIORITATS_TEMA)[number];
export const PRIORITAT_TEMA_LABEL: Record<PrioritatTema, string> = { ALTA: "Alta", MITJANA: "Mitjana", BAIXA: "Baixa" };

export const TIPUS_PARTICIPANT = ["REGIDOR", "EXTERN", "EQUIP"] as const;
export type TipusParticipant = (typeof TIPUS_PARTICIPANT)[number];
export const TIPUS_PARTICIPANT_LABEL: Record<TipusParticipant, string> = { REGIDOR: "Regidor/a", EXTERN: "Persona externa", EQUIP: "El nostre equip" };

export const ROLS_EXTERN = ["TECNIC", "ASSESSOR", "VEI", "PERIODISTA", "ENTITAT", "EMPRESA", "ALTRE"] as const;
export const ROL_EXTERN_LABEL: Record<(typeof ROLS_EXTERN)[number], string> = {
  TECNIC: "Tècnic/a municipal",
  ASSESSOR: "Assessor/a",
  VEI: "Veí/veïna",
  PERIODISTA: "Periodista",
  ENTITAT: "Entitat",
  EMPRESA: "Empresa",
  ALTRE: "Altres",
};

export const BANDOLS = ["NOSALTRES", "GOVERN", "OPOSICIO", "EXTERN", "MIXT"] as const;
export type Bandol = (typeof BANDOLS)[number];
export const BANDOL_LABEL: Record<Bandol, string> = { NOSALTRES: "Nosaltres", GOVERN: "Govern", OPOSICIO: "Oposició", EXTERN: "Externs", MIXT: "Mixt" };
export const BANDOL_COLOR: Record<Bandol, string> = { NOSALTRES: "#0f4c81", GOVERN: "#b91c1c", OPOSICIO: "#7c3aed", EXTERN: "#475569", MIXT: "#a16207" };

export const ASSISTENCIES = ["PRESENT", "ABSENT", "PARCIAL", "DESCONEGUDA"] as const;

/** Paleta dels blocs de parlants (text blanc llegible) */
export const PALETA_BLOCS = ["#0f4c81", "#b91c1c", "#15803d", "#7c3aed", "#c2410c", "#0e7490", "#be185d", "#4d7c0f", "#334155", "#475569"];

export const FASES_RECURS = ["PREPARACIO", "RESULTAT"] as const;
export type FaseRecurs = (typeof FASES_RECURS)[number];
export const TIPUS_RECURS = ["FITXER", "TEXT", "ACTA", "NOTES", "ENLLAC", "DECRET", "JUNTA_ACORD", "CONEIXEMENT", "PLE", "REUNIO"] as const;
export type TipusRecurs = (typeof TIPUS_RECURS)[number];
export const TIPUS_RECURS_LABEL: Record<TipusRecurs, string> = {
  FITXER: "Document",
  TEXT: "Text",
  ACTA: "Acta",
  NOTES: "Notes de l'equip",
  ENLLAC: "Enllaç",
  DECRET: "Decret",
  JUNTA_ACORD: "Acord de la JGL",
  CONEIXEMENT: "Base de Coneixement",
  PLE: "Ple",
  REUNIO: "Reunió anterior",
};
/** Tipus que són referències vives a altres entitats (no es copien) */
export const RECURSOS_REFERENCIA: TipusRecurs[] = ["DECRET", "JUNTA_ACORD", "PLE", "REUNIO"];

export const ESTATS_GRAVACIO = ["SENSE_AUDIO", "PUJAT", "PENDENT", "PREPARANT", "ENVIAT", "TRANSCRIVINT", "COMPLETAT", "ERROR", "CANCELLAT"] as const;
export type EstatGravacio = (typeof ESTATS_GRAVACIO)[number];
export const ESTATS_GRAVACIO_ACTIUS: EstatGravacio[] = ["PENDENT", "PREPARANT", "ENVIAT", "TRANSCRIVINT"];
export const ESTAT_GRAVACIO_LABEL: Record<EstatGravacio, string> = {
  SENSE_AUDIO: "Sense àudio",
  PUJAT: "Àudio pujat",
  PENDENT: "A la cua",
  PREPARANT: "Preparant l'àudio",
  ENVIAT: "Esperant GPU",
  TRANSCRIVINT: "Transcrivint",
  COMPLETAT: "Transcrita",
  ERROR: "Error",
  CANCELLAT: "Cancel·lada",
};

export const ESTATS_GENERACIO = ["PENDENT", "PROCESSANT", "COMPLETAT", "ERROR"] as const;
export type EstatGeneracio = (typeof ESTATS_GENERACIO)[number];
export const TIPUS_INFORME = ["PREVIA", "CONCLUSIONS"] as const;
export type TipusInforme = (typeof TIPUS_INFORME)[number];

/** Formats d'àudio i vídeo acceptats en pujar la gravació (del vídeo se n'extreu l'àudio) */
export const EXTENSIONS_AUDIO = [".mp3", ".m4a", ".mp4a", ".aac", ".wav", ".ogg", ".oga", ".opus", ".webm", ".flac", ".wma", ".amr", ".3gp", ".mp4", ".mov", ".mkv"];
export const AUDIO_ACCEPT = "audio/*,video/mp4,video/quicktime,video/webm,.mp3,.m4a,.wav,.ogg,.opus,.webm,.aac,.flac,.wma,.amr,.3gp,.mp4,.mov,.mkv";
export const MIDA_PART_AUDIO = 8 * 1024 * 1024;

// ─── Entrades (zod) ───────────────────────────────────────────────────────────

const txt = (max: number) => z.string().trim().max(max);
const optTxt = (max: number) => z.string().trim().max(max).nullable().optional();

/** Tema o punt a tractar (id estable generat al client: t_xxxxxx) */
export const temaReunioSchema = z.object({
  id: z.string().trim().min(1).max(40),
  titol: txt(400).min(1),
  descripcio: optTxt(4000),
  prioritat: z.enum(PRIORITATS_TEMA).default("MITJANA"),
  objectiu: optTxt(1000),
  preguntes: z.array(txt(800)).max(20).default([]),
});
export type TemaReunio = z.infer<typeof temaReunioSchema>;

export const fitxaReunioSchema = z.object({
  titol: txt(300).min(1),
  tipus: z.enum(TIPUS_REUNIO).optional(),
  estat: z.enum(ESTATS_REUNIO).optional(),
  dataInici: z.string().datetime({ offset: true }).nullable().optional(),
  duradaPrevistaMin: z.number().int().min(1).max(24 * 60).nullable().optional(),
  format: z.enum(FORMATS_REUNIO).optional(),
  lloc: optTxt(300),
  enllac: optTxt(600),
  convocant: z.enum(CONVOCANTS).nullable().optional(),
  convocantDetall: optTxt(300),
  objectiu: optTxt(4000),
  context: optTxt(20_000),
  temes: z.array(temaReunioSchema).max(40).optional(),
  resultatDesitjat: optTxt(4000),
  liniesVermelles: optTxt(4000),
  instruccionsIA: optTxt(20_000),
  notesResultat: optTxt(50_000),
  idioma: z.enum(IDIOMES_REUNIO).optional(),
  etiquetes: z.array(txt(60)).max(20).optional(),
  pleId: z.string().max(64).nullable().optional(),
  preparacioId: z.string().max(64).nullable().optional(),
  puntOrdreDia: optTxt(300),
  reunioAnteriorId: z.string().max(64).nullable().optional(),
});
export type FitxaReunioInput = z.infer<typeof fitxaReunioSchema>;
export const fitxaReunioParcialSchema = fitxaReunioSchema.partial();

export const participantInputSchema = z.object({
  tipus: z.enum(TIPUS_PARTICIPANT),
  regidorId: z.string().max(64).nullable().optional(),
  userId: z.string().max(64).nullable().optional(),
  nom: optTxt(200),
  carrec: optTxt(200),
  entitat: optTxt(200),
  rolExtern: z.enum(ROLS_EXTERN).nullable().optional(),
  bandol: z.enum(BANDOLS).optional(),
  previst: z.boolean().optional(),
  assistencia: z.enum(ASSISTENCIES).optional(),
  notes: optTxt(2000),
});
export type ParticipantInput = z.infer<typeof participantInputSchema>;

export const grupsParlantsInputSchema = z.object({
  grups: z
    .array(
      z.object({
        id: z.string().max(64).optional(),
        /** Clau temporal del client per referir un grup nou a `assignacio` */
        clau: z.string().max(64).optional(),
        nom: txt(120).min(1),
        color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
        bandol: z.enum(BANDOLS).nullable().optional(),
      })
    )
    .max(12),
  /** participantId → id o clau del grup (null = sense grup) */
  assignacio: z.record(z.string(), z.string().nullable()),
});

// ─── Contractes de l'API ──────────────────────────────────────────────────────

export interface ParticipantReunio {
  id: string;
  tipus: TipusParticipant;
  regidorId: string | null;
  userId: string | null;
  nom: string;
  carrec: string | null;
  entitat: string | null;
  rolExtern: string | null;
  bandol: Bandol;
  grupMunicipalId: string | null;
  grupParlantsId: string | null;
  previst: boolean;
  assistencia: (typeof ASSISTENCIES)[number];
  color: string | null;
  notes: string | null;
  ordre: number;
}

export interface GrupParlants {
  id: string;
  nom: string;
  color: string;
  bandol: Bandol | null;
  ordre: number;
}

export interface RecursReunio {
  id: string;
  fase: FaseRecurs;
  tipus: TipusRecurs;
  refId: string | null;
  refRang: { inici?: number; fi?: number; regidorId?: string } | null;
  nom: string;
  descripcio: string | null;
  url: string | null;
  mimeType: string | null;
  mida: number | null;
  teFitxer: boolean;
  caracters: number;
  pagines: number | null;
  incloure: boolean;
  /** La font referenciada ja no existeix o no hi tens accés */
  noDisponible?: boolean;
  createdAt: string;
}

export interface VersioInforme {
  id: string;
  origen: "APP" | "MCP";
  model: string | null;
  createdAt: string;
  autorNom: string | null;
}

export interface FitxerAudio {
  id: string;
  ordre: number;
  nom: string;
  mida: number;
  duradaSegons: number | null;
  teVideo: boolean;
  disponible: boolean;
}

export interface GravacioResum {
  estat: EstatGravacio;
  progres: number;
  fase: string | null;
  error: string | null;
  duradaSegons: number | null;
  numParlants: number | null;
  numSegments: number | null;
  audioDisponible: boolean;
  audioMida: number | null;
  conservarAudio: boolean;
  audioEsborratAt: string | null;
  iniciatAt: string | null;
  completatAt: string | null;
  versio: number;
  idioma: string | null;
  fitxers: FitxerAudio[];
}

export interface ReunioResum {
  id: string;
  titol: string;
  tipus: TipusReunio;
  estat: EstatReunio;
  dataInici: string | null;
  duradaPrevistaMin: number | null;
  format: FormatReunio;
  lloc: string | null;
  visibilitat: VisibilitatReunio;
  participants: Array<Pick<ParticipantReunio, "id" | "tipus" | "regidorId" | "nom" | "carrec" | "bandol" | "grupMunicipalId">>;
  pleId: string | null;
  preparacioId: string | null;
  etiquetes: string[];
  analisi: { estat: EstatGeneracio | null; fase: string | null; at: string | null };
  conclusions: { estat: EstatGeneracio | null; fase: string | null; at: string | null };
  gravacio: Pick<GravacioResum, "estat" | "progres" | "fase" | "duradaSegons"> | null;
  nRecursos: number;
  updatedAt: string;
}

export interface ReunioDetall extends ReunioResum {
  convocant: string | null;
  convocantDetall: string | null;
  enllac: string | null;
  objectiu: string | null;
  context: string | null;
  temes: TemaReunio[];
  resultatDesitjat: string | null;
  liniesVermelles: string | null;
  instruccionsIA: string | null;
  notesResultat: string | null;
  idioma: string;
  puntOrdreDia: string | null;
  reunioAnteriorId: string | null;
  ple: { id: string; titol: string; dataPle: string | null } | null;
  preparacio: { id: string; titol: string } | null;
  participants: ParticipantReunio[];
  grupsParlants: GrupParlants[];
  recursos: RecursReunio[];
  gravacio: GravacioResum | null;
  versionsPrevia: VersioInforme[];
  versionsConclusions: VersioInforme[];
  analisiError: string | null;
  conclusionsError: string | null;
  autorId: string | null;
  createdAt: string;
  potEditar: boolean;
  potEliminar: boolean;
  potConfidencial: boolean;
  potGestionarAcces: boolean;
}

export interface TranscripcioReunio {
  versio: number;
  transcripcio: PleTranscripcio | null;
  /** SPEAKER_00 → participantId */
  parlantsParticipants: Record<string, string>;
  /** índex de segment → participantId ("" = no identificat) */
  segmentsParticipants: Record<string, string>;
  estadistiques: EstadistiquesReunio | null;
  gravacioIniciAt: string | null;
}

// ─── Bàndol d'un participant ──────────────────────────────────────────────────

/** Bàndol per defecte d'un participant (editable). */
export function bandolDe(p: { tipus: TipusParticipant; regidorPropi?: boolean; grupPropi?: boolean; grupGovern?: boolean }): Bandol {
  if (p.tipus === "EQUIP") return "NOSALTRES";
  if (p.tipus === "EXTERN") return "EXTERN";
  if (p.regidorPropi || p.grupPropi) return "NOSALTRES";
  return p.grupGovern ? "GOVERN" : "OPOSICIO";
}

/** Grups suggerits a partir dels bàndols: Nosaltres, Govern, Oposició, Externs (només els que tenen gent). */
export function suggerirGrups(participants: Array<Pick<ParticipantReunio, "id" | "bandol">>): {
  grups: Array<{ clau: string; nom: string; color: string; bandol: Bandol }>;
  assignacio: Record<string, string | null>;
} {
  const ordre: Bandol[] = ["NOSALTRES", "GOVERN", "OPOSICIO", "EXTERN"];
  const usats = ordre.filter((b) => participants.some((p) => p.bandol === b));
  return {
    grups: usats.map((b) => ({ clau: `g_${b.toLowerCase()}`, nom: BANDOL_LABEL[b], color: BANDOL_COLOR[b], bandol: b })),
    assignacio: Object.fromEntries(participants.map((p) => [p.id, usats.includes(p.bandol) ? `g_${p.bandol.toLowerCase()}` : null])),
  };
}

// ─── Torns i estadístiques ────────────────────────────────────────────────────

/** Torn de la reunió: igual que el del ple, amb el participant en lloc del regidor. */
export type TornReunio = Omit<TornEfectiu, "regidorId"> & { participantId: string | null };

export function tornsReunio(t: PleTranscripcio | null, parlants: unknown, segments: unknown): TornReunio[] {
  if (!t) return [];
  return tornsEfectius(t.segments, mapaDe(parlants), mapaDe(segments)).map(({ regidorId, ...r }) => ({ ...r, participantId: regidorId }));
}

export interface EstadistiquesParticipant {
  participantId: string;
  segons: number;
  pct: number;
  torns: number;
  paraules: number;
  /** paraules per minut */
  ritme: number;
  tornMesLlarg: { inici: number; segons: number } | null;
  /** torns ≤ 3 s */
  interjeccions: number;
  preguntes: number;
  primerTorn: number | null;
}

export interface EstadistiquesReunio {
  durada: number;
  segonsParlats: number;
  perParticipant: EstadistiquesParticipant[];
  perGrup: Array<{ grupParlantsId: string; segons: number; pct: number; torns: number; paraules: number; preguntes: number; participants: string[] }>;
  noIdentificat: { segons: number; torns: number; veus: string[] };
  /** Per a la línia de temps (un tram per torn) */
  cronologia: Array<{ inici: number; fi: number; participantId: string | null; speaker: string | null }>;
}

/** Temps de paraula, torns i preguntes per participant i per grup de parlants (calculat per Clio, mai per la IA). */
export function calcularEstadistiques(
  t: PleTranscripcio | null,
  parlants: unknown,
  segments: unknown,
  participants: Array<Pick<ParticipantReunio, "id" | "grupParlantsId">>
): EstadistiquesReunio | null {
  if (!t || !t.segments.length) return null;
  const torns = tornsReunio(t, parlants, segments);
  const durada = t.segments.reduce((m, s) => Math.max(m, s.end), 0);
  const per = new Map<string, EstadistiquesParticipant>();
  const noId = { segons: 0, torns: 0, veus: new Set<string>() };
  let total = 0;
  for (const tr of torns) {
    const seg = Math.max(0, tr.end - tr.start);
    total += seg;
    if (!tr.participantId) {
      noId.segons += seg;
      noId.torns++;
      if (tr.speaker) noId.veus.add(tr.speaker);
      continue;
    }
    const e = per.get(tr.participantId) ?? {
      participantId: tr.participantId, segons: 0, pct: 0, torns: 0, paraules: 0, ritme: 0, tornMesLlarg: null, interjeccions: 0, preguntes: 0, primerTorn: null,
    };
    e.segons += seg;
    e.torns++;
    e.paraules += tr.paraules;
    if (seg <= 3) e.interjeccions++;
    e.preguntes += (tr.text.match(/\?/g) ?? []).length;
    if (e.primerTorn === null) e.primerTorn = tr.start;
    if (!e.tornMesLlarg || seg > e.tornMesLlarg.segons) e.tornMesLlarg = { inici: tr.start, segons: Math.round(seg) };
    per.set(tr.participantId, e);
  }
  const arrod = (x: number) => Math.round(x * 10) / 10;
  const perParticipant = Array.from(per.values())
    .map((e) => ({ ...e, segons: Math.round(e.segons), pct: total ? arrod((e.segons / total) * 100) : 0, ritme: e.segons ? Math.round(e.paraules / (e.segons / 60)) : 0 }))
    .sort((a, b) => b.segons - a.segons);
  const grupDe = new Map(participants.map((p) => [p.id, p.grupParlantsId]));
  const perGrupMap = new Map<string, EstadistiquesReunio["perGrup"][number]>();
  for (const e of perParticipant) {
    const g = grupDe.get(e.participantId);
    if (!g) continue;
    const x = perGrupMap.get(g) ?? { grupParlantsId: g, segons: 0, pct: 0, torns: 0, paraules: 0, preguntes: 0, participants: [] };
    x.segons += e.segons;
    x.torns += e.torns;
    x.paraules += e.paraules;
    x.preguntes += e.preguntes;
    x.participants.push(e.participantId);
    perGrupMap.set(g, x);
  }
  const perGrup = Array.from(perGrupMap.values())
    .map((g) => ({ ...g, pct: total ? arrod((g.segons / total) * 100) : 0 }))
    .sort((a, b) => b.segons - a.segons);
  return {
    durada: Math.round(durada),
    segonsParlats: Math.round(total),
    perParticipant,
    perGrup,
    noIdentificat: { segons: Math.round(noId.segons), torns: noId.torns, veus: Array.from(noId.veus).sort() },
    cronologia: torns.map((tr) => ({ inici: tr.start, fi: tr.end, participantId: tr.participantId, speaker: tr.speaker })),
  };
}

/** Veus detectades (SPEAKER_xx), amb el temps de cadascuna i 3 mostres (les intervencions més llargues). */
export function veusDetectades(segments: PleSegment[]): Array<{ speaker: string; segons: number; pct: number; segments: number; mostres: Array<{ start: number; end: number; text: string }> }> {
  const per = new Map<string, { segons: number; segments: number; mostres: Array<{ start: number; end: number; text: string }> }>();
  let total = 0;
  for (const s of segments) {
    if (!s.speaker) continue;
    const d = Math.max(0, s.end - s.start);
    total += d;
    const x = per.get(s.speaker) ?? { segons: 0, segments: 0, mostres: [] };
    x.segons += d;
    x.segments++;
    x.mostres.push({ start: s.start, end: s.end, text: s.text.trim() });
    per.set(s.speaker, x);
  }
  return Array.from(per.entries())
    .map(([speaker, x]) => ({
      speaker,
      segons: Math.round(x.segons),
      pct: total ? Math.round((x.segons / total) * 1000) / 10 : 0,
      segments: x.segments,
      mostres: x.mostres.sort((a, b) => b.end - b.start - (a.end - a.start)).slice(0, 3),
    }))
    .sort((a, b) => b.segons - a.segons);
}

// ─── Dossier: extracte rellevant d'un document llarg ─────────────────────────

const PARAULES_BUIDES = new Set(
  "a al als amb de del dels el els en entre es i la les o per perquè que què se si un una uns unes ho hi és són ha han va van fer més com sobre també però això aquesta aquest aquests aquestes".split(" ")
);

export function termesDe(text: string): string[] {
  return Array.from(
    new Set(
      text
        .toLowerCase()
        .normalize("NFD")
        .replace(/[̀-ͯ]/g, "")
        .split(/[^a-z0-9·]+/)
        .filter((w) => w.length >= 4 && !PARAULES_BUIDES.has(w))
    )
  ).slice(0, 60);
}

/**
 * Extracte d'un text llarg que cap en `limit` caràcters, triant els paràgrafs
 * amb més coincidències amb els `termes` (en l'ordre original, amb «[…]» entre
 * trossos). Si el text ja hi cap, es retorna sencer.
 */
export function extracteRellevant(text: string, termes: string[], limit: number): { text: string; retallat: boolean } {
  if (text.length <= limit) return { text, retallat: false };
  if (!termes.length) return { text: `${text.slice(0, limit - 20)}\n[…retallat]`, retallat: true };
  const paragrafs = text.split(/\n\s*\n|(?<=\.)\n/).map((p) => p.trim()).filter(Boolean);
  const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  const puntuats = paragrafs.map((p, i) => {
    const n = norm(p);
    const punts = termes.reduce((acc, t) => acc + (n.includes(t) ? 1 : 0), 0);
    return { i, p, punts: punts + (i === 0 ? 0.5 : 0) };
  });
  const triats = new Set<number>();
  let mida = 0;
  for (const x of [...puntuats].sort((a, b) => b.punts - a.punts || a.i - b.i)) {
    if (x.punts <= 0 && mida > limit * 0.5) break;
    if (mida + x.p.length + 8 > limit) continue;
    triats.add(x.i);
    mida += x.p.length + 8;
  }
  const out: string[] = [];
  let anterior = -1;
  for (const x of puntuats) {
    if (!triats.has(x.i)) continue;
    if (anterior >= 0 && x.i !== anterior + 1) out.push("[…]");
    out.push(x.p);
    anterior = x.i;
  }
  return { text: out.join("\n\n"), retallat: true };
}

// ─── Utilitats ────────────────────────────────────────────────────────────────

export function nouIdTema(): string {
  return `t_${Math.random().toString(36).slice(2, 8)}`;
}

export function paraulesDe(t: PleTranscripcio | null): number {
  return t ? t.segments.reduce((s, x) => s + comptarParaules(x.text), 0) : 0;
}

export function esExtensioAudio(nom: string): boolean {
  const m = /\.[a-z0-9]+$/i.exec(nom);
  return !!m && EXTENSIONS_AUDIO.includes(m[0].toLowerCase());
}
