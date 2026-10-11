/**
 * Altaveu v2 — esquema de l'edició d'un projecte (`VideoProjecte.edicio`):
 * tipus, validació zod, normalització, edicions per defecte i migració des de
 * la V1. CONTRACTE de la Fase 0 (docs/altaveu/v2-pla.md §5): només el modifica
 * qui coordina. Pur: importable al client i al servidor.
 *
 * Temps:
 *   - Línia de temps (`inici`, `durada`, `t` dels fotogrames clau): segons de la
 *     sortida, 3 decimals. Els fotogrames clau són relatius a l'inici del clip.
 *   - Recurs (`entrada`, `sortida`, `tRecurs`): temps de l'ORIGEN (segons del
 *     ple per als trossos de ple). Fitxer = tRecurs − recurs.fitxerOffset.
 *   - Durada a la línia de temps d'un clip de mitjà: (sortida − entrada) / velocitat.
 * Posicions normalitzades 0-1 del quadre de sortida; mides tipogràfiques en px
 * sobre el costat curt de 1080 (escalaFormat).
 */

import { z } from "zod";
import {
  DURADA_MAX,
  ENQUADRE_DEFECTE,
  ESTIL_GANXO,
  FORMATS,
  FORMAT_LIST,
  PLANTILLES_SUBTITOLS,
  arrodoneix,
  canonic,
  canvisDeParlant,
  colorSchema,
  estilTextSchema,
  generarLinies,
  intervalASortida,
  nouId,
  paraulesDelRang,
  posicioGanxoDefecte,
  posicioRetolDefecte,
  type BarraProgres,
  type Enquadre,
  type EstilText,
  type FontId,
  type FormatClip,
  type LiniaSubtitol,
  type PlantillaRetol,
  type PlantillaSubtitolsId,
  type RegidorRetol,
  type SegmentContext,
  type TipusRecurs,
} from "./base";
import {
  ANIMACIO_IDS,
  DISPOSICIONS,
  EFECTE_IDS,
  INTERPOLACIO_IDS,
  TRANSICIONS,
  TRANSICIO_IDS,
  transformPerCaixa,
  type AnimacioTextId,
  type EfecteId,
  type PlantillaSistemaId,
  type TransicioId,
} from "./cataleg";
import { duradaClip, duradaProjecte, fiClip } from "./temps";

export type Segons = number;
export type ValorParam = number | string | boolean;

/** Durada màxima del projecte (s): ALTAVEU_MAX_DURADA (el servidor la pot rebaixar per entorn) */
export const ALTAVEU_MAX_DURADA = DURADA_MAX;

export const LIMITS_EDICIO = {
  pistesVideo: 10,
  pistesAudio: 6,
  pistesGrafics: 6,
  clips: 400,
  recursos: 60,
  keyframesPerPropietat: 50,
  liniesSubtitol: 3000,
  duradaMax: ALTAVEU_MAX_DURADA,
  /** bytes del JSON */
  midaJson: 2 * 1024 * 1024,
} as const;

// ─── Fotogrames clau ──────────────────────────────────────────────────────────

/** = InterpolacioId (lib/altaveu/cataleg.ts) */
export type Interpolacio = "lineal" | "suau" | "entrada" | "sortida" | "constant";

export interface Keyframe {
  /** segons relatius a l'inici del clip a la línia de temps */
  t: Segons;
  v: number;
  /** interpolació cap al fotograma SEGÜENT */
  interp: Interpolacio;
}

/**
 * Propietats animables:
 *   transform:   "x" | "y" | "escala" | "rotacio" | "opacitat"
 *   àudio:       "volum" (dB)
 *   efectes:     `fx:${efecteInstanciaId}:${paramId}` (només paràmetres numèrics amb animable=true)
 *   màscares:    `mask:${mascaraId}:${"cx"|"cy"|"w"|"h"|"rotacio"}`
 */
export type PropAnimable = string;
/** Cada llista ordenada per t, ≥ 1 element */
export type Keyframes = Record<PropAnimable, Keyframe[]>;

// ─── Geometria ────────────────────────────────────────────────────────────────

export interface Transform {
  /** centre normalitzat a la sortida (defecte 0.5) */
  x: number;
  y: number;
  /** multiplicador sobre la mida base (encaix o ajust): 0.05..8 */
  escala: number;
  /** graus */
  rotacio: number;
  /** 0..1 */
  opacitat: number;
  /** retall de la FONT en fraccions (abans d'encaixar) */
  retall: { dalt: number; baix: number; esquerra: number; dreta: number };
  mirallH: boolean;
  mirallV: boolean;
}

/** Encaix d'un clip de la pista principal en un format (= Enquadre V1) */
export interface Encaix {
  mode: "retall" | "encaixat" | "difuminat";
  /** centre del retall a la font (0-1) */
  cx: number;
  cy: number;
  /** 1..3 */
  zoom: number;
  /** #rrggbb (encaixat) */
  fons?: string;
}

/** Superposicions: com es dimensiona la base abans de la transformació */
export type Ajust = "contenir" | "cobrir" | "original";

export interface Mascara {
  id: string;
  forma: "rectangle" | "el·lipse";
  /** normalitzats a la SORTIDA */
  cx: number;
  cy: number;
  w: number;
  h: number;
  rotacio: number;
  /** px de sortida de vora suau */
  ploma: number;
  efecte: "difuminat" | "pixelat" | "negre" | "color";
  /** sigma (difuminat) o mida del bloc (pixelat) */
  intensitat: number;
  color?: string;
  invertida: boolean;
}

export interface EfecteAplicat {
  /** id d'instància (clau per als fotogrames clau fx:…) */
  id: string;
  efecte: EfecteId;
  params: Record<string, ValorParam>;
  actiu: boolean;
}

// ─── Clips ────────────────────────────────────────────────────────────────────

interface ClipBase {
  id: string;
  /** inici a la línia de temps (derivat a la pista principal) */
  inici: Segons;
  nom?: string;
  /** clips enllaçats (vídeo + àudio separat): es mouen i es tallen junts */
  grupId?: string | null;
  /** Plantilles: espai buit que l'usuari omple («Rèplica», «Logo»...) */
  ranura?: string | null;
  keyframes?: Keyframes;
}

interface ClipMedia extends ClipBase {
  /** null només si `ranura` */
  recursId: string | null;
  /** temps del recurs */
  entrada: Segons;
  sortida: Segons;
  /** 0.25..4 (constant per clip; rampes: Fase 2) */
  velocitat: number;
}

export interface AudioDeClip {
  silenciat: boolean;
  /** dB −60..+12 (animable: "volum") */
  volum: number;
  fosaEntrada: Segons;
  fosaSortida: Segons;
  /** rol per al ducking i el mesclador */
  rol: "veu" | "musica" | "efectes";
  /** filtres d'àudio del catàleg */
  efectes: EfecteAplicat[];
}

export type Animacio = { id: AnimacioTextId; durada: Segons } | null;

export interface ClipVideo extends ClipMedia {
  tipus: "video";
  transform: Transform;
  transformPerFormat?: Partial<Record<FormatClip, Partial<Pick<Transform, "x" | "y" | "escala">>>>;
  /** pista principal */
  encaix?: Partial<Record<FormatClip, Encaix>>;
  /** superposicions */
  ajust?: Ajust;
  efectes: EfecteAplicat[];
  mascares: Mascara[];
  audio: AudioDeClip;
  /** animacions d'entrada/sortida (superposicions; a la principal hi ha transicions) */
  animEntrada?: Animacio;
  animSortida?: Animacio;
}

export interface KenBurns {
  de: { x: number; y: number; escala: number };
  a: { x: number; y: number; escala: number };
  interp: Interpolacio;
}

export interface ClipImatge extends ClipBase {
  tipus: "imatge";
  recursId: string | null;
  durada: Segons;
  transform: Transform;
  transformPerFormat?: ClipVideo["transformPerFormat"];
  encaix?: Partial<Record<FormatClip, Encaix>>;
  ajust?: Ajust;
  efectes: EfecteAplicat[];
  mascares: Mascara[];
  /** Ken Burns: normalitzaEdicio l'expandeix a fotogrames clau d'escala/x/y (no és un tipus a part al render) */
  kenBurns?: KenBurns | null;
  animEntrada?: Animacio;
  animSortida?: Animacio;
}

/** Congelar fotograma: un instant d'un vídeo mostrat com a imatge */
export interface ClipFotograma extends ClipBase {
  tipus: "fotograma";
  recursId: string;
  tRecurs: Segons;
  durada: Segons;
  transform: Transform;
  encaix?: Partial<Record<FormatClip, Encaix>>;
  efectes: EfecteAplicat[];
  mascares: Mascara[];
}

export interface ClipColor extends ClipBase {
  tipus: "color";
  durada: Segons;
  color: string;
  /** degradat opcional (de dalt a baix) */
  color2?: string | null;
}

export interface ClipAudio extends ClipMedia {
  tipus: "audio";
  audio: AudioDeClip;
}

export type FuncioText = "ganxo" | "titol" | "cita" | "lliure" | "capitol";

export interface ClipText extends ClipBase {
  tipus: "text";
  durada: Segons;
  /** «\n» = salt explícit */
  text: string;
  funcio: FuncioText;
  estil: EstilText;
  /** fracció de l'amplada útil */
  ampladaMax: number;
  transform: Pick<Transform, "x" | "y" | "escala" | "rotacio" | "opacitat">;
  transformPerFormat?: ClipVideo["transformPerFormat"];
  animEntrada: Animacio;
  animSortida: Animacio;
  animContinua?: { id: "batec" | "flota" | null } | null;
}

export interface ClipRetol extends ClipBase {
  tipus: "retol";
  durada: Segons;
  /** o diputatCodi */
  regidorId?: string | null;
  nom: string;
  linia2?: string;
  color: string;
  plantilla: PlantillaRetol;
  /** Angle inferior esquerre (normalitzat a la sortida), per format */
  posicio: Partial<Record<FormatClip, { x: number; y: number }>>;
}

export interface ClipAdhesiu extends ClipBase {
  tipus: "adhesiu";
  durada: Segons;
  /** emoji (es renderitza amb el PNG de public/altaveu/adhesius) o recurs d'imatge */
  emoji?: string | null;
  recursId?: string | null;
  transform: Transform;
  animEntrada?: Animacio;
  animSortida?: Animacio;
  animContinua?: ClipText["animContinua"];
}

export type ClipVisual = ClipVideo | ClipImatge | ClipFotograma | ClipColor;
export type ClipGrafic = ClipText | ClipRetol | ClipAdhesiu;
export type Clip = ClipVisual | ClipAudio | ClipGrafic;
export type ClipAmbMedia = ClipVideo | ClipAudio;

// ─── Pistes ───────────────────────────────────────────────────────────────────

interface PistaBase {
  id: string;
  nom: string;
  oculta?: boolean;
  bloquejada?: boolean;
}
export interface PistaVideo extends PistaBase {
  tipus: "video";
  /** exactament una pista principal (magnètica) */
  principal: boolean;
  clips: ClipVisual[];
}
export interface PistaAudio extends PistaBase {
  tipus: "audio";
  rol: "veu" | "musica" | "efectes";
  /** dB del bus de la pista */
  volum: number;
  silenciada?: boolean;
  solo?: boolean;
  clips: ClipAudio[];
}
export interface PistaGrafics extends PistaBase {
  tipus: "grafics";
  clips: ClipGrafic[];
}
export type Pista = PistaVideo | PistaAudio | PistaGrafics;

/** Transició entre dos clips consecutius de la pista principal */
export interface Transicio {
  id: string;
  /** clip de sortida; el d'entrada és el següent de la pista principal */
  clipA: string;
  clipB: string;
  tipus: TransicioId;
  /** segons; B comença `durada` abans que acabi A (solapament) */
  durada: Segons;
  params?: Record<string, ValorParam>;
}

// ─── Subtítols ────────────────────────────────────────────────────────────────

export interface LiniaSubtitolV2 {
  id: string;
  /**
   * Si hi ha clipId: temps del RECURS d'aquell clip (segueix el clip si es mou o retalla).
   * Si no: temps de la línia de temps.
   */
  clipId?: string | null;
  inici: Segons;
  fi: Segons;
  text: string;
  paraules?: Array<{ t: string; inici: Segons; fi: Segons }>;
  parlant?: string | null;
  manual?: boolean;
}

export interface SubtitolsV2 {
  activat: boolean;
  plantilla: PlantillaSubtitolsId;
  estil: EstilText;
  posicioY: Partial<Record<FormatClip, number>>;
  maxCaractersLinia: number;
  maxLinies: 1 | 2 | 3;
  paraulesPerGrup?: number;
  colorPerParlant?: Record<string, string>;
  linies: LiniaSubtitolV2[];
}

// ─── Àudio global, ducking i marca ────────────────────────────────────────────

export interface Ducking {
  activat: boolean;
  /** dB de reducció de la música quan hi ha veu: −30..0 (defecte −14) */
  reduccio: number;
  /** 0.15 */
  atac: Segons;
  /** 0.5 */
  alliberament: Segons;
  /**
   * Ajustos manuals sobre la corba automàtica: [t, dB] (temps de línia de
   * temps). Són un desplaçament en dB que s'hi SUMA, interpolat linealment
   * entre ajustos i constant fora del primer i de l'últim (temps.ts: corbaDucking).
   */
  ajustos?: Array<{ t: Segons; db: number }>;
}

export interface AudioMaster {
  normalitzar: boolean;
  lufs: -14 | -16 | -23;
  limitador: boolean;
}

export interface Marcador {
  id: string;
  t: Segons;
  nom: string;
  color: string;
  /** «capitol» s'exporta com a capítol de l'MP4 i com a text per a YouTube */
  tipus: "nota" | "capitol";
}

/** Kit de marca (VideoMarca.dades) */
export interface MarcaV2 {
  logoRecursId?: string | null;
  logoPosicio: Partial<Record<FormatClip, { x: number; y: number; escala: number }>>;
  logoOpacitat: number;
  colors: { primari: string; secundari: string; text: string; fons: string };
  fontTitols: FontId;
  fontText: FontId;
  plantillaSubtitols: PlantillaSubtitolsId;
  introRecursId?: string | null;
  outroRecursId?: string | null;
}

// ─── Edició ───────────────────────────────────────────────────────────────────

export interface EdicioV2 {
  versio: 2;
  fps: 25 | 30;
  formatPrincipal: FormatClip;
  formats: FormatClip[];
  /** color del llenç */
  fons: string;
  pistes: Pista[];
  transicions: Transicio[];
  subtitols: SubtitolsV2;
  ducking: Ducking;
  audioMaster: AudioMaster;
  barraProgres: BarraProgres;
  marcadors: Marcador[];
  /** quins elements de la marca del projecte s'apliquen (el logo es renderitza com una capa més) */
  marca: { logo: boolean; intro: boolean; outro: boolean };
  publicacio?: { text: string; enllacAlMoment: boolean };
}

// ─── Accés a l'estructura ─────────────────────────────────────────────────────

export function pistaPrincipal(e: EdicioV2): PistaVideo | null {
  return (e.pistes.find((p) => p.tipus === "video" && p.principal) as PistaVideo | undefined) ?? null;
}

export function totsElsClips(e: EdicioV2): Array<{ clip: Clip; pista: Pista; index: number }> {
  const out: Array<{ clip: Clip; pista: Pista; index: number }> = [];
  for (const pista of e.pistes) (pista.clips as Clip[]).forEach((clip, index) => out.push({ clip, pista, index }));
  return out;
}

export function trobaClip(e: EdicioV2, id: string): { clip: Clip; pista: Pista; index: number } | null {
  for (const pista of e.pistes) {
    const index = (pista.clips as Clip[]).findIndex((c) => c.id === id);
    if (index >= 0) return { clip: pista.clips[index] as Clip, pista, index };
  }
  return null;
}

export function esClipMedia(c: Clip): c is ClipVideo | ClipAudio {
  return c.tipus === "video" || c.tipus === "audio";
}

/** Recurs que fa servir un clip (o null: color, text, rètol, emoji, ranura buida). */
export function recursDeClip(c: Clip): string | null {
  switch (c.tipus) {
    case "video":
    case "audio":
    case "imatge":
    case "fotograma":
      return c.recursId ?? null;
    case "adhesiu":
      return c.recursId ?? null;
    default:
      return null;
  }
}

/** Ids dels recursos referenciats per l'edició, ordenats i sense repetir (VideoProjecteRecurs). */
export function recursosDe(e: EdicioV2): string[] {
  const s = new Set<string>();
  for (const p of e.pistes) for (const c of p.clips as Clip[]) {
    const r = recursDeClip(c);
    if (r) s.add(r);
  }
  return Array.from(s).sort();
}

// ─── Valors per defecte ───────────────────────────────────────────────────────

export function transformDefecte(): Transform {
  return { x: 0.5, y: 0.5, escala: 1, rotacio: 0, opacitat: 1, retall: { dalt: 0, baix: 0, esquerra: 0, dreta: 0 }, mirallH: false, mirallV: false };
}

export function audioDeClipDefecte(rol: AudioDeClip["rol"] = "veu"): AudioDeClip {
  return { silenciat: false, volum: 0, fosaEntrada: rol === "musica" ? 1 : 0.05, fosaSortida: rol === "musica" ? 1.5 : 0.1, rol, efectes: [] };
}

export function duckingDefecte(): Ducking {
  return { activat: true, reduccio: -14, atac: 0.15, alliberament: 0.5 };
}

export function audioMasterDefecte(): AudioMaster {
  return { normalitzar: true, lufs: -14, limitador: true };
}

export function barraProgresDefecte(): BarraProgres {
  return { activat: false, posicio: "baix", color: "#FACC15", gruix: 10 };
}

export function subtitolsV2DePlantilla(id: PlantillaSubtitolsId, format: FormatClip, linies: LiniaSubtitolV2[] = []): SubtitolsV2 {
  const p = PLANTILLES_SUBTITOLS[id];
  return {
    activat: true,
    plantilla: id,
    estil: { ...p.estil, caixa: p.estil.caixa ? { ...p.estil.caixa } : null },
    posicioY: { [format]: p.posicioY },
    maxCaractersLinia: FORMATS[format].caracters,
    maxLinies: p.maxLinies,
    paraulesPerGrup: p.paraulesPerGrup,
    linies,
  };
}

export function marcaV2Defecte(): MarcaV2 {
  return {
    logoRecursId: null,
    logoPosicio: { "9:16": { x: 0.86, y: 0.07, escala: 1 }, "1:1": { x: 0.9, y: 0.08, escala: 1 }, "4:5": { x: 0.9, y: 0.07, escala: 1 }, "16:9": { x: 0.93, y: 0.1, escala: 1 } },
    logoOpacitat: 0.9,
    colors: { primari: "#FACC15", secundari: "#0F172A", text: "#FFFFFF", fons: "#000000" },
    fontTitols: "archivo-black",
    fontText: "inter",
    plantillaSubtitols: "ressaltat",
    introRecursId: null,
    outroRecursId: null,
  };
}

function pistaVideoBuida(principal: boolean, nom = principal ? "Principal" : "Superposició"): PistaVideo {
  return { id: nouId("p"), nom, tipus: "video", principal, clips: [] };
}

function edicioBuida(format: FormatClip, fps: 25 | 30 = 30): EdicioV2 {
  return {
    versio: 2,
    fps,
    formatPrincipal: format,
    formats: [format],
    fons: "#000000",
    pistes: [pistaVideoBuida(true)],
    transicions: [],
    subtitols: subtitolsV2DePlantilla("ressaltat", format),
    ducking: duckingDefecte(),
    audioMaster: audioMasterDefecte(),
    barraProgres: barraProgresDefecte(),
    marcadors: [],
    marca: { logo: false, intro: false, outro: false },
  };
}

/** Clip de vídeo d'un tros de recurs (pista principal o superposició). */
export function nouClipVideo(recursId: string | null, entrada: number, sortida: number, extra: Partial<ClipVideo> = {}): ClipVideo {
  return {
    id: nouId("c"),
    tipus: "video",
    inici: 0,
    recursId,
    entrada: arrodoneix(entrada),
    sortida: arrodoneix(sortida),
    velocitat: 1,
    transform: transformDefecte(),
    efectes: [],
    mascares: [],
    audio: audioDeClipDefecte("veu"),
    ...extra,
  };
}

export function nouClipText(text: string, inici: number, durada: number, format: FormatClip, extra: Partial<ClipText> = {}): ClipText {
  const pos = posicioGanxoDefecte(format);
  return {
    id: nouId("x"),
    tipus: "text",
    inici: arrodoneix(inici),
    durada: arrodoneix(durada),
    text,
    funcio: "ganxo",
    estil: { ...ESTIL_GANXO, caixa: ESTIL_GANXO.caixa ? { ...ESTIL_GANXO.caixa } : null },
    ampladaMax: 0.86,
    transform: { x: pos.x, y: pos.y, escala: 1, rotacio: 0, opacitat: 1 },
    animEntrada: { id: "fosa", durada: 0.3 },
    animSortida: { id: "fosa", durada: 0.3 },
    ...extra,
  };
}

export type OpcionsEdicioV2 =
  | { tipus: "buit"; format?: FormatClip; fps?: 25 | 30 }
  | {
      /** Tros de ple: una pista principal amb un ClipVideo, subtítols, rètols automàtics i ganxo opcional */
      tipus: "ple";
      recursId: string;
      /** temps del ple (= temps del recurs) */
      inici: number;
      fi: number;
      format?: FormatClip;
      fps?: 25 | 30;
      plantilla?: PlantillaSubtitolsId;
      encaix?: Partial<Encaix>;
      /** Segments del context (temps del ple) per generar subtítols i rètols */
      segments?: SegmentContext[];
      regidors?: RegidorRetol[];
      subtitols?: boolean;
      ganxo?: string;
    }
  | {
      /** Omple les ranures d'una plantilla (EdicioV2 amb clips «ranura») */
      tipus: "plantilla";
      plantilla: EdicioV2;
      ranures: Record<string, { recursId: string; entrada?: number; sortida?: number; durada?: number }>;
    };

export function edicioPerDefecte(op: OpcionsEdicioV2): EdicioV2 {
  if (op.tipus === "buit") return edicioBuida(op.format ?? "9:16", op.fps ?? 30);

  if (op.tipus === "plantilla") {
    const e = clona(op.plantilla);
    for (const p of e.pistes) {
      for (const c of p.clips as Clip[]) {
        if (!c.ranura) continue;
        const r = op.ranures[c.ranura];
        if (!r) continue;
        if (c.tipus === "video" || c.tipus === "audio") {
          c.recursId = r.recursId;
          if (r.entrada != null) c.entrada = arrodoneix(r.entrada);
          if (r.sortida != null) c.sortida = arrodoneix(r.sortida);
        } else if (c.tipus === "imatge" || c.tipus === "fotograma" || c.tipus === "adhesiu") {
          c.recursId = r.recursId;
          if (r.durada != null && "durada" in c) c.durada = arrodoneix(r.durada);
        }
        c.ranura = null;
      }
    }
    return normalitzaEdicio(e);
  }

  const format = op.format ?? "9:16";
  const e = edicioBuida(format, op.fps ?? 30);
  const clip = nouClipVideo(op.recursId, op.inici, op.fi, {
    encaix: { [format]: { ...ENQUADRE_DEFECTE, ...(op.encaix ?? {}) } },
  });
  (e.pistes[0] as PistaVideo).clips.push(clip);
  const segs = op.segments ?? [];
  const tram = [{ inici: clip.entrada, fi: clip.sortida }];

  e.subtitols = subtitolsV2DePlantilla(op.plantilla ?? "ressaltat", format);
  if (segs.length) {
    const { paraules } = paraulesDelRang(segs, clip.entrada, clip.sortida);
    e.subtitols.linies = generarLinies(paraules, tram, {
      maxCaractersLinia: e.subtitols.maxCaractersLinia,
      maxLinies: e.subtitols.maxLinies,
      paraulesPerGrup: e.subtitols.plantilla === "paraula" ? e.subtitols.paraulesPerGrup ?? 2 : undefined,
    }).map((l) => ({ ...l, clipId: clip.id }));
  }
  if (op.subtitols === false) e.subtitols.activat = false;

  if (segs.length && op.regidors?.length) {
    const canvis = canvisDeParlant(segs, tram, op.regidors);
    if (canvis.length) {
      e.pistes.push({
        id: nouId("p"),
        nom: "Rètols",
        tipus: "grafics",
        clips: canvis.map((c) => ({
          id: nouId("r"),
          tipus: "retol" as const,
          inici: arrodoneix(c.inici - clip.entrada),
          durada: arrodoneix(c.fi - c.inici),
          regidorId: c.regidor.id,
          nom: c.regidor.nom,
          linia2: c.regidor.linia2,
          color: c.regidor.color,
          plantilla: "barra" as const,
          posicio: { [format]: posicioRetolDefecte(format) },
        })),
      });
    }
  }
  if (op.ganxo) {
    e.pistes.push({ id: nouId("p"), nom: "Text", tipus: "grafics", clips: [nouClipText(op.ganxo, 0, clip.sortida - clip.entrada, format)] });
  }
  return normalitzaEdicio(e);
}

// ─── Plantilles de sistema (metadades a cataleg.ts: PLANTILLES_SISTEMA) ───────

function ranuraVideo(ranura: string, durada: number, extra: Partial<ClipVideo> = {}): ClipVideo {
  return nouClipVideo(null, 0, durada, { ranura, nom: ranura, ...extra });
}

/** EdicioV2 (amb ranures buides) d'una plantilla de sistema. */
export function edicioDePlantillaSistema(id: PlantillaSistemaId, format: FormatClip): EdicioV2 {
  const e = edicioBuida(format);
  const principal = e.pistes[0] as PistaVideo;
  const text = (t: string, inici: number, durada: number, extra: Partial<ClipText> = {}) => nouClipText(t, inici, durada, format, extra);
  switch (id) {
    case "frase-destacada": {
      principal.clips.push(ranuraVideo("tall", 12));
      e.pistes.push({ id: nouId("p"), nom: "Text", tipus: "grafics", clips: [text("La frase clau", 0, 12, { animEntrada: { id: "pop", durada: 0.4 } })] });
      break;
    }
    case "replica-dividida": {
      const caixes = DISPOSICIONS["dalt-baix"].caixes(format);
      const t = (i: number) => {
        const tr = transformPerCaixa(caixes[i], 1920, 1080, format);
        return { ...transformDefecte(), ...tr };
      };
      // La principal fa servir `ajust` (com una superposició) en lloc d'encaix: la
      // transformació la col·loca a la meitat de dalt (escena.ts: geometria).
      principal.clips.push(nouClipVideo(null, 0, 12, { ranura: "intervencio", nom: "Intervenció", ajust: "contenir", transform: t(0) }));
      e.pistes.push({ id: nouId("p"), nom: "Rèplica", tipus: "video", principal: false, clips: [nouClipVideo(null, 0, 12, { ranura: "replica", nom: "Rèplica", ajust: "contenir", transform: t(1) })] });
      break;
    }
    case "compilat-titols": {
      const ids = ["tall-1", "tall-2", "tall-3"];
      ids.forEach((r) => principal.clips.push(ranuraVideo(r, 8)));
      e.transicions = [
        { id: nouId("t"), clipA: principal.clips[0].id, clipB: principal.clips[1].id, tipus: "fos-negre", durada: 0.5 },
        { id: nouId("t"), clipA: principal.clips[1].id, clipB: principal.clips[2].id, tipus: "fos-negre", durada: 0.5 },
      ];
      e.pistes.push({
        id: nouId("p"),
        nom: "Títols",
        tipus: "grafics",
        clips: [0, 1, 2].map((i) => text(`Títol ${i + 1}`, i * 7.5, 2.5, { funcio: "capitol", animEntrada: { id: "puja", durada: 0.4 } })),
      });
      break;
    }
    case "votacio": {
      principal.clips.push(ranuraVideo("votacio", 10));
      e.pistes.push({
        id: nouId("p"),
        nom: "Resultat",
        tipus: "grafics",
        clips: [text("A favor · En contra · Abstencions", 1, 8, { funcio: "titol", transform: { x: 0.5, y: 0.75, escala: 1, rotacio: 0, opacitat: 1 }, animEntrada: { id: "llisca-e", durada: 0.5 } })],
      });
      break;
    }
    case "citacio-foto": {
      principal.clips.push({
        id: nouId("c"),
        tipus: "imatge",
        inici: 0,
        recursId: null,
        ranura: "foto",
        nom: "Foto",
        durada: 8,
        transform: transformDefecte(),
        encaix: { [format]: { ...ENQUADRE_DEFECTE } },
        efectes: [],
        mascares: [],
        kenBurns: { de: { x: 0.5, y: 0.5, escala: 1 }, a: { x: 0.5, y: 0.5, escala: 1.15 }, interp: "suau" },
      });
      e.pistes.push({ id: nouId("p"), nom: "Cita", tipus: "grafics", clips: [text("«La cita»", 0.5, 7, { funcio: "cita", animEntrada: { id: "escriu", durada: 1.2 } })] });
      e.subtitols.activat = false;
      break;
    }
  }
  return normalitzaEdicio(e);
}

// ─── Normalització ────────────────────────────────────────────────────────────

function clona<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

const r3 = (t: number) => arrodoneix(t, 3);

/** Mínim d'un clip a la línia de temps (s) */
const DURADA_MINIMA = 0.04;

function canviaDurada(c: Clip, durada: number): void {
  if (c.tipus === "video" || c.tipus === "audio") c.sortida = r3(c.entrada + durada * c.velocitat);
  else c.durada = r3(durada);
}

function normalitzaKeyframes(kfs: Keyframes | undefined): Keyframes | undefined {
  if (!kfs) return kfs;
  const out: Keyframes = {};
  for (const [prop, llista] of Object.entries(kfs)) {
    if (!Array.isArray(llista) || !llista.length) continue;
    const perT = new Map<number, Keyframe>();
    for (const k of llista) perT.set(r3(Math.max(0, k.t)), { ...k, t: r3(Math.max(0, k.t)) });
    out[prop] = Array.from(perT.values()).sort((a, b) => a.t - b.t);
  }
  return Object.keys(out).length ? out : undefined;
}

function expandeixKenBurns(c: ClipImatge): void {
  const kb = c.kenBurns;
  if (!kb) return;
  const kfs: Keyframes = { ...(c.keyframes ?? {}) };
  const d = r3(c.durada);
  kfs.x = [{ t: 0, v: kb.de.x, interp: kb.interp }, { t: d, v: kb.a.x, interp: "lineal" }];
  kfs.y = [{ t: 0, v: kb.de.y, interp: kb.interp }, { t: d, v: kb.a.y, interp: "lineal" }];
  kfs.escala = [{ t: 0, v: kb.de.escala, interp: kb.interp }, { t: d, v: kb.a.escala, interp: "lineal" }];
  c.keyframes = kfs;
  c.kenBurns = null;
}

/**
 * Normalitza una edició (retorna una còpia):
 *   - exactament una pista principal, i és la primera pista de vídeo;
 *   - recalcula els `inici` de la pista principal (seqüencial, menys les transicions);
 *   - elimina transicions òrfenes, entre clips no consecutius, duplicades o més
 *     llargues que min(durA, durB) / 2;
 *   - ordena els clips de les pistes lliures i retalla els solapaments (el clip
 *     anterior s'escurça; si quedaria massa curt, el següent es desplaça);
 *   - expandeix `kenBurns` a fotogrames clau, ordena fotogrames clau i marcadors,
 *     arrodoneix els temps a 3 decimals;
 *   - elimina les línies de subtítol lligades a clips que ja no existeixen;
 *   - garanteix que `formatPrincipal` és dins `formats`.
 */
export function normalitzaEdicio(entrada: EdicioV2): EdicioV2 {
  const e = clona(entrada);

  // Pistes de vídeo: una sola principal, primera de les visuals
  let principal = e.pistes.find((p) => p.tipus === "video" && p.principal) as PistaVideo | undefined;
  for (const p of e.pistes) if (p.tipus === "video" && p !== principal) p.principal = false;
  if (!principal) {
    principal = e.pistes.find((p) => p.tipus === "video") as PistaVideo | undefined;
    if (principal) principal.principal = true;
    else {
      principal = pistaVideoBuida(true);
      e.pistes.unshift(principal);
    }
  }
  const primeraVideo = e.pistes.findIndex((p) => p.tipus === "video");
  const idxPrincipal = e.pistes.indexOf(principal);
  if (idxPrincipal !== primeraVideo) {
    e.pistes.splice(idxPrincipal, 1);
    e.pistes.splice(primeraVideo, 0, principal);
  }

  // Clips: temps arrodonits, fotogrames clau i Ken Burns
  for (const p of e.pistes) {
    for (const c of p.clips as Clip[]) {
      c.inici = r3(Math.max(0, c.inici));
      if (c.tipus === "video" || c.tipus === "audio") {
        c.entrada = r3(c.entrada);
        c.sortida = r3(c.sortida);
      } else c.durada = r3(c.durada);
      if (c.tipus === "imatge") expandeixKenBurns(c);
      const kfs = normalitzaKeyframes(c.keyframes);
      if (kfs) c.keyframes = kfs;
      else delete c.keyframes;
    }
  }

  // Transicions de la pista principal
  const ordre = new Map(principal.clips.map((c, i) => [c.id, i]));
  const vistes = new Set<string>();
  e.transicions = e.transicions.filter((t) => {
    const ia = ordre.get(t.clipA);
    const ib = ordre.get(t.clipB);
    if (ia == null || ib == null || ib !== ia + 1) return false;
    if (vistes.has(t.clipA)) return false;
    const max = Math.min(duradaClip(principal!.clips[ia]), duradaClip(principal!.clips[ib])) / 2;
    if (!(t.durada > 0) || t.durada > max + 1e-9) return false;
    vistes.add(t.clipA);
    t.durada = r3(t.durada);
    return true;
  });
  const transicioDe = new Map(e.transicions.map((t) => [t.clipA, t]));

  // Pista principal magnètica
  let cursor = 0;
  for (const c of principal.clips) {
    c.inici = r3(cursor);
    const t = transicioDe.get(c.id);
    cursor = cursor + duradaClip(c) - (t ? t.durada : 0);
  }

  // Pistes lliures: ordre i solapaments
  for (const p of e.pistes) {
    if (p === principal) continue;
    const clips = (p.clips as Clip[]).slice().sort((a, b) => a.inici - b.inici);
    for (let i = 1; i < clips.length; i++) {
      const ant = clips[i - 1];
      const c = clips[i];
      const fiAnt = fiClip(ant);
      if (c.inici < fiAnt - 1e-6) {
        const nova = c.inici - ant.inici;
        if (nova >= DURADA_MINIMA) canviaDurada(ant, nova);
        else c.inici = r3(fiAnt);
      }
    }
    (p as { clips: Clip[] }).clips = clips;
  }

  // Subtítols lligats a clips existents
  const ids = new Set(totsElsClips(e).map((x) => x.clip.id));
  e.subtitols.linies = e.subtitols.linies.filter((l) => !l.clipId || ids.has(l.clipId));

  e.marcadors = e.marcadors.map((m) => ({ ...m, t: r3(Math.max(0, m.t)) })).sort((a, b) => a.t - b.t);
  const formats = [e.formatPrincipal, ...e.formats.filter((f) => FORMAT_LIST.includes(f))];
  e.formats = formats.filter((f, i) => formats.indexOf(f) === i);
  return e;
}

// ─── Validació contra els recursos ────────────────────────────────────────────

/** Dades d'un recurs per validar l'edició (subconjunt de VideoRecurs). */
export interface RecursValidacio {
  id: string;
  tipus: TipusRecurs;
  origenInici: number | null;
  origenFi: number | null;
  fitxerOffset: number;
  durada: number | null;
  espaiMunicipalId: string | null;
}

export type ErrorEdicio =
  | { cal: "ampliar"; recursId: string; inici: number; fi: number }
  | { codi: "RECURS_INEXISTENT"; recursId: string }
  | { codi: "TIPUS_INCOMPATIBLE"; recursId: string; clipId: string }
  | { codi: "AMBIT_INCOMPATIBLE"; espais: string[] };

/**
 * Comprova la coherència d'àmbit (§3.5, regla 3): tots els recursos amb espai
 * municipal han de ser del mateix espai que el projecte. Un projecte sense
 * àmbit adopta el del primer recurs municipal.
 */
export function comprovaAmbit(projecteEspaiId: string | null, recursosEspaiIds: Array<string | null>): { ok: true; espaiMunicipalId: string | null; adopta: boolean } | { ok: false; error: { codi: "AMBIT_INCOMPATIBLE"; espais: string[] } } {
  const espais = new Set(recursosEspaiIds.filter((x): x is string => !!x));
  if (projecteEspaiId) espais.add(projecteEspaiId);
  if (espais.size > 1) return { ok: false, error: { codi: "AMBIT_INCOMPATIBLE", espais: Array.from(espais).sort() } };
  const unic = espais.size ? Array.from(espais)[0] : null;
  return { ok: true, espaiMunicipalId: unic, adopta: !projecteEspaiId && !!unic };
}

/** Interval disponible d'un recurs (temps del recurs) o null si no se'n coneix cap límit. */
export function intervalRecurs(r: Pick<RecursValidacio, "origenInici" | "origenFi" | "fitxerOffset" | "durada">): { inici: number; fi: number } | null {
  if (r.origenInici != null && r.origenFi != null) return { inici: r.origenInici, fi: r.origenFi };
  if (r.durada != null) return { inici: r.fitxerOffset, fi: r.fitxerOffset + r.durada };
  return null;
}

const TOLERANCIA = 0.05;

/**
 * Valida l'edició contra els recursos: que existeixin, que siguin del tipus
 * adequat, que `entrada/sortida` caiguin dins de l'interval descarregat (si no,
 * `{ cal: "ampliar", recursId, inici, fi }` amb l'interval mínim que cal) i que
 * l'àmbit sigui coherent. Retorna l'àmbit resultant.
 */
export function validaEdicio(
  e: EdicioV2,
  recursos: Map<string, RecursValidacio> | RecursValidacio[],
  projecteEspaiId: string | null = null,
): { ok: true; espaiMunicipalId: string | null; adoptaAmbit: boolean } | { ok: false; error: ErrorEdicio } {
  const mapa = recursos instanceof Map ? recursos : new Map(recursos.map((r) => [r.id, r]));
  const necessari = new Map<string, { inici: number; fi: number }>();
  for (const { clip } of totsElsClips(e)) {
    const rid = recursDeClip(clip);
    if (!rid) continue;
    const r = mapa.get(rid);
    if (!r) return { ok: false, error: { codi: "RECURS_INEXISTENT", recursId: rid } };
    const esperat: TipusRecurs[] = clip.tipus === "video" || clip.tipus === "fotograma" ? ["VIDEO"] : clip.tipus === "audio" ? ["AUDIO", "VIDEO"] : ["IMATGE"];
    if (!esperat.includes(r.tipus)) return { ok: false, error: { codi: "TIPUS_INCOMPATIBLE", recursId: rid, clipId: clip.id } };
    let iv: { inici: number; fi: number } | null = null;
    if (clip.tipus === "video" || clip.tipus === "audio") iv = { inici: Math.min(clip.entrada, clip.sortida), fi: Math.max(clip.entrada, clip.sortida) };
    else if (clip.tipus === "fotograma") iv = { inici: clip.tRecurs, fi: clip.tRecurs };
    if (!iv) continue;
    const prev = necessari.get(rid);
    necessari.set(rid, prev ? { inici: Math.min(prev.inici, iv.inici), fi: Math.max(prev.fi, iv.fi) } : iv);
  }
  for (const [rid, iv] of Array.from(necessari.entries())) {
    const disp = intervalRecurs(mapa.get(rid)!);
    if (!disp) continue;
    if (iv.inici < disp.inici - TOLERANCIA || iv.fi > disp.fi + TOLERANCIA) {
      return { ok: false, error: { cal: "ampliar", recursId: rid, inici: arrodoneix(Math.min(iv.inici, disp.inici)), fi: arrodoneix(Math.max(iv.fi, disp.fi)) } };
    }
  }
  const ambit = comprovaAmbit(projecteEspaiId, recursosDe(e).map((id) => mapa.get(id)?.espaiMunicipalId ?? null));
  if (!ambit.ok) return { ok: false, error: ambit.error };
  return { ok: true, espaiMunicipalId: ambit.espaiMunicipalId, adoptaAmbit: ambit.adopta };
}

// ─── Clau de render ───────────────────────────────────────────────────────────

/**
 * Part de l'edició que afecta el render d'un format, serialitzada de forma
 * canònica. El servidor en fa el hash (sha1) per saber si una exportació ha
 * quedat desactualitzada. Exclou el que no es veu ni se sent (noms, bloqueig,
 * formats, publicació, marcadors de nota) i inclou la revisió dels fitxers dels
 * recursos usats.
 */
export function clauRenderV2(e: EdicioV2, format: FormatClip, recursosRevisio: Record<string, number>): string {
  const usats = recursosDe(e);
  const pistes = e.pistes.map((p) => ({
    ...p,
    nom: undefined,
    bloquejada: undefined,
    clips: (p.clips as Clip[]).map((c) => ({ ...c, nom: c.tipus === "retol" ? c.nom : undefined })),
  }));
  const part = {
    fps: e.fps,
    fons: e.fons,
    pistes,
    transicions: e.transicions,
    subtitols: e.subtitols,
    ducking: e.ducking,
    audioMaster: e.audioMaster,
    barraProgres: e.barraProgres,
    capitols: e.marcadors.filter((m) => m.tipus === "capitol").map((m) => [m.t, m.nom]),
    marca: e.marca,
    format,
    recursos: Object.fromEntries(usats.map((id) => [id, recursosRevisio[id] ?? 0])),
  };
  return canonic(part);
}

// ─── Validació (zod 4) ────────────────────────────────────────────────────────

const color = colorSchema;
const id = z.string().min(1).max(60);
const finit = z.number().finite();
const tLinia = finit.min(0).max(24 * 3600);
const tRecurs = finit.min(0).max(7 * 24 * 3600);
const durada = finit.min(0.001).max(24 * 3600);
const perFormat = <T extends z.ZodType>(t: T) => z.object({ "9:16": t.optional(), "1:1": t.optional(), "4:5": t.optional(), "16:9": t.optional() });
const interp = z.enum(INTERPOLACIO_IDS);
const valorParam = z.union([finit, z.string().max(200), z.boolean()]);

const keyframesSchema = z.record(
  z.string().min(1).max(120),
  z.array(z.object({ t: finit.min(0).max(24 * 3600), v: finit, interp })).min(1).max(LIMITS_EDICIO.keyframesPerPropietat),
);

const transformSchema = z.object({
  x: finit.min(-4).max(5),
  y: finit.min(-4).max(5),
  escala: finit.min(0.05).max(8),
  rotacio: finit.min(-3600).max(3600),
  opacitat: finit.min(0).max(1),
  retall: z.object({ dalt: finit.min(0).max(0.95), baix: finit.min(0).max(0.95), esquerra: finit.min(0).max(0.95), dreta: finit.min(0).max(0.95) }),
  mirallH: z.boolean(),
  mirallV: z.boolean(),
});
const transformParcial = perFormat(z.object({ x: finit.min(-4).max(5).optional(), y: finit.min(-4).max(5).optional(), escala: finit.min(0.05).max(8).optional() }));
const encaixSchema = z.object({ mode: z.enum(["retall", "encaixat", "difuminat"]), cx: finit.min(0).max(1), cy: finit.min(0).max(1), zoom: finit.min(1).max(3), fons: color.optional() });
const mascaraSchema = z.object({
  id,
  forma: z.enum(["rectangle", "el·lipse"]),
  cx: finit.min(-1).max(2),
  cy: finit.min(-1).max(2),
  w: finit.min(0).max(3),
  h: finit.min(0).max(3),
  rotacio: finit.min(-3600).max(3600),
  ploma: finit.min(0).max(500),
  efecte: z.enum(["difuminat", "pixelat", "negre", "color"]),
  intensitat: finit.min(0).max(500),
  color: color.optional(),
  invertida: z.boolean(),
});
const efecteSchema = z.object({ id, efecte: z.enum(EFECTE_IDS), params: z.record(z.string().max(40), valorParam), actiu: z.boolean() });
const efectes = z.array(efecteSchema).max(20);
const mascares = z.array(mascaraSchema).max(10);
const anim = z.object({ id: z.enum(ANIMACIO_IDS), durada: finit.min(0).max(10) }).nullable();
const animContinua = z.object({ id: z.enum(["batec", "flota"]).nullable() }).nullable().optional();
const audioDeClipSchema = z.object({
  silenciat: z.boolean(),
  volum: finit.min(-60).max(12),
  fosaEntrada: finit.min(0).max(30),
  fosaSortida: finit.min(0).max(30),
  rol: z.enum(["veu", "musica", "efectes"]),
  efectes,
});
const base = {
  id,
  inici: tLinia,
  nom: z.string().max(200).optional(),
  grupId: id.nullable().optional(),
  ranura: z.string().max(60).nullable().optional(),
  keyframes: keyframesSchema.optional(),
};
const media = { ...base, recursId: id.nullable(), entrada: tRecurs, sortida: tRecurs, velocitat: finit.min(0.25).max(4) };

const clipVideoSchema = z.object({
  ...media,
  tipus: z.literal("video"),
  transform: transformSchema,
  transformPerFormat: transformParcial.optional(),
  encaix: perFormat(encaixSchema).optional(),
  ajust: z.enum(["contenir", "cobrir", "original"]).optional(),
  efectes,
  mascares,
  audio: audioDeClipSchema,
  animEntrada: anim.optional(),
  animSortida: anim.optional(),
});
const posTransf = { x: finit, y: finit, escala: finit.min(0.05).max(8) };
const clipImatgeSchema = z.object({
  ...base,
  tipus: z.literal("imatge"),
  recursId: id.nullable(),
  durada,
  transform: transformSchema,
  transformPerFormat: transformParcial.optional(),
  encaix: perFormat(encaixSchema).optional(),
  ajust: z.enum(["contenir", "cobrir", "original"]).optional(),
  efectes,
  mascares,
  kenBurns: z.object({ de: z.object(posTransf), a: z.object(posTransf), interp }).nullable().optional(),
  animEntrada: anim.optional(),
  animSortida: anim.optional(),
});
const clipFotogramaSchema = z.object({ ...base, tipus: z.literal("fotograma"), recursId: id, tRecurs, durada, transform: transformSchema, encaix: perFormat(encaixSchema).optional(), efectes, mascares });
const clipColorSchema = z.object({ ...base, tipus: z.literal("color"), durada, color, color2: color.nullable().optional() });
const clipAudioSchema = z.object({ ...media, tipus: z.literal("audio"), audio: audioDeClipSchema });
const clipTextSchema = z.object({
  ...base,
  tipus: z.literal("text"),
  durada,
  text: z.string().max(1000),
  funcio: z.enum(["ganxo", "titol", "cita", "lliure", "capitol"]),
  estil: estilTextSchema,
  ampladaMax: finit.min(0.1).max(1),
  transform: z.object({ x: finit.min(-4).max(5), y: finit.min(-4).max(5), escala: finit.min(0.05).max(8), rotacio: finit.min(-3600).max(3600), opacitat: finit.min(0).max(1) }),
  transformPerFormat: transformParcial.optional(),
  animEntrada: anim,
  animSortida: anim,
  animContinua,
});
const clipRetolSchema = z.object({
  ...base,
  tipus: z.literal("retol"),
  durada,
  regidorId: z.string().max(60).nullable().optional(),
  nom: z.string().max(120),
  linia2: z.string().max(160).optional(),
  color,
  plantilla: z.enum(["barra", "targeta"]),
  posicio: perFormat(z.object({ x: finit.min(-0.5).max(1.5), y: finit.min(-0.5).max(1.5) })),
});
const clipAdhesiuSchema = z.object({
  ...base,
  tipus: z.literal("adhesiu"),
  durada,
  emoji: z.string().max(32).nullable().optional(),
  recursId: id.nullable().optional(),
  transform: transformSchema,
  animEntrada: anim.optional(),
  animSortida: anim.optional(),
  animContinua,
});

const pistaBase = { id, nom: z.string().max(80), oculta: z.boolean().optional(), bloquejada: z.boolean().optional() };
const pistaSchema = z.discriminatedUnion("tipus", [
  z.object({ ...pistaBase, tipus: z.literal("video"), principal: z.boolean(), clips: z.array(z.discriminatedUnion("tipus", [clipVideoSchema, clipImatgeSchema, clipFotogramaSchema, clipColorSchema])).max(LIMITS_EDICIO.clips) }),
  z.object({ ...pistaBase, tipus: z.literal("audio"), rol: z.enum(["veu", "musica", "efectes"]), volum: finit.min(-60).max(12), silenciada: z.boolean().optional(), solo: z.boolean().optional(), clips: z.array(clipAudioSchema).max(LIMITS_EDICIO.clips) }),
  z.object({ ...pistaBase, tipus: z.literal("grafics"), clips: z.array(z.discriminatedUnion("tipus", [clipTextSchema, clipRetolSchema, clipAdhesiuSchema])).max(LIMITS_EDICIO.clips) }),
]);

const formatSchema = z.enum(["9:16", "1:1", "4:5", "16:9"]);

export const marcaV2Schema = z.object({
  logoRecursId: id.nullable().optional(),
  logoPosicio: perFormat(z.object({ x: finit.min(0).max(1), y: finit.min(0).max(1), escala: finit.min(0.05).max(8) })),
  logoOpacitat: finit.min(0).max(1),
  colors: z.object({ primari: color, secundari: color, text: color, fons: color }),
  fontTitols: z.enum(["inter", "montserrat", "archivo-black", "atkinson"]),
  fontText: z.enum(["inter", "montserrat", "archivo-black", "atkinson"]),
  plantillaSubtitols: z.enum(["classic", "ressaltat", "paraula", "caixa", "editorial"]),
  introRecursId: id.nullable().optional(),
  outroRecursId: id.nullable().optional(),
});

export const edicioV2Schema = z
  .object({
    versio: z.literal(2),
    fps: z.union([z.literal(25), z.literal(30)]),
    formatPrincipal: formatSchema,
    formats: z.array(formatSchema).min(1).max(4),
    fons: color,
    pistes: z.array(pistaSchema).min(1).max(LIMITS_EDICIO.pistesVideo + LIMITS_EDICIO.pistesAudio + LIMITS_EDICIO.pistesGrafics),
    transicions: z.array(z.object({ id, clipA: id, clipB: id, tipus: z.enum(TRANSICIO_IDS), durada: finit.min(0).max(5), params: z.record(z.string().max(40), valorParam).optional() })).max(LIMITS_EDICIO.clips),
    subtitols: z.object({
      activat: z.boolean(),
      plantilla: z.enum(["classic", "ressaltat", "paraula", "caixa", "editorial"]),
      estil: estilTextSchema,
      posicioY: perFormat(finit.min(0).max(1)),
      maxCaractersLinia: z.number().int().min(8).max(80),
      maxLinies: z.union([z.literal(1), z.literal(2), z.literal(3)]),
      paraulesPerGrup: z.number().int().min(1).max(5).optional(),
      colorPerParlant: z.record(z.string().max(60), color).optional(),
      linies: z
        .array(
          z.object({
            id,
            clipId: id.nullable().optional(),
            inici: tRecurs,
            fi: tRecurs,
            text: z.string().max(500),
            paraules: z.array(z.object({ t: z.string().max(80), inici: tRecurs, fi: tRecurs })).max(200).optional(),
            parlant: z.string().max(60).nullable().optional(),
            manual: z.boolean().optional(),
          }),
        )
        .max(LIMITS_EDICIO.liniesSubtitol),
    }),
    ducking: z.object({
      activat: z.boolean(),
      reduccio: finit.min(-30).max(0),
      atac: finit.min(0).max(5),
      alliberament: finit.min(0).max(5),
      ajustos: z.array(z.object({ t: tLinia, db: finit.min(-60).max(12) })).max(200).optional(),
    }),
    audioMaster: z.object({ normalitzar: z.boolean(), lufs: z.union([z.literal(-14), z.literal(-16), z.literal(-23)]), limitador: z.boolean() }),
    barraProgres: z.object({ activat: z.boolean(), posicio: z.enum(["dalt", "baix"]), color, gruix: finit.min(2).max(40) }),
    marcadors: z.array(z.object({ id, t: tLinia, nom: z.string().max(120), color, tipus: z.enum(["nota", "capitol"]) })).max(200),
    marca: z.object({ logo: z.boolean(), intro: z.boolean(), outro: z.boolean() }),
    publicacio: z.object({ text: z.string().max(3000), enllacAlMoment: z.boolean() }).optional(),
  })
  .superRefine((val, ctx) => {
    const e = val as unknown as EdicioV2;
    const n = (t: Pista["tipus"]) => e.pistes.filter((p) => p.tipus === t).length;
    if (n("video") > LIMITS_EDICIO.pistesVideo) ctx.addIssue({ code: "custom", message: `Màxim ${LIMITS_EDICIO.pistesVideo} pistes de vídeo`, path: ["pistes"] });
    if (n("audio") > LIMITS_EDICIO.pistesAudio) ctx.addIssue({ code: "custom", message: `Màxim ${LIMITS_EDICIO.pistesAudio} pistes d'àudio`, path: ["pistes"] });
    if (n("grafics") > LIMITS_EDICIO.pistesGrafics) ctx.addIssue({ code: "custom", message: `Màxim ${LIMITS_EDICIO.pistesGrafics} pistes de gràfics`, path: ["pistes"] });
    if (e.pistes.filter((p) => p.tipus === "video" && p.principal).length > 1) ctx.addIssue({ code: "custom", message: "Només hi pot haver una pista principal", path: ["pistes"] });
    const clips = totsElsClips(e);
    if (clips.length > LIMITS_EDICIO.clips) ctx.addIssue({ code: "custom", message: `Màxim ${LIMITS_EDICIO.clips} clips`, path: ["pistes"] });
    const idsClip = new Set<string>();
    for (const { clip } of clips) {
      if (idsClip.has(clip.id)) ctx.addIssue({ code: "custom", message: `Id de clip repetit: ${clip.id}`, path: ["pistes"] });
      idsClip.add(clip.id);
      if ((clip.tipus === "video" || clip.tipus === "audio") && clip.sortida - clip.entrada < 0.001) ctx.addIssue({ code: "custom", message: `El clip ${clip.id} té la sortida abans de l'entrada`, path: ["pistes"] });
      if ((clip.tipus === "video" || clip.tipus === "audio" || clip.tipus === "imatge") && !clip.recursId && !clip.ranura) ctx.addIssue({ code: "custom", message: `El clip ${clip.id} no té recurs ni ranura`, path: ["pistes"] });
    }
    if (recursosDe(e).length > LIMITS_EDICIO.recursos) ctx.addIssue({ code: "custom", message: `Màxim ${LIMITS_EDICIO.recursos} recursos diferents`, path: ["pistes"] });
    for (const t of e.transicions) {
      const def = TRANSICIONS[t.tipus];
      if (def && (t.durada < def.duradaMin - 1e-9 || t.durada > def.duradaMax + 1e-9)) ctx.addIssue({ code: "custom", message: `Durada de transició fora de rang (${def.duradaMin}-${def.duradaMax} s)`, path: ["transicions"] });
    }
    if (duradaProjecte(e) > LIMITS_EDICIO.duradaMax + 1e-6) ctx.addIssue({ code: "custom", message: `La durada màxima és de ${LIMITS_EDICIO.duradaMax} s`, path: ["pistes"] });
    if (JSON.stringify(val).length > LIMITS_EDICIO.midaJson) ctx.addIssue({ code: "custom", message: "L'edició és massa gran", path: [] });
  });

/** Valida (zod) i normalitza una edició rebuda o desada; llança si no és vàlida. */
export function parseEdicioV2(raw: unknown): EdicioV2 {
  return normalitzaEdicio(edicioV2Schema.parse(raw) as unknown as EdicioV2);
}

// ─── V1 (esborranys antics: MunicipiClip.edicio) ──────────────────────────────
// Tipus de la V1 conservats per a migrarV1aV2. lib/altaveu/v1.ts els reexporta
// mentre la UI V1 existeixi.

export interface Tram {
  id: string;
  /** segons del ple */
  inici: number;
  fi: number;
}

export interface Subtitols {
  activat: boolean;
  plantilla: PlantillaSubtitolsId;
  estil: EstilText;
  /** Posició vertical del centre del bloc (0 = dalt, 1 = baix), per format */
  posicioY: Partial<Record<FormatClip, number>>;
  maxCaractersLinia: number;
  maxLinies: 1 | 2 | 3;
  /** Plantilla «paraula»: paraules per grup (1-3) */
  paraulesPerGrup?: number;
  /** Color del text per parlant: regidorId|speaker → #rrggbb */
  colorPerParlant?: Record<string, string>;
  linies: LiniaSubtitol[];
  origenTemps: "paraules" | "proporcional";
}

export interface Retol {
  id: string;
  inici: number;
  fi: number;
  regidorId?: string | null;
  nom: string;
  /** «PSC · Portaveu» (grup el dia del ple + càrrec) */
  linia2?: string;
  /** Color del grup */
  color: string;
  plantilla: PlantillaRetol;
  /** Angle inferior esquerre (normalitzat a la sortida), per format */
  posicio: Partial<Record<FormatClip, { x: number; y: number }>>;
}

export interface TextSuperposat {
  id: string;
  tipus: "ganxo" | "titol" | "cita" | "lliure";
  inici: number;
  fi: number;
  text: string;
  estil: EstilText;
  /** Centre normalitzat a la sortida, per format */
  posicio: Partial<Record<FormatClip, { x: number; y: number }>>;
  /** Fracció de l'amplada útil (0-1) */
  ampladaMax: number;
  animacio: "cap" | "fosa" | "puja";
}

export interface AudioClip {
  /** loudnorm −14 LUFS */
  normalitzar: boolean;
  /** dB (−20..+10) */
  volum: number;
  /** segons */
  fosaEntrada: number;
  fosaSortida: number;
}

export interface EdicioClipV1 {
  versio: 1;
  /** Trams que es conserven, ordenats i sense solapar (segons del ple) */
  trams: Tram[];
  formatActiu: FormatClip;
  /** Enquadrament per format (si falta, ENQUADRE_DEFECTE) */
  enquadres: Partial<Record<FormatClip, Enquadre>>;
  subtitols: Subtitols;
  retols: Retol[];
  textos: TextSuperposat[];
  barraProgres: BarraProgres;
  audio: AudioClip;
  /** Text suggerit per a la publicació (no es renderitza) */
  publicacio?: { text: string; enllacAlMoment: boolean };
}

/** Temps del ple → temps de la línia de temps per a un interval dels trams V1 (null si cau fora). */
function intervalV1(trams: Tram[], a: number, b: number): { inici: number; durada: number } | null {
  const trossos = intervalASortida(trams, a, b);
  if (!trossos.length) return null;
  const inici = trossos[0].inici;
  const fi = trossos[trossos.length - 1].fi;
  return fi - inici > 0.01 ? { inici: r3(inici), durada: r3(fi - inici) } : null;
}

/**
 * Migra un esborrany V1 (un sol recurs: el tros del ple) a V2. Cada tram passa a
 * un ClipVideo de la pista principal amb entrada/sortida = tram (els temps del
 * ple ja són temps del recurs); els enquadres, a l'encaix de cada clip; els
 * rètols i textos, a pistes de gràfics (temps de sortida); les línies de
 * subtítol, al clip que les conté; l'àudio, a AudioDeClip i a audioMaster.
 */
export function migrarV1aV2(v1: EdicioClipV1, recursId: string): EdicioV2 {
  const format = v1.formatActiu;
  const formats = [format, ...FORMAT_LIST.filter((f) => f !== format && v1.enquadres[f])];
  const e = edicioBuida(format, 30);
  e.formats = formats;
  const principal = e.pistes[0] as PistaVideo;
  const encaix: Partial<Record<FormatClip, Encaix>> = {};
  for (const f of formats) encaix[f] = { ...ENQUADRE_DEFECTE, ...(v1.enquadres[f] ?? {}) };
  const trams = [...v1.trams].sort((a, b) => a.inici - b.inici);
  trams.forEach((t, i) => {
    principal.clips.push(
      nouClipVideo(recursId, t.inici, t.fi, {
        id: `c-${t.id}`,
        encaix: clona(encaix),
        audio: {
          ...audioDeClipDefecte("veu"),
          volum: v1.audio.volum,
          fosaEntrada: i === 0 ? v1.audio.fosaEntrada : 0,
          fosaSortida: i === trams.length - 1 ? v1.audio.fosaSortida : 0,
        },
      }),
    );
  });
  e.audioMaster = { ...audioMasterDefecte(), normalitzar: v1.audio.normalitzar };

  const retols: ClipRetol[] = [];
  for (const r of v1.retols) {
    const iv = intervalV1(trams, r.inici, r.fi);
    if (!iv) continue;
    retols.push({ id: r.id, tipus: "retol", inici: iv.inici, durada: iv.durada, regidorId: r.regidorId ?? null, nom: r.nom, linia2: r.linia2, color: r.color, plantilla: r.plantilla, posicio: clona(r.posicio) });
  }
  if (retols.length) e.pistes.push({ id: "p-retols", nom: "Rètols", tipus: "grafics", clips: retols });

  const textos: ClipText[] = [];
  for (const x of v1.textos) {
    const iv = intervalV1(trams, x.inici, x.fi);
    if (!iv) continue;
    const pos = x.posicio[format] ?? posicioGanxoDefecte(format);
    const perFormat: ClipVideo["transformPerFormat"] = {};
    for (const f of FORMAT_LIST) if (f !== format && x.posicio[f]) perFormat[f] = { x: x.posicio[f]!.x, y: x.posicio[f]!.y };
    const animacio: Animacio = x.animacio === "cap" ? null : { id: x.animacio, durada: 0.3 };
    textos.push({
      id: x.id,
      tipus: "text",
      inici: iv.inici,
      durada: iv.durada,
      text: x.text,
      funcio: x.tipus,
      estil: clona(x.estil),
      ampladaMax: x.ampladaMax,
      transform: { x: pos.x, y: pos.y, escala: 1, rotacio: 0, opacitat: 1 },
      ...(Object.keys(perFormat).length ? { transformPerFormat: perFormat } : {}),
      animEntrada: animacio,
      animSortida: x.animacio === "cap" ? null : { id: "fosa", durada: 0.3 },
    });
  }
  // Textos que se solapen en temps: una pista per capa
  const pistesText: ClipText[][] = [];
  for (const t of textos.sort((a, b) => a.inici - b.inici)) {
    const lliure = pistesText.find((p) => fiClip(p[p.length - 1]) <= t.inici + 1e-6);
    if (lliure) lliure.push(t);
    else pistesText.push([t]);
  }
  pistesText.forEach((clips, i) => e.pistes.push({ id: `p-text-${i + 1}`, nom: i ? `Text ${i + 1}` : "Text", tipus: "grafics", clips }));

  const s = v1.subtitols;
  e.subtitols = {
    activat: s.activat,
    plantilla: s.plantilla,
    estil: clona(s.estil),
    posicioY: clona(s.posicioY),
    maxCaractersLinia: s.maxCaractersLinia,
    maxLinies: s.maxLinies,
    ...(s.paraulesPerGrup != null ? { paraulesPerGrup: s.paraulesPerGrup } : {}),
    ...(s.colorPerParlant ? { colorPerParlant: clona(s.colorPerParlant) } : {}),
    linies: s.linies.flatMap((l) => {
      const mig = (l.inici + l.fi) / 2;
      const i = trams.findIndex((t) => mig >= t.inici && mig <= t.fi);
      if (i < 0) return [];
      return [{ ...clona(l), clipId: principal.clips[i].id }];
    }),
  };
  e.barraProgres = { ...v1.barraProgres };
  if (v1.publicacio) e.publicacio = { ...v1.publicacio };
  return normalitzaEdicio(e);
}

/** Converteix una LiniaSubtitol de la base (temps del recurs) en línia V2 lligada a un clip. */
export function liniaDeClip(l: LiniaSubtitol, clipId: string): LiniaSubtitolV2 {
  return { ...l, clipId };
}
