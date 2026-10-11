/**
 * Altaveu v3 — DTO de l'API per a les funcions noves (contracte v3 §2.3).
 * Pur (tipus i zod), importable al client. lib/altaveu/api.ts el reexporta.
 *
 * Rutes (totes sota /api/altaveu/**, guard `requireAltaveuApi` / `requireProjecte`;
 * la revisió pública G3 és sota /api/public/altaveu/**):
 *
 *   A4  POST /api/altaveu/recursos/[id]/correccions                 CorreccionsInput → CorreccioResum
 *   A5  POST /api/altaveu/projectes/[id]/subtitols/importa          (multipart .srt/.vtt) → { linies }
 *   A6  GET  /api/altaveu/cerca-paraula?q=&ambit=                   → CercaParaulaResponse
 *   D4  POST /api/altaveu/recursos/sincronitza                      SincronitzaInput → SincronitzaResponse
 *   C12 POST /api/altaveu/recursos/[id]/accions {accio:"plans"}     (feina «derivar», ja hi ha VideoRecurs.plans)
 *   B4/E3/E11 GET|POST /api/altaveu/actius, GET|PATCH|DELETE /api/altaveu/actius/[id], GET /api/altaveu/actius/[id]/fitxer
 *   E5  GET  /api/altaveu/arxiu-extern?font=pexels|pixabay&q=        → ArxiuExternResponse; POST importa → CrearRecursResponse
 *   F3  GET|POST /api/altaveu/projectes/[id]/versions, GET .../versions/[vid], POST .../versions/[vid]/restaura
 *   F4  GET|PUT /api/altaveu/preferencies                           PreferenciesEditor
 *   F7  GET|POST /api/altaveu/carpetes, PATCH|DELETE .../[id], PATCH /api/altaveu/recursos/[id] { etiquetes, carpetes }
 *   F10 POST /api/altaveu/projectes/[id]/exportacions { sortides[] , lot: true }
 *   F11 POST /api/altaveu/projectes/[id]/fotograma { format:"png"|"gif"|"mp4-mut", de, a }
 *   F12 GET  /api/altaveu/projectes/[id]/intercanvi?format=edl|fcpxml
 *   G1  GET|POST /api/altaveu/projectes/[id]/comentaris, PATCH|DELETE .../comentaris/[cid]
 *   G2  POST /api/altaveu/projectes/[id]/aprovacio                  AccioAprovacioInput → AprovacioResum
 *       GET|PUT /api/altaveu/configuracio?espai=                    ConfiguracioAltaveu
 *   G3  GET|POST /api/altaveu/exportacions/[id]/enllacos, DELETE .../enllacos/[eid] (revoca)
 *       GET  /api/public/altaveu/revisio/[token]                     RevisioPublica
 *       GET  /api/public/altaveu/revisio/[token]/video               (Range)
 *       POST /api/public/altaveu/revisio/[token]/comentaris         ComentariPublicInput
 *       Pàgina pública: app/share/altaveu/[token]/page.tsx (prefix públic /share/ del middleware; reprodueix l'exportació, mai l'editor)
 *   G4  POST /api/altaveu/projectes/[id]/bloqueig { sessio, allibera? } → BloqueigEstat (batec cada 30 s)
 *   G5  GET|POST /api/altaveu/calendari, PATCH|DELETE /api/altaveu/calendari/[id]
 *   G6  GET  /api/altaveu/exportacions/[id]/manifest                 ManifestProcedencia
 */

import { z } from "zod";
import type { FormatClip } from "./base";
import type { CorreccioTranscripcio, Edicio, MarcaV2 } from "./edicio";

const id = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);

// ─── G1 Comentaris ────────────────────────────────────────────────────────────

export interface ComentariResum {
  id: string;
  projecteId: string;
  exportId: string | null;
  pareId: string | null;
  autor: { id: string; name: string } | null;
  /** revisor extern (G3) */
  nomExtern: string | null;
  sequenciaId: string | null;
  t: number;
  tFi: number | null;
  text: string;
  mencions: Array<{ id: string; name: string }>;
  resolt: boolean;
  resoltPer: { id: string; name: string } | null;
  resoltAt: string | null;
  createdAt: string;
  updatedAt: string;
  /** l'usuari actual el pot editar o eliminar */
  editable: boolean;
}

export const comentariInputSchema = z.object({
  t: z.number().finite().min(0).max(24 * 3600),
  tFi: z.number().finite().min(0).max(24 * 3600).nullable().optional(),
  text: z.string().trim().min(1).max(4000),
  pareId: id.nullable().optional(),
  sequenciaId: id.nullable().optional(),
  exportId: id.nullable().optional(),
  /** userIds mencionats (es validen contra els membres que poden veure el projecte) */
  mencions: z.array(id).max(20).optional(),
});
export type ComentariInput = z.infer<typeof comentariInputSchema>;

export const comentariPatchSchema = z.object({ text: z.string().trim().min(1).max(4000).optional(), resolt: z.boolean().optional() });

// ─── G2 Aprovació ─────────────────────────────────────────────────────────────

export type AccioAprovacio = "ENVIA" | "APROVA" | "DEMANA_CANVIS" | "RETIRA" | "REOBRE";
export const accioAprovacioSchema = z.object({ accio: z.enum(["ENVIA", "APROVA", "DEMANA_CANVIS", "RETIRA", "REOBRE"]), comentari: z.string().max(2000).optional(), revisio: z.number().int().min(0) });

/** Transicions d'estat permeses (servidor i UI) */
export const TRANSICIONS_APROVACIO: Record<AccioAprovacio, { de: string[]; a: string }> = {
  ENVIA: { de: ["ESBORRANY", "CANVIS_DEMANATS"], a: "EN_REVISIO" },
  APROVA: { de: ["EN_REVISIO"], a: "APROVAT" },
  DEMANA_CANVIS: { de: ["EN_REVISIO"], a: "CANVIS_DEMANATS" },
  RETIRA: { de: ["EN_REVISIO"], a: "ESBORRANY" },
  /** editar un projecte APROVAT el torna a ESBORRANY automàticament; REOBRE ho fa explícitament */
  REOBRE: { de: ["APROVAT"], a: "ESBORRANY" },
};

export interface AprovacioResum {
  estat: string;
  aprovatPer: { id: string; name: string } | null;
  aprovatAt: string | null;
  aprovatRevisio: number | null;
  historial: Array<{ id: string; accio: AccioAprovacio; estat: string; autor: { id: string; name: string } | null; comentari: string | null; revisio: number; createdAt: string }>;
  /** l'usuari pot aprovar (altaveu.aprovar) */
  potAprovar: boolean;
  /** cal aprovació per exportar (VideoConfiguracio de l'àmbit) */
  exigida: boolean;
}

export interface ConfiguracioAltaveu {
  ambit: "ORGANITZACIO" | "ESPAI";
  espaiMunicipalId: string | null;
  exigirAprovacio: boolean;
  dades: Record<string, unknown>;
}

// ─── G3 Enllaços de revisió ───────────────────────────────────────────────────

export interface EnllacRevisioResum {
  id: string;
  exportId: string;
  nom: string | null;
  caducaAt: string;
  revocatAt: string | null;
  permetComentaris: boolean;
  accessos: number;
  darrerAccesAt: string | null;
  createdAt: string;
  /** Només a la resposta de creació: el token en clar no es torna a mostrar */
  url?: string;
}

export const enllacRevisioInputSchema = z.object({ nom: z.string().max(120).optional(), dies: z.number().int().min(1).max(90).default(7), permetComentaris: z.boolean().default(true) });

/** El que veu el revisor sense compte: NOMÉS l'exportació (cap edició, cap recurs, cap altre projecte) */
export interface RevisioPublica {
  titol: string;
  format: FormatClip;
  durada: number | null;
  videoUrl: string;
  posterUrl: string | null;
  caducaAt: string;
  permetComentaris: boolean;
  comentaris: Array<{ id: string; nom: string; t: number; tFi: number | null; text: string; createdAt: string; pareId: string | null }>;
}

export const comentariPublicInputSchema = z.object({
  nom: z.string().trim().min(1).max(80),
  t: z.number().finite().min(0).max(24 * 3600),
  tFi: z.number().finite().min(0).max(24 * 3600).nullable().optional(),
  text: z.string().trim().min(1).max(2000),
  pareId: id.nullable().optional(),
});

// ─── G4 Bloqueig suau ─────────────────────────────────────────────────────────

/** Durada d'un bloqueig sense batec (s) i interval del batec (s) */
export const BLOQUEIG = { duradaS: 90, batecS: 30 } as const;

export interface BloqueigEstat {
  /** qui l'està editant (null = lliure) */
  usuari: { id: string; name: string } | null;
  /** la sessió de l'usuari actual el té */
  meu: boolean;
  fins: string | null;
}

// ─── G5 Calendari de publicació ───────────────────────────────────────────────

export interface PublicacioResum {
  id: string;
  projecteId: string;
  projecteTitol: string;
  exportId: string | null;
  xarxa: string;
  dataHora: string;
  estat: "PLANIFICAT" | "PUBLICAT" | "CANCELLAT";
  notes: string | null;
  url: string | null;
  autor: { id: string; name: string } | null;
}

export const publicacioInputSchema = z.object({
  projecteId: id,
  exportId: id.nullable().optional(),
  xarxa: z.string().min(1).max(40),
  dataHora: z.string().datetime(),
  estat: z.enum(["PLANIFICAT", "PUBLICAT", "CANCELLAT"]).default("PLANIFICAT"),
  notes: z.string().max(4000).nullable().optional(),
  url: z.string().url().max(500).nullable().optional(),
});

// ─── G6 Procedència ───────────────────────────────────────────────────────────

/** Origen d'un tros de l'exportació (temps de la sortida → recurs i temps d'origen) */
export interface TrosProcedencia {
  /** segons de l'exportació */
  inici: number;
  fi: number;
  recursId: string;
  origenTipus: string;
  /** p. ex. títol i data del ple, URL de YouTube, autor de Pexels */
  descripcio: string;
  /** temps de l'origen (segons del ple) */
  origenInici: number;
  origenFi: number;
  url?: string | null;
}

export interface ManifestProcedencia {
  versio: 1;
  generador: "Clio · Altaveu";
  exportId: string;
  projecteId: string;
  titol: string;
  exportatAt: string;
  format: FormatClip;
  durada: number;
  /** sha256 del MP4 */
  sha256: string | null;
  autors: Array<{ id: string; name: string; rol: "propietari" | "editor" | "exportador" | "aprovador" }>;
  aprovacio: { estat: string; per: string | null; at: string | null } | null;
  trossos: TrosProcedencia[];
  /** A8: avisos de manipulació (ordre cronològic alterat, frases tallades) */
  avisos: Array<{ tipus: "ordre" | "frase-tallada" | "velocitat" | "revers"; inici: number; fi: number; text: string }>;
  /** llicències de materials de tercers (música, Lottie, LUTs, biblioteca, Pexels…) */
  llicencies: Array<{ element: string; llicencia: string; autor?: string; url?: string }>;
}

/** Text curt per a `-metadata comment=` (≤ 500 caràcters) */
export function comentariProcedencia(m: Pick<ManifestProcedencia, "trossos" | "exportatAt">): string {
  const fonts = Array.from(new Set(m.trossos.map((t) => t.descripcio))).slice(0, 6);
  return `Clio · Altaveu · ${m.exportatAt.slice(0, 10)} · ${fonts.join(" · ")}`.slice(0, 500);
}

// ─── F3 Versions ──────────────────────────────────────────────────────────────

export interface VersioResum {
  id: string;
  revisio: number;
  nom: string | null;
  automatica: boolean;
  autor: { id: string; name: string } | null;
  createdAt: string;
}
export interface VersioDetall extends VersioResum {
  edicio: Edicio;
}

// ─── F4 Preferències de l'editor ──────────────────────────────────────────────

export const preferenciesEditorSchema = z.object({
  /** ordreId → dreceres (components/altaveu/editor/registre: OrdreReg.id) */
  dreceres: z.record(z.string().max(80), z.array(z.string().max(40)).max(4)).default({}),
  /** espais de treball: mides dels panells i pestanyes visibles */
  espais: z
    .array(z.object({ id: z.string().max(40), nom: z.string().max(60), panells: z.record(z.string().max(40), z.number()).default({}), pestanyes: z.array(z.string().max(40)).max(20).optional() }))
    .max(10)
    .default([]),
  espaiActiu: z.string().max(40).nullable().optional(),
  /** F13: forçar proxys (360p) i qualitat reduïda */
  modeRendiment: z.boolean().default(false),
  /** Qualitat de la previsualització (selector del visor; docs/altaveu/rendiment.md) */
  qualitatPrevisualitzacio: z.enum(["auto", "completa", "mitja", "baixa"]).default("auto"),
});
export type PreferenciesEditor = z.infer<typeof preferenciesEditorSchema>;

// ─── F7 Carpetes i etiquetes ──────────────────────────────────────────────────

export interface CarpetaResum {
  id: string;
  nom: string;
  tipus: "CARPETA" | "COLLECCIO";
  pareId: string | null;
  color: string | null;
  recursos: number;
  editable: boolean;
}

// ─── B4/E3/E11/B10 Actius ─────────────────────────────────────────────────────

export type TipusActiu = "LUT" | "FONT" | "LOTTIE" | "PREDEFINIT_COLOR" | "PLANTILLA_GRAFIC" | "ATRIBUTS";

/** Mides màximes de pujada per tipus (bytes) */
export const MIDA_MAX_ACTIU: Record<TipusActiu, number> = {
  LUT: 8 * 1024 * 1024,
  FONT: 10 * 1024 * 1024,
  LOTTIE: 4 * 1024 * 1024,
  PREDEFINIT_COLOR: 64 * 1024,
  PLANTILLA_GRAFIC: 2 * 1024 * 1024,
  ATRIBUTS: 64 * 1024,
};

export interface ActiuResum {
  id: string;
  tipus: TipusActiu;
  nom: string;
  global: boolean;
  ambit: { espaiMunicipalId: string; slug: string } | null;
  marcaId: string | null;
  fitxerUrl: string | null;
  mime: string | null;
  mida: number | null;
  dades: Record<string, unknown> | null;
  llicencia: string | null;
  autor: string | null;
  editable: boolean;
}

// ─── A4/A6 Transcripció ───────────────────────────────────────────────────────

export interface CorreccionsInput {
  projecteId?: string | null;
  correccions: CorreccioTranscripcio[];
}

export interface CorreccioResum {
  id: string;
  recursId: string;
  estat: "PROPOSADA" | "ACCEPTADA" | "REBUTJADA";
  n: number;
  createdAt: string;
}

export interface CercaParaulaResultat {
  recursId: string;
  recursTitol: string;
  /** temps del recurs */
  inici: number;
  fi: number;
  /** context amb la paraula marcada amb «**» */
  context: string;
  parlant: string | null;
}
export interface CercaParaulaResponse {
  resultats: CercaParaulaResultat[];
  total: number;
}

// ─── D4 Sincronització per àudio ──────────────────────────────────────────────

export interface SincronitzaInput {
  /** recurs de referència i recursos a alinear */
  referenciaId: string;
  recursIds: string[];
  /** finestra de cerca (s) */
  maxDesplacament?: number;
}
export interface SincronitzaResponse {
  /** offset (s) que cal sumar al temps de cada recurs per alinear-lo amb la referència; confiança 0..1 */
  resultats: Array<{ recursId: string; offset: number; confianca: number }>;
}

// ─── E5 Arxiu extern (Pexels / Pixabay) ───────────────────────────────────────

export interface ArxiuExternResultat {
  font: "pexels" | "pixabay";
  idExtern: string;
  tipus: "VIDEO" | "IMATGE";
  miniatura: string;
  amplada: number;
  alcada: number;
  durada: number | null;
  autor: string;
  urlAutor: string | null;
  urlPagina: string;
}
export interface ArxiuExternResponse {
  resultats: ArxiuExternResultat[];
  /** sense clau d'API configurada (PEXELS_API_KEY / PIXABAY_API_KEY): la UI amaga la pestanya */
  disponible: boolean;
  seguent: string | null;
}

// ─── F11/F12 Exportacions especials ───────────────────────────────────────────

export const exportacioEspecialSchema = z.object({
  tipus: z.enum(["png", "gif", "mp4-mut"]),
  format: z.enum(["9:16", "1:1", "4:5", "16:9"]),
  de: z.number().finite().min(0),
  a: z.number().finite().min(0).optional(),
  sequenciaId: id.nullable().optional(),
});

export type FormatIntercanvi = "edl" | "fcpxml";

/** Extensió de MarcaResum v3 (E11) */
export type MarcaV3 = MarcaV2;
