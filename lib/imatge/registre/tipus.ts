/**
 * Altaveu Imatge — tipus dels REGISTRES DEL MODEL (lib, isomòrfics: navegador i
 * servidor). Contracte: docs/imatge/contracte.md §5.
 *
 * Cada implementació és un fitxer propi a `lib/imatge/<registre>/<id>.ts` i es
 * declara a la llista del paquet de la tasca: `lib/imatge/registre/paquets/fN/tMM.ts`.
 * L'índex (./index.ts) i els índexs de fase NO s'editen.
 *
 * Convencions de píxels (GLSL i CPU idèntiques, per a la paritat):
 *  - Valors 0..1 en l'espai codificat del document, alfa NO premultiplicada.
 *  - CPU: `ImatgeF32` RGBA intercalat (Float32Array), files de dalt a baix.
 *  - GLSL ES 3.00 (WebGL2), `precision highp float` (mediump on n'hi hagi prou).
 *    Cada paràmetre `id` arriba com a uniform `u_<id>`: numero/enter/boolea →
 *    float, opcio → int (índex), color → vec4, punt → vec2, corba → sampler2D
 *    (LUT 256×1, canal R), json/actiu/degradat → els empaqueta la implementació
 *    amb `uniforms(params)`.
 */

import type { ComponentType } from "react";
import type { z } from "zod";
import type { ColorDoc, ModeFusio, Punt } from "../model/base";
import type { DocumentImatge } from "../model/document";
import type { MagatzemMemoria, MagatzemTesselles } from "../model/tesselles";
import type { MarcaImatge } from "../marca";

// ─── Imatges en memòria ───────────────────────────────────────────────────────

export interface ImatgeF32 {
  amplada: number;
  alcada: number;
  /** RGBA intercalat, 0..1, alfa no premultiplicada */
  dades: Float32Array;
}

export function imatgeF32(amplada: number, alcada: number, dades?: Float32Array): ImatgeF32 {
  return { amplada, alcada, dades: dades ?? new Float32Array(amplada * alcada * 4) };
}

// ─── Paràmetres ───────────────────────────────────────────────────────────────

interface ParamBase {
  /** identificador (també el nom de l'uniform: `u_<id>`) */
  id: string;
  nom: string;
}
export type ParamDef =
  | (ParamBase & { tipus: "numero"; min: number; max: number; pas?: number; defecte: number; unitat?: "px" | "%" | "°" | "" })
  | (ParamBase & { tipus: "enter"; min: number; max: number; defecte: number; unitat?: "px" | "%" | "°" | "" })
  | (ParamBase & { tipus: "boolea"; defecte: boolean })
  | (ParamBase & { tipus: "opcio"; opcions: Array<{ valor: string; nom: string }>; defecte: string })
  | (ParamBase & { tipus: "color"; defecte: ColorDoc })
  | (ParamBase & { tipus: "punt"; defecte: Punt })
  /** corba de tons: punts (x, y) 0..1 ordenats per x */
  | (ParamBase & { tipus: "corba"; defecte: Array<[number, number]> })
  /** id d'un VideoActiu (LUT, PATRO, PINZELL…) */
  | (ParamBase & { tipus: "actiu"; tipusActiu: string; defecte: string | null })
  /** paràmetre compost amb esquema propi (nivells per canal, mesclador…) */
  | (ParamBase & { tipus: "json"; esquema: z.ZodType; defecte: unknown });

export type Params = Record<string, unknown>;

// ─── Modes de fusió ───────────────────────────────────────────────────────────

/**
 * Mode de fusió (F1.4). Fórmula W3C Compositing: el color fusionat B(b, s)
 * es barreja amb la font `(1 − αb)·s + αb·B(b, s)` i després «source-over».
 */
export interface ModeFusioDef {
  id: ModeFusio;
  nom: string;
  /** grup del menú (separadors de Photoshop) */
  grup: "normal" | "enfosqueix" | "aclareix" | "contrast" | "inversio" | "component";
  /** GLSL: cos d'una funció `vec3 fusio(vec3 b, vec3 s)` (b = fons, s = capa; colors no premultiplicats) */
  glsl: string;
  /** CPU: el mateix per a un píxel; escriu a `out` (3 components) */
  cpu: (b: ArrayLike<number>, s: ArrayLike<number>, out: Float32Array | number[]) => void;
  /** comportament especial que fa el compositor (no expressable per píxel): «dissoldre» */
  especial?: "dissoldre";
}

// ─── Filtres ──────────────────────────────────────────────────────────────────

export interface CtxFiltreCpu {
  /** escala del document respecte a la imatge rebuda (previsualització reduïda: radis × escala) */
  escala: number;
  /** llavor determinista (soroll) */
  llavor: number;
  /** origen de la imatge rebuda al document (px), per a filtres que depenen de la posició */
  origen: Punt;
  /** mida del document */
  document: { amplada: number; alcada: number };
}

export interface FiltreDef {
  id: string;
  nom: string;
  categoria: "desenfocament" | "enfocament" | "soroll" | "distorsio" | "estilitzar" | "pixel" | "renderitzat" | "textura" | "artistic" | "lent" | "altres";
  params: ParamDef[];
  /**
   * GLSL: una o diverses passades. Cada passada és el cos de `vec4 filtre(vec2 p)`
   * (p = centre del píxel de sortida en px de la textura); hi ha disponibles
   * `uniform sampler2D u_font` (passada anterior), `u_original`, `vec2 u_mida`,
   * `float u_escala` i `vec4 mostra(vec2 p)` (lectura amb vora repetida, no premultiplicada).
   */
  glsl: string | string[];
  /** valors extra per als uniforms (si els paràmetres no hi van tal qual) */
  uniforms?: (p: Params) => Record<string, number | number[]>;
  /** CPU (servidor, workers, paritat): imatge d'entrada amb `marge` px de context a cada costat → sortida de la mateixa mida */
  cpu: (entrada: ImatgeF32, p: Params, ctx: CtxFiltreCpu) => ImatgeF32;
  /** píxels de context que cal llegir al voltant (processament per tessel·les) */
  marge: (p: Params, escala: number) => number;
  /** amb aquests paràmetres no fa res (es pot saltar) */
  neutre?: (p: Params) => boolean;
  /** càrrega pesada (la previsualització en viu es fa a escala reduïda) */
  pesat?: boolean;
  /** implementació WASM opcional (Fase 6) amb la mateixa signatura que `cpu` */
  wasm?: () => Promise<FiltreDef["cpu"]>;
  /** mostres de referència per al test de paritat (entrada 1 px o petita → sortida esperada) */
  mostres?: MostraParitat[];
}

export interface MostraParitat {
  nom: string;
  entrada: ImatgeF32;
  params: Params;
  esperat: ImatgeF32;
  /** tolerància absoluta per component (defecte 1/255) */
  tolerancia?: number;
}

// ─── Ajustos ──────────────────────────────────────────────────────────────────

/** Ajust per píxel (capes d'ajust, F3.1-F3.5; també aplicable com a filtre intel·ligent) */
export interface AjustDef {
  id: string;
  nom: string;
  params: ParamDef[];
  /** GLSL: cos de `vec4 ajust(vec4 c)` (color no premultiplicat; pot fer servir `u_<id>`) */
  glsl: string;
  uniforms?: (p: Params) => Record<string, number | number[]>;
  /** CPU: modifica `px` (RGBA intercalat, `n` píxels) al lloc */
  cpu: (px: Float32Array, n: number, p: Params) => void;
  neutre?: (p: Params) => boolean;
  /** icona del panell d'ajustos (nom de lucide-react) */
  icona?: string;
  mostres?: MostraParitat[];
}

// ─── Estils de capa ───────────────────────────────────────────────────────────

/** Efecte d'estil de capa (F4.7): es calcula a partir de la capa ja rasteritzada */
export interface EstilCapaDef {
  id: string;
  nom: string;
  params: ParamDef[];
  /** es pinta sota el contingut de la capa (ombres, resplendor exterior) o a sobre */
  posicio: "sota" | "sobre";
  /** GLSL: cos de `vec4 estil(vec2 p)`, amb `u_capa` (capa rasteritzada) i `vec4 mostraCapa(vec2 p)` */
  glsl: string;
  uniforms?: (p: Params) => Record<string, number | number[]>;
  /** CPU: capa rasteritzada (amb marge) → efecte (RGBA) que el compositor fusiona amb `fusio`/`opacitat` de l'efecte */
  cpu: (capa: ImatgeF32, p: Params, ctx: { escala: number }) => ImatgeF32;
  marge: (p: Params, escala: number) => number;
  mostres?: MostraParitat[];
}

// ─── Formats d'importació/exportació ──────────────────────────────────────────

/** Serveis que l'entorn injecta (el navegador i el servidor els implementen diferent) */
export interface CtxFormat {
  entorn: "navegador" | "servidor";
  /** descodifica una imatge rasteritzada (navegador: createImageBitmap/WASM; servidor: sharp) */
  descodifica?: (bytes: Uint8Array, mime: string) => Promise<ImatgeF32>;
  /** codifica una imatge aplanada (navegador: OffscreenCanvas/WASM; servidor: sharp) */
  codifica?: (img: ImatgeF32, mime: string, opcions: Params) => Promise<Uint8Array>;
  /** aplana el document (o un artboard) a la resolució donada (render CPU o GPU) */
  aplana?: (doc: DocumentImatge, magatzem: MagatzemTesselles, o: { artboardId?: string | null; escala?: number }) => Promise<ImatgeF32>;
}

export interface ResultatImporta {
  document: DocumentImatge;
  magatzem: MagatzemMemoria;
  /** avisos per a l'usuari (capes no suportades, efectes rasteritzats…) */
  avisos: string[];
}

export interface FormatDef {
  id: string;
  nom: string;
  extensions: string[];
  mimes: string[];
  /** on funciona */
  entorns: Array<"navegador" | "servidor">;
  /** reconeix el fitxer pels primers bytes */
  detecta?: (cap: Uint8Array) => boolean;
  importa?: (bytes: Uint8Array, ctx: CtxFormat) => Promise<ResultatImporta>;
  exporta?: (doc: DocumentImatge, magatzem: MagatzemTesselles, opcions: Params, ctx: CtxFormat) => Promise<{ bytes: Uint8Array; mime: string; extensio: string }>;
  /** opcions d'exportació (qualitat, metadades, perfil…) */
  opcions?: ParamDef[];
  /** conserva capes (si no, s'aplana) */
  capes: boolean;
}

// ─── Plantilles ───────────────────────────────────────────────────────────────

export type CategoriaPlantilla =
  | "cartell"
  | "cita"
  | "votacio"
  | "comparativa"
  | "denuncia"
  | "acte"
  | "xarxes"
  | "dades"
  | "mockup"
  | "impressio"
  | "altres";

export interface CampPlantilla {
  id: string;
  nom: string;
  tipus: "text" | "text-llarg" | "imatge" | "color" | "numero" | "data";
  obligatori?: boolean;
  max?: number;
  /** text d'exemple (també per a la miniatura) */
  exemple?: string;
}

export interface EntradaPlantilla {
  /** kit de marca resolt (null = sense marca: colors neutres) */
  marca: MarcaImatge | null;
  /** campId → valor (text, color hex, recursId per a les imatges) */
  valors: Record<string, string>;
  /** mida triada (id de `mides`) */
  mida: string;
}

/** Plantilla del sistema (codi). Les de l'usuari són ImatgePlantilla a la BD (document + camps). */
export interface PlantillaImatgeDef {
  id: string;
  nom: string;
  categoria: CategoriaPlantilla;
  descripcio?: string;
  mides: Array<{ id: string; nom: string; amplada: number; alcada: number }>;
  camps: CampPlantilla[];
  /** Construeix el document (pur): capes amb `ext`/noms que lliguen cada camp */
  crea: (e: EntradaPlantilla) => DocumentImatge;
  /** capes bloquejades per la marca (`bloquejos.marca`) que no es poden editar sense permís */
  bloquejada?: boolean;
}

// ─── Extensions del model ─────────────────────────────────────────────────────

/** Dades pròpies d'una tasca a `ext["fN.tMM.nom"]` del document o d'una capa */
export interface ExtensioDef {
  clau: string;
  ambit: "document" | "capa";
  esquema: z.ZodType;
}

// ─── Paquet ───────────────────────────────────────────────────────────────────

/** Contribució d'una tasca als registres del model. Un id repetit SUBSTITUEIX l'anterior (els paquets posteriors guanyen). */
export interface PaquetImatge {
  fusio?: ModeFusioDef[];
  filtres?: FiltreDef[];
  ajustos?: AjustDef[];
  estils?: EstilCapaDef[];
  formats?: FormatDef[];
  plantilles?: PlantillaImatgeDef[];
  extensions?: ExtensioDef[];
}

export type { ComponentType };
