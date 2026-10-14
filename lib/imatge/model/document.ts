/**
 * Altaveu Imatge — MODEL DE DOCUMENT v1 (CONTRACTE Fase 0.1, docs/imatge/contracte.md §2).
 * Pur i isomòrfic. NO s'edita sense coordinació: els camps nous d'un paquet van a
 * `ext["fN.tMM.nom"]` (document o capa) amb l'esquema registrat al seu paquet.
 *
 * Estructura NORMALITZADA (no és un arbre niat): `capes` és un diccionari
 * id → capa, l'arrel i els grups/artboards en guarden els ids a `fills`
 * (índex 0 = la de més avall). Així una operació toca només la capa que canvia
 * i l'historial i les diferències són petits.
 */

import { z } from "zod";
import {
  ColorSchema,
  DOCUMENT_VERSIO,
  ESPAIS_COLOR,
  ETIQUETES_COLOR,
  ExtSchema,
  IdSchema,
  LIMITS_DOCUMENT,
  MallaSchema,
  MatriuSchema,
  ModeFusioCapaSchema,
  ModeFusioSchema,
  PROFUNDITATS,
  PuntSchema,
  RectSchema,
  RefRegistreSchema,
  type Id,
} from "./base";
import { BitmapTessellatSchema, HashSchema } from "./tesselles";

const u = z.number().finite().min(0).max(1);
const px = z.number().finite();
const nom = z.string().max(200);
/** Paràmetres d'una entrada de registre (filtre, ajust, estil…): els valida el registre (`validaDocumentRegistres`) */
const ParamsSchema = z.record(z.string().max(64), z.unknown());

// ─── Camins (vectors) ─────────────────────────────────────────────────────────

/** Punt d'ancoratge d'un camí; les nanses són en coordenades absolutes (les del camí) */
export const PuntCamiSchema = z.object({
  x: px,
  y: px,
  entrada: PuntSchema.optional(),
  sortida: PuntSchema.optional(),
  /** nanses simètriques/alineades (eina de curvatura) */
  suau: z.boolean().optional(),
});
export type PuntCami = z.infer<typeof PuntCamiSchema>;

export const SubcamiSchema = z.object({
  tancat: z.boolean(),
  punts: z.array(PuntCamiSchema),
  /** operació booleana respecte als subcamins anteriors (formes compostes, F4.6) */
  operacio: z.enum(["unio", "resta", "interseccio", "exclusio"]).default("unio"),
});
export const CamiSchema = z.object({
  subcamins: z.array(SubcamiSchema),
  regla: z.enum(["nonzero", "evenodd"]).default("nonzero"),
});
export type Cami = z.infer<typeof CamiSchema>;

export const CamiDesatSchema = z.object({
  id: IdSchema,
  nom,
  /** «treball»: el camí de treball temporal (només n'hi pot haver un) */
  tipus: z.enum(["desat", "treball"]).default("desat"),
  cami: CamiSchema,
});
export type CamiDesat = z.infer<typeof CamiDesatSchema>;

// ─── Pintures (farciments i traços) ───────────────────────────────────────────

export const AturadaDegradatSchema = z.object({ pos: u, color: ColorSchema, mig: u.default(0.5) });
export const DegradatSchema = z.object({
  tipus: z.enum(["lineal", "radial", "angle", "reflectit", "diamant"]),
  aturades: z.array(AturadaDegradatSchema).min(2).max(64),
  /** opacitat independent (aturades d'opacitat de Photoshop); absent = la del color */
  opacitats: z.array(z.object({ pos: u, a: u, mig: u.default(0.5) })).optional(),
  angle: z.number().finite().default(90),
  escala: z.number().finite().min(0.01).max(100).default(1),
  /** desplaçament del centre respecte a la capa o el llenç (px) */
  desplacament: PuntSchema.default({ x: 0, y: 0 }),
  invers: z.boolean().default(false),
  /** tramat per evitar bandes (8 bits) */
  tramat: z.boolean().default(true),
  /** alineat a la capa (true) o al llenç */
  alineaCapa: z.boolean().default(true),
  interpolacio: z.enum(["lineal", "suau", "perceptual"]).default("perceptual"),
});
export type Degradat = z.infer<typeof DegradatSchema>;

export const PinturaSchema = z.discriminatedUnion("tipus", [
  z.object({ tipus: z.literal("color"), color: ColorSchema }),
  z.object({ tipus: z.literal("degradat"), degradat: DegradatSchema }),
  /** patró: id de VideoActiu tipus PATRO (o de `document.patrons`) */
  z.object({ tipus: z.literal("patro"), patroId: IdSchema, escala: z.number().finite().min(0.01).max(100).default(1), angle: z.number().finite().default(0), origen: PuntSchema.default({ x: 0, y: 0 }) }),
]);
export type Pintura = z.infer<typeof PinturaSchema>;

export const TracSchema = z.object({
  pintura: PinturaSchema,
  amplada: z.number().finite().min(0).max(2000),
  alineacio: z.enum(["interior", "centre", "exterior"]).default("centre"),
  extrem: z.enum(["pla", "rodo", "quadrat"]).default("pla"),
  unio: z.enum(["angle", "rodona", "bisell"]).default("angle"),
  limitAngle: z.number().finite().min(1).max(100).default(4),
  guions: z.array(z.number().finite().min(0)).max(16).optional(),
  opacitat: u.default(1),
});
export type Trac = z.infer<typeof TracSchema>;

// ─── Text ─────────────────────────────────────────────────────────────────────

/**
 * Font: `familia` és un FontId del catàleg d'Altaveu (`lib/altaveu/base.ts`) o el nom
 * d'una família d'un actiu FONT (`actiuId`, VideoActiu). `pes` 100..900.
 */
export const FontRefSchema = z.object({
  familia: z.string().min(1).max(120),
  actiuId: IdSchema.optional(),
  pes: z.number().int().min(100).max(900).default(400),
  cursiva: z.boolean().default(false),
});
export type FontRef = z.infer<typeof FontRefSchema>;

export const EstilCaracterSchema = z.object({
  font: FontRefSchema,
  /** mida en px del document */
  mida: z.number().finite().min(0.5).max(5000),
  /** interlineat en px; null = automàtic (1,2 × mida) */
  interlineat: z.number().finite().min(0).max(10000).nullable().default(null),
  /** espaiat entre caràcters (tracking) en mil·lèsimes d'em */
  espaiat: z.number().finite().min(-1000).max(10000).default(0),
  kerning: z.union([z.enum(["metric", "optic"]), z.number().finite()]).default("metric"),
  escalaH: z.number().finite().min(0.01).max(10).default(1),
  escalaV: z.number().finite().min(0.01).max(10).default(1),
  liniaBase: z.number().finite().default(0),
  color: ColorSchema,
  majuscules: z.enum(["cap", "totes", "versaletes"]).default("cap"),
  posicio: z.enum(["normal", "superindex", "subindex"]).default("normal"),
  subratllat: z.boolean().default(false),
  ratllat: z.boolean().default(false),
  /** trets OpenType: { liga: true, smcp: true, ss01: true, tnum: true… } */
  opentype: z.record(z.string().regex(/^[a-z0-9]{4}$/), z.union([z.boolean(), z.number().int()])).optional(),
  idioma: z.string().max(10).default("ca"),
  /** estil de caràcter amb nom aplicat (F4.3) */
  estilId: IdSchema.optional(),
});
export type EstilCaracter = z.infer<typeof EstilCaracterSchema>;

export const EstilParagrafSchema = z.object({
  alineacio: z.enum(["esquerra", "centre", "dreta", "justificat", "justificat-esquerra", "justificat-centre", "justificat-dreta"]).default("esquerra"),
  sagnatEsquerra: px.default(0),
  sagnatDreta: px.default(0),
  sagnatPrimera: px.default(0),
  espaiAbans: px.default(0),
  espaiDespres: px.default(0),
  guionatge: z.boolean().default(false),
  /** composició: línia a línia o de paràgraf (Knuth-Plass) */
  composicio: z.enum(["linia", "paragraf"]).default("paragraf"),
  estilId: IdSchema.optional(),
});
export type EstilParagraf = z.infer<typeof EstilParagrafSchema>;

/** Tram de text amb un estil de caràcter (els salts de paràgraf separen `paragrafs`) */
export const TramTextSchema = z.object({ text: z.string().max(LIMITS_DOCUMENT.textMax), estil: EstilCaracterSchema });
export type TramText = z.infer<typeof TramTextSchema>;

export const TextSchema = z.object({
  /** punt: una línia per paràgraf sense ajust; paragraf: dins de `caixa`; cami: sobre `camiId` */
  mode: z.enum(["punt", "paragraf", "cami"]),
  paragrafs: z.array(z.object({ trams: z.array(TramTextSchema).min(1), estil: EstilParagrafSchema })).min(1),
  /** caixa del text de paràgraf (coordenades locals, abans de `transformacio`) */
  caixa: RectSchema.optional(),
  /** camí del text en camí (local) */
  cami: CamiSchema.optional(),
  /** desplaçament inicial sobre el camí (0..1) i costat */
  camiInici: u.optional(),
  camiInvers: z.boolean().optional(),
  orientacio: z.enum(["horitzontal", "vertical"]).default("horitzontal"),
  /** text deformat (F4.2): arc, bandera, ona… amb corba i distorsions −1..1 */
  deformacio: z
    .object({
      estil: z.enum(["arc", "arc-inferior", "arc-superior", "arc-pujat", "bombat", "petxina-inferior", "petxina-superior", "bandera", "ona", "peix", "pujada", "ull-de-peix", "infla", "estreny", "torcat"]),
      corba: z.number().finite().min(-1).max(1),
      distorsioH: z.number().finite().min(-1).max(1).default(0),
      distorsioV: z.number().finite().min(-1).max(1).default(0),
      vertical: z.boolean().default(false),
    })
    .optional(),
  antialias: z.enum(["cap", "nitid", "fort", "suau"]).default("suau"),
});
export type TextCapa = z.infer<typeof TextSchema>;

// ─── Màscares ─────────────────────────────────────────────────────────────────

/** Màscara de capa raster (a8/a16): 255 = visible */
export const MascaraRasterSchema = z.object({
  bitmap: BitmapTessellatSchema,
  activa: z.boolean().default(true),
  /** es mou amb la capa */
  enllacada: z.boolean().default(true),
  densitat: u.default(1),
  /** desenfocament (px) aplicat en composar */
  desenfoc: z.number().finite().min(0).max(1000).default(0),
});
export type MascaraRaster = z.infer<typeof MascaraRasterSchema>;

export const MascaraVectorialSchema = z.object({
  cami: CamiSchema,
  activa: z.boolean().default(true),
  enllacada: z.boolean().default(true),
  densitat: u.default(1),
  desenfoc: z.number().finite().min(0).max(1000).default(0),
});
export type MascaraVectorial = z.infer<typeof MascaraVectorialSchema>;

// ─── Estils de capa ───────────────────────────────────────────────────────────

/** Un efecte d'estil (n'hi pot haver diversos del mateix tipus); `params` els valida el registre d'estils */
export const EfecteEstilSchema = z.object({
  id: IdSchema,
  /** id del registre: "ombra-paralela", "ombra-interior", "resplendor-exterior", "resplendor-interior", "bisell", "sati", "superposicio-color", "superposicio-degradat", "superposicio-patro", "trac" */
  tipus: RefRegistreSchema,
  visible: z.boolean().default(true),
  fusio: ModeFusioSchema.default("normal"),
  opacitat: u.default(1),
  params: ParamsSchema.default({}),
});
export type EfecteEstil = z.infer<typeof EfecteEstilSchema>;

export const EstilsCapaSchema = z.object({
  visibles: z.boolean().default(true),
  /** angle global de la llum (ombres, bisell) en graus */
  angleGlobal: z.number().finite().optional(),
  /** escala dels efectes (escalar la capa) */
  escala: z.number().finite().min(0.01).max(100).default(1),
  efectes: z.array(EfecteEstilSchema).max(LIMITS_DOCUMENT.efectesEstilMax),
  /** id d'una entrada de la biblioteca d'estils (F4.8), informatiu */
  origenId: IdSchema.optional(),
});
export type EstilsCapa = z.infer<typeof EstilsCapaSchema>;

// ─── Filtres intel·ligents ────────────────────────────────────────────────────

export const FiltreIntelligentSchema = z.object({
  id: IdSchema,
  /** id del registre de filtres (o d'ajustos: un ajust també es pot aplicar com a filtre intel·ligent) */
  filtre: RefRegistreSchema,
  tipus: z.enum(["filtre", "ajust"]).default("filtre"),
  params: ParamsSchema.default({}),
  visible: z.boolean().default(true),
  opacitat: u.default(1),
  fusio: ModeFusioSchema.default("normal"),
});
export type FiltreIntelligent = z.infer<typeof FiltreIntelligentSchema>;

// ─── Procedència ──────────────────────────────────────────────────────────────

export const ProcedenciaSchema = z.object({
  origen: z.enum(["nou", "plantilla", "importat", "recurs", "mcp", "video", "duplicat", "lot"]).default("nou"),
  /** plantilla, projecte d'origen, recurs, fitxer… */
  ref: z.string().max(200).optional(),
  fitxer: z.object({ nom: z.string().max(300), mime: z.string().max(100), hash: z.string().max(128).optional() }).optional(),
  /** recursos de la biblioteca (VideoRecurs) utilitzats: atribució i llicències */
  recursos: z.array(z.object({ id: IdSchema, atribucio: z.string().max(500).optional(), llicencia: z.string().max(100).optional() })).max(1000).default([]),
  /** registre resumit (no és l'historial de desfer): qui, quan, què */
  registre: z.array(z.object({ t: z.string().max(40), usuariId: z.string().max(64).optional(), accio: z.string().max(200) })).max(500).default([]),
  /** marca d'aigua invisible (F4.20): mètode i càrrega útil */
  marcaAigua: z.object({ metode: z.string().max(40), carrega: z.string().max(500) }).optional(),
});
export type Procedencia = z.infer<typeof ProcedenciaSchema>;

// ─── Capes ────────────────────────────────────────────────────────────────────

const BloquejosSchema = z.object({
  transparencia: z.boolean().default(false),
  pixels: z.boolean().default(false),
  posicio: z.boolean().default(false),
  /** impedeix l'auto-niament dins/fora d'artboards */
  artboard: z.boolean().default(false),
  /** bloqueig total (inclou els anteriors i l'eliminació) */
  tot: z.boolean().default(false),
  /** bloquejada per la plantilla o el kit de marca (F4.11): només qui gestiona la marca la pot desbloquejar */
  marca: z.boolean().default(false),
});
export type Bloquejos = z.infer<typeof BloquejosSchema>;
export const BLOQUEJOS_CAP: Bloquejos = { transparencia: false, pixels: false, posicio: false, artboard: false, tot: false, marca: false };

const CapaComuSchema = z.object({
  id: IdSchema,
  nom,
  visible: z.boolean().default(true),
  opacitat: u.default(1),
  /** opacitat del farciment (no afecta els estils de capa) */
  farciment: u.default(1),
  fusio: ModeFusioCapaSchema.default("normal"),
  bloquejos: BloquejosSchema.default(BLOQUEJOS_CAP),
  etiqueta: z.enum(ETIQUETES_COLOR).nullable().default(null),
  /** màscara de retall: es retalla amb la capa de sota (la base del grup de retall) */
  retall: z.boolean().default(false),
  /** capes enllaçades (es mouen/transformen juntes): mateix id d'enllaç */
  enllac: IdSchema.nullable().default(null),
  mascara: MascaraRasterSchema.nullable().default(null),
  mascaraVectorial: MascaraVectorialSchema.nullable().default(null),
  estils: EstilsCapaSchema.nullable().default(null),
  /** opcions avançades de fusió: canals RGB que afecta, «si es fusiona» (blend-if) */
  fusioAvancada: z
    .object({
      canals: z.tuple([z.boolean(), z.boolean(), z.boolean()]).default([true, true, true]),
      siCapa: z.tuple([u, u, u, u]).optional(),
      siSota: z.tuple([u, u, u, u]).optional(),
      knockout: z.enum(["cap", "superficial", "profund"]).default("cap"),
    })
    .optional(),
  notes: z.string().max(2000).optional(),
  ext: ExtSchema.optional(),
});

export const CapaPixelsSchema = CapaComuSchema.extend({ tipus: z.literal("pixels"), bitmap: BitmapTessellatSchema });
export const CapaGrupSchema = CapaComuSchema.extend({ tipus: z.literal("grup"), fills: z.array(IdSchema), obert: z.boolean().default(true) });
export const CapaArtboardSchema = CapaComuSchema.extend({
  tipus: z.literal("artboard"),
  fills: z.array(IdSchema),
  obert: z.boolean().default(true),
  /** rectangle de l'artboard al document */
  rect: RectSchema,
  /** fons (null = transparent) */
  fons: ColorSchema.nullable().default(null),
  /** mida predefinida (xarxes, F4.10): "instagram-quadrat", "a4"… */
  predefinit: z.string().max(60).optional(),
});
export const CapaTextSchema = CapaComuSchema.extend({
  tipus: z.literal("text"),
  text: TextSchema,
  /** coordenades locals del text → document */
  transformacio: MatriuSchema,
});
export const CapaFormaSchema = CapaComuSchema.extend({
  tipus: z.literal("forma"),
  cami: CamiSchema,
  farcimentForma: PinturaSchema.nullable(),
  trac: TracSchema.nullable().default(null),
  transformacio: MatriuSchema,
  /** forma viva (paràmetres editables, F4.5); absent = camí lliure */
  primitiva: z
    .object({
      tipus: z.enum(["rectangle", "ellipse", "poligon", "estrella", "linia", "personalitzada"]),
      params: ParamsSchema,
    })
    .optional(),
});
export const CapaObjecteSchema = CapaComuSchema.extend({
  tipus: z.literal("objecte"),
  /** contingut de l'objecte intel·ligent */
  font: z.discriminatedUnion("tipus", [
    /** incrustat: document de `DocumentImatge.objectes[objecteId]` (compartit per còpies «enllaçades») */
    z.object({ tipus: z.literal("incrustat"), objecteId: IdSchema }),
    /** enllaçat a un altre projecte d'imatge (revisió fixada o «darrera») */
    z.object({ tipus: z.literal("projecte"), projecteId: IdSchema, revisio: z.number().int().min(0).nullable() }),
    /** enllaçat a un recurs IMATGE de la biblioteca d'Altaveu (VideoRecurs) */
    z.object({ tipus: z.literal("recurs"), recursId: IdSchema, fitxerRevisio: z.number().int().min(0).default(0) }),
  ]),
  /** mida del contingut (px) abans de transformar */
  contingut: z.object({ w: z.number().finite().positive(), h: z.number().finite().positive() }),
  transformacio: MatriuSchema,
  deformacio: MallaSchema.optional(),
  filtres: z.array(FiltreIntelligentSchema).max(LIMITS_DOCUMENT.filtresIntelligentsMax).default([]),
  /** màscara dels filtres intel·ligents (comuna a tots) */
  mascaraFiltres: MascaraRasterSchema.nullable().default(null),
  /** rasterització en memòria cau a la transformació actual (servidor, miniatures); es regenera si falta */
  cache: BitmapTessellatSchema.nullable().default(null),
});
export const CapaAjustSchema = CapaComuSchema.extend({
  tipus: z.literal("ajust"),
  /** id del registre d'ajustos ("nivells", "corbes", "inverteix"…) */
  ajust: RefRegistreSchema,
  params: ParamsSchema.default({}),
});
export const CapaFarcimentSchema = CapaComuSchema.extend({ tipus: z.literal("farciment"), pintura: PinturaSchema });
export const CapaRecursSchema = CapaComuSchema.extend({
  tipus: z.literal("recurs"),
  /** imatge de la biblioteca d'Altaveu (VideoRecurs IMATGE) col·locada sense incrustar-ne els píxels */
  recursId: IdSchema,
  fitxerRevisio: z.number().int().min(0).default(0),
  /** mida del recurs (px) */
  contingut: z.object({ w: z.number().finite().positive(), h: z.number().finite().positive() }),
  /** retall del recurs (px del recurs) */
  retallFont: RectSchema.optional(),
  transformacio: MatriuSchema,
});

export const CapaSchema = z.discriminatedUnion("tipus", [
  CapaPixelsSchema,
  CapaGrupSchema,
  CapaArtboardSchema,
  CapaTextSchema,
  CapaFormaSchema,
  CapaObjecteSchema,
  CapaAjustSchema,
  CapaFarcimentSchema,
  CapaRecursSchema,
]);
export type Capa = z.infer<typeof CapaSchema>;
export type TipusCapa = Capa["tipus"];
export type CapaDe<T extends TipusCapa> = Extract<Capa, { tipus: T }>;
export type CapaPixels = CapaDe<"pixels">;
export type CapaGrup = CapaDe<"grup">;
export type CapaArtboard = CapaDe<"artboard">;
export type CapaText = CapaDe<"text">;
export type CapaForma = CapaDe<"forma">;
export type CapaObjecte = CapaDe<"objecte">;
export type CapaAjust = CapaDe<"ajust">;
export type CapaFarciment = CapaDe<"farciment">;
export type CapaRecurs = CapaDe<"recurs">;
export const TIPUS_CAPA: readonly TipusCapa[] = ["pixels", "grup", "artboard", "text", "forma", "objecte", "ajust", "farciment", "recurs"];

/** Capes amb fills (grups i artboards) */
export function teFills(c: Capa): c is CapaGrup | CapaArtboard {
  return c.tipus === "grup" || c.tipus === "artboard";
}

// ─── Canals, guies, selecció ──────────────────────────────────────────────────

export const CanalAlfaSchema = z.object({
  id: IdSchema,
  nom,
  bitmap: BitmapTessellatSchema,
  /** color i opacitat de la superposició quan es mostra */
  color: ColorSchema.default({ r: 1, g: 0, b: 0, a: 1 }),
  opacitat: u.default(0.5),
  /** el blanc indica zones seleccionades (true) o emmascarades */
  indicaSeleccio: z.boolean().default(true),
  /** canal de tinta plana (impressió, F5.14) */
  tintaPlana: z.boolean().optional(),
});
export type CanalAlfa = z.infer<typeof CanalAlfaSchema>;

export const GuiaSchema = z.object({
  id: IdSchema,
  orientacio: z.enum(["h", "v"]),
  /** posició en px del document (o de l'artboard si `artboardId`) */
  posicio: px,
  artboardId: IdSchema.nullable().default(null),
  color: ColorSchema.optional(),
  bloquejada: z.boolean().default(false),
});
export type Guia = z.infer<typeof GuiaSchema>;

export const QuadriculaSchema = z.object({
  pas: z.number().finite().positive().max(10000),
  subdivisions: z.number().int().min(1).max(100).default(4),
  color: ColorSchema.optional(),
  estil: z.enum(["linies", "discontinu", "punts"]).default("linies"),
});

/**
 * Selecció: màscara raster per tessel·les (a8 o a16) + camí opcional (quan la
 * selecció ve d'un marc o llaç i encara és exacta: les formigues i les
 * transformacions la fan servir). Sense selecció → `document.seleccio = null`.
 */
export const SeleccioSchema = z.object({
  mascara: BitmapTessellatSchema,
  /** límits (caixa contenidora) al document; memòria cau per a les eines */
  limits: RectSchema,
  cami: CamiSchema.nullable().default(null),
  /** desenfocament (vora suau) ja aplicat a la màscara, informatiu */
  vora: z.number().finite().min(0).default(0),
});
export type Seleccio = z.infer<typeof SeleccioSchema>;

// ─── Document ─────────────────────────────────────────────────────────────────

export const MetadadesSchema = z.object({
  titol: z.string().max(300).optional(),
  descripcio: z.string().max(5000).optional(),
  autoria: z.string().max(300).optional(),
  copyright: z.string().max(500).optional(),
  paraulesClau: z.array(z.string().max(80)).max(100).optional(),
  /** kit de marca aplicat (VideoMarca.id) i plantilla d'origen */
  marcaId: IdSchema.nullable().optional(),
  plantillaId: z.string().max(80).nullable().optional(),
  /** valors dels camps de la plantilla (F4.12/F4.15): campId → valor */
  camps: z.record(z.string().max(64), z.string().max(5000)).optional(),
  procedencia: ProcedenciaSchema.default({ origen: "nou", recursos: [], registre: [] }),
  /** perfil ICC incrustat (actiu PERFIL_ICC) o de prova (F3.17) */
  perfilIcc: z.object({ actiuId: IdSchema.optional(), nom: z.string().max(200) }).nullable().optional(),
});

/** Estils de text amb nom (F4.3) */
export const EstilsTextSchema = z.object({
  caracter: z.array(z.object({ id: IdSchema, nom, estil: EstilCaracterSchema.partial() })).max(500).default([]),
  paragraf: z.array(z.object({ id: IdSchema, nom, estil: EstilParagrafSchema.partial() })).max(500).default([]),
});

const DocumentBaseSchema = z.object({
  versio: z.literal(DOCUMENT_VERSIO),
  /** mida del llenç (px) */
  amplada: z.number().int().min(1).max(LIMITS_DOCUMENT.costatMax),
  alcada: z.number().int().min(1).max(LIMITS_DOCUMENT.costatMax),
  /** píxels per polzada (impressió) */
  resolucio: z.number().finite().min(LIMITS_DOCUMENT.resolucioMin).max(LIMITS_DOCUMENT.resolucioMax).default(72),
  espaiColor: z.enum(ESPAIS_COLOR).default("srgb"),
  profunditat: z.union([z.literal(PROFUNDITATS[0]), z.literal(PROFUNDITATS[1])]).default(8),
  /** color del llenç sota totes les capes (null = transparent) */
  fons: ColorSchema.nullable().default(null),
  /** ordre de pintat de l'arrel (índex 0 = a baix) */
  arrel: z.array(IdSchema),
  capes: z.record(IdSchema, CapaSchema),
  canals: z.array(CanalAlfaSchema).max(LIMITS_DOCUMENT.canalsAlfaMax).default([]),
  camins: z.array(CamiDesatSchema).max(LIMITS_DOCUMENT.caminsMax).default([]),
  guies: z.array(GuiaSchema).max(LIMITS_DOCUMENT.guiesMax).default([]),
  quadricula: QuadriculaSchema.nullable().default(null),
  seleccio: SeleccioSchema.nullable().default(null),
  /** capa activa en desar (per reobrir igual; no entra a l'historial) */
  capaActiva: IdSchema.nullable().default(null),
  estilsText: EstilsTextSchema.default({ caracter: [], paragraf: [] }),
  metadades: MetadadesSchema.default({ procedencia: { origen: "nou", recursos: [], registre: [] } }),
  ext: ExtSchema.optional(),
});

export type DocumentImatge = z.infer<typeof DocumentBaseSchema> & {
  /** contingut dels objectes intel·ligents incrustats (id → document) */
  objectes: Record<Id, DocumentImatge>;
};

export const DocumentSchema: z.ZodType<DocumentImatge> = DocumentBaseSchema.extend({
  objectes: z.record(IdSchema, z.lazy(() => DocumentSchema)).default({}),
}) as unknown as z.ZodType<DocumentImatge>;

/** Hash de contingut referenciat per un document (i pels seus objectes) */
export { HashSchema };
