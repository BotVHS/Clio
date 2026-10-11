/**
 * Altaveu v2 — DTO de l'API `/api/altaveu/**` (docs/altaveu/v2-pla.md §12).
 * CONTRACTE de la Fase 0: només tipus i utilitats pures (importable al client).
 * Totes les rutes: `requireAltaveuApi` / `requireProjecte` / `requireRecurs`
 * (lib/altaveu/acces.ts), zod, `dynamic = "force-dynamic"` i ids validats amb ID_RE.
 * Temps en segons; dates en ISO 8601.
 */

import type {
  ExportEstat,
  ExportTipus,
  FontId,
  FontInfo,
  FormatClip,
  OrigenProjecteTipus,
  OrigenRecursTipus,
  PlantillaSubtitols,
  PlantillaSubtitolsId,
  ProjecteEstat,
  RecursEstat,
  RolMembre,
  SegmentContext,
  SpriteMeta,
  TipusRecurs,
  VisibilitatAltaveu,
} from "./base";
import type { OpDif } from "./estructura";
import type { AdhesiuDef, AnimacioDef, DisposicioDef, EfecteDef, LutId, PresetExport, PresetExportId, SoDef, TransicioDef } from "./cataleg";
import type { Edicio, MarcaV2 } from "./edicio";
import type { RecursMeta } from "./escena";

/** Ids de Prisma (cuid) i similars */
export const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

// ─── Comuns ───────────────────────────────────────────────────────────────────

export interface UsuariResum {
  id: string;
  name: string;
}

export interface AmbitResum {
  espaiId: string;
  slug: string;
  nom: string;
}

/**
 * Filtre d'àmbit de les llistes: «meus», «compartits» (membre explícit),
 * «organitzacio» o «mun:<slug>». Sense àmbit: tot el que l'usuari pot veure.
 */
export type AmbitLlista = "meus" | "compartits" | "organitzacio" | `mun:${string}`;

export function parseAmbit(v: string | null | undefined): AmbitLlista | null {
  if (!v) return null;
  if (v === "meus" || v === "compartits" || v === "organitzacio") return v;
  if (/^mun:[a-z0-9-]{1,80}$/.test(v)) return v as AmbitLlista;
  return null;
}

/** Error 422 quan l'edició necessita més tros del recurs (cal ampliar-lo) */
export interface ErrorAmpliar {
  cal: "ampliar";
  recursId: string;
  inici: number;
  fi: number;
}
/** Error 422 en barrejar recursos de dos espais municipals (§3.5, regla 3) */
export interface ErrorAmbitIncompatible {
  codi: "AMBIT_INCOMPATIBLE";
  espais?: string[];
  error?: string;
}

export interface SortidaExport {
  format: FormatClip;
  preset: PresetExportId;
  /** v3 (C10): seqüència a exportar (absent = la principal) */
  sequenciaId?: string | null;
  /** v3 (F10): lot de les sortides demanades juntes (exportacions diferides) */
  lotId?: string | null;
}

// ─── Exportacions ─────────────────────────────────────────────────────────────

export interface ExportResum {
  id: string;
  projecteId: string;
  format: FormatClip;
  preset: PresetExportId;
  tipus: ExportTipus;
  estat: ExportEstat;
  progres: number;
  fase: string | null;
  error: string | null;
  /** Posició a la cua (1 = la següent) si és PENDENT */
  posicioCua: number | null;
  mida: number | null;
  durada: number | null;
  amplada: number | null;
  alcada: number | null;
  /** L'edició o algun recurs ha canviat des d'aquest render */
  desactualitzada: boolean;
  /** Reproducció inline (Range) */
  url: string | null;
  /** Descàrrega amb nom de fitxer */
  descarregaUrl: string | null;
  srtUrl: string | null;
  vttUrl: string | null;
  posterUrl: string | null;
  /** Text de capítols per a YouTube (si hi ha marcadors «capitol») */
  capitolsUrl: string | null;
  nomFitxer: string;
  autor: UsuariResum | null;
  createdAt: string;
  completatAt: string | null;
  /** v3 (C10): seqüència exportada (null = principal) */
  sequenciaId?: string | null;
  /** v3 (F10) */
  lotId?: string | null;
  /** v3 (G6): manifest de procedència descarregable */
  manifestUrl?: string | null;
}

// ─── Recursos ─────────────────────────────────────────────────────────────────

export interface RecursResum {
  id: string;
  tipus: TipusRecurs;
  nom: string;
  origenTipus: OrigenRecursTipus;
  origenRef: string | null;
  estat: RecursEstat;
  progres: number;
  fase: string | null;
  error: string | null;
  /** Posició a la cua (1 = la següent) si és PENDENT */
  posicioCua: number | null;
  durada: number | null;
  amplada: number | null;
  alcada: number | null;
  posterUrl: string | null;
  spriteUrl: string | null;
  ambit: AmbitResum | null;
  visibilitat: VisibilitatAltaveu;
  propietari: UsuariResum | null;
  /** bytes (BigInt a la BD) */
  mida: number | null;
  /** Nombre de projectes que el fan servir */
  usos: number;
  createdAt: string;
  updatedAt: string;
}

export type MediaTipus = "proxy" | "proxy-360" | "font" | "imatge" | "proxy-imatge" | "sprite" | "ona" | "poster" | "transcripcio";

export interface RecursDetall extends RecursResum {
  fps: number | null;
  teVideo: boolean;
  teAudio: boolean;
  /** Interval descarregat de l'origen (temps del recurs) */
  origenInici: number | null;
  origenFi: number | null;
  fitxerOffset: number;
  fitxerRevisio: number;
  /** Títol i data del ple, youtubeId, atribució… (lliure; depèn de l'origen) */
  origenMeta: Record<string, unknown> | null;
  pleId: string | null;
  espaiParlamentId: string | null;
  /** URLs de /api/altaveu/recursos/[id]/media/[tipus] (amb ?projecte= si l'accés és via projecte) */
  urls: Partial<Record<MediaTipus, string>>;
  spriteMeta: SpriteMeta | null;
  /** Canvis de pla (temps del recurs) */
  plans: number[];
  /** Intervals amb veu (temps del recurs) */
  parla: Array<[number, number]> | null;
  /** Límit per ampliar (durada de l'origen), si se sap */
  duradaOrigen: number | null;
}

/** RecursDetall → RecursMeta (lib/altaveu/escena.ts) */
export function aRecursMeta(r: Pick<RecursDetall, "id" | "tipus" | "amplada" | "alcada" | "fps" | "fitxerOffset" | "origenInici" | "origenFi" | "durada" | "parla">): RecursMeta {
  return {
    id: r.id,
    tipus: r.tipus,
    amplada: r.amplada ?? 0,
    alcada: r.alcada ?? 0,
    fps: r.fps,
    fitxerOffset: r.fitxerOffset,
    origenInici: r.origenInici,
    origenFi: r.origenFi,
    durada: r.durada,
    parla: r.parla,
  };
}

export interface LlistaRecursosResponse {
  recursos: RecursResum[];
  seguent: string | null;
}

export type OrigenRecursInput =
  | { tipus: "PLE_MUNICIPAL"; slug: string; pleId: string; inici: number; fi: number }
  | { tipus: "PLE_PARLAMENT"; slug: string; videoId: string; inici: number; fi: number }
  | { tipus: "DRIVE"; nodeId: string }
  | { tipus: "YOUTUBE"; url: string; inici?: number; fi?: number }
  | { tipus: "BIBLIOTECA"; clau: string };

export interface CrearRecursInput {
  origen: OrigenRecursInput;
  espaiSlug?: string;
  /** Afegeix el recurs als mitjans del projecte (comprova l'àmbit) */
  projecteId?: string;
}
export interface CrearRecursResponse {
  recurs: RecursDetall;
  reutilitzat?: boolean;
}

export interface IniciarPujadaInput {
  nom: string;
  mida: number;
  mime: string;
  sha256?: string;
  rol?: "GRAVACIO";
  espaiSlug?: string;
}
export interface IniciarPujadaResponse {
  uploadId: string;
  midaTros: number;
}
export interface PujadaTrosResponse {
  rebut: number;
}

export interface RecursPatchInput {
  nom?: string;
  visibilitat?: VisibilitatAltaveu;
}

export type RecursAccio =
  | { accio: "reintentar" }
  | { accio: "cancellar" }
  | { accio: "ampliar"; inici: number; fi: number }
  | { accio: "restaurar" }
  | { accio: "transcriure" }
  | { accio: "derivar"; operacio: "estabilitza"; params?: Record<string, number> };

// ─── Projectes ────────────────────────────────────────────────────────────────

export interface ProjecteResum {
  id: string;
  titol: string;
  descripcio: string | null;
  estat: ProjecteEstat;
  visibilitat: VisibilitatAltaveu;
  origenTipus: OrigenProjecteTipus;
  formatPrincipal: FormatClip;
  duradaSegons: number;
  posterUrl: string | null;
  ambit: AmbitResum | null;
  propietari: UsuariResum | null;
  /** Rol de l'usuari actual */
  rol: "PROPIETARI" | RolMembre | "ESPAI" | "ORGANITZACIO";
  ple: { id: string; titol: string | null; dataPle: string | null } | null;
  regidorId: string | null;
  /** Estat agregat de preparació dels recursos («2 de 3 mitjans llestos») */
  preparacio: { total: number; llestos: number; errors: number; actius: number };
  darreraExportacio: ExportResum | null;
  editatAt: string | null;
  createdAt: string;
  updatedAt: string;
  /** v3 (G2): aprovació vigent */
  aprovacio?: { per: UsuariResum | null; at: string; revisio: number } | null;
  /** v3 (G4): qui l'està editant ara */
  bloqueig?: { usuari: UsuariResum; fins: string } | null;
  /** v3 (G1): comentaris sense resoldre */
  comentarisOberts?: number;
  /** MCP: proposta de vídeo d'un client MCP (lib/altaveu/mcp/propostes.ts) */
  proposta?: PropostaResum | null;
}

/** MCP: resum d'una proposta de vídeo (llista de projectes) */
export interface PropostaResum {
  estat: "PENDENT" | "ACCEPTADA" | "DESCARTADA";
  justificacio: string;
  public: string | null;
  xarxes: string[];
  textPublicacio: string | null;
  creadaAt: string | null;
}

export interface RegidorContext {
  id: string;
  nom: string;
  carrec: string | null;
  grup: { id: string; nom: string; sigles: string | null; color: string } | null;
}

export interface DiputatContext {
  codi: string;
  nom: string;
  grup: { nom: string; sigles: string | null; color: string } | null;
}

export interface MarcaResum {
  id: string;
  nom: string;
  global: boolean;
  ambit: AmbitResum | null;
  dades: MarcaV2;
  /** L'usuari la pot editar */
  editable: boolean;
  updatedAt: string;
}

export interface MembreProjecte {
  userId: string;
  name: string;
  rol: RolMembre;
}

export interface ProjecteDetall extends ProjecteResum {
  edicio: Edicio;
  revisio: number;
  recursos: RecursDetall[];
  marca: MarcaResum | null;
  permisos: { editar: boolean; eliminar: boolean; compartir: boolean };
  /** Regidors (plens municipals) i diputats (Parlament) per als rètols */
  context: { regidors: RegidorContext[]; diputats: DiputatContext[] };
  /** Transcripció dels recursos de ple (temps del recurs), per a TranscripcioSync */
  transcripcions?: Record<string, { segments: SegmentContext[]; paraulesReals: boolean }>;
  membres: MembreProjecte[];
  exportarEnLlest: SortidaExport[];
}

export interface LlistaProjectesQuery {
  ambit?: AmbitLlista;
  estat?: ProjecteEstat;
  origen?: OrigenProjecteTipus;
  q?: string;
  cursor?: string;
  limit?: number;
}

export interface LlistaProjectesResponse {
  projectes: ProjecteResum[];
  seguent: string | null;
  /** Feines actives (recursos + exportacions): per al sondeig */
  actius: number;
}

export interface TornInput {
  inici: number;
  fi: number;
  regidorId?: string | null;
  ref?: string;
}

export type CrearProjecteDes =
  | { recursos: string[] }
  | {
      pleMunicipal: { slug: string; pleId: string; inici: number; fi: number; origen: { tipus: OrigenProjecteTipus; ref?: string }; regidorId?: string | null };
      ganxo?: string;
      plantillaSubtitols?: PlantillaSubtitolsId;
    }
  | { torns: Array<TornInput & { slug: string; pleId: string }>; mode: "un-per-torn" | "un-sol-projecte" | "replica-dividida" };

export interface CrearProjecteInput {
  titol?: string;
  espaiSlug?: string;
  visibilitat?: VisibilitatAltaveu;
  plantillaId?: string;
  marcaId?: string;
  formatPrincipal?: FormatClip;
  des?: CrearProjecteDes;
  /** Exportacions automàtiques quan tots els recursos estiguin LLEST */
  exportar?: SortidaExport[];
}
export interface CrearProjecteResponse {
  projecte: ProjecteDetall;
  /** mode «un-per-torn»: la resta de projectes creats */
  altres?: ProjecteResum[];
}

export interface DesarProjecteInput {
  revisio: number;
  titol?: string;
  descripcio?: string | null;
  edicio?: Edicio;
  /**
   * Rendiment (docs/altaveu/rendiment.md): pedaç sobre l'edició desada a
   * `revisio` en lloc de l'edició sencera. `hash` = `hashJson` del resultat
   * esperat; si el servidor no el reprodueix respon 422 `PEDAC_INVALID` i el
   * client torna a enviar l'edició sencera.
   */
  edicioPedac?: { ops: OpDif[]; hash: string };
  visibilitat?: VisibilitatAltaveu;
  marcaId?: string | null;
}
export interface DesarProjecteResponse {
  revisio: number;
  duradaSegons: number;
  /** Formats amb exportacions que han quedat desactualitzades */
  exportsDesactualitzats: FormatClip[];
  /** El projecte ha adoptat l'àmbit d'un recurs municipal (§3.5, regla 3) */
  ambit?: AmbitResum | null;
  visibilitat?: VisibilitatAltaveu;
}
/** 409: algú altre ha desat abans */
export interface ConflicteRevisio {
  codi: "CONFLICTE";
  revisio: number;
}

export type ProjecteAccio =
  | { accio: "duplicar"; titol?: string }
  | { accio: "arxivar" }
  | { accio: "restaurar" }
  | { accio: "regenerar-subtitols"; conservarManuals: boolean }
  | { accio: "desar-plantilla"; nom: string; global?: boolean; clips?: string[] }
  | { accio: "transferir"; userId: string };

export interface MembresResponse {
  membres: MembreProjecte[];
}
export interface MembresInput {
  membres: Array<{ userId: string; rol: RolMembre }>;
}
export interface CandidatsMembresResponse {
  candidats: Array<{ userId: string; name: string; email: string | null }>;
}

export interface CrearExportacionsInput {
  revisio: number;
  sortides: SortidaExport[];
}
export interface CrearExportacionsResponse {
  exportacions: ExportResum[];
  /** Si no tots els recursos són LLEST, les sortides queden a exportarEnLlest */
  enEspera?: SortidaExport[];
}
export interface ExportacionsResponse {
  exportacions: ExportResum[];
}

export interface PrevisualitzacioInput {
  revisio: number;
  format: FormatClip;
}
export interface PrevisualitzacioResponse {
  exportacio: ExportResum;
}

/** POST /projectes/[id]/fotograma → image/png (≤ 10 s; 429 si està ocupat) */
export interface FotogramaInput {
  revisio: number;
  format: FormatClip;
  t: number;
}

export interface ExportacionsLlistaQuery {
  estat?: ExportEstat;
  ambit?: AmbitLlista;
}

// ─── Fonts (cercadors de Mitjans) ─────────────────────────────────────────────

export interface FontPleResum {
  slug: string;
  pleId: string;
  titol: string | null;
  dataPle: string | null;
  durada: number | null;
  youtubeId: string | null;
}
export interface FontParlamentResum {
  slug: string;
  videoId: string;
  titol: string;
  data: string | null;
  durada: number | null;
  /** Només els vídeos amb fitxer local (fitxerEstat = COMPLETAT) es poden importar (MVP) */
  disponible: boolean;
}
export interface FontDriveResum {
  nodeId: string;
  nom: string;
  mime: string;
  mida: number | null;
  tipus: TipusRecurs;
}

// ─── Catàleg, marques, plantilles i estat ─────────────────────────────────────

export interface CatalegResponse {
  efectes: Array<Omit<EfecteDef, "cssReserva">>;
  transicions: TransicioDef[];
  animacions: AnimacioDef[];
  presets: PresetExport[];
  disposicions: Array<Pick<DisposicioDef, "id" | "nom" | "formats" | "ranures" | "opcions" | "mode">>;
  luts: Array<{ id: LutId; nom: string; url: string; miniatura: string }>;
  adhesius: AdhesiuDef[];
  sons: SoDef[];
  fonts: FontInfo[];
  plantillesSubtitols: PlantillaSubtitols[];
}

export interface MarquesResponse {
  marques: MarcaResum[];
}
export interface MarcaInput {
  nom: string;
  espaiSlug?: string | null;
  global?: boolean;
  dades: MarcaV2;
}

export interface PlantillaResum {
  id: string;
  nom: string;
  descripcio: string | null;
  global: boolean;
  /** Plantilla de sistema (lib/altaveu/cataleg.ts: PLANTILLES_SISTEMA) */
  sistema: boolean;
  ambit: AmbitResum | null;
  formatPrincipal: FormatClip;
  posterUrl: string | null;
  ranures: Array<{ id: string; nom: string; tipus: "video" | "imatge" | "audio" }>;
  editable: boolean;
  updatedAt: string | null;
}
export interface PlantillaDetall extends PlantillaResum {
  edicio: Edicio;
}
export interface PlantillesResponse {
  plantilles: PlantillaResum[];
}
export interface PlantillaInput {
  nom: string;
  descripcio?: string | null;
  espaiSlug?: string | null;
  global?: boolean;
  formatPrincipal: FormatClip;
  edicio: Edicio;
}

export interface AltaveuEstatResponse {
  actius: number;
  perEstat: Record<string, number>;
  quota: { usatGb: number; maxGb: number };
}

/** Font tipogràfica: reexportat per comoditat de la UI */
export type { FontId };

// ─── v3 (contracte v3: docs/altaveu/v3-contracte.md) ──────────────────────────
export * from "./api-v3";
