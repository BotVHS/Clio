/**
 * Altaveu v2 — catàleg d'efectes, transicions, animacions, presets d'exportació,
 * disposicions, LUTs, adhesius, sons i plantilles de sistema.
 *
 * NOMÉS DADES (importable al client). Les implementacions viuen en dos mapes
 * separats que han de cobrir TOTS els ids d'aquest fitxer (test de cobertura a
 * __tests__/altaveu-cataleg.test.ts):
 *   - lib/altaveu/render/efectes-ffmpeg.ts i transicions-ffmpeg.ts (paquet B)
 *   - components/altaveu/motor/shaders/efectes.ts i transicions.ts (paquet C)
 *
 * Pla: docs/altaveu/v2-pla.md §6. Aquest fitxer NO importa res en temps
 * d'execució de ./edicio (només tipus): així edicio.ts pot validar contra el
 * catàleg sense cicles.
 */

import { FORMATS, type FormatClip } from "./base";
import type { Interpolacio, Transform, ValorParam } from "./edicio";
import { EFECTES_AUDIO, EFECTE_IDS_AUDIO } from "./cataleg/audio";
import { entradaBiblioteca, esRefBiblioteca, type EntradaBiblioteca } from "./cataleg/biblioteca";
import { EFECTES_COLOR, EFECTE_IDS_COLOR } from "./cataleg/color";
import { ANIMACIONS_V3, ANIMACIO_IDS_V3 } from "./cataleg/grafics";
import { TRANSICIONS_V3, TRANSICIO_IDS_V3 } from "./cataleg/transicions";

// ─── Ids ──────────────────────────────────────────────────────────────────────
//
// v3: les llistes es componen de la base (v2) i de les ampliacions per paquet
// (lib/altaveu/cataleg/{color,audio,grafics,transicions}.ts). Cada paquet edita
// NOMÉS el seu fitxer. Les entrades amb `fase: "3"` són al contracte però
// encara sense implementació (les galeries no les mostren).

const EFECTE_IDS_BASE = [
  // vídeo i imatge
  "ajustos",
  "temperatura",
  "lut",
  "bn",
  "sepia",
  "desenfocament",
  "vinyeta",
  "nitidesa",
  "soroll",
  "rgbshift",
  "estabilitza",
  "corbes",
  "croma",
  // àudio
  "passa-alts",
  "veu-clara",
  "redueix-soroll",
] as const;
export const EFECTE_IDS = [...EFECTE_IDS_BASE, ...EFECTE_IDS_COLOR, ...EFECTE_IDS_AUDIO] as const;
export type EfecteId = (typeof EFECTE_IDS)[number];

const TRANSICIO_IDS_BASE = [
  "fos",
  "fos-negre",
  "fos-blanc",
  "llisca-e",
  "llisca-d",
  "llisca-a",
  "llisca-b",
  "cortina-e",
  "cortina-d",
  "cortina-a",
  "cortina-b",
  "zoom",
  "cercle",
  "dissol",
  "desenfoca",
  "pixelat",
  "glitch",
] as const;
export const TRANSICIO_IDS = [...TRANSICIO_IDS_BASE, ...TRANSICIO_IDS_V3] as const;
export type TransicioId = (typeof TRANSICIO_IDS)[number];

const ANIMACIO_IDS_BASE = ["fosa", "puja", "baixa", "pop", "zoom", "llisca-e", "escriu", "difumina-entra"] as const;
export const ANIMACIO_IDS = [...ANIMACIO_IDS_BASE, ...ANIMACIO_IDS_V3] as const;
export type AnimacioTextId = (typeof ANIMACIO_IDS)[number];

export const ANIMACIO_CONTINUA_IDS = ["batec", "flota"] as const;
export type AnimacioContinuaId = (typeof ANIMACIO_CONTINUA_IDS)[number];

export const INTERPOLACIO_IDS = ["lineal", "suau", "entrada", "sortida", "constant", "bezier"] as const;
export type InterpolacioId = (typeof INTERPOLACIO_IDS)[number];

export const LUT_IDS = ["calid", "fred", "cinema", "noticiari", "vintage"] as const;
export type LutId = (typeof LUT_IDS)[number];

export const PRESET_EXPORT_IDS = [
  "instagram-reel",
  "instagram-feed",
  "tiktok",
  "youtube-short",
  "youtube",
  "x",
  "facebook",
  "linkedin",
  "bluesky",
  "whatsapp-estat",
  "telegram",
  "web",
] as const;
export type PresetExportId = (typeof PRESET_EXPORT_IDS)[number];

export const DISPOSICIO_IDS = ["dalt-baix", "esquerra-dreta", "pip-cantonada", "replica-alterna"] as const;
export type DisposicioId = (typeof DISPOSICIO_IDS)[number];

export const PLANTILLA_SISTEMA_IDS = ["frase-destacada", "replica-dividida", "compilat-titols", "votacio", "citacio-foto"] as const;
export type PlantillaSistemaId = (typeof PLANTILLA_SISTEMA_IDS)[number];

function esDe<T extends string>(llista: readonly T[], v: unknown): v is T {
  return typeof v === "string" && (llista as readonly string[]).includes(v);
}
// Declaracions de funció (no `const`): es poden cridar encara que hi hagi cicles d'importació.
export function esEfecteId(v: unknown): v is EfecteId {
  return esDe(EFECTE_IDS, v);
}
export function esTransicioId(v: unknown): v is TransicioId {
  return esDe(TRANSICIO_IDS, v);
}
export function esAnimacioId(v: unknown): v is AnimacioTextId {
  return esDe(ANIMACIO_IDS, v);
}
export function esPresetExportId(v: unknown): v is PresetExportId {
  return esDe(PRESET_EXPORT_IDS, v);
}
/** v3: id del catàleg o `bib:<id>` d'un efecte existent a la biblioteca */
export function esEfecteRef(v: unknown): boolean {
  return esEfecteId(v) || (esRefBiblioteca(v) && entradaBiblioteca(v)?.tipus === "efecte");
}
export function esTransicioRef(v: unknown): boolean {
  return esTransicioId(v) || (esRefBiblioteca(v) && entradaBiblioteca(v)?.tipus === "transicio");
}

// ─── Efectes ──────────────────────────────────────────────────────────────────

export interface ParamDef {
  id: string;
  nom: string;
  /** v3: «corba» (JSON `[[x,y],…]`), «actiu» (id de VideoActiu), «text» */
  tipus: "numero" | "color" | "opcio" | "booleà" | "lut" | "corba" | "actiu" | "text";
  min?: number;
  max?: number;
  pas?: number;
  defecte: ValorParam;
  opcions?: Array<{ id: string; nom: string }>;
  /** Es pot animar amb fotogrames clau (`fx:${instancia}:${param}`); només numèrics */
  animable?: boolean;
  unitat?: "%" | "px" | "°" | "dB" | "K" | "s" | "×" | "Hz" | "ms" | "LUFS";
}

export interface EfecteDef<I extends string = EfecteId> {
  id: I;
  nom: string;
  categoria: "color" | "estil" | "desenfocament" | "geometria" | "temps" | "audio";
  aplicaA: Array<"video" | "imatge" | "fotograma" | "audio">;
  params: ParamDef[];
  /** Cost relatiu al render (1 = barat): per al pressupost de rendiment (§9.4) */
  cost: 1 | 2 | 3 | 5;
  /** Equivalència orientativa per a la previsualització de reserva (Canvas2D sense WebGL2) */
  cssReserva?: (p: Record<string, ValorParam>) => string;
  /** Només s'aplica a l'exportació (sense previsualització): la UI n'avisa */
  nomesRender?: boolean;
  /** "3": al contracte v3, pendent d'implementar (amagat a les galeries) */
  fase: "mvp" | "2" | "3";
  /** v3: entrada de la biblioteca (`bib:<id>`) */
  biblioteca?: EntradaBiblioteca;
}

const VISUAL: EfecteDef["aplicaA"] = ["video", "imatge", "fotograma"];
const num = (p: Record<string, ValorParam>, k: string, d: number): number => (typeof p[k] === "number" ? (p[k] as number) : d);

export const LUTS: Record<LutId, { id: LutId; nom: string; fitxer: string; miniatura: string }> = {
  calid: { id: "calid", nom: "Càlid", fitxer: "/altaveu/luts/calid.cube", miniatura: "/altaveu/luts/calid.jpg" },
  fred: { id: "fred", nom: "Fred", fitxer: "/altaveu/luts/fred.cube", miniatura: "/altaveu/luts/fred.jpg" },
  cinema: { id: "cinema", nom: "Cinema", fitxer: "/altaveu/luts/cinema.cube", miniatura: "/altaveu/luts/cinema.jpg" },
  noticiari: { id: "noticiari", nom: "Noticiari", fitxer: "/altaveu/luts/noticiari.cube", miniatura: "/altaveu/luts/noticiari.jpg" },
  vintage: { id: "vintage", nom: "Vintage", fitxer: "/altaveu/luts/vintage.cube", miniatura: "/altaveu/luts/vintage.jpg" },
};

/**
 * No són efectes del catàleg sinó camps de l'edició (§6.1): `zoom-digital`
 * (transformació + fotogrames clau), `velocitat` (ClipMedia.velocitat),
 * `congela` (ClipFotograma) i `censura` (Mascara amb fotogrames clau `mask:*`).
 */
const EFECTES_BASE: Record<(typeof EFECTE_IDS_BASE)[number], EfecteDef<(typeof EFECTE_IDS_BASE)[number]>> = {
  ajustos: {
    id: "ajustos",
    nom: "Ajustos bàsics",
    categoria: "color",
    aplicaA: VISUAL,
    params: [
      { id: "brillantor", nom: "Brillantor", tipus: "numero", min: -1, max: 1, pas: 0.01, defecte: 0, animable: true },
      { id: "contrast", nom: "Contrast", tipus: "numero", min: 0, max: 3, pas: 0.01, defecte: 1, animable: true, unitat: "×" },
      { id: "saturacio", nom: "Saturació", tipus: "numero", min: 0, max: 3, pas: 0.01, defecte: 1, animable: true, unitat: "×" },
      { id: "gamma", nom: "Gamma", tipus: "numero", min: 0.1, max: 3, pas: 0.01, defecte: 1 },
    ],
    cost: 1,
    cssReserva: (p) => `brightness(${1 + num(p, "brillantor", 0)}) contrast(${num(p, "contrast", 1)}) saturate(${num(p, "saturacio", 1)})`,
    fase: "mvp",
  },
  temperatura: {
    id: "temperatura",
    nom: "Temperatura",
    categoria: "color",
    aplicaA: VISUAL,
    params: [
      { id: "kelvin", nom: "Temperatura", tipus: "numero", min: 1000, max: 40000, pas: 100, defecte: 6500, animable: true, unitat: "K" },
      { id: "barreja", nom: "Barreja", tipus: "numero", min: 0, max: 1, pas: 0.01, defecte: 1 },
    ],
    cost: 1,
    cssReserva: (p) => (num(p, "kelvin", 6500) < 6500 ? `sepia(${Math.min(0.5, (6500 - num(p, "kelvin", 6500)) / 11000)})` : `hue-rotate(${Math.min(20, (num(p, "kelvin", 6500) - 6500) / 1000)}deg)`),
    fase: "mvp",
  },
  lut: {
    id: "lut",
    nom: "LUT",
    categoria: "color",
    aplicaA: VISUAL,
    params: [
      { id: "lut", nom: "Aspecte", tipus: "lut", defecte: "calid", opcions: Object.values(LUTS).map((l) => ({ id: l.id, nom: l.nom })) },
      { id: "intensitat", nom: "Intensitat", tipus: "numero", min: 0, max: 1, pas: 0.01, defecte: 1, animable: true },
    ],
    cost: 2,
    fase: "mvp",
  },
  bn: {
    id: "bn",
    nom: "Blanc i negre",
    categoria: "color",
    aplicaA: VISUAL,
    params: [{ id: "intensitat", nom: "Intensitat", tipus: "numero", min: 0, max: 1, pas: 0.01, defecte: 1, animable: true }],
    cost: 1,
    cssReserva: (p) => `grayscale(${num(p, "intensitat", 1)})`,
    fase: "mvp",
  },
  sepia: {
    id: "sepia",
    nom: "Sèpia",
    categoria: "color",
    aplicaA: VISUAL,
    params: [{ id: "intensitat", nom: "Intensitat", tipus: "numero", min: 0, max: 1, pas: 0.01, defecte: 1, animable: true }],
    cost: 1,
    cssReserva: (p) => `sepia(${num(p, "intensitat", 1)})`,
    fase: "mvp",
  },
  desenfocament: {
    id: "desenfocament",
    nom: "Desenfocament",
    categoria: "desenfocament",
    aplicaA: VISUAL,
    params: [{ id: "sigma", nom: "Intensitat", tipus: "numero", min: 0, max: 40, pas: 0.5, defecte: 8, animable: true, unitat: "px" }],
    cost: 3,
    cssReserva: (p) => `blur(${num(p, "sigma", 8)}px)`,
    fase: "mvp",
  },
  vinyeta: {
    id: "vinyeta",
    nom: "Vinyeta",
    categoria: "estil",
    aplicaA: VISUAL,
    params: [
      { id: "angle", nom: "Intensitat", tipus: "numero", min: 0, max: 1.5, pas: 0.01, defecte: Math.PI / 5, animable: true },
      { id: "x0", nom: "Centre X", tipus: "numero", min: 0, max: 1, pas: 0.01, defecte: 0.5 },
      { id: "y0", nom: "Centre Y", tipus: "numero", min: 0, max: 1, pas: 0.01, defecte: 0.5 },
    ],
    cost: 1,
    fase: "mvp",
  },
  nitidesa: {
    id: "nitidesa",
    nom: "Nitidesa",
    categoria: "estil",
    aplicaA: VISUAL,
    params: [{ id: "quantitat", nom: "Quantitat", tipus: "numero", min: 0, max: 3, pas: 0.05, defecte: 1 }],
    cost: 2,
    cssReserva: (p) => `contrast(${1 + num(p, "quantitat", 1) * 0.05})`,
    fase: "mvp",
  },
  soroll: {
    id: "soroll",
    nom: "Gra de pel·lícula",
    categoria: "estil",
    aplicaA: VISUAL,
    params: [{ id: "quantitat", nom: "Quantitat", tipus: "numero", min: 0, max: 60, pas: 1, defecte: 12 }],
    cost: 2,
    fase: "mvp",
  },
  rgbshift: {
    id: "rgbshift",
    nom: "Desplaçament RGB (glitch)",
    categoria: "estil",
    aplicaA: VISUAL,
    params: [{ id: "px", nom: "Desplaçament", tipus: "numero", min: 0, max: 30, pas: 1, defecte: 6, animable: true, unitat: "px" }],
    cost: 1,
    fase: "mvp",
  },
  estabilitza: {
    id: "estabilitza",
    nom: "Estabilització",
    categoria: "geometria",
    aplicaA: ["video"],
    params: [
      { id: "suavitat", nom: "Suavitat", tipus: "numero", min: 1, max: 60, pas: 1, defecte: 15 },
      { id: "zoom", nom: "Zoom", tipus: "numero", min: 0, max: 20, pas: 1, defecte: 5, unitat: "%" },
    ],
    cost: 5,
    nomesRender: true,
    fase: "2",
  },
  corbes: {
    id: "corbes",
    nom: "Corbes",
    categoria: "color",
    aplicaA: VISUAL,
    params: [
      {
        id: "preset",
        nom: "Corba",
        tipus: "opcio",
        defecte: "contrast-suau",
        opcions: [
          { id: "contrast-suau", nom: "Contrast suau" },
          { id: "contrast-fort", nom: "Contrast fort" },
          { id: "esvaeix", nom: "Esvaït" },
          { id: "aclareix", nom: "Aclareix" },
          { id: "enfosqueix", nom: "Enfosqueix" },
        ],
      },
    ],
    cost: 1,
    fase: "2",
  },
  croma: {
    id: "croma",
    nom: "Clau de color",
    categoria: "estil",
    aplicaA: ["video", "imatge"],
    params: [
      { id: "color", nom: "Color", tipus: "color", defecte: "#00FF00" },
      { id: "similitud", nom: "Similitud", tipus: "numero", min: 0.01, max: 1, pas: 0.01, defecte: 0.1 },
      { id: "suavitat", nom: "Suavitat", tipus: "numero", min: 0, max: 1, pas: 0.01, defecte: 0.08 },
    ],
    cost: 3,
    fase: "2",
  },
  "passa-alts": {
    id: "passa-alts",
    nom: "Passa-alts",
    categoria: "audio",
    aplicaA: ["audio"],
    params: [{ id: "f", nom: "Freqüència", tipus: "numero", min: 20, max: 1000, pas: 10, defecte: 80, unitat: "Hz" }],
    cost: 1,
    fase: "mvp",
  },
  "veu-clara": {
    id: "veu-clara",
    nom: "Veu clara",
    categoria: "audio",
    aplicaA: ["audio"],
    params: [],
    cost: 1,
    fase: "mvp",
  },
  "redueix-soroll": {
    id: "redueix-soroll",
    nom: "Reducció de soroll",
    categoria: "audio",
    aplicaA: ["audio"],
    params: [{ id: "nr", nom: "Reducció", tipus: "numero", min: 0, max: 40, pas: 1, defecte: 12, unitat: "dB" }],
    cost: 2,
    nomesRender: true,
    fase: "2",
  },
};

export const EFECTES: Record<EfecteId, EfecteDef> = { ...EFECTES_BASE, ...EFECTES_COLOR, ...EFECTES_AUDIO };

/**
 * v3: definició d'un efecte per referència (id del catàleg o `bib:<id>`), o
 * undefined. FES-LA SERVIR en lloc de `EFECTES[id]` per a valors d'una edició.
 */
export function defEfecte(ref: string): EfecteDef<string> | undefined {
  if (esEfecteId(ref)) return EFECTES[ref];
  const b = entradaBiblioteca(ref);
  if (!b || b.tipus !== "efecte") return undefined;
  return { id: ref, nom: b.nom, categoria: "estil", aplicaA: ["video", "imatge", "fotograma"], params: b.uniforms, cost: b.cost ?? 2, fase: b.fase, biblioteca: b };
}

/** Paràmetres d'un efecte amb els valors per defecte del catàleg omplerts. */
export function paramsAmbDefectes(id: string, params: Record<string, ValorParam> | undefined): Record<string, ValorParam> {
  const out: Record<string, ValorParam> = {};
  for (const p of defEfecte(id)?.params ?? []) out[p.id] = params && params[p.id] !== undefined ? params[p.id] : p.defecte;
  return out;
}

// ─── Transicions (pista principal: xfade + acrossfade) ────────────────────────

export interface TransicioDef<I extends string = TransicioId> {
  id: I;
  nom: string;
  /** Nom de la transició d'xfade (ffmpeg ≥ 6.1) o "custom" */
  xfade: string;
  /** Expressió custom d'xfade (idèntica a la funció GLSL) */
  expr?: string;
  duradaDefecte: number;
  duradaMin: number;
  duradaMax: number;
  audio: "acrossfade" | "tall";
  fase: "mvp" | "2" | "3";
  /** v3: paràmetres editables (biblioteca) */
  params?: ParamDef[];
  /** v3: entrada de la biblioteca (`bib:<id>`) */
  biblioteca?: EntradaBiblioteca;
}

type TransicioIdBase = (typeof TRANSICIO_IDS_BASE)[number];
const tr = (id: TransicioIdBase, nom: string, xfade: string, extra: Partial<TransicioDef<TransicioIdBase>> = {}): TransicioDef<TransicioIdBase> => ({
  id,
  nom,
  xfade,
  duradaDefecte: 0.5,
  duradaMin: 0.1,
  duradaMax: 2,
  audio: "acrossfade",
  fase: "mvp",
  ...extra,
});

/**
 * Comprovat amb ffmpeg 6.1.1 (`ffmpeg -h filter=xfade`): hi ha totes les
 * transicions i els filtres pixelize, colortemperature i rgbashift. Cal
 * confirmar-ho a la imatge Alpine de producció (B) abans de la integració.
 */
const TRANSICIONS_BASE: Record<TransicioIdBase, TransicioDef<TransicioIdBase>> = {
  fos: tr("fos", "Fos encadenat", "fade"),
  "fos-negre": tr("fos-negre", "Fos a negre", "fadeblack"),
  "fos-blanc": tr("fos-blanc", "Fos a blanc (flaix)", "fadewhite", { duradaDefecte: 0.3 }),
  "llisca-e": tr("llisca-e", "Llisca a l'esquerra", "slideleft"),
  "llisca-d": tr("llisca-d", "Llisca a la dreta", "slideright"),
  "llisca-a": tr("llisca-a", "Llisca amunt", "slideup"),
  "llisca-b": tr("llisca-b", "Llisca avall", "slidedown"),
  "cortina-e": tr("cortina-e", "Cortina a l'esquerra", "wipeleft"),
  "cortina-d": tr("cortina-d", "Cortina a la dreta", "wiperight"),
  "cortina-a": tr("cortina-a", "Cortina amunt", "wipeup"),
  "cortina-b": tr("cortina-b", "Cortina avall", "wipedown"),
  zoom: tr("zoom", "Zoom", "zoomin"),
  cercle: tr("cercle", "Cercle", "circleopen"),
  dissol: tr("dissol", "Dissolució", "dissolve"),
  desenfoca: tr("desenfoca", "Desenfocament", "hblur"),
  pixelat: tr("pixelat", "Pixelat", "pixelize"),
  glitch: tr("glitch", "Glitch", "custom", {
    expr: "st(0,floor(Y/24));st(1,floor(P*14));st(2,sin(ld(0)*12.9898+ld(1)*78.233)*43758.5453);st(2,ld(2)-floor(ld(2)));if(lt(ld(2),P),B,A)",
    duradaDefecte: 0.4,
    duradaMax: 1,
    audio: "tall",
  }),
};

export const TRANSICIONS: Record<TransicioId, TransicioDef> = { ...TRANSICIONS_BASE, ...TRANSICIONS_V3 };

/** v3: definició d'una transició per referència (id del catàleg o `bib:<id>`), o undefined. */
export function defTransicio(ref: string): TransicioDef<string> | undefined {
  if (esTransicioId(ref)) return TRANSICIONS[ref];
  const b = entradaBiblioteca(ref);
  if (!b || b.tipus !== "transicio") return undefined;
  return {
    id: ref,
    nom: b.nom,
    xfade: b.xfadeExpr ? "custom" : "biblioteca",
    expr: b.xfadeExpr,
    duradaDefecte: b.duradaDefecte ?? 0.5,
    duradaMin: b.duradaMin ?? 0.1,
    duradaMax: b.duradaMax ?? 2,
    audio: b.audio ?? "acrossfade",
    fase: b.fase,
    params: b.uniforms,
    biblioteca: b,
  };
}

// ─── Animacions d'entrada/sortida i continues ─────────────────────────────────

export type PropAnimacio = "opacitat" | "escala" | "dx" | "dy" | "rotacio" | "revela" | "difuminat";

export interface AnimacioDef<I extends string = AnimacioTextId> {
  id: I;
  nom: string;
  /**
   * p = 0..1 dins la durada de l'animació d'entrada (la sortida és la inversa:
   * p = (fi − t) / durada). Valors: opacitat i escala multiplicatius; dx i dy
   * desplaçaments en fracció del quadre (W i H); rotacio en graus; revela =
   * fracció de caràcters visibles; difuminat = sigma en px de sortida.
   */
  pistes: Partial<Record<PropAnimacio, Array<{ p: number; v: number; interp: Interpolacio }>>>;
  /** Traducció a ASS: \fad, \t(\fscx\fscy), \move, revelat per caràcter amb \alpha + \t */
  ass: "fad" | "escala" | "move" | "revela" | "combinat";
  fase: "mvp" | "2";
}

const ANIMACIONS_BASE: Record<(typeof ANIMACIO_IDS_BASE)[number], AnimacioDef<(typeof ANIMACIO_IDS_BASE)[number]>> = {
  fosa: {
    id: "fosa",
    nom: "Fosa",
    pistes: { opacitat: [{ p: 0, v: 0, interp: "lineal" }, { p: 1, v: 1, interp: "lineal" }] },
    ass: "fad",
    fase: "mvp",
  },
  puja: {
    id: "puja",
    nom: "Puja",
    pistes: {
      opacitat: [{ p: 0, v: 0, interp: "lineal" }, { p: 0.6, v: 1, interp: "lineal" }],
      dy: [{ p: 0, v: 0.05, interp: "sortida" }, { p: 1, v: 0, interp: "lineal" }],
    },
    ass: "combinat",
    fase: "mvp",
  },
  baixa: {
    id: "baixa",
    nom: "Baixa",
    pistes: {
      opacitat: [{ p: 0, v: 0, interp: "lineal" }, { p: 0.6, v: 1, interp: "lineal" }],
      dy: [{ p: 0, v: -0.05, interp: "sortida" }, { p: 1, v: 0, interp: "lineal" }],
    },
    ass: "combinat",
    fase: "mvp",
  },
  pop: {
    id: "pop",
    nom: "Pop",
    pistes: {
      opacitat: [{ p: 0, v: 0, interp: "lineal" }, { p: 0.3, v: 1, interp: "lineal" }],
      escala: [
        { p: 0, v: 0.6, interp: "sortida" },
        { p: 0.7, v: 1.08, interp: "suau" },
        { p: 1, v: 1, interp: "lineal" },
      ],
    },
    ass: "combinat",
    fase: "mvp",
  },
  zoom: {
    id: "zoom",
    nom: "Zoom",
    pistes: {
      opacitat: [{ p: 0, v: 0, interp: "lineal" }, { p: 0.5, v: 1, interp: "lineal" }],
      escala: [{ p: 0, v: 1.3, interp: "sortida" }, { p: 1, v: 1, interp: "lineal" }],
    },
    ass: "combinat",
    fase: "mvp",
  },
  "llisca-e": {
    id: "llisca-e",
    nom: "Llisca des de l'esquerra",
    pistes: {
      opacitat: [{ p: 0, v: 0, interp: "lineal" }, { p: 0.5, v: 1, interp: "lineal" }],
      dx: [{ p: 0, v: -0.15, interp: "sortida" }, { p: 1, v: 0, interp: "lineal" }],
    },
    ass: "move",
    fase: "mvp",
  },
  escriu: {
    id: "escriu",
    nom: "Màquina d'escriure",
    pistes: { revela: [{ p: 0, v: 0, interp: "lineal" }, { p: 1, v: 1, interp: "lineal" }] },
    ass: "revela",
    fase: "mvp",
  },
  "difumina-entra": {
    id: "difumina-entra",
    nom: "Difumina",
    pistes: {
      opacitat: [{ p: 0, v: 0, interp: "lineal" }, { p: 0.6, v: 1, interp: "lineal" }],
      difuminat: [{ p: 0, v: 20, interp: "sortida" }, { p: 1, v: 0, interp: "lineal" }],
    },
    ass: "combinat",
    fase: "mvp",
  },
};

export const ANIMACIONS: Record<AnimacioTextId, AnimacioDef> = { ...ANIMACIONS_BASE, ...ANIMACIONS_V3 };

/** Animacions continues: `prop` += amplitud · sin(2π · tRel / periode) (escala: multiplicativa, 1 + …) */
export const ANIMACIONS_CONTINUES: Record<AnimacioContinuaId, { id: AnimacioContinuaId; nom: string; prop: "escala" | "dy"; amplitud: number; periode: number }> = {
  batec: { id: "batec", nom: "Batec", prop: "escala", amplitud: 0.04, periode: 0.9 },
  flota: { id: "flota", nom: "Flota", prop: "dy", amplitud: 0.008, periode: 2.4 },
};

export const INTERPOLACIONS: Record<InterpolacioId, { id: InterpolacioId; nom: string }> = {
  lineal: { id: "lineal", nom: "Lineal" },
  suau: { id: "suau", nom: "Suau" },
  entrada: { id: "entrada", nom: "Acceleració" },
  sortida: { id: "sortida", nom: "Desacceleració" },
  constant: { id: "constant", nom: "Constant (salt)" },
  bezier: { id: "bezier", nom: "Corba personalitzada" },
};

// ─── Presets d'exportació ─────────────────────────────────────────────────────

export interface PresetExport {
  id: PresetExportId;
  nom: string;
  xarxa: string;
  /** Format recomanat */
  format: FormatClip;
  /** Formats que la xarxa accepta (la UI avisa si se'n tria un altre) */
  formatsAdmesos: FormatClip[];
  fps: 25 | 30;
  /** CRF d'x264 (qualitat constant) */
  crf: number;
  /** kbps màxims (VBV); null = sense límit */
  bitrateMax: number | null;
  audioKbps: number;
  lufs: -14 | -16 | -23;
  /** Segons; null = sense límit conegut */
  maxDurada: number | null;
  /** MB; null = sense límit conegut */
  maxMida: number | null;
  avisos: string[];
}

/**
 * Els límits de durada i mida de les xarxes CANVIEN SOVINT: es revisen a cada
 * versió (data a PRESETS_REVISAT) i la UI només n'avisa, mai no bloqueja.
 */
export const PRESETS_REVISAT = "2026-10";

export const PRESETS_EXPORT: Record<PresetExportId, PresetExport> = {
  "instagram-reel": { id: "instagram-reel", nom: "Instagram Reel", xarxa: "Instagram", format: "9:16", formatsAdmesos: ["9:16"], fps: 30, crf: 20, bitrateMax: 8000, audioKbps: 160, lufs: -14, maxDurada: 180, maxMida: null, avisos: ["Deixa lliure la franja inferior: hi van el text i els botons de la xarxa."] },
  "instagram-feed": { id: "instagram-feed", nom: "Instagram (feed)", xarxa: "Instagram", format: "4:5", formatsAdmesos: ["4:5", "1:1"], fps: 30, crf: 20, bitrateMax: 8000, audioKbps: 160, lufs: -14, maxDurada: 3600, maxMida: null, avisos: [] },
  tiktok: { id: "tiktok", nom: "TikTok", xarxa: "TikTok", format: "9:16", formatsAdmesos: ["9:16"], fps: 30, crf: 20, bitrateMax: 8000, audioKbps: 160, lufs: -14, maxDurada: 600, maxMida: null, avisos: ["La interfície de TikTok tapa el marge dret i l'inferior."] },
  "youtube-short": { id: "youtube-short", nom: "YouTube Short", xarxa: "YouTube", format: "9:16", formatsAdmesos: ["9:16", "1:1"], fps: 30, crf: 20, bitrateMax: 10000, audioKbps: 192, lufs: -14, maxDurada: 180, maxMida: null, avisos: [] },
  youtube: { id: "youtube", nom: "YouTube", xarxa: "YouTube", format: "16:9", formatsAdmesos: ["16:9"], fps: 30, crf: 18, bitrateMax: 12000, audioKbps: 192, lufs: -14, maxDurada: null, maxMida: null, avisos: ["Els marcadors de capítol es poden copiar a la descripció."] },
  x: { id: "x", nom: "X", xarxa: "X", format: "16:9", formatsAdmesos: ["16:9", "1:1"], fps: 30, crf: 21, bitrateMax: 6000, audioKbps: 128, lufs: -14, maxDurada: 140, maxMida: 512, avisos: ["Els comptes sense subscripció tenen un límit de 2 min 20 s."] },
  facebook: { id: "facebook", nom: "Facebook", xarxa: "Facebook", format: "4:5", formatsAdmesos: ["4:5", "1:1", "16:9", "9:16"], fps: 30, crf: 20, bitrateMax: 8000, audioKbps: 160, lufs: -14, maxDurada: null, maxMida: null, avisos: [] },
  linkedin: { id: "linkedin", nom: "LinkedIn", xarxa: "LinkedIn", format: "1:1", formatsAdmesos: ["1:1", "4:5", "16:9"], fps: 30, crf: 21, bitrateMax: 6000, audioKbps: 128, lufs: -14, maxDurada: 600, maxMida: 5120, avisos: [] },
  bluesky: { id: "bluesky", nom: "Bluesky", xarxa: "Bluesky", format: "16:9", formatsAdmesos: ["16:9", "1:1", "9:16", "4:5"], fps: 30, crf: 23, bitrateMax: 4000, audioKbps: 128, lufs: -14, maxDurada: 180, maxMida: 100, avisos: [] },
  "whatsapp-estat": { id: "whatsapp-estat", nom: "Estat de WhatsApp", xarxa: "WhatsApp", format: "9:16", formatsAdmesos: ["9:16"], fps: 30, crf: 26, bitrateMax: 2000, audioKbps: 96, lufs: -14, maxDurada: 60, maxMida: 16, avisos: ["Els estats de més d'un minut es parteixen en trossos."] },
  telegram: { id: "telegram", nom: "Telegram", xarxa: "Telegram", format: "16:9", formatsAdmesos: ["16:9", "1:1", "9:16", "4:5"], fps: 30, crf: 22, bitrateMax: 5000, audioKbps: 128, lufs: -14, maxDurada: null, maxMida: 2000, avisos: [] },
  web: { id: "web", nom: "Web", xarxa: "Web", format: "16:9", formatsAdmesos: ["16:9", "1:1", "9:16", "4:5"], fps: 30, crf: 20, bitrateMax: null, audioKbps: 160, lufs: -16, maxDurada: null, maxMida: null, avisos: [] },
};

/** Avisos (no bloquejants) d'una exportació amb aquest preset. */
export function avisosPreset(id: PresetExportId, format: FormatClip, durada: number): string[] {
  const p = PRESETS_EXPORT[id];
  const out = [...p.avisos];
  if (!p.formatsAdmesos.includes(format)) out.push(`${p.xarxa} recomana ${p.formatsAdmesos.join(" o ")}.`);
  if (p.maxDurada != null && durada > p.maxDurada) out.push(`${p.xarxa} limita la durada a ${p.maxDurada} s (aquest vídeo en fa ${Math.round(durada)}).`);
  return out;
}

// ─── Disposicions (pantalla dividida, PiP) ────────────────────────────────────

/** Caixa normalitzada al quadre de sortida (centre i mida, fraccions de W i H) */
export interface Caixa {
  cx: number;
  cy: number;
  w: number;
  h: number;
}

export interface DisposicioDef {
  id: DisposicioId;
  nom: string;
  formats: FormatClip[];
  /** Ranures en ordre de baix a dalt (la primera és la de sota) */
  ranures: Array<{ id: string; nom: string }>;
  opcions?: Array<{ id: string; nom: string }>;
  /** Caixa de cada ranura en aquest format (funció pura) */
  caixes: (format: FormatClip, opcio?: string) => Caixa[];
  /** Totes les ranures es mostren alhora (dividida, PiP) o s'alternen a pantalla completa */
  mode: "simultani" | "alterna";
}

const PLE: Caixa = { cx: 0.5, cy: 0.5, w: 1, h: 1 };

export const DISPOSICIONS: Record<DisposicioId, DisposicioDef> = {
  "dalt-baix": {
    id: "dalt-baix",
    nom: "Dalt i baix",
    formats: ["9:16", "4:5"],
    ranures: [
      { id: "a", nom: "Dalt" },
      { id: "b", nom: "Baix" },
    ],
    caixes: () => [
      { cx: 0.5, cy: 0.25, w: 1, h: 0.5 },
      { cx: 0.5, cy: 0.75, w: 1, h: 0.5 },
    ],
    mode: "simultani",
  },
  "esquerra-dreta": {
    id: "esquerra-dreta",
    nom: "Esquerra i dreta",
    formats: ["16:9", "1:1"],
    ranures: [
      { id: "a", nom: "Esquerra" },
      { id: "b", nom: "Dreta" },
    ],
    caixes: () => [
      { cx: 0.25, cy: 0.5, w: 0.5, h: 1 },
      { cx: 0.75, cy: 0.5, w: 0.5, h: 1 },
    ],
    mode: "simultani",
  },
  "pip-cantonada": {
    id: "pip-cantonada",
    nom: "Imatge sobre imatge",
    formats: ["9:16", "1:1", "4:5", "16:9"],
    ranures: [
      { id: "fons", nom: "Fons" },
      { id: "pip", nom: "Requadre" },
    ],
    opcions: [
      { id: "dalt-dreta", nom: "Dalt a la dreta" },
      { id: "dalt-esquerra", nom: "Dalt a l'esquerra" },
      { id: "baix-dreta", nom: "Baix a la dreta" },
      { id: "baix-esquerra", nom: "Baix a l'esquerra" },
    ],
    caixes: (format, opcio = "dalt-dreta") => {
      const { w: W, h: H } = FORMATS[format];
      const safe = FORMATS[format].safe;
      // Requadre 4:5 als formats verticals (42% del costat curt) i 16:9 a l'apaïsat (60%)
      const aspecte = format === "16:9" ? 16 / 9 : 4 / 5;
      const wpx = Math.min(W, H) * (format === "16:9" ? 0.6 : 0.42);
      const hpx = wpx / aspecte;
      const w = wpx / W;
      const h = hpx / H;
      const dreta = opcio.endsWith("dreta");
      const dalt = opcio.startsWith("dalt");
      const cx = dreta ? 1 - safe.dreta - w / 2 : safe.esquerra + w / 2;
      const cy = dalt ? safe.dalt + h / 2 : 1 - safe.baix - h / 2;
      return [PLE, { cx, cy, w, h }];
    },
    mode: "simultani",
  },
  "replica-alterna": {
    id: "replica-alterna",
    nom: "Rèplica alterna",
    formats: ["9:16", "1:1", "4:5", "16:9"],
    ranures: [
      { id: "a", nom: "Intervenció" },
      { id: "b", nom: "Rèplica" },
    ],
    caixes: () => [PLE, PLE],
    mode: "alterna",
  },
};

/**
 * Transformació que fa que una font de sw×sh ompli (`cobrir`) una caixa: retalla
 * la font a l'aspecte de la caixa i calcula l'escala sobre l'ajust «contenir»
 * (que és com es dimensiona una superposició a lib/altaveu/escena.ts).
 */
export function transformPerCaixa(caixa: Caixa, sw: number, sh: number, format: FormatClip): Pick<Transform, "x" | "y" | "escala" | "retall"> {
  const { w: W, h: H } = FORMATS[format];
  const bw = caixa.w * W;
  const bh = caixa.h * H;
  const B = bw / bh;
  const S = sw / sh;
  const retall = { dalt: 0, baix: 0, esquerra: 0, dreta: 0 };
  let cw = sw;
  let ch = sh;
  if (S > B) {
    const f = (1 - B / S) / 2;
    retall.esquerra = f;
    retall.dreta = f;
    cw = sw * (1 - 2 * f);
  } else if (S < B) {
    const f = (1 - S / B) / 2;
    retall.dalt = f;
    retall.baix = f;
    ch = sh * (1 - 2 * f);
  }
  const k = Math.min(W / cw, H / ch);
  const escala = bw / (cw * k);
  return { x: caixa.cx, y: caixa.cy, escala, retall };
}

// ─── Adhesius i sons ──────────────────────────────────────────────────────────

/** Nom de fitxer Twemoji: punts de codi en hex separats per «-», sense FE0F. */
export function codiEmoji(emoji: string): string {
  return Array.from(emoji)
    .map((c) => c.codePointAt(0)!.toString(16))
    .filter((h) => h !== "fe0f")
    .join("-");
}

export interface AdhesiuDef {
  id: string;
  nom: string;
  tipus: "emoji" | "forma";
  emoji?: string;
  /** PNG servit des de public/ (libass no pinta emoji en color: sempre són capes d'imatge) */
  fitxer: string;
}

const EMOJIS: Array<[string, string]> = [
  ["👏", "Aplaudiments"],
  ["🔥", "Foc"],
  ["❗", "Exclamació"],
  ["❓", "Interrogant"],
  ["✅", "Correcte"],
  ["❌", "Incorrecte"],
  ["👀", "Ulls"],
  ["💬", "Bafarada"],
  ["📢", "Altaveu"],
  ["🗳️", "Urna"],
  ["⚠️", "Atenció"],
  ["💡", "Idea"],
  ["👍", "D'acord"],
  ["👎", "En desacord"],
  ["😮", "Sorpresa"],
  ["🤔", "Pensatiu"],
  ["📌", "Xinxeta"],
  ["⏱️", "Cronòmetre"],
  ["📊", "Gràfic"],
  ["💶", "Diners"],
];

export const ADHESIUS: AdhesiuDef[] = [
  ...EMOJIS.map(([emoji, nom]) => ({ id: `emoji-${codiEmoji(emoji)}`, nom, tipus: "emoji" as const, emoji, fitxer: `/altaveu/adhesius/${codiEmoji(emoji)}.png` })),
  { id: "forma-fletxa", nom: "Fletxa", tipus: "forma", fitxer: "/altaveu/adhesius/formes/fletxa.png" },
  { id: "forma-cercle", nom: "Cercle", tipus: "forma", fitxer: "/altaveu/adhesius/formes/cercle.png" },
  { id: "forma-subratllat", nom: "Subratllat", tipus: "forma", fitxer: "/altaveu/adhesius/formes/subratllat.png" },
  { id: "forma-en-directe", nom: "En directe", tipus: "forma", fitxer: "/altaveu/adhesius/formes/en-directe.png" },
];

/** Atribució obligatòria (Twemoji, CC-BY 4.0): també a public/altaveu/adhesius/LICENSE */
export const ATRIBUCIO_ADHESIUS = "Emoji de Twemoji (© Twitter, Inc. i col·laboradors), CC-BY 4.0";

/** Mida del costat llarg d'un adhesiu a escala 1, en px de referència (costat curt de 1080) */
export const ADHESIU_MIDA_BASE = 320;

export interface SoDef {
  /** Clau de biblioteca (VideoRecurs.origenRef dels recursos BIBLIOTECA) */
  clau: string;
  nom: string;
  tipus: "musica" | "efecte";
  fitxer: string;
  llicencia: "CC0" | "CC-BY 4.0";
  autor?: string;
}

/** Biblioteca de so lliure de drets (D la carrega com a recursos BIBLIOTECA globals). */
export const SONS: SoDef[] = [
  { clau: "musica-calma", nom: "Calma", tipus: "musica", fitxer: "/altaveu/so/musica-calma.m4a", llicencia: "CC0" },
  { clau: "musica-energia", nom: "Energia", tipus: "musica", fitxer: "/altaveu/so/musica-energia.m4a", llicencia: "CC0" },
  { clau: "musica-tensio", nom: "Tensió", tipus: "musica", fitxer: "/altaveu/so/musica-tensio.m4a", llicencia: "CC0" },
  { clau: "musica-positiva", nom: "Positiva", tipus: "musica", fitxer: "/altaveu/so/musica-positiva.m4a", llicencia: "CC0" },
  { clau: "efecte-swoosh", nom: "Swoosh", tipus: "efecte", fitxer: "/altaveu/so/efecte-swoosh.m4a", llicencia: "CC0" },
  { clau: "efecte-pop", nom: "Pop", tipus: "efecte", fitxer: "/altaveu/so/efecte-pop.m4a", llicencia: "CC0" },
  { clau: "efecte-ding", nom: "Ding", tipus: "efecte", fitxer: "/altaveu/so/efecte-ding.m4a", llicencia: "CC0" },
  { clau: "efecte-clic", nom: "Clic", tipus: "efecte", fitxer: "/altaveu/so/efecte-clic.m4a", llicencia: "CC0" },
];

// ─── Plantilles de sistema ────────────────────────────────────────────────────

/**
 * Metadades de les plantilles de sistema. L'Edicio de cada una (amb ranures)
 * la construeix `edicioDePlantillaSistema(id, format)` a lib/altaveu/edicio.ts
 * (aquí no, per no importar edicio.ts en temps d'execució).
 */
export const PLANTILLES_SISTEMA: Record<PlantillaSistemaId, { id: PlantillaSistemaId; nom: string; descripcio: string; formats: FormatClip[]; ranures: Array<{ id: string; nom: string; tipus: "video" | "imatge" }> }> = {
  "frase-destacada": {
    id: "frase-destacada",
    nom: "Frase destacada",
    descripcio: "Un tall amb la frase clau en gran a dalt i subtítols karaoke.",
    formats: ["9:16", "1:1", "4:5", "16:9"],
    ranures: [{ id: "tall", nom: "Tall", tipus: "video" }],
  },
  "replica-dividida": {
    id: "replica-dividida",
    nom: "Rèplica en pantalla dividida",
    descripcio: "Dues intervencions alhora (dalt i baix), amb rètols.",
    formats: ["9:16", "4:5"],
    ranures: [
      { id: "intervencio", nom: "Intervenció", tipus: "video" },
      { id: "replica", nom: "Rèplica", tipus: "video" },
    ],
  },
  "compilat-titols": {
    id: "compilat-titols",
    nom: "Compilat amb títols",
    descripcio: "Tres talls encadenats, cadascun amb un títol de capítol.",
    formats: ["9:16", "1:1", "4:5", "16:9"],
    ranures: [
      { id: "tall-1", nom: "Tall 1", tipus: "video" },
      { id: "tall-2", nom: "Tall 2", tipus: "video" },
      { id: "tall-3", nom: "Tall 3", tipus: "video" },
    ],
  },
  votacio: {
    id: "votacio",
    nom: "Votació",
    descripcio: "El moment de la votació amb el resultat sobreimprès.",
    formats: ["9:16", "1:1", "4:5", "16:9"],
    ranures: [{ id: "votacio", nom: "Votació", tipus: "video" }],
  },
  "citacio-foto": {
    id: "citacio-foto",
    nom: "Citació amb foto",
    descripcio: "Foto amb Ken Burns i una cita en text gran.",
    formats: ["9:16", "1:1", "4:5", "16:9"],
    ranures: [{ id: "foto", nom: "Foto", tipus: "imatge" }],
  },
};
