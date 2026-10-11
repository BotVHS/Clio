/**
 * Altaveu · MCP — operacions d'edició tipades (zod) i la seva traducció als
 * reducers purs existents (lib/altaveu/accions/**). PUR (sense BD): el servidor
 * (lib/altaveu/mcp/servidor.ts) en prepara el context (recursos, transcripcions,
 * ones) i en desa el resultat amb concurrència optimista.
 *
 * Contracte:
 *  - `aplicaOperacions(e, ops, ctx)` aplica les operacions EN ORDRE sobre una
 *    còpia; si una operació fa referència a un clip, pista, transició,
 *    seqüència o recurs inexistent, llança `ErrorOperacio` (no es desa res).
 *  - Les operacions que no canvien res es reporten com a avís (no és error).
 *  - Totes treballen sobre la SEQÜÈNCIA ACTIVA (per defecte la principal;
 *    `activar_sequencia` la canvia per a les operacions següents). Les de
 *    gestió de seqüències actuen sobre l'edició sencera.
 *  - Temps: `t`, `inici`, `durada` són segons de la línia de temps; `entrada`,
 *    `sortida`, `trams` i les cites són temps del RECURS (= temps del ple).
 */

import { z } from "zod";
import {
  FORMAT_LIST,
  PLANTILLA_SUBTITOLS_LIST,
  estilTextSchema,
  generarLinies,
  nouId,
  paraulesDelRang,
  posicioRetolDefecte,
  type FormatClip,
  type PlantillaSubtitolsId,
  type RegidorRetol,
} from "../base";
import { DISPOSICIO_IDS, esEfecteRef, esTransicioRef, type DisposicioId } from "../cataleg";
import {
  MODES_FUSIO,
  SEQUENCIA_PRINCIPAL,
  esClipAmbTram,
  nouClipText,
  pistaPrincipal,
  subtitolsV2DePlantilla,
  totsElsClips,
  transformDefecte,
  trobaClip,
  trobaSequencia,
  vistaSequencia,
  type Clip,
  type ClipAdhesiu,
  type ClipColor,
  type ClipRetol,
  type Edicio,
  type EfecteRef,
  type Interpolacio,
  type LiniaSubtitolV2,
  type ModeFusio,
  type Pista,
  type TransicioRef,
  type ValorParam,
} from "../edicio";
import {
  actualitzaClip,
  actualitzaEdicio,
  actualitzaMarcador,
  actualitzaPista,
  actualitzaPistaAudio,
  actualitzaPropsCapa,
  afegeixEfecte,
  afegeixEfecteAudio,
  afegeixGrafic,
  afegeixMarcador,
  afegeixPista,
  alternaRevers,
  aplicaDisposicio,
  aplicaPlataforma,
  aplicaRampaPredefinida,
  canviaEfecte,
  canviaVelocitat,
  clipDeRecurs,
  congelaFotograma,
  corregeixLinia,
  creaCapaAjust,
  creaSequencia,
  desaVistaAmbSequencies,
  desenllacaClips,
  desniar,
  divideixClip,
  duplicaClips,
  duplicaSequencia,
  duradaTransicio,
  eliminaClips,
  eliminaMarcador,
  eliminaParaules,
  eliminaPista,
  eliminaSequencia,
  enllacaClips,
  importaSubtitols,
  insereixAmbRipple,
  insereixClip,
  mouClip,
  mouDePista,
  muntaCites,
  niaSeleccio,
  nouClipCapa,
  pistaGraficsLliure,
  posaAjustDucking,
  posaAnimLletra,
  posaCamiText,
  posaCrosses,
  posaEasingKeyframe,
  posaEstilRic,
  posaFusio,
  posaKeyframe,
  posaObjectiuSonoritat,
  posaParamsColor,
  posaRampa,
  posaTransicio,
  posaTransparencia,
  reordenaEfecte,
  reordenaFrases,
  renomenaSequencia,
  retallaClip,
  rollEdicio,
  separaAudio,
  slipClip,
  sobreescriuClip,
  treuAjustDucking,
  treuCrosses,
  treuEfecte,
  treuKeyframe,
  treuSilencis,
  treuTrams,
  treuTransicio,
  type LimitsDe,
} from "../accions";
import { intervalRecurs } from "../edicio";
import { validaPropsCapa } from "../capes";
import { detectaSilencis, SILENCIS_DEFECTE } from "../text/silencis";
import { normalitzaParaula, paraulesDelClip, type Transcripcions } from "../text/paraules";
import { liniesDeCues, parseSubtitols } from "../text/srt";
import { duradaClip, duradaProjecte, fiClip } from "../temps";

// ─── Context ──────────────────────────────────────────────────────────────────

export interface RecursOperacio {
  id: string;
  tipus: "VIDEO" | "AUDIO" | "IMATGE";
  nom?: string;
  durada: number | null;
  origenInici: number | null;
  origenFi: number | null;
  fitxerOffset: number;
  espaiMunicipalId: string | null;
  amplada?: number | null;
  alcada?: number | null;
}

export interface ContextOperacions {
  /** Recursos que es poden fer servir (ja filtrats per accés i àmbit pel servidor) */
  recursos: Map<string, RecursOperacio>;
  /** Transcripcions (temps del recurs) dels recursos */
  transcripcions: Transcripcions;
  /** Ona (`{ hz, pics }`, temps del fitxer) per detectar silencis */
  ones?: Record<string, { hz: number; pics: number[] }>;
  /** Intervals amb veu (temps del recurs): reserva si no hi ha ona */
  parla?: Record<string, Array<[number, number]>>;
  /** Regidors per als rètols (nom, «càrrec · grup», color) */
  regidors?: RegidorRetol[];
}

export class ErrorOperacio extends Error {
  constructor(
    message: string,
    readonly index: number,
  ) {
    super(message);
  }
}

// ─── Esquemes ─────────────────────────────────────────────────────────────────

const zT = z.number().finite().min(0).max(24 * 3600);
const zDurada = z.number().finite().min(0.05).max(3600);
const zId = z.string().min(1).max(80);
const zFormat = z.enum(FORMAT_LIST as [FormatClip, ...FormatClip[]]);
const zColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, "color #rrggbb");
const zValor = z.union([z.number().finite(), z.string().max(4000), z.boolean()]);
const zParams = z.record(z.string().max(60), zValor);
const zAnim = z.object({ id: z.string().min(1).max(40), durada: z.number().min(0).max(10) }).nullable();
const zInterp = z.enum(["lineal", "suau", "entrada", "sortida", "constant", "bezier"]);
const zBezier = z.tuple([z.number(), z.number(), z.number(), z.number()]);
const zTransform = z
  .object({
    x: z.number().min(-2).max(3),
    y: z.number().min(-2).max(3),
    escala: z.number().min(0.05).max(8),
    rotacio: z.number().min(-3600).max(3600),
    opacitat: z.number().min(0).max(1),
    mirallH: z.boolean(),
    mirallV: z.boolean(),
    retall: z.object({ dalt: z.number().min(0).max(0.95), baix: z.number().min(0).max(0.95), esquerra: z.number().min(0).max(0.95), dreta: z.number().min(0).max(0.95) }).partial(),
  })
  .partial();
const zCanal = z.object({ tipus: z.enum(["pista", "bus", "clip"]), id: zId });
const zPista = z.string().min(1).max(80).describe("«principal», «nova» o l'id d'una pista");

const op = <T extends string, S extends z.ZodRawShape>(nom: T, shape: S) => z.object({ op: z.literal(nom), ...shape }).strict();

export const OPERACIONS = [
  // ── Clips ──
  op("inserir_clip", {
    recursId: zId,
    entrada: zT.optional(),
    sortida: zT.optional(),
    pista: zPista.optional(),
    t: zT.optional(),
    mode: z.enum(["insereix", "ripple", "sobreescriu"]).optional(),
    nom: z.string().max(120).optional(),
    rolAudio: z.enum(["veu", "musica", "efectes"]).optional(),
    durada: zDurada.optional(),
    subtitols: z.boolean().optional(),
  }),
  op("inserir_tram_ple", {
    slug: z.string().max(80).optional(),
    pleId: zId,
    inici: zT,
    fi: zT,
    pista: zPista.optional(),
    t: zT.optional(),
    mode: z.enum(["insereix", "ripple", "sobreescriu"]).optional(),
    nom: z.string().max(120).optional(),
    subtitols: z.boolean().optional(),
  }),
  op("moure_clip", { clipId: zId, t: zT, pistaId: zId.optional() }),
  op("canviar_pista_clip", { clipId: zId, dir: z.union([z.literal(1), z.literal(-1)]) }),
  op("retallar_clip", { clipId: zId, costat: z.enum(["inici", "fi"]), t: zT, ripple: z.boolean().optional() }),
  op("dividir_clip", { clipId: zId, t: zT }),
  op("eliminar_clips", { clipIds: z.array(zId).min(1).max(200), ripple: z.boolean().optional() }),
  op("duplicar_clips", { clipIds: z.array(zId).min(1).max(50) }),
  op("velocitat_clip", { clipId: zId, velocitat: z.number().min(0.25).max(4) }),
  op("rampa_velocitat", { clipId: zId, predefinida: z.string().max(40).optional(), punts: z.array(z.object({ p: z.number().min(0).max(1), v: z.number().min(0.1).max(10) })).max(20).nullable().optional() }),
  op("revers_clip", { clipId: zId, valor: z.boolean().optional() }),
  op("congelar_fotograma", { clipId: zId, t: zT, durada: zDurada.optional() }),
  op("slip_clip", { clipId: zId, delta: z.number().min(-3600).max(3600) }),
  op("roll_clip", { clipId: zId, delta: z.number().min(-3600).max(3600) }),
  op("reordenar_principal", { ordre: z.array(zId).min(1).max(500) }),
  op("propietats_clip", {
    clipId: zId,
    nom: z.string().max(120).nullable().optional(),
    inici: zT.optional(),
    durada: zDurada.optional(),
    transform: zTransform.optional(),
    ajust: z.enum(["contenir", "cobrir", "original"]).optional(),
    opacitat: z.number().min(0).max(1).optional(),
    audio: z.object({ volum: z.number().min(-60).max(12), silenciat: z.boolean(), fosaEntrada: z.number().min(0).max(30), fosaSortida: z.number().min(0).max(30), pan: z.number().min(-1).max(1), rol: z.enum(["veu", "musica", "efectes"]) }).partial().optional(),
    color: zColor.optional(),
    color2: zColor.nullable().optional(),
    kenBurns: z.object({ de: z.object({ x: z.number(), y: z.number(), escala: z.number() }), a: z.object({ x: z.number(), y: z.number(), escala: z.number() }), interp: zInterp }).nullable().optional(),
    animEntrada: zAnim.optional(),
    animSortida: zAnim.optional(),
    etiquetaColor: z.string().max(20).nullable().optional(),
  }),
  op("enquadrament", { clipId: zId, format: zFormat, mode: z.enum(["retall", "encaixat", "difuminat"]).optional(), cx: z.number().min(0).max(1).optional(), cy: z.number().min(0).max(1).optional(), zoom: z.number().min(1).max(3).optional(), fons: zColor.optional() }),
  op("transform_format", { clipId: zId, format: zFormat, x: z.number().min(-2).max(3).optional(), y: z.number().min(-2).max(3).optional(), escala: z.number().min(0.05).max(8).optional() }),
  op("disposicio", { clipIds: z.tuple([zId, zId]), disposicio: z.enum(DISPOSICIO_IDS as unknown as [DisposicioId, ...DisposicioId[]]), opcio: z.string().max(40).optional() }),
  op("separar_audio", { clipId: zId }),
  op("enllacar_clips", { clipIds: z.array(zId).min(2).max(20) }),
  op("desenllacar_clips", { clipIds: z.array(zId).min(1).max(20) }),
  // ── Transicions, efectes i fotogrames clau ──
  op("posar_transicio", { clipA: zId, tipus: z.string().min(1).max(80), durada: z.number().min(0.05).max(10).optional() }),
  op("treure_transicio", { id: zId.optional(), clipA: zId.optional() }),
  op("durada_transicio", { id: zId, durada: z.number().min(0.05).max(10) }),
  op("afegir_efecte", { clipId: zId, efecte: z.string().min(1).max(80), params: zParams.optional() }),
  op("canviar_efecte", { clipId: zId, instancia: zId, params: zParams.optional(), actiu: z.boolean().optional() }),
  op("treure_efecte", { clipId: zId, instancia: zId }),
  op("reordenar_efecte", { clipId: zId, instancia: zId, dir: z.union([z.literal(1), z.literal(-1)]) }),
  op("fotograma_clau", { clipId: zId, prop: z.string().min(1).max(80), t: zT.describe("segons relatius a l'inici del clip"), valor: z.number().finite().optional(), interp: zInterp.optional(), bezier: zBezier.optional() }),
  op("treure_fotograma_clau", { clipId: zId, prop: z.string().min(1).max(80), t: zT }),
  // ── Textos i gràfics ──
  op("afegir_text", {
    text: z.string().min(1).max(500),
    inici: zT,
    durada: zDurada,
    funcio: z.enum(["ganxo", "titol", "cita", "lliure", "capitol"]).optional(),
    estil: estilTextSchema.partial().optional(),
    x: z.number().min(0).max(1).optional(),
    y: z.number().min(0).max(1).optional(),
    escala: z.number().min(0.1).max(8).optional(),
    ampladaMax: z.number().min(0.1).max(1).optional(),
    animEntrada: zAnim.optional(),
    animSortida: zAnim.optional(),
    pistaId: zId.optional(),
  }),
  op("editar_text", { clipId: zId, text: z.string().min(1).max(500).optional(), funcio: z.enum(["ganxo", "titol", "cita", "lliure", "capitol"]).optional(), estil: estilTextSchema.partial().optional(), ampladaMax: z.number().min(0.1).max(1).optional() }),
  op("text_ric", {
    clipId: zId,
    estilRic: z.object({ degradat: z.object({ colors: z.array(zColor).min(2).max(6), angle: z.number() }).nullable().optional(), contorns: z.array(z.object({ color: zColor, gruix: z.number().min(0).max(40) })).max(4).optional(), ombres: z.array(z.object({ color: zColor, dx: z.number(), dy: z.number(), difuminat: z.number().min(0), opacitat: z.number().min(0).max(1) })).max(4).optional() }).nullable().optional(),
    animLletra: z.object({ id: z.string().max(40), unitat: z.enum(["lletra", "paraula", "linia"]), retard: z.number().min(0).max(2), durada: z.number().min(0).max(5) }).nullable().optional(),
    cami: z.object({ tipus: z.enum(["arc", "cercle", "ona"]), corba: z.number().min(-1).max(1) }).nullable().optional(),
  }),
  op("afegir_retol", { nom: z.string().max(120).optional(), linia2: z.string().max(160).optional(), color: zColor.optional(), inici: zT, durada: zDurada.optional(), plantilla: z.enum(["barra", "targeta"]).optional(), regidorId: zId.optional(), x: z.number().min(0).max(1).optional(), y: z.number().min(0).max(1).optional() }),
  op("afegir_capa", { capa: z.string().min(1).max(60), inici: zT, durada: zDurada.optional(), props: z.record(z.string(), z.unknown()).optional(), x: z.number().min(-1).max(2).optional(), y: z.number().min(-1).max(2).optional(), nom: z.string().max(120).optional() }),
  op("props_capa", { clipId: zId, props: z.record(z.string(), z.unknown()) }),
  op("afegir_adhesiu", { emoji: z.string().min(1).max(16).optional(), recursId: zId.optional(), inici: zT, durada: zDurada, x: z.number().min(0).max(1).optional(), y: z.number().min(0).max(1).optional(), escala: z.number().min(0.05).max(8).optional() }),
  op("afegir_color", { color: zColor, color2: zColor.optional(), durada: zDurada, t: zT.optional() }),
  // ── Subtítols ──
  op("subtitols", { activat: z.boolean().optional(), plantilla: z.enum(PLANTILLA_SUBTITOLS_LIST as [PlantillaSubtitolsId, ...PlantillaSubtitolsId[]]).optional(), maxCaractersLinia: z.number().int().min(10).max(80).optional(), maxLinies: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(), posicioY: z.number().min(0).max(1).optional(), estil: estilTextSchema.partial().optional(), paraulesPerGrup: z.number().int().min(1).max(6).optional() }),
  op("regenerar_subtitols", { conservarManuals: z.boolean().optional() }),
  op("editar_linia_subtitol", { liniaId: zId, text: z.string().min(1).max(500) }),
  op("eliminar_linies_subtitol", { liniaIds: z.array(zId).min(1).max(500) }),
  op("afegir_linia_subtitol", { inici: zT, fi: zT, text: z.string().min(1).max(500), clipId: zId.optional(), parlant: z.string().max(80).optional() }),
  op("importar_subtitols", { contingut: z.string().min(1).max(500_000).describe("SRT o WebVTT"), clipId: zId.optional(), desplacament: z.number().min(-36000).max(36000).optional(), substitueix: z.boolean().optional() }),
  // ── Edició per text (A1-A3, A7) ──
  op("eliminar_paraules", { clipId: zId, indexs: z.array(z.number().int().min(0)).max(2000).optional(), text: z.string().min(1).max(500).optional(), totes: z.boolean().optional(), arrossega: z.boolean().optional() }),
  op("treure_trams", { clipId: zId, trams: z.array(z.tuple([zT, zT])).min(1).max(200), arrossega: z.boolean().optional() }),
  op("treure_silencis", { llindarDb: z.number().min(-60).max(-10).optional(), minDurada: z.number().min(0.1).max(10).optional(), marge: z.number().min(0).max(1).optional(), clipIds: z.array(zId).max(200).optional() }),
  op("treure_crosses", { clipIds: z.array(zId).max(200).optional(), llista: z.array(z.string().min(1).max(40)).max(100).optional() }),
  op("muntar_cites", { cites: z.array(z.object({ recursId: zId, inici: zT, fi: zT })).min(1).max(40), desti: z.enum(["sequencia", "principal"]).optional(), nom: z.string().max(80).optional(), marge: z.number().min(0).max(2).optional() }),
  op("transparencia", { marcaTalls: z.boolean().optional(), avisos: z.boolean().optional() }),
  // ── Àudio ──
  op("pista_audio", { pistaId: zId, volum: z.number().min(-60).max(12).optional(), pan: z.number().min(-1).max(1).optional(), silenciada: z.boolean().optional(), solo: z.boolean().optional(), fosCreuat: z.number().min(0).max(10).optional() }),
  op("ducking", { activat: z.boolean().optional(), reduccio: z.number().min(-30).max(0).optional(), atac: z.number().min(0.01).max(2).optional(), alliberament: z.number().min(0.05).max(5).optional() }),
  op("ajust_ducking", { t: zT, db: z.number().min(-30).max(12).nullable().describe("null treu l'ajust") }),
  op("sonoritat", { plataforma: z.string().max(40).nullable().optional(), lufs: z.number().min(-30).max(-8).optional(), picMaxim: z.number().min(-9).max(0).nullable().optional(), normalitzar: z.boolean().optional(), limitador: z.boolean().optional() }),
  op("afegir_musica", { recursId: zId, inici: zT.optional(), entrada: zT.optional(), sortida: zT.optional(), volum: z.number().min(-60).max(12).optional(), fosaEntrada: z.number().min(0).max(30).optional(), fosaSortida: z.number().min(0).max(30).optional(), ducking: z.boolean().optional() }),
  op("efecte_audio", { canal: zCanal, efecte: z.string().min(1).max(80), params: zParams.optional() }),
  // ── Color ──
  op("color_clip", { clipId: zId, efecte: z.string().min(1).max(80), params: zParams, actiu: z.boolean().optional() }),
  op("capa_ajust", { t: zT, durada: zDurada, efectes: z.array(z.object({ efecte: z.string().min(1).max(80), params: zParams.optional() })).max(10).optional() }),
  op("fusio", { clipId: zId, mode: z.enum(MODES_FUSIO as unknown as [ModeFusio, ...ModeFusio[]]) }),
  // ── Projecte ──
  op("formats", { formats: z.array(zFormat).min(1).max(4).optional(), principal: zFormat.optional() }),
  op("marca", { logo: z.boolean().optional(), intro: z.boolean().optional(), outro: z.boolean().optional() }),
  op("publicacio", { text: z.string().max(5000), enllacAlMoment: z.boolean().optional() }),
  op("propietats_edicio", { fons: zColor.optional(), fps: z.union([z.literal(25), z.literal(30)]).optional(), nomPrincipal: z.string().max(80).optional(), barraProgres: z.object({ activat: z.boolean(), posicio: z.enum(["dalt", "baix"]), color: zColor, gruix: z.number().min(1).max(60) }).partial().optional() }),
  op("afegir_marcador", { t: zT, nom: z.string().max(120).optional(), tipus: z.enum(["nota", "capitol", "avis"]).optional(), color: zColor.optional(), nota: z.string().max(2000).optional(), durada: z.number().min(0).max(3600).optional() }),
  op("editar_marcador", { id: zId, t: zT.optional(), nom: z.string().max(120).optional(), tipus: z.enum(["nota", "capitol", "avis"]).optional(), color: zColor.optional(), nota: z.string().max(2000).optional(), durada: z.number().min(0).max(3600).optional() }),
  op("eliminar_marcador", { id: zId }),
  op("afegir_pista", { tipus: z.enum(["video", "audio", "grafics"]), rol: z.enum(["veu", "musica", "efectes"]).optional(), nom: z.string().max(80).optional() }),
  op("eliminar_pista", { pistaId: zId }),
  op("propietats_pista", { pistaId: zId, nom: z.string().min(1).max(80).optional(), oculta: z.boolean().optional(), bloquejada: z.boolean().optional(), silenciada: z.boolean().optional(), solo: z.boolean().optional() }),
  // ── Seqüències (sobre l'edició sencera) ──
  op("activar_sequencia", { sequenciaId: zId.describe("«principal» o l'id d'una seqüència") }),
  op("crear_sequencia", { nom: z.string().max(80).optional(), tipus: z.enum(["linia", "niada"]).optional(), format: zFormat.optional(), activar: z.boolean().optional() }),
  op("renomenar_sequencia", { sequenciaId: zId, nom: z.string().min(1).max(80) }),
  op("duplicar_sequencia", { sequenciaId: zId }),
  op("eliminar_sequencia", { sequenciaId: zId }),
  op("niar_clips", { clipIds: z.array(zId).min(1).max(100), nom: z.string().max(80).optional() }),
  op("desniar", { clipId: zId }),
] as const;

export const zOperacio = z.discriminatedUnion("op", OPERACIONS);
export type Operacio = z.infer<(typeof OPERACIONS)[number]>;
export type TipusOperacio = Operacio["op"];
export const NOMS_OPERACIONS: TipusOperacio[] = OPERACIONS.map((s) => s.shape.op.value) as TipusOperacio[];
export const MAX_OPERACIONS = 200;

/** Valida la llista d'operacions (missatge llegible amb l'índex de l'operació errònia). */
export function parseOperacions(raw: unknown): { ok: true; ops: Operacio[] } | { ok: false; error: string } {
  if (!Array.isArray(raw)) return { ok: false, error: "`operacions` ha de ser una llista" };
  if (raw.length > MAX_OPERACIONS) return { ok: false, error: `Com a màxim ${MAX_OPERACIONS} operacions per crida` };
  const ops: Operacio[] = [];
  for (let i = 0; i < raw.length; i++) {
    const r = zOperacio.safeParse(raw[i]);
    if (!r.success) {
      const nom = raw[i] && typeof raw[i] === "object" ? String((raw[i] as { op?: unknown }).op ?? "?") : "?";
      const iss = r.error.issues[0];
      const desconeguda = !(NOMS_OPERACIONS as string[]).includes(nom);
      return { ok: false, error: desconeguda ? `Operació ${i} («${nom}»): tipus desconegut. Tipus vàlids: ${NOMS_OPERACIONS.join(", ")}` : `Operació ${i} («${nom}»): ${iss?.path.join(".") || "valor"}: ${iss?.message ?? "no vàlida"}` };
    }
    ops.push(r.data as Operacio);
  }
  return { ok: true, ops };
}

// ─── Aplicació ────────────────────────────────────────────────────────────────

export interface ResultatOperacio {
  i: number;
  op: TipusOperacio;
  canvi: boolean;
  /** Ids creats (clipId, pistaId, instancia, sequenciaId…) */
  ids?: Record<string, string | string[] | null>;
}

export interface ResultatAplicacio {
  e: Edicio;
  resultats: ResultatOperacio[];
  avisos: string[];
  sequenciaActiva: string;
}

const MOLT_TARD = 1e9;

function canonica(e: Edicio): string {
  return JSON.stringify(e);
}

/** Silencis (temps del recurs) de cada recurs: de l'ona o, si no n'hi ha, el complement dels intervals amb veu. */
export function silencisPerRecurs(e: Edicio, ctx: ContextOperacions, op: { llindarDb: number; minDurada: number; marge: number }): Record<string, Array<[number, number]>> {
  const out: Record<string, Array<[number, number]>> = {};
  const ids = new Set(totsElsClips(e).map((x) => x.clip).filter((c) => (c.tipus === "video" || c.tipus === "audio") && c.recursId).map((c) => (c as { recursId: string }).recursId));
  for (const id of Array.from(ids)) {
    const r = ctx.recursos.get(id);
    const ona = ctx.ones?.[id];
    if (ona) {
      out[id] = detectaSilencis(ona, op, r?.fitxerOffset ?? 0);
      continue;
    }
    const parla = ctx.parla?.[id];
    const iv = r ? intervalRecurs(r) : null;
    if (!parla || !iv) continue;
    const s: Array<[number, number]> = [];
    let cur = iv.inici;
    for (const [a, b] of [...parla].sort((x, y) => x[0] - y[0])) {
      if (a - cur >= op.minDurada) s.push([cur + (cur === iv.inici ? 0 : op.marge), a - op.marge]);
      cur = Math.max(cur, b);
    }
    if (iv.fi - cur >= op.minDurada) s.push([cur + op.marge, iv.fi]);
    out[id] = s.filter(([a, b]) => b - a > 0.02);
  }
  return out;
}

/** Línies de subtítol d'un clip a partir de la transcripció (temps del recurs) */
function liniesDelClip(e: Edicio, clip: Clip, trans: Transcripcions): LiniaSubtitolV2[] {
  if (clip.tipus !== "video" || !clip.recursId) return [];
  const segs = trans[clip.recursId]?.segments;
  if (!segs?.length) return [];
  const { paraules } = paraulesDelRang(segs, clip.entrada, clip.sortida);
  return generarLinies(paraules, [{ inici: clip.entrada, fi: clip.sortida }], {
    maxCaractersLinia: e.subtitols.maxCaractersLinia,
    maxLinies: e.subtitols.maxLinies,
    paraulesPerGrup: e.subtitols.plantilla === "paraula" ? e.subtitols.paraulesPerGrup ?? 2 : undefined,
  }).map((l) => ({ ...l, clipId: clip.id }));
}

/** Regenera els subtítols lligats als clips de vídeo (com l'acció «regenerar-subtitols» de l'API). */
export function regeneraSubtitols(e0: Edicio, trans: Transcripcions, conservarManuals = true): Edicio {
  const noves: LiniaSubtitolV2[] = [];
  for (const { clip } of totsElsClips(e0)) noves.push(...liniesDelClip(e0, clip, trans));
  return actualitzaEdicio(e0, (e) => {
    const manuals = conservarManuals ? e.subtitols.linies.filter((l) => l.manual) : [];
    const conserva = manuals.filter((m) => !noves.some((n) => n.clipId === m.clipId && n.inici < m.fi && n.fi > m.inici));
    const lliures = e.subtitols.linies.filter((l) => !l.clipId && !l.manual);
    e.subtitols.linies = [...noves, ...conserva, ...lliures].sort((a, b) => a.inici - b.inici);
    e.subtitols.activat = e.subtitols.activat || noves.length > 0;
  });
}

/** Índexs (paraules del clip) on apareix `text` (paraules normalitzades consecutives) */
export function indexsDeText(paraules: Array<{ t: string }>, text: string, totes = false): number[] {
  const objectiu = text.split(/\s+/).map(normalitzaParaula).filter(Boolean);
  if (!objectiu.length) return [];
  const norm = paraules.map((p) => normalitzaParaula(p.t));
  const out: number[] = [];
  for (let i = 0; i + objectiu.length <= norm.length; i++) {
    if (objectiu.every((w, k) => norm[i + k] === w)) {
      for (let k = 0; k < objectiu.length; k++) out.push(i + k);
      if (!totes) break;
      i += objectiu.length - 1;
    }
  }
  return out;
}

/**
 * Aplica les operacions en ordre. Llança `ErrorOperacio` si alguna referència
 * no existeix o l'operació no és aplicable (cap canvi es conserva).
 */
export function aplicaOperacions(e0: Edicio, ops: Operacio[], ctx: ContextOperacions, opcions: { sequenciaId?: string } = {}): ResultatAplicacio {
  let full = e0;
  let actiu = opcions.sequenciaId && opcions.sequenciaId !== SEQUENCIA_PRINCIPAL ? opcions.sequenciaId : SEQUENCIA_PRINCIPAL;
  if (actiu !== SEQUENCIA_PRINCIPAL && !trobaSequencia(full, actiu)) throw new ErrorOperacio(`La seqüència ${actiu} no existeix`, -1);
  const resultats: ResultatOperacio[] = [];
  const avisos: string[] = [];
  const limits: LimitsDe = (id) => {
    const r = ctx.recursos.get(id);
    return r ? intervalRecurs(r) : null;
  };

  ops.forEach((o, i) => {
    const falla = (msg: string): never => {
      throw new ErrorOperacio(`Operació ${i} («${o.op}»): ${msg}`, i);
    };
    const vista = (): Edicio => (actiu === SEQUENCIA_PRINCIPAL ? full : vistaSequencia(full, actiu));
    const ids: Record<string, string | string[] | null> = {};
    const abans = canonica(full);

    /** Aplica un reducer a la vista activa i la desa a l'edició sencera */
    const sobreVista = (fn: (v: Edicio) => Edicio) => {
      const v = vista();
      const n = fn(v);
      if (n === v) return;
      full = actiu === SEQUENCIA_PRINCIPAL ? n : desaVistaAmbSequencies(full, actiu, v, n);
    };
    const clip = (id: string): Clip => {
      const f = trobaClip(vista(), id);
      if (!f) falla(`el clip ${id} no existeix${actiu !== SEQUENCIA_PRINCIPAL ? ` a la seqüència ${actiu}` : ""}`);
      return f!.clip;
    };
    const pista = (id: string): Pista => {
      const p = vista().pistes.find((x) => x.id === id);
      if (!p) falla(`la pista ${id} no existeix`);
      return p!;
    };
    const recurs = (id: string) => {
      const r = ctx.recursos.get(id);
      if (!r) falla(`el mitjà ${id} no existeix, no hi tens accés o és d'un altre municipi`);
      return r!;
    };
    const sequencia = (id: string) => {
      if (id === SEQUENCIA_PRINCIPAL) return;
      if (!trobaSequencia(full, id)) falla(`la seqüència ${id} no existeix`);
    };
    const format = (): FormatClip => full.formatPrincipal;

    switch (o.op) {
      // ── Clips ──
      case "inserir_tram_ple":
        falla("cal resoldre el tram del ple al servidor (ús intern)");
        break;
      case "inserir_clip": {
        const r = recurs(o.recursId);
        const v = vista();
        const principal = pistaPrincipal(v);
        const esAudio = r.tipus === "AUDIO" || o.rolAudio !== undefined && r.tipus !== "IMATGE" && o.pista !== "principal" && (o.pista ? v.pistes.find((p) => p.id === o.pista)?.tipus === "audio" : false);
        let pistaId: string | null;
        if (o.pista === "nova") pistaId = null;
        else if (o.pista && o.pista !== "principal") pistaId = pista(o.pista).id;
        else if (esAudio) pistaId = (v.pistes.find((p) => p.tipus === "audio" && p.rol === (o.rolAudio ?? "musica") && !p.bloquejada)?.id ?? null);
        else pistaId = principal?.id ?? null;
        const aPrincipal = !!principal && pistaId === principal.id;
        const c = clipDeRecurs(
          { id: r.id, tipus: esAudio ? "AUDIO" : r.tipus, durada: r.durada, origenInici: r.origenInici, origenFi: r.origenFi, fitxerOffset: r.fitxerOffset, nom: r.nom },
          { principal: aPrincipal, entrada: o.entrada, sortida: o.sortida, rolAudio: o.rolAudio, nom: o.nom },
        );
        if (o.durada !== undefined && "durada" in c) (c as { durada: number }).durada = o.durada;
        const desti = { pistaId, t: o.t ?? (aPrincipal ? MOLT_TARD : 0) };
        sobreVista((x) => (o.mode === "ripple" ? insereixAmbRipple(x, c, desti) : o.mode === "sobreescriu" ? sobreescriuClip(x, c, desti) : insereixClip(x, c, desti)));
        if (!trobaClip(vista(), c.id)) falla("no s'ha pogut inserir el clip (pista bloquejada, incompatible o límit de pistes)");
        if (o.subtitols !== false && c.tipus === "video" && aPrincipal) {
          const linies = liniesDelClip(vista(), trobaClip(vista(), c.id)!.clip, ctx.transcripcions);
          if (linies.length) sobreVista((x) => importaSubtitols(x, linies));
        }
        ids.clipId = c.id;
        break;
      }
      case "moure_clip": {
        const f = trobaClip(vista(), o.clipId) ?? falla(`el clip ${o.clipId} no existeix`);
        if (o.pistaId) pista(o.pistaId);
        sobreVista((x) => mouClip(x, o.clipId, { pistaId: o.pistaId ?? f.pista.id, t: o.t }));
        break;
      }
      case "canviar_pista_clip":
        clip(o.clipId);
        sobreVista((x) => mouDePista(x, o.clipId, o.dir));
        break;
      case "retallar_clip":
        clip(o.clipId);
        sobreVista((x) => retallaClip(x, o.clipId, o.costat, o.t, { ripple: o.ripple, limits }));
        break;
      case "dividir_clip": {
        const c = clip(o.clipId);
        if (!(o.t > c.inici && o.t < fiClip(c))) falla(`t=${o.t} és fora del clip (${c.inici}–${fiClip(c)})`);
        let nous: string[] = [];
        sobreVista((x) => {
          const r = divideixClip(x, o.clipId, o.t);
          nous = r.nous;
          return r.e;
        });
        ids.nous = nous;
        break;
      }
      case "eliminar_clips":
        o.clipIds.forEach(clip);
        sobreVista((x) => eliminaClips(x, o.clipIds, { ripple: o.ripple }));
        break;
      case "duplicar_clips": {
        o.clipIds.forEach(clip);
        let nous: string[] = [];
        sobreVista((x) => {
          const r = duplicaClips(x, o.clipIds);
          nous = r.nous;
          return r.e;
        });
        ids.nous = nous;
        break;
      }
      case "velocitat_clip":
        clip(o.clipId);
        sobreVista((x) => canviaVelocitat(x, o.clipId, o.velocitat, { limits }));
        break;
      case "rampa_velocitat":
        clip(o.clipId);
        if (o.predefinida) sobreVista((x) => aplicaRampaPredefinida(x, o.clipId, o.predefinida!));
        else sobreVista((x) => posaRampa(x, o.clipId, o.punts ?? null));
        break;
      case "revers_clip":
        clip(o.clipId);
        sobreVista((x) => alternaRevers(x, o.clipId, o.valor));
        break;
      case "congelar_fotograma": {
        clip(o.clipId);
        let nou: string | null = null;
        sobreVista((x) => {
          const r = congelaFotograma(x, o.clipId, o.t, o.durada);
          nou = r.nou;
          return r.e;
        });
        ids.clipId = nou;
        break;
      }
      case "slip_clip":
        clip(o.clipId);
        sobreVista((x) => slipClip(x, o.clipId, o.delta, { limits }));
        break;
      case "roll_clip":
        clip(o.clipId);
        sobreVista((x) => rollEdicio(x, o.clipId, o.delta, { limits }));
        break;
      case "reordenar_principal": {
        const actuals = pistaPrincipal(vista())?.clips.map((c) => c.id) ?? [];
        if (o.ordre.length !== actuals.length || !actuals.every((id) => o.ordre.includes(id))) falla(`cal donar tots els clips de la pista principal (${actuals.join(", ")})`);
        sobreVista((x) => reordenaFrases(x, o.ordre));
        break;
      }
      case "propietats_clip": {
        const f = trobaClip(vista(), o.clipId) ?? falla(`el clip ${o.clipId} no existeix`);
        const ignorats: string[] = [];
        const principal = f.pista.tipus === "video" && f.pista.principal;
        sobreVista((x) =>
          actualitzaClip(x, o.clipId, (c) => {
            const cc = c as unknown as Record<string, unknown>;
            if (o.nom !== undefined) {
              if (o.nom) c.nom = o.nom;
              else delete c.nom;
            }
            if (o.etiquetaColor !== undefined) c.etiquetaColor = o.etiquetaColor;
            if (o.inici !== undefined) {
              if (principal) ignorats.push("inici (a la pista principal l'inici és derivat: fes servir moure_clip)");
              else c.inici = o.inici;
            }
            if (o.durada !== undefined) {
              if ("durada" in c) cc.durada = o.durada;
              else ignorats.push("durada (clip amb tram: fes servir retallar_clip)");
            }
            if (o.transform) {
              if ("transform" in c && c.transform) {
                const { retall, ...resta } = o.transform;
                Object.assign(c.transform, resta);
                if (retall) {
                  const t = c.transform as { retall?: Record<string, number> };
                  if (t.retall) Object.assign(t.retall, retall);
                  else ignorats.push("transform.retall");
                }
              } else ignorats.push("transform");
            }
            if (o.ajust !== undefined) {
              if (["video", "imatge", "sequencia", "multicam"].includes(c.tipus)) cc.ajust = o.ajust;
              else ignorats.push("ajust");
            }
            if (o.opacitat !== undefined) {
              if (c.tipus === "ajust") c.opacitat = o.opacitat;
              else if ("transform" in c && c.transform) c.transform.opacitat = o.opacitat;
              else ignorats.push("opacitat");
            }
            if (o.audio) {
              if ("audio" in c && c.audio) Object.assign(c.audio, o.audio);
              else ignorats.push("audio");
            }
            if (o.color !== undefined || o.color2 !== undefined) {
              if (c.tipus === "color") {
                if (o.color) c.color = o.color;
                if (o.color2 !== undefined) c.color2 = o.color2;
              } else if (c.tipus === "retol" && o.color) c.color = o.color;
              else ignorats.push("color");
            }
            if (o.kenBurns !== undefined) {
              if (c.tipus === "imatge") c.kenBurns = o.kenBurns as typeof c.kenBurns;
              else ignorats.push("kenBurns");
            }
            for (const k of ["animEntrada", "animSortida"] as const) {
              if (o[k] === undefined) continue;
              if (["text", "adhesiu", "capa", "video", "imatge"].includes(c.tipus)) cc[k] = o[k];
              else ignorats.push(k);
            }
          }),
        );
        if (ignorats.length) avisos.push(`Operació ${i}: camps ignorats per al clip ${o.clipId} (${f.clip.tipus}): ${ignorats.join(", ")}`);
        break;
      }
      case "enquadrament": {
        const c = clip(o.clipId);
        if (!["video", "imatge", "fotograma", "sequencia", "multicam"].includes(c.tipus)) falla("només els clips visuals tenen enquadrament");
        sobreVista((x) =>
          actualitzaClip(x, o.clipId, (cl) => {
            const v = cl as { encaix?: Record<string, { mode: string; cx: number; cy: number; zoom: number; fons?: string }> };
            const act = v.encaix?.[o.format] ?? { mode: "retall", cx: 0.5, cy: 0.5, zoom: 1 };
            v.encaix = { ...(v.encaix ?? {}), [o.format]: { ...act, ...(o.mode ? { mode: o.mode } : {}), ...(o.cx !== undefined ? { cx: o.cx } : {}), ...(o.cy !== undefined ? { cy: o.cy } : {}), ...(o.zoom !== undefined ? { zoom: o.zoom } : {}), ...(o.fons ? { fons: o.fons } : {}) } };
          }),
        );
        break;
      }
      case "transform_format": {
        const c = clip(o.clipId);
        if (!("transform" in c)) falla("aquest clip no té transformació");
        sobreVista((x) =>
          actualitzaClip(x, o.clipId, (cl) => {
            const v = cl as { transformPerFormat?: Record<string, Record<string, number>> };
            const act = v.transformPerFormat?.[o.format] ?? {};
            const nou = { ...act, ...(o.x !== undefined ? { x: o.x } : {}), ...(o.y !== undefined ? { y: o.y } : {}), ...(o.escala !== undefined ? { escala: o.escala } : {}) };
            v.transformPerFormat = { ...(v.transformPerFormat ?? {}), [o.format]: nou };
          }),
        );
        break;
      }
      case "disposicio":
        o.clipIds.forEach(clip);
        sobreVista((x) =>
          aplicaDisposicio(x, o.clipIds, o.disposicio, format(), (rid) => {
            const r = rid ? ctx.recursos.get(rid) : null;
            return { w: r?.amplada || 1920, h: r?.alcada || 1080 };
          }, o.opcio),
        );
        break;
      case "separar_audio": {
        clip(o.clipId);
        let audioId: string | null = null;
        sobreVista((x) => {
          const r = separaAudio(x, o.clipId);
          audioId = r.audioId;
          return r.e;
        });
        ids.clipId = audioId;
        break;
      }
      case "enllacar_clips":
        o.clipIds.forEach(clip);
        sobreVista((x) => enllacaClips(x, o.clipIds));
        break;
      case "desenllacar_clips":
        o.clipIds.forEach(clip);
        sobreVista((x) => desenllacaClips(x, o.clipIds));
        break;

      // ── Transicions, efectes, fotogrames clau ──
      case "posar_transicio": {
        clip(o.clipA);
        if (!esTransicioRef(o.tipus)) falla(`transició desconeguda «${o.tipus}» (consulta cataleg_altaveu)`);
        let id: string | null = null;
        sobreVista((x) => {
          const r = posaTransicio(x, o.clipA, o.tipus as TransicioRef, o.durada);
          id = r.id;
          return r.e;
        });
        if (!id) falla("només es pot posar una transició entre dos clips consecutius de la pista principal");
        ids.transicioId = id;
        break;
      }
      case "treure_transicio": {
        const v = vista();
        const t = o.id ? v.transicions.find((x) => x.id === o.id) : o.clipA ? v.transicions.find((x) => x.clipA === o.clipA) : undefined;
        if (!t) falla("transició no trobada (dona `id` o `clipA`)");
        sobreVista((x) => treuTransicio(x, t!.id));
        break;
      }
      case "durada_transicio":
        if (!vista().transicions.some((x) => x.id === o.id)) falla(`la transició ${o.id} no existeix`);
        sobreVista((x) => duradaTransicio(x, o.id, o.durada));
        break;
      case "afegir_efecte": {
        clip(o.clipId);
        if (!esEfecteRef(o.efecte)) falla(`efecte desconegut «${o.efecte}» (consulta cataleg_altaveu)`);
        let inst: string | null = null;
        sobreVista((x) => {
          const r = afegeixEfecte(x, o.clipId, o.efecte as EfecteRef, o.params as Record<string, ValorParam> | undefined);
          inst = r.instancia;
          return r.e;
        });
        if (!inst) falla("aquest efecte no s'aplica a aquest tipus de clip");
        ids.instancia = inst;
        break;
      }
      case "canviar_efecte": {
        const c = clip(o.clipId);
        if (!efecteDe(c, o.instancia)) falla(`el clip no té l'efecte ${o.instancia}`);
        sobreVista((x) => canviaEfecte(x, o.clipId, o.instancia, { params: o.params as Record<string, ValorParam> | undefined, actiu: o.actiu }));
        break;
      }
      case "treure_efecte": {
        const c = clip(o.clipId);
        if (!efecteDe(c, o.instancia)) falla(`el clip no té l'efecte ${o.instancia}`);
        sobreVista((x) => treuEfecte(x, o.clipId, o.instancia));
        break;
      }
      case "reordenar_efecte":
        clip(o.clipId);
        sobreVista((x) => reordenaEfecte(x, o.clipId, o.instancia, o.dir));
        break;
      case "fotograma_clau": {
        const c = clip(o.clipId);
        if (o.t > duradaClip(c) + 1e-3) falla(`t=${o.t} és relatiu al clip i supera la seva durada (${duradaClip(c)})`);
        sobreVista((x) => posaKeyframe(x, o.clipId, o.prop, o.t, o.valor, o.bezier ? "bezier" : (o.interp as Interpolacio | undefined)));
        if (o.bezier) sobreVista((x) => posaEasingKeyframe(x, o.clipId, o.prop, o.t, o.bezier!));
        break;
      }
      case "treure_fotograma_clau":
        clip(o.clipId);
        sobreVista((x) => treuKeyframe(x, o.clipId, o.prop, o.t));
        break;

      // ── Textos i gràfics ──
      case "afegir_text": {
        if (o.pistaId && pista(o.pistaId).tipus !== "grafics") falla("la pista ha de ser de gràfics");
        const c = nouClipText(o.text, o.inici, o.durada, format(), {
          ...(o.funcio ? { funcio: o.funcio } : {}),
          ...(o.ampladaMax !== undefined ? { ampladaMax: o.ampladaMax } : {}),
          ...(o.animEntrada !== undefined ? { animEntrada: o.animEntrada as never } : {}),
          ...(o.animSortida !== undefined ? { animSortida: o.animSortida as never } : {}),
        });
        if (o.estil) Object.assign(c.estil, o.estil);
        if (o.x !== undefined) c.transform.x = o.x;
        if (o.y !== undefined) c.transform.y = o.y;
        if (o.escala !== undefined) c.transform.escala = o.escala;
        sobreVista((x) => afegeixGrafic(x, c, o.pistaId));
        ids.clipId = c.id;
        break;
      }
      case "editar_text": {
        const c = clip(o.clipId);
        if (c.tipus !== "text") falla("el clip no és un text");
        sobreVista((x) =>
          actualitzaClip(x, o.clipId, (cl) => {
            if (cl.tipus !== "text") return;
            if (o.text !== undefined) {
              cl.text = o.text;
              delete cl.trams;
            }
            if (o.funcio) cl.funcio = o.funcio;
            if (o.estil) Object.assign(cl.estil, o.estil);
            if (o.ampladaMax !== undefined) cl.ampladaMax = o.ampladaMax;
          }),
        );
        break;
      }
      case "text_ric": {
        const c = clip(o.clipId);
        if (c.tipus !== "text") falla("el clip no és un text");
        if (o.estilRic !== undefined) sobreVista((x) => posaEstilRic(x, o.clipId, o.estilRic as never));
        if (o.animLletra !== undefined) sobreVista((x) => posaAnimLletra(x, o.clipId, o.animLletra as never));
        if (o.cami !== undefined) sobreVista((x) => posaCamiText(x, o.clipId, o.cami as never));
        break;
      }
      case "afegir_retol": {
        const reg = o.regidorId ? ctx.regidors?.find((r) => r.id === o.regidorId) : undefined;
        if (o.regidorId && !reg && !o.nom) falla(`regidor ${o.regidorId} desconegut: dona el nom`);
        const nom = o.nom ?? reg?.nom;
        if (!nom) falla("cal el nom del rètol");
        const f = format();
        const durada = o.durada ?? 4;
        const c: ClipRetol = {
          id: nouId("r"),
          tipus: "retol",
          inici: o.inici,
          durada,
          regidorId: o.regidorId ?? null,
          nom: nom!,
          ...(o.linia2 ?? reg?.linia2 ? { linia2: o.linia2 ?? reg?.linia2 } : {}),
          color: o.color ?? reg?.color ?? "#64748B",
          plantilla: o.plantilla ?? "barra",
          posicio: { [f]: o.x !== undefined && o.y !== undefined ? { x: o.x, y: o.y } : posicioRetolDefecte(f) },
        };
        sobreVista((x) => insereixClip(x, c, { pistaId: pistaGraficsLliure(x, o.inici, durada), t: o.inici }));
        if (!trobaClip(vista(), c.id)) falla("no s'ha pogut afegir el rètol (límit de pistes)");
        ids.clipId = c.id;
        break;
      }
      case "afegir_capa": {
        let c;
        try {
          c = nouClipCapa(o.capa, format(), o.inici, { props: o.props, durada: o.durada, x: o.x, y: o.y, nom: o.nom });
        } catch {
          falla(`tipus de capa desconegut «${o.capa}» (consulta cataleg_altaveu)`);
        }
        const err = validaPropsCapa(o.capa, c!.props);
        if (err) falla(`props no vàlides: ${err}`);
        sobreVista((x) => afegeixGrafic(x, c!));
        ids.clipId = c!.id;
        break;
      }
      case "props_capa": {
        const c = clip(o.clipId);
        if (c.tipus !== "capa") falla("el clip no és una capa gràfica");
        const err = validaPropsCapa((c as { capa: string }).capa, { ...(c as { props: Record<string, unknown> }).props, ...o.props });
        if (err) falla(`props no vàlides: ${err}`);
        sobreVista((x) => actualitzaPropsCapa(x, o.clipId, o.props));
        break;
      }
      case "afegir_adhesiu": {
        if (!o.emoji && !o.recursId) falla("cal `emoji` o `recursId` (imatge)");
        if (o.recursId && recurs(o.recursId).tipus !== "IMATGE") falla("l'adhesiu ha de ser una imatge");
        const c: ClipAdhesiu = {
          id: nouId("a"),
          tipus: "adhesiu",
          inici: o.inici,
          durada: o.durada,
          ...(o.emoji ? { emoji: o.emoji } : { recursId: o.recursId }),
          transform: { ...transformDefecte(), x: o.x ?? 0.5, y: o.y ?? 0.5, escala: o.escala ?? 1 },
          animEntrada: { id: "pop", durada: 0.3 },
          animSortida: { id: "fosa", durada: 0.25 },
        };
        sobreVista((x) => insereixClip(x, c, { pistaId: pistaGraficsLliure(x, o.inici, o.durada), t: o.inici }));
        ids.clipId = c.id;
        break;
      }
      case "afegir_color": {
        const p = pistaPrincipal(vista());
        if (!p) falla("no hi ha pista principal");
        const c: ClipColor = { id: nouId("c"), tipus: "color", inici: 0, durada: o.durada, color: o.color, ...(o.color2 ? { color2: o.color2 } : {}) };
        sobreVista((x) => insereixClip(x, c, { pistaId: p!.id, t: o.t ?? MOLT_TARD }));
        ids.clipId = c.id;
        break;
      }

      // ── Subtítols ──
      case "subtitols":
        sobreVista((x) =>
          actualitzaEdicio(x, (e) => {
            const s = e.subtitols;
            if (o.plantilla && o.plantilla !== s.plantilla) {
              const p = subtitolsV2DePlantilla(o.plantilla, e.formatPrincipal);
              s.plantilla = o.plantilla;
              s.estil = p.estil;
              s.maxLinies = p.maxLinies;
              s.paraulesPerGrup = p.paraulesPerGrup;
              s.posicioY = { ...s.posicioY, ...p.posicioY };
            }
            if (o.activat !== undefined) s.activat = o.activat;
            if (o.maxCaractersLinia !== undefined) s.maxCaractersLinia = o.maxCaractersLinia;
            if (o.maxLinies !== undefined) s.maxLinies = o.maxLinies;
            if (o.paraulesPerGrup !== undefined) s.paraulesPerGrup = o.paraulesPerGrup;
            if (o.posicioY !== undefined) s.posicioY = { ...s.posicioY, [e.formatPrincipal]: o.posicioY };
            if (o.estil) Object.assign(s.estil, o.estil);
          }),
        );
        break;
      case "regenerar_subtitols":
        sobreVista((x) => regeneraSubtitols(x, ctx.transcripcions, o.conservarManuals ?? true));
        break;
      case "editar_linia_subtitol":
        if (!vista().subtitols.linies.some((l) => l.id === o.liniaId)) falla(`la línia ${o.liniaId} no existeix`);
        sobreVista((x) => corregeixLinia(x, o.liniaId, o.text));
        break;
      case "eliminar_linies_subtitol": {
        const set = new Set(o.liniaIds);
        sobreVista((x) =>
          actualitzaEdicio(x, (e) => {
            e.subtitols.linies = e.subtitols.linies.filter((l) => !set.has(l.id));
          }),
        );
        break;
      }
      case "afegir_linia_subtitol": {
        if (!(o.fi > o.inici)) falla("`fi` ha de ser més gran que `inici`");
        if (o.clipId) clip(o.clipId);
        const l: LiniaSubtitolV2 = { id: nouId("l"), inici: o.inici, fi: o.fi, text: o.text, manual: true, ...(o.clipId ? { clipId: o.clipId } : {}), ...(o.parlant ? { parlant: o.parlant } : {}) };
        sobreVista((x) => importaSubtitols(x, [l]));
        ids.liniaId = l.id;
        break;
      }
      case "importar_subtitols": {
        const c = o.clipId ? clip(o.clipId) : null;
        const cues = parseSubtitols(o.contingut);
        if (!cues.length) falla("no s'ha trobat cap subtítol al contingut (SRT o WebVTT)");
        const linies = liniesDeCues(cues, { clip: c, desplacament: o.desplacament });
        sobreVista((x) => importaSubtitols(x, linies, { substitueix: o.substitueix, clipId: o.clipId ?? null }));
        ids.linies = String(linies.length);
        break;
      }

      // ── Edició per text ──
      case "eliminar_paraules": {
        const c = clip(o.clipId);
        if (!esClipAmbTram(c)) falla("el clip no és de vídeo o àudio");
        const paraules = paraulesDelClip(c, ctx.transcripcions);
        if (!paraules.length) falla("el clip no té transcripció (no es poden triar paraules)");
        let esborra = o.indexs ?? [];
        if (o.text) {
          const trobats = indexsDeText(paraules, o.text, o.totes);
          if (!trobats.length) falla(`no s'ha trobat «${o.text}» a les paraules del clip`);
          esborra = [...esborra, ...trobats];
        }
        if (!esborra.length) falla("cal `indexs` o `text`");
        const fora = esborra.filter((k) => k >= paraules.length);
        if (fora.length) falla(`índexs fora de rang (el clip té ${paraules.length} paraules): ${fora.join(", ")}`);
        sobreVista((x) => eliminaParaules(x, { [o.clipId]: { paraules, esborra } }, { arrossega: o.arrossega }));
        ids.paraules = esborra.map((k) => paraules[k].t);
        break;
      }
      case "treure_trams": {
        const c = clip(o.clipId);
        if (!esClipAmbTram(c)) falla("el clip no és de vídeo o àudio");
        sobreVista((x) => treuTrams(x, { [o.clipId]: o.trams.map(([a, b]) => [Math.min(a, b), Math.max(a, b)] as [number, number]) }, { arrossega: o.arrossega }));
        break;
      }
      case "treure_silencis": {
        (o.clipIds ?? []).forEach(clip);
        const opS = { llindarDb: o.llindarDb ?? SILENCIS_DEFECTE.llindarDb, minDurada: o.minDurada ?? SILENCIS_DEFECTE.minDurada, marge: o.marge ?? SILENCIS_DEFECTE.marge };
        const sil = silencisPerRecurs(vista(), ctx, opS);
        if (!Object.keys(sil).length) avisos.push(`Operació ${i}: cap mitjà té l'ona ni la parla calculades (encara s'estan preparant?)`);
        sobreVista((x) => treuSilencis(x, sil, { clipIds: o.clipIds }));
        break;
      }
      case "treure_crosses":
        (o.clipIds ?? []).forEach(clip);
        if (o.llista) sobreVista((x) => posaCrosses(x, o.llista!));
        sobreVista((x) => treuCrosses(x, ctx.transcripcions, { clipIds: o.clipIds }));
        break;
      case "muntar_cites": {
        o.cites.forEach((q) => {
          recurs(q.recursId);
          if (!(q.fi > q.inici)) falla("cada cita necessita fi > inici");
        });
        let r: { sequenciaId: string | null; clipIds: string[] } = { sequenciaId: null, clipIds: [] };
        sobreVista((x) => {
          const m = muntaCites(x, o.cites, { desti: o.desti, nom: o.nom, marge: o.marge, tipusDe: (id) => ctx.recursos.get(id)?.tipus ?? null, transcripcions: ctx.transcripcions });
          r = m;
          return m.e;
        });
        if (!r.clipIds.length) falla("no s'ha pogut muntar cap cita (mitjans d'àudio o límit de seqüències)");
        ids.sequenciaId = r.sequenciaId;
        ids.clipIds = r.clipIds;
        break;
      }
      case "transparencia":
        sobreVista((x) => posaTransparencia(x, { ...(o.marcaTalls !== undefined ? { marcaTalls: o.marcaTalls } : {}), ...(o.avisos !== undefined ? { avisos: o.avisos } : {}) }));
        break;

      // ── Àudio ──
      case "pista_audio": {
        const p = pista(o.pistaId);
        if (p.tipus !== "audio") falla("la pista no és d'àudio");
        const canvi: Parameters<typeof actualitzaPistaAudio>[2] = {};
        if (o.volum !== undefined) canvi.volum = o.volum;
        if (o.pan !== undefined) canvi.pan = o.pan;
        if (o.silenciada !== undefined) canvi.silenciada = o.silenciada;
        if (o.solo !== undefined) canvi.solo = o.solo;
        if (o.fosCreuat !== undefined) canvi.fosCreuat = o.fosCreuat;
        sobreVista((x) => actualitzaPistaAudio(x, o.pistaId, canvi));
        break;
      }
      case "ducking":
        sobreVista((x) =>
          actualitzaEdicio(x, (e) => {
            if (o.activat !== undefined) e.ducking.activat = o.activat;
            if (o.reduccio !== undefined) e.ducking.reduccio = o.reduccio;
            if (o.atac !== undefined) e.ducking.atac = o.atac;
            if (o.alliberament !== undefined) e.ducking.alliberament = o.alliberament;
          }),
        );
        break;
      case "ajust_ducking":
        sobreVista((x) => (o.db === null ? treuAjustDucking(x, o.t) : posaAjustDucking(x, o.t, o.db)));
        break;
      case "sonoritat":
        if (o.plataforma !== undefined) sobreVista((x) => aplicaPlataforma(x, o.plataforma ?? null));
        if (o.lufs !== undefined || o.picMaxim !== undefined || o.normalitzar !== undefined || o.limitador !== undefined) {
          sobreVista((x) => posaObjectiuSonoritat(x, { lufs: o.lufs, picMaxim: o.picMaxim, normalitzar: o.normalitzar, limitador: o.limitador }));
        }
        break;
      case "afegir_musica": {
        const r = recurs(o.recursId);
        if (r.tipus === "IMATGE") falla("la música ha de ser un mitjà d'àudio o vídeo");
        const c = clipDeRecurs({ ...r, tipus: "AUDIO" }, { principal: false, entrada: o.entrada, sortida: o.sortida, rolAudio: "musica" });
        if (c.tipus !== "audio") falla("no s'ha pogut crear el clip d'àudio");
        if (c.tipus === "audio") {
          if (o.volum !== undefined) c.audio.volum = o.volum;
          c.audio.fosaEntrada = o.fosaEntrada ?? 1;
          c.audio.fosaSortida = o.fosaSortida ?? 2;
        }
        const pistaId = vista().pistes.find((p) => p.tipus === "audio" && p.rol === "musica" && !p.bloquejada)?.id ?? null;
        sobreVista((x) => insereixClip(x, c, { pistaId, t: o.inici ?? 0 }));
        if (!trobaClip(vista(), c.id)) falla("no s'ha pogut afegir la música");
        if (o.ducking !== false) sobreVista((x) => actualitzaEdicio(x, (e) => void (e.ducking.activat = true)));
        ids.clipId = c.id;
        break;
      }
      case "efecte_audio": {
        let id: string | null = null;
        sobreVista((x) => {
          const r = afegeixEfecteAudio(x, o.canal, o.efecte, o.params as Record<string, ValorParam> | undefined);
          id = r.id;
          return r.e;
        });
        if (!id) falla("canal inexistent o l'efecte no és d'àudio");
        ids.instancia = id;
        break;
      }

      // ── Color ──
      case "color_clip": {
        clip(o.clipId);
        if (!esEfecteRef(o.efecte)) falla(`efecte desconegut «${o.efecte}»`);
        let inst: string | null = null;
        sobreVista((x) => {
          const r = posaParamsColor(x, o.clipId, o.efecte, o.params as Record<string, ValorParam>, { actiu: o.actiu });
          inst = r.instancia;
          return r.e;
        });
        if (!inst) falla("aquest efecte no s'aplica a aquest clip");
        ids.instancia = inst;
        break;
      }
      case "capa_ajust": {
        for (const x of o.efectes ?? []) if (!esEfecteRef(x.efecte)) falla(`efecte desconegut «${x.efecte}»`);
        let id: string | null = null;
        sobreVista((x) => {
          const r = creaCapaAjust(x, o.t, o.durada, (o.efectes ?? []).map((q) => ({ efecte: q.efecte, params: (q.params ?? {}) as Record<string, ValorParam> })));
          id = r.id;
          return r.e;
        });
        if (!id) falla("no s'ha pogut crear la capa d'ajust (límit de pistes)");
        ids.clipId = id;
        break;
      }
      case "fusio":
        clip(o.clipId);
        sobreVista((x) => posaFusio(x, o.clipId, o.mode));
        break;

      // ── Projecte ──
      case "formats": {
        const fs = o.formats ?? full.formats;
        const principal = o.principal ?? (fs.includes(full.formatPrincipal) ? full.formatPrincipal : fs[0]);
        full = actualitzaEdicio(full, (e) => {
          e.formats = Array.from(new Set([principal, ...fs]));
          e.formatPrincipal = principal;
        });
        break;
      }
      case "marca":
        full = actualitzaEdicio(full, (e) => {
          if (o.logo !== undefined) e.marca.logo = o.logo;
          if (o.intro !== undefined) e.marca.intro = o.intro;
          if (o.outro !== undefined) e.marca.outro = o.outro;
        });
        break;
      case "publicacio":
        full = actualitzaEdicio(full, (e) => {
          e.publicacio = { text: o.text, enllacAlMoment: o.enllacAlMoment ?? e.publicacio?.enllacAlMoment ?? false };
        });
        break;
      case "propietats_edicio":
        full = actualitzaEdicio(full, (e) => {
          if (o.fons) e.fons = o.fons;
          if (o.fps) e.fps = o.fps;
          if (o.nomPrincipal !== undefined) e.nomPrincipal = o.nomPrincipal;
          if (o.barraProgres) Object.assign(e.barraProgres, o.barraProgres);
        });
        break;
      case "afegir_marcador": {
        let id = "";
        sobreVista((x) => {
          const r = afegeixMarcador(x, o.t, { nom: o.nom, tipus: o.tipus, color: o.color, nota: o.nota, durada: o.durada });
          id = r.id;
          return r.e;
        });
        ids.marcadorId = id;
        break;
      }
      case "editar_marcador": {
        if (!vista().marcadors.some((m) => m.id === o.id)) falla(`el marcador ${o.id} no existeix`);
        const canvi: Parameters<typeof actualitzaMarcador>[2] = {};
        if (o.t !== undefined) canvi.t = o.t;
        if (o.nom !== undefined) canvi.nom = o.nom;
        if (o.tipus !== undefined) canvi.tipus = o.tipus;
        if (o.color !== undefined) canvi.color = o.color;
        if (o.nota !== undefined) canvi.nota = o.nota;
        if (o.durada !== undefined) canvi.durada = o.durada;
        sobreVista((x) => actualitzaMarcador(x, o.id, canvi));
        break;
      }
      case "eliminar_marcador":
        if (!vista().marcadors.some((m) => m.id === o.id)) falla(`el marcador ${o.id} no existeix`);
        sobreVista((x) => eliminaMarcador(x, o.id));
        break;
      case "afegir_pista": {
        let id: string | null = null;
        sobreVista((x) => {
          const r = afegeixPista(x, o.tipus, { rol: o.rol, nom: o.nom });
          id = r.pistaId;
          return r.e;
        });
        if (!id) falla("s'ha arribat al límit de pistes d'aquest tipus");
        ids.pistaId = id;
        break;
      }
      case "eliminar_pista": {
        const p = pista(o.pistaId);
        if (p.tipus === "video" && p.principal) falla("no es pot eliminar la pista principal");
        sobreVista((x) => eliminaPista(x, o.pistaId));
        break;
      }
      case "propietats_pista":
        pista(o.pistaId);
        sobreVista((x) =>
          actualitzaPista(x, o.pistaId, (p) => {
            if (o.nom !== undefined) p.nom = o.nom;
            if (o.oculta !== undefined) p.oculta = o.oculta;
            if (o.bloquejada !== undefined) p.bloquejada = o.bloquejada;
            if (o.silenciada !== undefined) p.silenciada = o.silenciada;
            if (o.solo !== undefined) p.solo = o.solo;
          }),
        );
        break;

      // ── Seqüències ──
      case "activar_sequencia":
        sequencia(o.sequenciaId);
        actiu = o.sequenciaId;
        break;
      case "crear_sequencia": {
        const r = creaSequencia(full, { nom: o.nom, tipus: o.tipus, format: o.format });
        if (r.e === full) falla("s'ha arribat al límit de seqüències");
        full = r.e;
        ids.sequenciaId = r.id;
        if (o.activar) actiu = r.id;
        break;
      }
      case "renomenar_sequencia":
        if (o.sequenciaId === SEQUENCIA_PRINCIPAL) full = actualitzaEdicio(full, (e) => void (e.nomPrincipal = o.nom));
        else {
          sequencia(o.sequenciaId);
          full = renomenaSequencia(full, o.sequenciaId, o.nom);
        }
        break;
      case "duplicar_sequencia": {
        sequencia(o.sequenciaId);
        const r = duplicaSequencia(full, o.sequenciaId);
        if (!r.id) falla("no s'ha pogut duplicar (límit de seqüències?)");
        full = r.e;
        ids.sequenciaId = r.id;
        break;
      }
      case "eliminar_sequencia":
        if (o.sequenciaId === SEQUENCIA_PRINCIPAL) falla("no es pot eliminar la seqüència principal");
        sequencia(o.sequenciaId);
        full = eliminaSequencia(full, o.sequenciaId);
        if (actiu === o.sequenciaId) actiu = SEQUENCIA_PRINCIPAL;
        break;
      case "niar_clips": {
        o.clipIds.forEach(clip);
        let r: { sequenciaId: string | null; clipId: string | null } = { sequenciaId: null, clipId: null };
        sobreVista((x) => {
          const n = niaSeleccio(x, o.clipIds, o.nom);
          r = n;
          return n.e;
        });
        if (!r.sequenciaId) falla("no s'han pogut niar els clips (han de ser de la mateixa pista i consecutius?)");
        ids.sequenciaId = r.sequenciaId;
        ids.clipId = r.clipId;
        break;
      }
      case "desniar": {
        const c = clip(o.clipId);
        if (c.tipus !== "sequencia") falla("el clip no és una seqüència niada");
        let nous: string[] = [];
        sobreVista((x) => {
          const r = desniar(x, o.clipId);
          nous = r.nous;
          return r.e;
        });
        ids.nous = nous;
        break;
      }
    }

    const canvi = canonica(full) !== abans || o.op === "activar_sequencia";
    if (!canvi) avisos.push(`Operació ${i} («${o.op}»): no ha canviat res`);
    resultats.push({ i, op: o.op, canvi, ...(Object.keys(ids).length ? { ids } : {}) });
  });

  return { e: full, resultats, avisos, sequenciaActiva: actiu };
}

function efecteDe(c: Clip, instancia: string): boolean {
  const llistes: Array<Array<{ id: string }> | undefined> = [];
  if ("efectes" in c) llistes.push(c.efectes as Array<{ id: string }> | undefined);
  if ("audio" in c && c.audio) llistes.push(c.audio.efectes);
  return llistes.some((l) => l?.some((x) => x.id === instancia));
}

// ─── Resum llegible ───────────────────────────────────────────────────────────

const r2 = (t: number) => Math.round(t * 100) / 100;

export interface OpcionsResum {
  /** Línies de subtítol a incloure (per defecte 60) */
  maxLinies?: number;
  /** Paraules (amb índex) dels clips de la pista principal, per a `eliminar_paraules` */
  paraules?: boolean;
  transcripcions?: Transcripcions;
  /** Noms dels recursos */
  nomsRecursos?: Map<string, string>;
}

function resumClip(c: Clip, noms?: Map<string, string>): Record<string, unknown> {
  const base: Record<string, unknown> = { id: c.id, tipus: c.tipus, inici: r2(c.inici), fi: r2(fiClip(c)), durada: r2(duradaClip(c)) };
  if (c.nom) base.nom = c.nom;
  if (c.grupId) base.enllac = c.grupId;
  if (c.ranura) base.ranura = c.ranura;
  if (esClipAmbTram(c)) {
    base.tram = [r2(c.entrada), r2(c.sortida)];
    if (c.recursId) base.recurs = noms?.get(c.recursId) ? `${c.recursId} (${noms.get(c.recursId)})` : c.recursId;
    if ((c.velocitat ?? 1) !== 1) base.velocitat = c.velocitat;
    if (c.rampa?.length) base.rampa = c.rampa;
    if (c.revers) base.revers = true;
    if ("sequenciaId" in c) base.sequenciaId = c.sequenciaId;
  }
  if ("recursId" in c && c.recursId && !esClipAmbTram(c)) base.recurs = c.recursId;
  if (c.tipus === "fotograma") base.tRecurs = c.tRecurs;
  if (c.tipus === "text") Object.assign(base, { text: c.text, funcio: c.funcio, estil: { font: c.estil.font, mida: c.estil.mida, color: c.estil.color }, pos: [r2(c.transform.x), r2(c.transform.y)], anim: [c.animEntrada?.id ?? null, c.animSortida?.id ?? null] });
  if (c.tipus === "retol") Object.assign(base, { nom: c.nom, linia2: c.linia2, color: c.color, plantilla: c.plantilla, regidorId: c.regidorId ?? undefined });
  if (c.tipus === "adhesiu") Object.assign(base, { emoji: c.emoji ?? undefined });
  if (c.tipus === "capa") Object.assign(base, { capa: c.capa, props: c.props });
  if (c.tipus === "color") Object.assign(base, { color: c.color, color2: c.color2 ?? undefined });
  if ("transform" in c && c.transform && c.tipus !== "text") {
    const t = c.transform;
    if (t.x !== 0.5 || t.y !== 0.5 || t.escala !== 1 || t.rotacio || t.opacitat !== 1) base.transform = { x: r2(t.x), y: r2(t.y), escala: r2(t.escala), rotacio: t.rotacio, opacitat: t.opacitat };
  }
  if ("encaix" in c && c.encaix && Object.keys(c.encaix).length) base.encaix = c.encaix;
  if ("efectes" in c && c.efectes?.length) base.efectes = c.efectes.map((x) => ({ id: x.id, efecte: x.efecte, params: x.params, ...(x.actiu ? {} : { actiu: false }) }));
  if ("audio" in c && c.audio) {
    const a = c.audio;
    const au: Record<string, unknown> = {};
    if (a.silenciat) au.silenciat = true;
    if (a.volum) au.volum = a.volum;
    if (a.fosaEntrada || a.fosaSortida) au.foses = [a.fosaEntrada, a.fosaSortida];
    if (a.rol !== "veu") au.rol = a.rol;
    if (a.efectes?.length) au.efectes = a.efectes.map((x) => ({ id: x.id, efecte: x.efecte }));
    if (Object.keys(au).length) base.audio = au;
  }
  if (c.keyframes && Object.keys(c.keyframes).length) base.fotogramesClau = Object.fromEntries(Object.entries(c.keyframes).map(([k, v]) => [k, v.map((f) => [r2(f.t), r2(f.v), f.interp])]));
  if ("fusio" in c && c.fusio && c.fusio !== "normal") base.fusio = c.fusio;
  return base;
}

/** Temps de línia de temps d'un instant del recurs dins d'un clip amb tram */
function aLinia(c: Clip, t: number): number {
  if (!esClipAmbTram(c)) return t;
  return c.inici + (t - c.entrada) / (c.velocitat || 1);
}

/**
 * Resum compacte i llegible per a un LLM de la seqüència activa: pistes amb els
 * clips (temps de línia de temps i tram del recurs), transicions, subtítols (amb
 * el temps a la línia de temps), àudio, marcadors i metadades.
 */
export function resumEdicio(e0: Edicio, sequenciaId: string = SEQUENCIA_PRINCIPAL, op: OpcionsResum = {}): Record<string, unknown> {
  const e = sequenciaId !== SEQUENCIA_PRINCIPAL && trobaSequencia(e0, sequenciaId) ? vistaSequencia(e0, sequenciaId) : e0;
  const clipsPerId = new Map(totsElsClips(e).map((x) => [x.clip.id, x.clip]));
  const maxL = op.maxLinies ?? 60;
  const linies = e.subtitols.linies.map((l) => {
    const c = l.clipId ? clipsPerId.get(l.clipId) : undefined;
    return { id: l.id, clipId: l.clipId ?? null, t: c ? [r2(aLinia(c, l.inici)), r2(aLinia(c, l.fi))] : [r2(l.inici), r2(l.fi)], text: l.text, ...(l.manual ? { manual: true } : {}) };
  });
  const out: Record<string, unknown> = {
    sequenciaActiva: sequenciaId,
    formatPrincipal: e.formatPrincipal,
    formats: e.formats,
    fps: e.fps,
    durada: r2(duradaProjecte(e)),
    fons: e.fons,
    sequencies: [{ id: SEQUENCIA_PRINCIPAL, nom: e0.nomPrincipal ?? "Principal" }, ...(e0.sequencies ?? []).map((q) => ({ id: q.id, nom: q.nom, tipus: q.tipus }))],
    pistes: e.pistes.map((p) => ({
      id: p.id,
      nom: p.nom,
      tipus: p.tipus,
      ...(p.tipus === "video" && p.principal ? { principal: true } : {}),
      ...(p.tipus === "audio" ? { rol: p.rol, volum: p.volum, ...(p.efectes?.length ? { efectes: p.efectes.map((x) => x.efecte) } : {}) } : {}),
      ...(p.oculta ? { oculta: true } : {}),
      ...(p.bloquejada ? { bloquejada: true } : {}),
      ...(p.silenciada ? { silenciada: true } : {}),
      ...(p.solo ? { solo: true } : {}),
      clips: (p.clips as Clip[]).map((c) => resumClip(c, op.nomsRecursos)),
    })),
    transicions: e.transicions.map((t) => ({ id: t.id, clipA: t.clipA, clipB: t.clipB, tipus: t.tipus, durada: t.durada })),
    subtitols: {
      activat: e.subtitols.activat,
      plantilla: e.subtitols.plantilla,
      maxCaractersLinia: e.subtitols.maxCaractersLinia,
      maxLinies: e.subtitols.maxLinies,
      total: linies.length,
      linies: linies.slice(0, maxL),
      ...(linies.length > maxL ? { mesLinies: linies.length - maxL } : {}),
    },
    ducking: { activat: e.ducking.activat, reduccio: e.ducking.reduccio, ...(e.ducking.ajustos?.length ? { ajustos: e.ducking.ajustos } : {}) },
    audioMaster: e.audioMaster,
    marcadors: e.marcadors.map((m) => ({ id: m.id, t: m.t, nom: m.nom, tipus: m.tipus, ...(m.nota ? { nota: m.nota } : {}), ...(m.durada ? { durada: m.durada } : {}) })),
    marca: e.marca,
    barraProgres: e.barraProgres.activat ? e.barraProgres : undefined,
    publicacio: e0.publicacio ?? null,
    transparencia: e0.transparencia ?? null,
  };
  if (op.paraules && op.transcripcions) {
    const p = pistaPrincipal(e);
    out.paraules = (p?.clips ?? [])
      .map((c) => ({ clipId: c.id, ws: paraulesDelClip(c as Clip, op.transcripcions!) }))
      .filter((x) => x.ws.length)
      .map((x) => ({ clipId: x.clipId, text: x.ws.map((w) => `${w.i}:${w.t}`).join(" ") }));
  }
  return out;
}

/** Guia compacta de les operacions (nom i camps; «?» = opcional) per a la IA */
export function guiaOperacions(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const s of OPERACIONS) {
    const shape = s.shape as Record<string, z.ZodTypeAny>;
    out[shape.op instanceof z.ZodLiteral ? String(shape.op.value) : "?"] = Object.entries(shape)
      .filter(([k]) => k !== "op")
      .map(([k, v]) => `${k}${v.isOptional() ? "?" : ""}`)
      .join(", ");
  }
  return out;
}
