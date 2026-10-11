/**
 * Altaveu v3 — tipus dels REGISTRES DEL RENDER (servidor, ffmpeg).
 * Contracte: docs/altaveu/v3-contracte.md §3.1.
 *
 * Quatre registres: efectes de vídeo, efectes d'àudio, transicions i tipus de
 * clip/capa. Afegir-ne una implementació = crear un fitxer a
 * lib/altaveu/render/registre/<tipus>/<id>.ts i afegir-lo a la llista del teu
 * paquet (./paquets/p<N>.ts). El planificador i filtres.ts NO s'han de tocar.
 */

import type { FormatClip } from "../../base";
import type { Clip, Edicio, EfecteAplicat, Keyframes, ValorParam } from "../../edicio";
import type { RecursMeta } from "../../escena";
import type { CtxEfecte, ImplEfecte } from "../efectes-ffmpeg";
import type { CapaPla, EntornRender, GrafRender } from "../planificador";

// ─── Efectes ──────────────────────────────────────────────────────────────────

export interface ImplEfecteVideoRender {
  /** EfecteId del catàleg o `bib:<id>` */
  id: string;
  /** Fragment de filtergraph `[ctx.ent]…[ctx.sort]` (vegeu efectes-ffmpeg.ts: CtxEfecte) */
  ffmpeg: ImplEfecte;
  /** L'efecte produeix transparència (croma): la capa s'ha de compondre amb alfa */
  alfa?: boolean;
  /**
   * Camí alternatiu (pendent de decidir, P6): l'efecte no té equivalent ffmpeg i
   * es calcula per píxel en Node (lib/altaveu/render/pixel.ts). Si hi és i
   * `ffmpeg` no, el planificador ha de pre-renderitzar el clip.
   */
  pixel?: EfectePixel;
}

export interface CtxEfecteAudio {
  ent: string;
  sort: string;
  /** prefix únic per a etiquetes internes */
  id: string;
  /** Freqüència de mostreig (48000) */
  sr: number;
  /** Expressions del temps per als paràmetres numèrics animats (si el filtre n'admet) */
  anim: Record<string, string | undefined>;
}

export interface ImplEfecteAudioRender {
  id: string;
  /** Fragment `[ctx.ent]…[ctx.sort]` sobre àudio fltp 48 kHz estèreo */
  ffmpeg: (p: Record<string, ValorParam>, ctx: CtxEfecteAudio) => string;
}

// ─── Transicions ──────────────────────────────────────────────────────────────

export type ImplTransicioRender =
  | {
      id: string;
      cami: "xfade";
      /** Filtre xfade complet: `xfade=…:duration=D:offset=O` */
      filtre: (durada: number, offset: number, params?: Record<string, ValorParam>) => string;
    }
  | {
      id: string;
      /** Camí alternatiu per píxel en Node, fotograma a fotograma (pendent: P6). */
      cami: "pixel";
      pixel: TransicioPixel;
    }
  | {
      id: string;
      /**
       * Camí alternatiu per lots (pendent: P6; p. ex. el renderitzador GL per
       * CPU de docs/altaveu/biblioteca-efectes.md §4): genera un fitxer amb la
       * FINESTRA de la transició (A i B ja compostos, durada D) que substitueix
       * el tram solapat. El planificador el rebrà via `EntornRender.prerender`.
       */
      cami: "prerender";
      prerender: (ctx: CtxPrerenderTransicio) => Promise<FitxerPrerender>;
    };

export interface CtxPrerenderTransicio {
  /** fitxers (W×H, yuv420p) amb la cua de A i el cap de B, de durada `durada` */
  a: string;
  b: string;
  durada: number;
  params: Record<string, ValorParam>;
  w: number;
  h: number;
  fps: number;
  dirTmp: string;
  signal?: AbortSignal;
}

/** Fotograma RGBA (8 bits, premultiplicat no) per als camins per píxel */
export interface Fotograma {
  w: number;
  h: number;
  dades: Uint8ClampedArray;
}
export type TransicioPixel = (a: Fotograma, b: Fotograma, progres: number, params: Record<string, ValorParam>, sortida: Fotograma) => void;
export type EfectePixel = (f: Fotograma, params: Record<string, ValorParam>, tRel: number, sortida: Fotograma) => void;

// ─── Tipus de clip / capa ─────────────────────────────────────────────────────

export interface CtxFontClip {
  format: FormatClip;
  fps: number;
  /** escala de la sortida respecte de la de referència (previsualització 360p: 1/3) */
  k: number;
  /** segons que cal generar (temps local de la cadena des de 0) */
  durada: number;
  /** temps relatiu a l'inici del clip del primer fotograma (finestra) */
  skip: number;
  entorn: EntornRender;
}

/** Font d'una capa generada amb filtres (sense entrada): ha de sortir en yuva420p, w×h px de sortida, `durada` s. */
export interface FontClipRender {
  /** cadena de filtres que comença amb una font (`color=…`) */
  filtre: string;
  /** mida natural a la sortida (px, ja × k) */
  w: number;
  h: number;
}

export interface CtxPrerender {
  dirTmp: string;
  format: FormatClip;
  fps: number;
  escala: number;
  edicio: Edicio;
  recursos: Map<string, RecursMeta>;
  entorn: EntornRender;
  signal?: AbortSignal;
  /**
   * Renderitza una altra seqüència de la mateixa edició a un fitxer (C4). La
   * proporciona feina.ts; pot ser recursiva.
   */
  renderitzaSequencia?: (sequenciaId: string, opcions: { de: number; a: number }) => Promise<FitxerPrerender>;
}

export interface FitxerPrerender {
  cami: string;
  amplada: number;
  alcada: number;
  durada: number;
  teAudio: boolean;
  /** el fitxer té canal alfa (mov qtrle / png) */
  alfa?: boolean;
}

/** API mínima del filtergraph per a les implementacions «composicio» */
export interface GrafApi {
  etiqueta: (prefix: string) => string;
  afegeix: (stmt: string) => void;
}

export interface CtxComposicio {
  g: GrafApi;
  /** etiqueta de la composició de sota (W×H, yuv420p) */
  base: string;
  gr: GrafRender;
  capa: CapaPla;
  entorn: EntornRender;
  /** Aplica una llista d'efectes (registre) a una etiqueta W×H; en retorna l'etiqueta nova */
  efectes: (ent: string, efectes: EfecteAplicat[], keyframes: Keyframes | undefined) => string;
}

export interface ImplClipRender {
  /** id de la implementació (= Clip.tipus, o `capa:<id>` per a ClipCapa) */
  id: string;
  /** Tipus de clip que gestiona */
  tipus: Clip["tipus"];
  /** Per a ClipCapa: id del tipus de capa (lib/altaveu/capes) */
  capa?: string;
  /**
   * Opcional: reclama clips d'un tipus que el planificador ja sap fer (p. ex.
   * un ClipText amb `estilRic` que es renderitza per píxel en lloc d'ASS). Si
   * retorna true, el clip surt de l'ASS i el pinta aquesta implementació.
   */
  reclama?: (c: Clip) => boolean;
  /**
   * - "font": capa generada amb filtres (forma, gràfic de dades senzill…);
   * - "prerender": fitxer generat abans d'ffmpeg (seqüència niada, Lottie, PDF, text ric per píxel…);
   * - "composicio": transforma la composició de sota (capa d'ajust).
   */
  mode: "font" | "prerender" | "composicio";
  font?: (c: Clip, ctx: CtxFontClip) => FontClipRender;
  prerender?: (c: Clip, ctx: CtxPrerender) => Promise<FitxerPrerender>;
  composa?: (c: Clip, ctx: CtxComposicio) => string;
  /** Cost relatiu per segon (pressupost §9.4); defecte 1 */
  cost?: (c: Clip) => number;
}

/** Contribució d'un paquet als registres del render */
export interface PaquetRender {
  efectesVideo?: ImplEfecteVideoRender[];
  efectesAudio?: ImplEfecteAudioRender[];
  transicions?: ImplTransicioRender[];
  /** Resolució dinàmica de transicions (p. ex. totes les `bib:*` amb xfadeExpr) */
  resolTransicio?: Array<(ref: string) => ImplTransicioRender | null>;
  resolEfecteVideo?: Array<(ref: string) => ImplEfecteVideoRender | null>;
  clips?: ImplClipRender[];
}

export type { CtxEfecte };
