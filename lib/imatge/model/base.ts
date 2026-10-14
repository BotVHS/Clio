/**
 * Altaveu Imatge — primitives del model (CONTRACTE Fase 0.1: docs/imatge/contracte.md §2).
 * Pur i isomòrfic (navegador, Web Worker i servidor). NO s'edita sense coordinació.
 *
 * Convencions globals:
 *  - Coordenades del document en píxels (float), origen a dalt a l'esquerra, Y avall.
 *  - Colors en l'espai de color del DOCUMENT (sRGB o Display P3) codificats amb
 *    la seva corba (com Photoshop per defecte: es fusiona en l'espai codificat),
 *    components 0..1 i alfa **no premultiplicada** a l'emmagatzematge.
 *  - Ordre de capes: índex 0 = la de més avall (ordre de pintat).
 *  - Ids: `ID_RE` (cuid o generats amb `nouId()`).
 */

import { z } from "zod";

export const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
export const IdSchema = z.string().regex(ID_RE);
export type Id = string;

/** Identificador d'una entrada de registre (filtre, ajust, mode de fusió, estil, eina…): `nom` o `fN.nom` */
export const REF_REGISTRE_RE = /^[a-z0-9]+(?:[-.][a-z0-9]+)*$/;
export const RefRegistreSchema = z.string().regex(REF_REGISTRE_RE).max(80);

/** Costat d'una tessel·la (px). Totes les tessel·les són quadrades i completes (també les de vora). */
export const MIDA_TESSELLA = 256;

/** Versió vigent del model de document (`DocumentImatge.versio`). Migracions: ./migracions.ts */
export const DOCUMENT_VERSIO = 1;

export const LIMITS_DOCUMENT = {
  /** costat màxim del llenç (px) */
  costatMax: 30_000,
  /** píxels màxims del llenç (amplada × alçada) */
  pixelsMax: 300_000_000,
  capesMax: 5_000,
  profunditatGrups: 32,
  artboardsMax: 200,
  guiesMax: 1_000,
  caminsMax: 500,
  puntsCamiMax: 200_000,
  canalsAlfaMax: 56,
  objectesMax: 500,
  /** niament d'objectes intel·ligents incrustats */
  profunditatObjectes: 8,
  filtresIntelligentsMax: 64,
  efectesEstilMax: 40,
  textMax: 50_000,
  resolucioMin: 1,
  resolucioMax: 10_000,
} as const;

// ─── Espai de color i profunditat ─────────────────────────────────────────────

export const ESPAIS_COLOR = ["srgb", "display-p3"] as const;
export type EspaiColor = (typeof ESPAIS_COLOR)[number];
export const PROFUNDITATS = [8, 16] as const;
export type Profunditat = (typeof PROFUNDITATS)[number];

/** Format de píxel d'un bitmap per tessel·les */
export const FORMATS_BITMAP = ["rgba8", "rgba16", "a8", "a16"] as const;
export type FormatBitmap = (typeof FORMATS_BITMAP)[number];

export function canalsFormat(f: FormatBitmap): 1 | 4 {
  return f === "a8" || f === "a16" ? 1 : 4;
}
export function bytesPerCanal(f: FormatBitmap): 1 | 2 {
  return f === "rgba16" || f === "a16" ? 2 : 1;
}
/** Format dels píxels de capa / de màscara segons la profunditat del document */
export function formatPixels(p: Profunditat): FormatBitmap {
  return p === 16 ? "rgba16" : "rgba8";
}
export function formatMascara(p: Profunditat): FormatBitmap {
  return p === 16 ? "a16" : "a8";
}

// ─── Geometria ────────────────────────────────────────────────────────────────

export const PuntSchema = z.object({ x: z.number().finite(), y: z.number().finite() });
export type Punt = z.infer<typeof PuntSchema>;

export const RectSchema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
  w: z.number().finite().min(0),
  h: z.number().finite().min(0),
});
export type Rect = z.infer<typeof RectSchema>;

/**
 * Matriu afí 2D `[a, b, c, d, e, f]` (convenció Canvas/SVG):
 *   x' = a·x + c·y + e ;  y' = b·x + d·y + f
 */
export const MatriuSchema = z.tuple([z.number().finite(), z.number().finite(), z.number().finite(), z.number().finite(), z.number().finite(), z.number().finite()]);
export type Matriu = [number, number, number, number, number, number];
export const IDENTITAT: Matriu = [1, 0, 0, 1, 0, 0];

export function multiplicaMatrius(m: Matriu, n: Matriu): Matriu {
  // m · n (primer s'aplica n)
  return [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ];
}
export function aplicaMatriu(m: Matriu, p: Punt): Punt {
  return { x: m[0] * p.x + m[2] * p.y + m[4], y: m[1] * p.x + m[3] * p.y + m[5] };
}
export function inverteixMatriu(m: Matriu): Matriu | null {
  const det = m[0] * m[3] - m[1] * m[2];
  if (!det || !Number.isFinite(det)) return null;
  const a = m[3] / det, b = -m[1] / det, c = -m[2] / det, d = m[0] / det;
  return [a, b, c, d, -(a * m[4] + c * m[5]), -(b * m[4] + d * m[5])];
}
export function translacio(x: number, y: number): Matriu {
  return [1, 0, 0, 1, x, y];
}

/**
 * Deformació per malla (transformació lliure: distorsió, perspectiva i deformació, F1.8).
 * `punts` són `(files+1)·(columnes+1)` punts de control en coordenades del contingut
 * transformat per la matriu, per files. Les cel·les es mostregen com a Bézier bicúbiques
 * si `bicubica` (deformació) o bilineals (perspectiva/distorsió amb 1×1).
 */
export const MallaSchema = z.object({
  files: z.number().int().min(1).max(32),
  columnes: z.number().int().min(1).max(32),
  punts: z.array(PuntSchema).max(33 * 33),
  bicubica: z.boolean().default(false),
});
export type Malla = z.infer<typeof MallaSchema>;

// ─── Color ────────────────────────────────────────────────────────────────────

const u = z.number().finite().min(0).max(1);
/** Color del document (components 0..1 en `espai`, per defecte l'espai del document) */
export const ColorSchema = z.object({ r: u, g: u, b: u, a: u.default(1), espai: z.enum(ESPAIS_COLOR).optional() });
export type ColorDoc = z.infer<typeof ColorSchema>;

export const NEGRE: ColorDoc = { r: 0, g: 0, b: 0, a: 1 };
export const BLANC: ColorDoc = { r: 1, g: 1, b: 1, a: 1 };

export function colorDeHex(hex: string, a = 1): ColorDoc {
  const h = hex.replace(/^#/, "");
  const ple = h.length === 3 ? h.split("").map((x) => x + x).join("") : h.slice(0, 6);
  const n = Number.parseInt(ple, 16);
  if (!/^[0-9a-fA-F]{6}$/.test(ple) || Number.isNaN(n)) return { ...NEGRE, a };
  return { r: ((n >> 16) & 255) / 255, g: ((n >> 8) & 255) / 255, b: (n & 255) / 255, a };
}
export function hexDeColor(c: ColorDoc): string {
  const x = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, "0");
  return `#${x(c.r)}${x(c.g)}${x(c.b)}`;
}

// ─── Modes de fusió ───────────────────────────────────────────────────────────

/**
 * Els 27 modes de Photoshop (F1.4) + «pas-a-traves» (només grups). El model els
 * accepta tots; la implementació (GLSL + CPU) és al registre `lib/imatge/fusio/**`.
 * Un mode sense implementació es pinta com a `normal` (i la validació en dona un avís).
 */
export const MODES_FUSIO = [
  "normal",
  "dissoldre",
  "enfosqueix",
  "multiplica",
  "cremat-color",
  "cremat-lineal",
  "color-mes-fosc",
  "aclareix",
  "trama",
  "sobreexposicio-color",
  "sobreexposicio-lineal",
  "color-mes-clar",
  "superposa",
  "llum-suau",
  "llum-forta",
  "llum-intensa",
  "llum-lineal",
  "llum-puntual",
  "barreja-dura",
  "diferencia",
  "exclusio",
  "resta",
  "divideix",
  "to",
  "saturacio",
  "color",
  "lluminositat",
] as const;
export type ModeFusio = (typeof MODES_FUSIO)[number];
export type ModeFusioCapa = ModeFusio | "pas-a-traves";
export const ModeFusioSchema = z.enum(MODES_FUSIO);
export const ModeFusioCapaSchema = z.enum([...MODES_FUSIO, "pas-a-traves"]);

// ─── Etiquetes de color (panell de capes) ─────────────────────────────────────

export const ETIQUETES_COLOR = ["vermell", "taronja", "groc", "verd", "blau", "violeta", "gris"] as const;
export type EtiquetaColor = (typeof ETIQUETES_COLOR)[number];

// ─── Ids ──────────────────────────────────────────────────────────────────────

let comptador = 0;
/** Id curt i únic dins del document (no criptogràfic). Els tests el poden fixar amb `fixaGeneradorIds`. */
let generador: () => string = () => {
  comptador = (comptador + 1) % 1_679_616;
  return `${Date.now().toString(36)}${comptador.toString(36).padStart(4, "0")}${Math.floor(Math.random() * 1_679_616).toString(36).padStart(4, "0")}`;
};
export function nouId(): Id {
  return generador();
}
/** Només per a tests i fixtures deterministes */
export function fixaGeneradorIds(g: (() => string) | null): void {
  if (g) generador = g;
  else
    generador = () => {
      comptador = (comptador + 1) % 1_679_616;
      return `${Date.now().toString(36)}${comptador.toString(36).padStart(4, "0")}${Math.floor(Math.random() * 1_679_616).toString(36).padStart(4, "0")}`;
    };
}

/** Clau d'extensió `fN.tMM.nom` (vegeu docs/imatge/contracte.md §4.10) */
export const CLAU_EXT_RE = /^f[1-7]\.t\d{2}\.[a-z0-9-]{1,40}$/;
export const ExtSchema = z.record(z.string().regex(CLAU_EXT_RE), z.unknown());
