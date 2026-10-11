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

import { clonaJson, comparteix } from "./estructura";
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
  fontRefSchema,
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
  DISPOSICIONS,
  INTERPOLACIO_IDS,
  defTransicio,
  esAnimacioId,
  esEfecteRef,
  esTransicioRef,
  transformPerCaixa,
  type AnimacioTextId,
  type EfecteId,
  type PlantillaSistemaId,
  type TransicioId,
} from "./cataleg";
import { duradaClip, duradaProjecte, fiClip } from "./temps";
import { recursosDeCapa, validaPropsCapa } from "./capes";
import { extensionsQueAfectenRender, validaExtensio } from "./extensions";

export type Segons = number;
export type ValorParam = number | string | boolean;

/** Durada màxima del projecte (s): ALTAVEU_MAX_DURADA (el servidor la pot rebaixar per entorn) */
export const ALTAVEU_MAX_DURADA = DURADA_MAX;

/** v3: límits addicionals */
export const LIMITS_EDICIO_V3 = {
  sequencies: 12,
  angles: 6,
} as const;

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

/** = InterpolacioId (lib/altaveu/cataleg.ts). «bezier» (v3, C6): corba de `Keyframe.bezier`. */
export type Interpolacio = "lineal" | "suau" | "entrada" | "sortida" | "constant" | "bezier";

/** Punts de control d'una corba de Bézier cúbica (x1, y1, x2, y2) com a CSS cubic-bezier; x dins [0, 1]. */
export type CorbaBezier = [number, number, number, number];

export interface Keyframe {
  /** segons relatius a l'inici del clip a la línia de temps */
  t: Segons;
  v: number;
  /** interpolació cap al fotograma SEGÜENT */
  interp: Interpolacio;
  /** v3 (C6): punts de control si `interp === "bezier"` (si falta, equival a «suau») */
  bezier?: CorbaBezier;
}

/**
 * Propietats animables:
 *   transform:   "x" | "y" | "escala" | "rotacio" | "opacitat"
 *   àudio:       "volum" (dB)
 *   efectes:     `fx:${efecteInstanciaId}:${paramId}` (només paràmetres numèrics amb animable=true)
 *   màscares:    `mask:${mascaraId}:${"cx"|"cy"|"w"|"h"|"rotacio"}`
 *                v3 (B9): `mask:${mascaraId}:p${i}x` | `p${i}y` (punts de la Bézier), `mask:${id}:ploma`
 *   v3:          "vora:gruix" | "vora:radi" (C14), "velocitat" NO (les rampes són `ClipMedia.rampa`)
 *                `ext:${clau}:${prop}` per a propietats de capes del registre (lib/altaveu/capes)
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

/** v3 (B9): punt d'una màscara Bézier (normalitzat a la SORTIDA) amb nanses relatives opcionals */
export interface PuntBezier {
  x: number;
  y: number;
  /** nansa d'entrada i de sortida (desplaçament normalitzat respecte del punt); sense nanses = vèrtex */
  ent?: [number, number] | null;
  sor?: [number, number] | null;
}

/** v3 (B8): qualificador HSL (màscara de color). Rangs en [0, 1] (to: 0 = vermell, circular). */
export interface QualificadorHsl {
  to: [number, number];
  saturacio: [number, number];
  lluminositat: [number, number];
  /** suavitat de les vores del rang (0..0.5) */
  suavitat: number;
}

export interface Mascara {
  id: string;
  /** v3: «bezier» (B9, `punts`) i «qualificador» (B8, `qualificador`; ignora cx/cy/w/h) */
  forma: "rectangle" | "el·lipse" | "bezier" | "qualificador";
  /** normalitzats a la SORTIDA */
  cx: number;
  cy: number;
  w: number;
  h: number;
  rotacio: number;
  /** px de sortida de vora suau */
  ploma: number;
  /**
   * v3: «limita» = la màscara no fa res per si sola; només delimita els efectes
   * que hi apunten (`EfecteAplicat.mascaraId`, B8/B9). «alfa» = retalla el clip
   * (fora de la màscara és transparent, B9).
   */
  efecte: "difuminat" | "pixelat" | "negre" | "color" | "limita" | "alfa";
  /** sigma (difuminat) o mida del bloc (pixelat) */
  intensitat: number;
  color?: string;
  invertida: boolean;
  /** v3 (B9) */
  punts?: PuntBezier[];
  tancada?: boolean;
  /** v3 (B8) */
  qualificador?: QualificadorHsl;
}

/**
 * v3: referència a un efecte o transició: un id del catàleg o una entrada de la
 * biblioteca pròpia (`bib:<id>`, lib/altaveu/cataleg/biblioteca.ts).
 */
export type EfecteRef = EfecteId | `bib:${string}`;
export type TransicioRef = TransicioId | `bib:${string}`;

export interface EfecteAplicat {
  /** id d'instància (clau per als fotogrames clau fx:…) */
  id: string;
  efecte: EfecteRef;
  params: Record<string, ValorParam>;
  actiu: boolean;
  /** v3 (B8/B9): l'efecte només s'aplica dins d'aquesta màscara del clip */
  mascaraId?: string | null;
}

/** v3 (B6): modes de fusió d'una capa amb el que té a sota (ffmpeg `blend`, GLSL equivalent) */
export const MODES_FUSIO = ["normal", "multiplica", "pantalla", "superposa", "aclareix", "enfosqueix", "diferencia", "suma", "llum-suau", "llum-forta"] as const;
export type ModeFusio = (typeof MODES_FUSIO)[number];

/** v3 (C14): vora d'una capa (pantalla dividida). Animable: "vora:gruix", "vora:radi". */
export interface Vora {
  /** px de referència (costat curt 1080) */
  gruix: number;
  color: string;
  /** radi de les cantonades, px de referència */
  radi: number;
}

/** v3 (C1): punt d'una rampa de velocitat; `p` = posició dins del tram del recurs (0 = entrada, 1 = sortida). */
export interface PuntRampa {
  p: number;
  /** velocitat 0.1..10 en aquest punt (interpolació lineal entre punts) */
  v: number;
}

/** v3: camps comuns de les capes visuals (vídeo, imatge, fotograma, seqüència, multicàmera, capa) */
export interface ExtraVisualV3 {
  /** B6 */
  fusio?: ModeFusio;
  /** C14 */
  vora?: Vora | null;
  /** C5: la posició segueix un seguiment manual de l'edició (EdicioV3.seguiments) */
  seguiment?: { seguimentId: string; dx: number; dy: number; escala?: boolean } | null;
  /** C7: interpolació espacial de x/y (camí de moviment) */
  cami?: "lineal" | "corba";
}

// ─── Clips ────────────────────────────────────────────────────────────────────

interface ClipBase {
  id: string;
  /** inici a la línia de temps (derivat a la pista principal) */
  inici: Segons;
  nom?: string;
  /** clips enllaçats (vídeo + àudio separat, C8): es mouen i es tallen junts */
  grupId?: string | null;
  /** v3 (C9): grup d'usuari (EdicioV3.grups) */
  agrupacioId?: string | null;
  /** Plantilles: espai buit que l'usuari omple («Rèplica», «Logo»...) */
  ranura?: string | null;
  keyframes?: Keyframes;
  /** v3 (F7/F6): etiqueta de color del clip a la línia de temps */
  etiquetaColor?: string | null;
  /** v3: dades d'extensions per clau de registre (lib/altaveu/extensions.ts) */
  ext?: Record<string, unknown>;
}

interface ClipMedia extends ClipBase {
  /** null només si `ranura` (o seqüència/multicàmera, que no tenen recurs propi) */
  recursId: string | null;
  /** temps del recurs */
  entrada: Segons;
  sortida: Segons;
  /** 0.25..4 (constant per clip; si hi ha `rampa`, és ignorada) */
  velocitat: number;
  /** v3 (C2): reprodueix el tram del recurs al revés */
  revers?: boolean;
  /** v3 (C1): rampa de velocitat (≥ 2 punts ordenats per p, de 0 a 1) */
  rampa?: PuntRampa[] | null;
  /** v3 (C1): com es conserva el to de l'àudio quan la velocitat no és 1 */
  to?: "atempo" | "rubberband" | "cap";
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
  /** v3 (D6): panoràmica −1 (esquerra) .. 1 (dreta); animable "pan" */
  pan?: number;
}

export type Animacio = { id: AnimacioTextId; durada: Segons } | null;

export interface ClipVideo extends ClipMedia, ExtraVisualV3 {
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

export interface ClipImatge extends ClipBase, ExtraVisualV3 {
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
export interface ClipFotograma extends ClipBase, ExtraVisualV3 {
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
  /** v3 (D10): preses alternatives (gravacions); la vigent és la del clip */
  preses?: Array<{ id: string; recursId: string; entrada: Segons; sortida: Segons; nom: string }>;
  /** v3 (D8): tempo de la música per ajustar per compassos */
  tempo?: { bpm: number; compas: number; primerTemps: Segons } | null;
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
  /** v3 (E1): estils per tram de caràcters [inici, fi) sobre `text` */
  trams?: Array<{ inici: number; fi: number; estil: Partial<EstilText> }>;
  /** v3 (E1): degradat, contorns múltiples i ombres */
  estilRic?: EstilRic | null;
  /** v3 (E1): animació per lletra/paraula (catàleg ANIMACIONS_LLETRA) */
  animLletra?: { id: string; unitat: "lletra" | "paraula" | "linia"; retard: Segons; durada: Segons } | null;
  /** v3 (E7): text sobre un camí */
  cami?: { tipus: "arc" | "cercle" | "ona"; corba: number } | null;
  /** v3 (E7): el farciment del text és un vídeo/imatge (text amb màscara de vídeo) */
  farcimentRecurs?: { recursId: string; entrada: Segons } | null;
  /** v3 (E4): camp editable de plantilla que omple aquest text */
  campId?: string | null;
}

/** v3 (E1) */
export interface EstilRic {
  degradat?: { colors: string[]; angle: number } | null;
  contorns?: Array<{ color: string; gruix: number }>;
  ombres?: Array<{ color: string; dx: number; dy: number; difuminat: number; opacitat: number }>;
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
  /** Escala per format (1 = mides de la plantilla), manipulada al visor */
  escala?: Partial<Record<FormatClip, number>>;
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

// ─── v3: tipus de clip nous ───────────────────────────────────────────────────

/** Propietats visuals de ClipVideo reutilitzades per seqüències niades i multicàmera */
type VisualDeVideo = Pick<ClipVideo, "transform" | "transformPerFormat" | "encaix" | "ajust" | "efectes" | "mascares" | "audio" | "animEntrada" | "animSortida">;

/**
 * v3 (C4): seqüència niada (compound clip). `entrada/sortida` són temps de la
 * seqüència niada (EdicioV3.sequencies[sequenciaId]). Al render es
 * pre-renderitza (registre de clips: lib/altaveu/render/registre/clips/sequencia.ts).
 */
export interface ClipSequencia extends ClipMedia, ExtraVisualV3, VisualDeVideo {
  tipus: "sequencia";
  sequenciaId: string;
}

/**
 * v3 (C11): tram d'una seqüència multicàmera amb l'angle actiu. `entrada/sortida`
 * són temps del rellotge comú de la multicàmera; l'expansor «multicam» el
 * converteix en un ClipVideo de l'angle (recurs + offset) abans d'avaluar.
 */
export interface ClipMulticam extends ClipMedia, ExtraVisualV3, VisualDeVideo {
  tipus: "multicam";
  sequenciaId: string;
  angle: string;
}

/** v3 (B7): capa d'ajust: aplica els seus efectes (i màscares) a tot el que té a sota mentre dura. */
export interface ClipAjust extends ClipBase {
  tipus: "ajust";
  durada: Segons;
  /** opacitat de l'ajust 0..1 (barreja amb l'original; animable "opacitat") */
  opacitat: number;
  efectes: EfecteAplicat[];
  mascares: Mascara[];
}

/**
 * v3: capa gràfica genèrica del registre de capes (lib/altaveu/capes/**):
 * forma (E6), gràfic de dades (E2), Lottie (E3), document (E8), targeta de
 * titular/tuit (E9), comptador/rellotge (E10)... `props` el valida el registre.
 */
export interface ClipCapa extends ClipBase, ExtraVisualV3 {
  tipus: "capa";
  /** id del tipus de capa (registre) */
  capa: string;
  durada: Segons;
  transform: Transform;
  transformPerFormat?: ClipVideo["transformPerFormat"];
  props: Record<string, unknown>;
  efectes?: EfecteAplicat[];
  mascares?: Mascara[];
  animEntrada?: Animacio;
  animSortida?: Animacio;
  animContinua?: ClipText["animContinua"];
  /** E4 */
  campId?: string | null;
}

export type ClipVisual = ClipVideo | ClipImatge | ClipFotograma | ClipColor | ClipSequencia | ClipMulticam | ClipAjust;
export type ClipGrafic = ClipText | ClipRetol | ClipAdhesiu | ClipCapa;
export type Clip = ClipVisual | ClipAudio | ClipGrafic;
export type ClipAmbMedia = ClipVideo | ClipAudio;
/** Clips amb entrada/sortida (durada = tram / velocitat) */
export type ClipAmbTram = ClipVideo | ClipAudio | ClipSequencia | ClipMulticam;
/** Clips v2 «clàssics» de vídeo (els que l'escena i el planificador saben dibuixar directament) */
export type ClipVisualV2 = ClipVideo | ClipImatge | ClipFotograma | ClipColor;
export type ClipGraficV2 = ClipText | ClipRetol | ClipAdhesiu;

export function esClipAmbTram(c: Pick<Clip, "tipus">): c is ClipAmbTram {
  return c.tipus === "video" || c.tipus === "audio" || c.tipus === "sequencia" || c.tipus === "multicam";
}

// ─── Pistes ───────────────────────────────────────────────────────────────────

interface PistaBase {
  id: string;
  nom: string;
  oculta?: boolean;
  bloquejada?: boolean;
  /** v3 (C9): totes les pistes es poden silenciar i fer solo (abans només les d'àudio) */
  silenciada?: boolean;
  solo?: boolean;
  /** v3: pista especial del registre de l'editor (components/altaveu/editor/registre/pistes) */
  especial?: string | null;
  /** v3: color de la capçalera */
  color?: string | null;
  /** v3: dades d'extensions */
  ext?: Record<string, unknown>;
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
  clips: ClipAudio[];
  /** v3 (D6): panoràmica −1..1 */
  pan?: number;
  /** v3 (D6): bus de sortida (EdicioV3.busos); sense bus = bus del rol */
  busId?: string | null;
  /** v3 (D2): efectes de la pista (EQ, compressor, de-esser, limitador...) després dels clips */
  efectes?: EfecteAplicat[];
  /** v3 (D7): fosos creuats automàtics entre clips que es toquen (s; 0 = cap) */
  fosCreuat?: Segons;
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
  /** v3: també `bib:<id>` (biblioteca pròpia) */
  tipus: TransicioRef;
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
  /**
   * Disposició per format manipulada al visor (lib/altaveu/disposicio.ts):
   * ancoratge horitzontal `x` (segons l'alineació), mida de la font i amplada
   * màxima del bloc (fracció de l'amplada útil; amb ajust automàtic de línia).
   */
  disposicio?: Partial<Record<FormatClip, { x?: number; mida?: number; ampladaMax?: number }>>;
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
  /** objectiu integrat (LUFS). v3 (D9): −30..−8 (abans només −14 | −16 | −23) */
  lufs: number;
  limitador: boolean;
  /** v3 (D9): pic real màxim (dBTP), defecte −1.5 */
  picMaxim?: number;
  /** v3 (D9): preset de plataforma aplicat (cataleg/audio.ts: NORMALITZACIO_PLATAFORMES) */
  plataforma?: string | null;
}

export interface Marcador {
  id: string;
  t: Segons;
  nom: string;
  color: string;
  /** «capitol» s'exporta com a capítol de l'MP4 i com a text per a YouTube; v3: «ritme» (D5), «pla» (C12), «avis» (A8) */
  tipus: "nota" | "capitol" | "ritme" | "pla" | "avis";
  /** v3 (F6): nota llarga i durada (marcador de rang) */
  nota?: string;
  durada?: Segons;
}

/** Kit de marca (VideoMarca.dades) */
export interface MarcaV2 {
  /** v3 (E11): fonts pujades del kit (ids de VideoActiu FONT) i paleta ampliada */
  fontsActius?: string[];
  paleta?: string[];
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

/**
 * Edició v3 (CONTRACTE v3: docs/altaveu/v3-contracte.md §1).
 *
 * L'ARREL és la seqüència principal (pistes, transicions, subtítols, ducking,
 * marcadors): així l'escena, el planificador i l'editor operen sempre sobre una
 * `Edicio` que és una sola línia de temps. Les seqüències addicionals (C10),
 * niades (C4) i multicàmera (C11) són a `sequencies` i `vistaSequencia(e, id)`
 * en retorna una `Edicio` amb aquella seqüència a l'arrel.
 */
export interface EdicioV3 {
  versio: 3;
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
  marca: {
    logo: boolean;
    intro: boolean;
    outro: boolean;
    /** posició i escala del logo per format en aquesta edició (manipulades al visor); si falta, la del kit de marca */
    logoPosicio?: Partial<Record<FormatClip, { x: number; y: number; escala: number }>>;
  };
  publicacio?: { text: string; enllacAlMoment: boolean };

  // ── v3 (tot opcional: una edició v2 migrada és vàlida tal qual) ──
  /** Nom de la seqüència principal (C10) */
  nomPrincipal?: string;
  /** C4, C10, C11 */
  sequencies?: Sequencia[];
  /** C5: seguiments manuals assistits (punts per fotograma clau) */
  seguiments?: Seguiment[];
  /** C9: grups de clips */
  grups?: GrupClips[];
  /** D6: busos del mesclador (a més dels tres de rol) */
  busos?: BusAudio[];
  /** E4: camps editables d'una plantilla */
  camps?: CampPlantilla[];
  /** A4: correccions de la transcripció fetes des dels subtítols (per proposar al ple) */
  correccions?: CorreccioTranscripcio[];
  /** A8: transparència de muntatge */
  transparencia?: { marcaTalls: boolean; avisos: boolean };
  /** Dades d'extensions de paquets, validades pel registre (lib/altaveu/extensions.ts) */
  ext?: Record<string, unknown>;
}

/** Edició vigent */
export type Edicio = EdicioV3;

/** Esquema anterior (versio 2), només per a `migrarV2aV3`. */
export type EdicioV2 = Omit<EdicioV3, "versio" | "nomPrincipal" | "sequencies" | "seguiments" | "grups" | "busos" | "camps" | "correccions" | "transparencia" | "ext"> & { versio: 2 };

/** Id fix de la seqüència arrel (C10) */
export const SEQUENCIA_PRINCIPAL = "principal";

/** v3 (C4/C10/C11): una línia de temps addicional */
export interface Sequencia {
  id: string;
  nom: string;
  /** linia = línia de temps independent (C10, exportable); niada = compound clip (C4); multicam = angles sincronitzats (C11) */
  tipus: "linia" | "niada" | "multicam";
  pistes: Pista[];
  transicions: Transicio[];
  subtitols?: SubtitolsV2;
  ducking?: Ducking;
  marcadors?: Marcador[];
  /** multicam: angles; el rellotge comú comença a 0 */
  angles?: AngleMulticam[];
  /** formats propis (si no, els de l'edició) */
  formatPrincipal?: FormatClip;
}

export interface AngleMulticam {
  id: string;
  nom: string;
  recursId: string;
  /** temps del recurs que correspon a l'instant 0 del rellotge comú (D4: sincronització per àudio) */
  offset: Segons;
  /** l'àudio d'aquest angle és el de referència */
  audioMestre?: boolean;
}

export interface Seguiment {
  id: string;
  nom: string;
  /** clip on s'ha fet el seguiment (temps relatiu a aquest clip) */
  clipId: string;
  /** punts (normalitzats a la sortida) per fotograma clau, ordenats per t */
  punts: Array<{ t: Segons; x: number; y: number; escala?: number }>;
}

export interface GrupClips {
  id: string;
  nom: string;
  clipIds: string[];
  color?: string;
}

export interface BusAudio {
  id: string;
  nom: string;
  /** dB */
  volum: number;
  pan?: number;
  silenciat?: boolean;
  solo?: boolean;
  efectes: EfecteAplicat[];
}

export interface CampPlantilla {
  id: string;
  nom: string;
  tipus: "text" | "imatge" | "video" | "color" | "numero";
  /** on s'aplica: clip i propietat (`text`, `recursId`, `color`, `props.<clau>`) */
  destins: Array<{ clipId: string; prop: string }>;
  valorDefecte?: ValorParam | null;
}

export interface CorreccioTranscripcio {
  id: string;
  recursId: string;
  /** temps del recurs */
  inici: Segons;
  fi: Segons;
  original: string;
  corregit: string;
  /** estat de la proposta al ple (A4) */
  estat: "local" | "proposada" | "acceptada" | "rebutjada";
  propostaId?: string | null;
}

// ─── Accés a l'estructura ─────────────────────────────────────────────────────

export function pistaPrincipal(e: Edicio): PistaVideo | null {
  return (e.pistes.find((p) => p.tipus === "video" && p.principal) as PistaVideo | undefined) ?? null;
}

export function totsElsClips(e: Edicio): Array<{ clip: Clip; pista: Pista; index: number }> {
  const out: Array<{ clip: Clip; pista: Pista; index: number }> = [];
  for (const pista of e.pistes) (pista.clips as Clip[]).forEach((clip, index) => out.push({ clip, pista, index }));
  return out;
}

/** v3: clips de l'arrel i de totes les seqüències */
export function clipsDeTotesLesSequencies(e: Edicio): Clip[] {
  const out: Clip[] = [];
  for (const p of e.pistes) out.push(...(p.clips as Clip[]));
  for (const q of e.sequencies ?? []) for (const p of q.pistes) out.push(...(p.clips as Clip[]));
  return out;
}

export function trobaClip(e: Edicio, id: string): { clip: Clip; pista: Pista; index: number } | null {
  for (const pista of e.pistes) {
    const index = (pista.clips as Clip[]).findIndex((c) => c.id === id);
    if (index >= 0) return { clip: pista.clips[index] as Clip, pista, index };
  }
  return null;
}

export function esClipMedia(c: Clip): c is ClipVideo | ClipAudio {
  return c.tipus === "video" || c.tipus === "audio";
}

/** Recurs que fa servir un clip (o null: color, text, rètol, emoji, ranura buida, seqüència, multicàmera). */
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

/**
 * v3: tots els recursos que un clip necessita (el seu, preses, farciment de
 * text, els de les capes del registre). Els de seqüències i angles els afegeix
 * `recursosDe`.
 */
export function recursosDeClip(c: Clip): string[] {
  const out: string[] = [];
  const r = recursDeClip(c);
  if (r) out.push(r);
  if (c.tipus === "audio" && c.preses) for (const p of c.preses) out.push(p.recursId);
  if (c.tipus === "text" && c.farcimentRecurs?.recursId) out.push(c.farcimentRecurs.recursId);
  if (c.tipus === "capa") out.push(...recursosDeCapa(c.capa, c.props));
  return out;
}

/** Ids dels recursos referenciats per l'edició (totes les seqüències), ordenats i sense repetir (VideoProjecteRecurs). */
export function recursosDe(e: Edicio): string[] {
  const s = new Set<string>();
  const dePistes = (pistes: Pista[]) => {
    for (const p of pistes) for (const c of p.clips as Clip[]) for (const r of recursosDeClip(c)) s.add(r);
  };
  dePistes(e.pistes);
  for (const q of e.sequencies ?? []) {
    dePistes(q.pistes);
    for (const a of q.angles ?? []) s.add(a.recursId);
  }
  return Array.from(s).sort();
}

// ─── v3: seqüències ───────────────────────────────────────────────────────────

/** Seqüència (o null). `SEQUENCIA_PRINCIPAL` no és a `sequencies`: és l'arrel. */
export function trobaSequencia(e: Edicio, id: string): Sequencia | null {
  return (e.sequencies ?? []).find((q) => q.id === id) ?? null;
}

/**
 * Edició amb la seqüència `id` a l'arrel (per avaluar-la, renderitzar-la o
 * editar-la amb les mateixes funcions que la principal). Comparteix fps,
 * formats, marca i màster; si la seqüència no té subtítols, ducking o
 * marcadors propis, en té de buits. La resta de seqüències es conserven (per a
 * les niades dins de niades). `id === SEQUENCIA_PRINCIPAL` retorna `e`.
 */
export function vistaSequencia(e: Edicio, id: string): Edicio {
  if (id === SEQUENCIA_PRINCIPAL) return e;
  const q = trobaSequencia(e, id);
  if (!q) throw new Error(`Seqüència inexistent: ${id}`);
  const format = q.formatPrincipal ?? e.formatPrincipal;
  return {
    ...e,
    formatPrincipal: format,
    formats: e.formats.includes(format) ? e.formats : [format, ...e.formats],
    pistes: q.pistes,
    transicions: q.transicions,
    subtitols: q.subtitols ?? { ...subtitolsV2DePlantilla(e.subtitols.plantilla, format), activat: false },
    ducking: q.ducking ?? e.ducking,
    marcadors: q.marcadors ?? [],
    barraProgres: { ...e.barraProgres, activat: false },
    marca: { logo: false, intro: false, outro: false },
    nomPrincipal: q.nom,
  };
}

/**
 * Escriu a `e` el contingut de la seqüència `id` a partir d'una vista editada
 * (inversa de `vistaSequencia`). Retorna una edició nova (no normalitzada).
 */
export function desaVistaSequencia(e: Edicio, id: string, vista: Edicio): Edicio {
  if (id === SEQUENCIA_PRINCIPAL) return { ...vista, sequencies: e.sequencies, nomPrincipal: e.nomPrincipal };
  return {
    ...e,
    sequencies: (e.sequencies ?? []).map((q) =>
      q.id !== id ? q : { ...q, pistes: vista.pistes, transicions: vista.transicions, subtitols: q.subtitols || vista.subtitols.linies.length ? vista.subtitols : undefined, ducking: q.ducking ? vista.ducking : undefined, marcadors: vista.marcadors.length || q.marcadors ? vista.marcadors : undefined },
    ),
  };
}

/** Durada d'una seqüència (C4: límit de `sortida` d'un ClipSequencia). */
export function duradaSequencia(e: Edicio, id: string): number {
  return duradaProjecte(vistaSequencia(e, id));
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

function edicioBuida(format: FormatClip, fps: 25 | 30 = 30): Edicio {
  return {
    versio: 3,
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
      /** Omple les ranures d'una plantilla (Edicio amb clips «ranura») */
      tipus: "plantilla";
      plantilla: Edicio;
      ranures: Record<string, { recursId: string; entrada?: number; sortida?: number; durada?: number }>;
    };

export function edicioPerDefecte(op: OpcionsEdicioV2): Edicio {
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

/** Edicio (amb ranures buides) d'una plantilla de sistema. */
export function edicioDePlantillaSistema(id: PlantillaSistemaId, format: FormatClip): Edicio {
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
  return clonaJson(v);
}

const r3 = (t: number) => arrodoneix(t, 3);

/** Mínim d'un clip a la línia de temps (s) */
const DURADA_MINIMA = 0.04;

function canviaDurada(c: Clip, durada: number): void {
  if (esClipAmbTram(c)) c.sortida = r3(c.entrada + durada * c.velocitat);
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
export function normalitzaEdicio(entrada: Edicio): Edicio {
  return normalitzaEdicioInSitu(clona(entrada));
}

/**
 * Com `normalitzaEdicio` però SENSE còpia: muta i retorna `e`. Només per a una
 * edició que el cridador acaba de copiar i que no comparteix amb ningú (els
 * reducers: `const e = clona(e0); …; return normalitzaDesDe(e0, e)`).
 */
export function normalitzaEdicioInSitu(e0: Edicio): Edicio {
  const e = normalitzaLinia(e0);
  // v3: cada seqüència addicional es normalitza igual que l'arrel
  if (e.sequencies?.length) {
    e.sequencies = e.sequencies.map((q) => {
      const v = normalitzaLinia(vistaSequencia({ ...e, sequencies: [q] }, q.id));
      return { ...q, pistes: v.pistes, transicions: v.transicions, ...(q.subtitols ? { subtitols: v.subtitols } : {}), ...(q.marcadors ? { marcadors: v.marcadors } : {}) };
    });
  } else if (e.sequencies) delete e.sequencies;
  // v3: grups sense clips inexistents
  if (e.grups) {
    const ids = new Set(clipsDeTotesLesSequencies(e).map((c) => c.id));
    e.grups = e.grups.map((g) => ({ ...g, clipIds: g.clipIds.filter((x) => ids.has(x)) })).filter((g) => g.clipIds.length > 0);
  }
  return e;
}

/**
 * Final d'un reducer: normalitza in situ la còpia `propia` (feta de `e0`) i hi
 * aplica compartició estructural amb `e0` (lib/altaveu/estructura.ts): els clips,
 * pistes i línies que no han canviat conserven la referència d'`e0`, i si no ha
 * canviat res es retorna `e0` mateix.
 */
export function normalitzaDesDe(e0: Edicio, propia: Edicio): Edicio {
  return comparteix(e0, normalitzaEdicioInSitu(propia));
}

/** Normalització d'una sola línia de temps (l'arrel d'una Edicio), in situ. */
function normalitzaLinia(e: Edicio): Edicio {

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
      if (esClipAmbTram(c)) {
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
  e: Edicio,
  recursos: Map<string, RecursValidacio> | RecursValidacio[],
  projecteEspaiId: string | null = null,
): { ok: true; espaiMunicipalId: string | null; adoptaAmbit: boolean } | { ok: false; error: ErrorEdicio } {
  const mapa = recursos instanceof Map ? recursos : new Map(recursos.map((r) => [r.id, r]));
  const necessari = new Map<string, { inici: number; fi: number }>();
  const clipsTots = clipsDeTotesLesSequencies(e);
  for (const clip of clipsTots) {
    for (const extra of recursosDeClip(clip)) if (!mapa.get(extra)) return { ok: false, error: { codi: "RECURS_INEXISTENT", recursId: extra } };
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
  for (const q of e.sequencies ?? []) for (const a of q.angles ?? []) if (!mapa.get(a.recursId)) return { ok: false, error: { codi: "RECURS_INEXISTENT", recursId: a.recursId } };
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
export function clauRender(e0: Edicio, format: FormatClip, recursosRevisio: Record<string, number>, sequenciaId: string = SEQUENCIA_PRINCIPAL): string {
  const e = vistaSequencia(e0, sequenciaId);
  const usats = recursosDe(e);
  const senseUi = (pistes: Pista[]) =>
    pistes.map((p) => ({
      ...p,
      nom: undefined,
      bloquejada: undefined,
      color: undefined,
      clips: (p.clips as Clip[]).map((c) => ({ ...c, nom: c.tipus === "retol" ? c.nom : undefined, etiquetaColor: undefined, agrupacioId: undefined })),
    }));
  const pistes = senseUi(e.pistes);
  const part = {
    // v3: només si hi són (una edició v2 migrada conserva la mateixa clau)
    sequencies: e.sequencies?.length ? e.sequencies.map((q) => ({ ...q, nom: undefined, pistes: senseUi(q.pistes) })) : undefined,
    seguiments: e.seguiments?.length ? e.seguiments : undefined,
    busos: e.busos?.length ? e.busos : undefined,
    ext: extensionsQueAfectenRender(e.ext),
    sequencia: sequenciaId === SEQUENCIA_PRINCIPAL ? undefined : sequenciaId,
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

/** @deprecated nom v2: `clauRender` */
export const clauRenderV2 = clauRender;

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
const ext = z.record(z.string().min(1).max(60), z.unknown()).optional();
const parell01 = z.tuple([finit.min(0).max(1), finit.min(0).max(1)]);

const keyframesSchema = z.record(
  z.string().min(1).max(120),
  z
    .array(z.object({ t: finit.min(0).max(24 * 3600), v: finit, interp, bezier: z.tuple([finit.min(0).max(1), finit.min(-5).max(5), finit.min(0).max(1), finit.min(-5).max(5)]).optional() }))
    .min(1)
    .max(LIMITS_EDICIO.keyframesPerPropietat),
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
const nansa = z.tuple([finit.min(-2).max(2), finit.min(-2).max(2)]).nullable().optional();
const mascaraSchema = z.object({
  id,
  forma: z.enum(["rectangle", "el·lipse", "bezier", "qualificador"]),
  cx: finit.min(-1).max(2),
  cy: finit.min(-1).max(2),
  w: finit.min(0).max(3),
  h: finit.min(0).max(3),
  rotacio: finit.min(-3600).max(3600),
  ploma: finit.min(0).max(500),
  efecte: z.enum(["difuminat", "pixelat", "negre", "color", "limita", "alfa"]),
  intensitat: finit.min(0).max(500),
  color: color.optional(),
  invertida: z.boolean(),
  punts: z.array(z.object({ x: finit.min(-1).max(2), y: finit.min(-1).max(2), ent: nansa, sor: nansa })).max(64).optional(),
  tancada: z.boolean().optional(),
  qualificador: z.object({ to: parell01, saturacio: parell01, lluminositat: parell01, suavitat: finit.min(0).max(0.5) }).optional(),
});
/** v3: id del catàleg o `bib:<id>` (biblioteca); el catàleg i la biblioteca són oberts (registres) */
const efecteRef = z.string().min(1).max(80).refine((x) => esEfecteRef(x), { message: "Efecte desconegut" });
const transicioRef = z.string().min(1).max(80).refine((x) => esTransicioRef(x), { message: "Transició desconeguda" });
const efecteSchema = z.object({ id, efecte: efecteRef, params: z.record(z.string().max(40), valorParam), actiu: z.boolean(), mascaraId: id.nullable().optional() });
const efectes = z.array(efecteSchema).max(20);
const mascares = z.array(mascaraSchema).max(10);
const anim = z.object({ id: z.string().min(1).max(40).refine((x) => esAnimacioId(x), { message: "Animació desconeguda" }), durada: finit.min(0).max(10) }).nullable();
const animContinua = z.object({ id: z.enum(["batec", "flota"]).nullable() }).nullable().optional();
const audioDeClipSchema = z.object({
  silenciat: z.boolean(),
  volum: finit.min(-60).max(12),
  fosaEntrada: finit.min(0).max(30),
  fosaSortida: finit.min(0).max(30),
  rol: z.enum(["veu", "musica", "efectes"]),
  efectes,
  pan: finit.min(-1).max(1).optional(),
});
const base = {
  id,
  inici: tLinia,
  nom: z.string().max(200).optional(),
  grupId: id.nullable().optional(),
  agrupacioId: id.nullable().optional(),
  ranura: z.string().max(60).nullable().optional(),
  keyframes: keyframesSchema.optional(),
  etiquetaColor: color.nullable().optional(),
  ext,
};
const media = {
  ...base,
  recursId: id.nullable(),
  entrada: tRecurs,
  sortida: tRecurs,
  velocitat: finit.min(0.25).max(4),
  revers: z.boolean().optional(),
  rampa: z.array(z.object({ p: finit.min(0).max(1), v: finit.min(0.1).max(10) })).min(2).max(50).nullable().optional(),
  to: z.enum(["atempo", "rubberband", "cap"]).optional(),
};
const extraVisual = {
  fusio: z.enum(MODES_FUSIO).optional(),
  vora: z.object({ gruix: finit.min(0).max(200), color, radi: finit.min(0).max(1000) }).nullable().optional(),
  seguiment: z.object({ seguimentId: id, dx: finit.min(-2).max(2), dy: finit.min(-2).max(2), escala: z.boolean().optional() }).nullable().optional(),
  cami: z.enum(["lineal", "corba"]).optional(),
};
const visualDeVideo = {
  transform: transformSchema,
  transformPerFormat: transformParcial.optional(),
  encaix: perFormat(encaixSchema).optional(),
  ajust: z.enum(["contenir", "cobrir", "original"]).optional(),
  efectes,
  mascares,
  audio: audioDeClipSchema,
  animEntrada: anim.optional(),
  animSortida: anim.optional(),
};

const clipVideoSchema = z.object({ ...media, ...extraVisual, ...visualDeVideo, tipus: z.literal("video") });
const clipSequenciaSchema = z.object({ ...media, ...extraVisual, ...visualDeVideo, tipus: z.literal("sequencia"), sequenciaId: id });
const clipMulticamSchema = z.object({ ...media, ...extraVisual, ...visualDeVideo, tipus: z.literal("multicam"), sequenciaId: id, angle: id });
const posTransf = { x: finit, y: finit, escala: finit.min(0.05).max(8) };
const clipImatgeSchema = z.object({
  ...base,
  ...extraVisual,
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
const clipFotogramaSchema = z.object({ ...base, ...extraVisual, tipus: z.literal("fotograma"), recursId: id, tRecurs, durada, transform: transformSchema, encaix: perFormat(encaixSchema).optional(), efectes, mascares });
const clipColorSchema = z.object({ ...base, tipus: z.literal("color"), durada, color, color2: color.nullable().optional() });
const clipAjustSchema = z.object({ ...base, tipus: z.literal("ajust"), durada, opacitat: finit.min(0).max(1), efectes, mascares });
const clipAudioSchema = z.object({
  ...media,
  tipus: z.literal("audio"),
  audio: audioDeClipSchema,
  preses: z.array(z.object({ id, recursId: id, entrada: tRecurs, sortida: tRecurs, nom: z.string().max(120) })).max(30).optional(),
  tempo: z.object({ bpm: finit.min(20).max(300), compas: z.number().int().min(1).max(16), primerTemps: finit.min(0) }).nullable().optional(),
});
const estilRicSchema = z
  .object({
    degradat: z.object({ colors: z.array(color).min(2).max(6), angle: finit.min(-360).max(360) }).nullable().optional(),
    contorns: z.array(z.object({ color, gruix: finit.min(0).max(60) })).max(4).optional(),
    ombres: z.array(z.object({ color, dx: finit.min(-200).max(200), dy: finit.min(-200).max(200), difuminat: finit.min(0).max(100), opacitat: finit.min(0).max(1) })).max(4).optional(),
  })
  .nullable()
  .optional();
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
  trams: z.array(z.object({ inici: z.number().int().min(0), fi: z.number().int().min(0), estil: estilTextSchema.partial() })).max(100).optional(),
  estilRic: estilRicSchema,
  animLletra: z.object({ id: z.string().min(1).max(40), unitat: z.enum(["lletra", "paraula", "linia"]), retard: finit.min(0).max(2), durada: finit.min(0).max(5) }).nullable().optional(),
  cami: z.object({ tipus: z.enum(["arc", "cercle", "ona"]), corba: finit.min(-1).max(1) }).nullable().optional(),
  farcimentRecurs: z.object({ recursId: id, entrada: tRecurs }).nullable().optional(),
  campId: id.nullable().optional(),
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
  escala: perFormat(finit.min(0.3).max(4)).optional(),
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
const clipCapaSchema = z.object({
  ...base,
  ...extraVisual,
  tipus: z.literal("capa"),
  capa: z.string().min(1).max(60),
  durada,
  transform: transformSchema,
  transformPerFormat: transformParcial.optional(),
  props: z.record(z.string().max(60), z.unknown()),
  efectes: efectes.optional(),
  mascares: mascares.optional(),
  animEntrada: anim.optional(),
  animSortida: anim.optional(),
  animContinua,
  campId: id.nullable().optional(),
});

const pistaBase = {
  id,
  nom: z.string().max(80),
  oculta: z.boolean().optional(),
  bloquejada: z.boolean().optional(),
  silenciada: z.boolean().optional(),
  solo: z.boolean().optional(),
  especial: z.string().max(60).nullable().optional(),
  color: color.nullable().optional(),
  ext,
};
const pistaSchema = z.discriminatedUnion("tipus", [
  z.object({
    ...pistaBase,
    tipus: z.literal("video"),
    principal: z.boolean(),
    clips: z.array(z.discriminatedUnion("tipus", [clipVideoSchema, clipImatgeSchema, clipFotogramaSchema, clipColorSchema, clipSequenciaSchema, clipMulticamSchema, clipAjustSchema])).max(LIMITS_EDICIO.clips),
  }),
  z.object({
    ...pistaBase,
    tipus: z.literal("audio"),
    rol: z.enum(["veu", "musica", "efectes"]),
    volum: finit.min(-60).max(12),
    clips: z.array(clipAudioSchema).max(LIMITS_EDICIO.clips),
    pan: finit.min(-1).max(1).optional(),
    busId: id.nullable().optional(),
    efectes: efectes.optional(),
    fosCreuat: finit.min(0).max(10).optional(),
  }),
  z.object({ ...pistaBase, tipus: z.literal("grafics"), clips: z.array(z.discriminatedUnion("tipus", [clipTextSchema, clipRetolSchema, clipAdhesiuSchema, clipCapaSchema])).max(LIMITS_EDICIO.clips) }),
]);

const formatSchema = z.enum(["9:16", "1:1", "4:5", "16:9"]);

export const marcaV2Schema = z.object({
  logoRecursId: id.nullable().optional(),
  logoPosicio: perFormat(z.object({ x: finit.min(0).max(1), y: finit.min(0).max(1), escala: finit.min(0.05).max(8) })),
  logoOpacitat: finit.min(0).max(1),
  colors: z.object({ primari: color, secundari: color, text: color, fons: color }),
  fontTitols: fontRefSchema,
  fontText: fontRefSchema,
  plantillaSubtitols: z.enum(["classic", "ressaltat", "paraula", "caixa", "editorial"]),
  introRecursId: id.nullable().optional(),
  outroRecursId: id.nullable().optional(),
  /** v3 (E11): fonts pujades (VideoActiu FONT) del kit i paleta ampliada */
  fontsActius: z.array(id).max(20).optional(),
  paleta: z.array(color).max(16).optional(),
});

const transicioSchema = z.object({ id, clipA: id, clipB: id, tipus: transicioRef, durada: finit.min(0).max(5), params: z.record(z.string().max(40), valorParam).optional() });
const subtitolsSchema = z.object({
  activat: z.boolean(),
  plantilla: z.enum(["classic", "ressaltat", "paraula", "caixa", "editorial"]),
  estil: estilTextSchema,
  posicioY: perFormat(finit.min(0).max(1)),
  disposicio: perFormat(z.object({ x: finit.min(0).max(1).optional(), mida: finit.min(12).max(240).optional(), ampladaMax: finit.min(0.1).max(1).optional() })).optional(),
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
});
const duckingSchema = z.object({
  activat: z.boolean(),
  reduccio: finit.min(-30).max(0),
  atac: finit.min(0).max(5),
  alliberament: finit.min(0).max(5),
  ajustos: z.array(z.object({ t: tLinia, db: finit.min(-60).max(12) })).max(200).optional(),
});
const marcadorSchema = z.object({ id, t: tLinia, nom: z.string().max(120), color, tipus: z.enum(["nota", "capitol", "ritme", "pla", "avis"]), nota: z.string().max(4000).optional(), durada: finit.min(0).max(24 * 3600).optional() });
const marcadorsSchema = z.array(marcadorSchema).max(2000);
const transicionsSchema = z.array(transicioSchema).max(LIMITS_EDICIO.clips);
const pistesSchema = z.array(pistaSchema).min(1).max(LIMITS_EDICIO.pistesVideo + LIMITS_EDICIO.pistesAudio + LIMITS_EDICIO.pistesGrafics);

const sequenciaSchema = z.object({
  id: id.refine((x) => x !== SEQUENCIA_PRINCIPAL, { message: "Id de seqüència reservat" }),
  nom: z.string().max(120),
  tipus: z.enum(["linia", "niada", "multicam"]),
  pistes: z.array(pistaSchema).max(LIMITS_EDICIO.pistesVideo + LIMITS_EDICIO.pistesAudio + LIMITS_EDICIO.pistesGrafics),
  transicions: transicionsSchema,
  subtitols: subtitolsSchema.optional(),
  ducking: duckingSchema.optional(),
  marcadors: marcadorsSchema.optional(),
  angles: z.array(z.object({ id, nom: z.string().max(80), recursId: id, offset: finit.min(-7 * 24 * 3600).max(7 * 24 * 3600), audioMestre: z.boolean().optional() })).max(LIMITS_EDICIO_V3.angles).optional(),
  formatPrincipal: formatSchema.optional(),
});

const campsEdicioV2 = {
  fps: z.union([z.literal(25), z.literal(30)]),
  formatPrincipal: formatSchema,
  formats: z.array(formatSchema).min(1).max(4),
  fons: color,
  pistes: pistesSchema,
  transicions: transicionsSchema,
  subtitols: subtitolsSchema,
  ducking: duckingSchema,
  audioMaster: z.object({
    normalitzar: z.boolean(),
    /** v3 (D9): qualsevol objectiu entre −30 i −8 LUFS (abans −14 | −16 | −23) */
    lufs: finit.min(-30).max(-8),
    limitador: z.boolean(),
    /** v3 (D9) */
    picMaxim: finit.min(-9).max(0).optional(),
    plataforma: z.string().max(40).nullable().optional(),
  }),
  barraProgres: z.object({ activat: z.boolean(), posicio: z.enum(["dalt", "baix"]), color, gruix: finit.min(2).max(40) }),
  marcadors: marcadorsSchema,
  marca: z.object({ logo: z.boolean(), intro: z.boolean(), outro: z.boolean(), logoPosicio: perFormat(z.object({ x: finit.min(0).max(1), y: finit.min(0).max(1), escala: finit.min(0.1).max(5) })).optional() }),
  publicacio: z.object({ text: z.string().max(3000), enllacAlMoment: z.boolean() }).optional(),
};

/** Comprovacions creuades d'una línia de temps (arrel o seqüència). */
function refinaLinia(e: Edicio, ctx: z.RefinementCtx, path: Array<string | number>, idsClip: Set<string>): void {
  const n = (t: Pista["tipus"]) => e.pistes.filter((p) => p.tipus === t).length;
  if (n("video") > LIMITS_EDICIO.pistesVideo) ctx.addIssue({ code: "custom", message: `Màxim ${LIMITS_EDICIO.pistesVideo} pistes de vídeo`, path: [...path, "pistes"] });
  if (n("audio") > LIMITS_EDICIO.pistesAudio) ctx.addIssue({ code: "custom", message: `Màxim ${LIMITS_EDICIO.pistesAudio} pistes d'àudio`, path: [...path, "pistes"] });
  if (n("grafics") > LIMITS_EDICIO.pistesGrafics) ctx.addIssue({ code: "custom", message: `Màxim ${LIMITS_EDICIO.pistesGrafics} pistes de gràfics`, path: [...path, "pistes"] });
  if (e.pistes.filter((p) => p.tipus === "video" && p.principal).length > 1) ctx.addIssue({ code: "custom", message: "Només hi pot haver una pista principal", path: [...path, "pistes"] });
  for (const { clip } of totsElsClips(e)) {
    if (idsClip.has(clip.id)) ctx.addIssue({ code: "custom", message: `Id de clip repetit: ${clip.id}`, path: [...path, "pistes"] });
    idsClip.add(clip.id);
    if (esClipAmbTram(clip) && clip.sortida - clip.entrada < 0.001) ctx.addIssue({ code: "custom", message: `El clip ${clip.id} té la sortida abans de l'entrada`, path: [...path, "pistes"] });
    if ((clip.tipus === "video" || clip.tipus === "audio" || clip.tipus === "imatge") && !clip.recursId && !clip.ranura) ctx.addIssue({ code: "custom", message: `El clip ${clip.id} no té recurs ni ranura`, path: [...path, "pistes"] });
    if (clip.tipus === "capa") {
      const err = validaPropsCapa(clip.capa, clip.props);
      if (err) ctx.addIssue({ code: "custom", message: `Capa ${clip.id} (${clip.capa}): ${err}`, path: [...path, "pistes"] });
    }
    if (clip.ext) for (const [clau, v] of Object.entries(clip.ext)) {
      const err = validaExtensio("clip", clau, v);
      if (err) ctx.addIssue({ code: "custom", message: `Extensió ${clau} del clip ${clip.id}: ${err}`, path: [...path, "pistes"] });
    }
  }
  for (const t of e.transicions) {
    const def = defTransicio(t.tipus);
    if (def && (t.durada < def.duradaMin - 1e-9 || t.durada > def.duradaMax + 1e-9)) ctx.addIssue({ code: "custom", message: `Durada de transició fora de rang (${def.duradaMin}-${def.duradaMax} s)`, path: [...path, "transicions"] });
  }
  if (duradaProjecte(e) > LIMITS_EDICIO.duradaMax + 1e-6) ctx.addIssue({ code: "custom", message: `La durada màxima és de ${LIMITS_EDICIO.duradaMax} s`, path: [...path, "pistes"] });
}

export const edicioV3Schema = z
  .object({
    versio: z.literal(3),
    ...campsEdicioV2,
    nomPrincipal: z.string().max(120).optional(),
    sequencies: z.array(sequenciaSchema).max(LIMITS_EDICIO_V3.sequencies).optional(),
    seguiments: z
      .array(z.object({ id, nom: z.string().max(80), clipId: id, punts: z.array(z.object({ t: finit.min(0), x: finit.min(-1).max(2), y: finit.min(-1).max(2), escala: finit.min(0.05).max(8).optional() })).max(2000) }))
      .max(20)
      .optional(),
    grups: z.array(z.object({ id, nom: z.string().max(80), clipIds: z.array(id).max(LIMITS_EDICIO.clips), color: color.optional() })).max(100).optional(),
    busos: z.array(z.object({ id, nom: z.string().max(80), volum: finit.min(-60).max(12), pan: finit.min(-1).max(1).optional(), silenciat: z.boolean().optional(), solo: z.boolean().optional(), efectes })).max(8).optional(),
    camps: z
      .array(z.object({ id, nom: z.string().max(80), tipus: z.enum(["text", "imatge", "video", "color", "numero"]), destins: z.array(z.object({ clipId: id, prop: z.string().max(80) })).max(20), valorDefecte: valorParam.nullable().optional() }))
      .max(50)
      .optional(),
    correccions: z
      .array(z.object({ id, recursId: id, inici: tRecurs, fi: tRecurs, original: z.string().max(2000), corregit: z.string().max(2000), estat: z.enum(["local", "proposada", "acceptada", "rebutjada"]), propostaId: id.nullable().optional() }))
      .max(2000)
      .optional(),
    transparencia: z.object({ marcaTalls: z.boolean(), avisos: z.boolean() }).optional(),
    ext,
  })
  .superRefine((val, ctx) => {
    const e = val as unknown as Edicio;
    const idsClip = new Set<string>();
    refinaLinia(e, ctx, [], idsClip);
    const idsSeq = new Set<string>();
    (e.sequencies ?? []).forEach((q, i) => {
      if (idsSeq.has(q.id)) ctx.addIssue({ code: "custom", message: `Id de seqüència repetit: ${q.id}`, path: ["sequencies", i] });
      idsSeq.add(q.id);
      refinaLinia(vistaSequencia(e, q.id), ctx, ["sequencies", i], idsClip);
    });
    // Referències de clips a seqüències: existents i sense cicles
    const cicle = cicleSequencies(e);
    if (cicle) ctx.addIssue({ code: "custom", message: `Les seqüències niades formen un cicle: ${cicle.join(" → ")}`, path: ["sequencies"] });
    for (const c of clipsDeTotesLesSequencies(e)) {
      if ((c.tipus === "sequencia" || c.tipus === "multicam") && !idsSeq.has(c.sequenciaId)) ctx.addIssue({ code: "custom", message: `El clip ${c.id} fa referència a una seqüència inexistent`, path: ["pistes"] });
    }
    if (clipsDeTotesLesSequencies(e).length > LIMITS_EDICIO.clips * 2) ctx.addIssue({ code: "custom", message: `Massa clips a totes les seqüències`, path: ["sequencies"] });
    if (recursosDe(e).length > LIMITS_EDICIO.recursos) ctx.addIssue({ code: "custom", message: `Màxim ${LIMITS_EDICIO.recursos} recursos diferents`, path: ["pistes"] });
    if (e.ext) for (const [clau, v] of Object.entries(e.ext)) {
      const err = validaExtensio("edicio", clau, v);
      if (err) ctx.addIssue({ code: "custom", message: `Extensió ${clau}: ${err}`, path: ["ext", clau] });
    }
    if (JSON.stringify(val).length > LIMITS_EDICIO.midaJson) ctx.addIssue({ code: "custom", message: "L'edició és massa gran", path: [] });
  });

/** Esquema v2 (només per validar esborranys antics abans de migrar-los). */
export const edicioV2Schema = z.object({ versio: z.literal(2), ...campsEdicioV2 }).passthrough();

/** Primer cicle de seqüències niades (ids) o null. */
export function cicleSequencies(e: Edicio): string[] | null {
  const fills = new Map<string, string[]>();
  const refs = (pistes: Pista[]) => {
    const out: string[] = [];
    for (const p of pistes) for (const c of p.clips as Clip[]) if (c.tipus === "sequencia") out.push(c.sequenciaId);
    return out;
  };
  fills.set(SEQUENCIA_PRINCIPAL, refs(e.pistes));
  for (const q of e.sequencies ?? []) fills.set(q.id, refs(q.pistes));
  const estat = new Map<string, 1 | 2>();
  const cami: string[] = [];
  const visita = (id: string): string[] | null => {
    if (estat.get(id) === 2) return null;
    if (estat.get(id) === 1) return [...cami.slice(cami.indexOf(id)), id];
    estat.set(id, 1);
    cami.push(id);
    for (const f of fills.get(id) ?? []) {
      const r = visita(f);
      if (r) return r;
    }
    cami.pop();
    estat.set(id, 2);
    return null;
  };
  for (const id of Array.from(fills.keys())) {
    const r = visita(id);
    if (r) return r;
  }
  return null;
}

/**
 * Migra una edició v2 a v3. El format v3 és un superconjunt: només canvia
 * `versio` (els camps nous són opcionals). Pur.
 */
export function migrarV2aV3(v2: EdicioV2): Edicio {
  const e = clona(v2) as unknown as Edicio;
  e.versio = 3;
  return e;
}

/**
 * Valida (zod) i normalitza una edició rebuda o desada; llança si no és vàlida.
 * Accepta v2 (esborranys i clients antics) i la migra a v3.
 */
export function parseEdicio(raw: unknown): Edicio {
  if (raw && typeof raw === "object" && (raw as { versio?: unknown }).versio === 2) {
    const v2 = edicioV2Schema.parse(raw) as unknown as EdicioV2;
    return normalitzaEdicio(edicioV3Schema.parse(migrarV2aV3(v2)) as unknown as Edicio);
  }
  return normalitzaEdicio(edicioV3Schema.parse(raw) as unknown as Edicio);
}

/** @deprecated nom v2: `parseEdicio` (accepta v2 i v3, retorna v3) */
export const parseEdicioV2 = parseEdicio;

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
export function migrarV1aV2(v1: EdicioClipV1, recursId: string): Edicio {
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
