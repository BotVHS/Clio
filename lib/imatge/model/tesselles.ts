/**
 * Altaveu Imatge — bitmaps per TESSEL·LES adreçades pel contingut
 * (docs/imatge/contracte.md §3). Pur i isomòrfic.
 *
 * - Un `BitmapTessellat` és una graella dispersa de tessel·les de
 *   `MIDA_TESSELLA`² px alineada a l'origen del bitmap; `(x, y)` (enters) és la
 *   posició d'aquest origen al document (moure una capa no re-tessel·la res).
 * - Cada tessel·la present s'identifica pel SHA-256 del seu **binari canònic**
 *   (capçalera + píxels; `codificaTessella`). Tessel·la absent = valor `buit`
 *   (0: transparent; les màscares poden fer servir 1 = tot visible).
 * - Les tessel·les són immutables: editar = escriure'n de noves i canviar el
 *   hash a la graella (còpia en escriptura, `BitmapEditable`). L'historial
 *   guarda només parells de hashes.
 */

import { z } from "zod";
import { FORMATS_BITMAP, MIDA_TESSELLA, bytesPerCanal, canalsFormat, type FormatBitmap, type Rect } from "./base";
import { HASH_RE, sha256Hex } from "./hash";

export type Hash = string;
export const HashSchema = z.string().regex(HASH_RE);

/** Clau d'una tessel·la a la graella: "tx,ty" (enters, poden ser negatius) */
export const CLAU_TESSELLA_RE = /^-?\d{1,6},-?\d{1,6}$/;
export function clauTessella(tx: number, ty: number): string {
  return `${tx},${ty}`;
}
export function coordsTessella(clau: string): [number, number] {
  const i = clau.indexOf(",");
  return [Number(clau.slice(0, i)), Number(clau.slice(i + 1))];
}

export const BitmapTessellatSchema = z.object({
  format: z.enum(FORMATS_BITMAP),
  /** posició de l'origen del bitmap al document (px enters) */
  x: z.number().int(),
  y: z.number().int(),
  tesselles: z.record(z.string().regex(CLAU_TESSELLA_RE), HashSchema),
  /** valor de les tessel·les absents (només màscares/canals; píxels sempre 0) */
  buit: z.union([z.literal(0), z.literal(1)]).default(0),
});
export type BitmapTessellat = z.infer<typeof BitmapTessellatSchema>;

export function bitmapBuit(format: FormatBitmap, buit: 0 | 1 = 0, x = 0, y = 0): BitmapTessellat {
  return { format, x, y, tesselles: {}, buit };
}

/** Hashes d'un bitmap */
export function hashesBitmap(b: BitmapTessellat): Hash[] {
  return Object.values(b.tesselles);
}

/** Límits (al document) de les tessel·les presents, o null si és buit */
export function limitsBitmap(b: BitmapTessellat): Rect | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const k of Object.keys(b.tesselles)) {
    const [tx, ty] = coordsTessella(k);
    x0 = Math.min(x0, tx); y0 = Math.min(y0, ty); x1 = Math.max(x1, tx + 1); y1 = Math.max(y1, ty + 1);
  }
  if (x0 === Infinity) return null;
  return { x: b.x + x0 * MIDA_TESSELLA, y: b.y + y0 * MIDA_TESSELLA, w: (x1 - x0) * MIDA_TESSELLA, h: (y1 - y0) * MIDA_TESSELLA };
}

/** Claus de les tessel·les (de la graella del bitmap) que toca un rectangle del document */
export function tessellesDeRect(b: Pick<BitmapTessellat, "x" | "y">, r: Rect): Array<[number, number]> {
  if (r.w <= 0 || r.h <= 0) return [];
  const tx0 = Math.floor((r.x - b.x) / MIDA_TESSELLA), ty0 = Math.floor((r.y - b.y) / MIDA_TESSELLA);
  const tx1 = Math.ceil((r.x + r.w - b.x) / MIDA_TESSELLA) - 1, ty1 = Math.ceil((r.y + r.h - b.y) / MIDA_TESSELLA) - 1;
  const out: Array<[number, number]> = [];
  for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) out.push([tx, ty]);
  return out;
}

// ─── Binari canònic d'una tessel·la (.ctl) ────────────────────────────────────
//
//  offset  mida  camp
//  0       4     màgia "CTL1" (ASCII)
//  4       1     format: 0 rgba8 · 1 rgba16 · 2 a8 · 3 a16
//  5       3     reservat (0)
//  8       2     amplada (u16 LE) = MIDA_TESSELLA
//  10      2     alçada  (u16 LE) = MIDA_TESSELLA
//  12      4     reservat (0)
//  16      …     píxels per files, canals intercalats (RGBA), 16 bits en little-endian;
//                alfa NO premultiplicada; color en l'espai codificat del document.

export const CAPCALERA_TESSELLA = 16;
const CODI_FORMAT: Record<FormatBitmap, number> = { rgba8: 0, rgba16: 1, a8: 2, a16: 3 };
const FORMAT_DE_CODI: FormatBitmap[] = ["rgba8", "rgba16", "a8", "a16"];

/** Píxels d'una tessel·la descodificada: Uint8Array (8 bits) o Uint16Array (16 bits), MIDA² × canals */
export interface DadesTessella {
  format: FormatBitmap;
  dades: Uint8Array | Uint16Array;
}

export function midaDadesTessella(f: FormatBitmap): number {
  return MIDA_TESSELLA * MIDA_TESSELLA * canalsFormat(f);
}
export function midaBinariTessella(f: FormatBitmap): number {
  return CAPCALERA_TESSELLA + midaDadesTessella(f) * bytesPerCanal(f);
}

export function tessellaBuida(f: FormatBitmap, valor: 0 | 1 = 0): DadesTessella {
  const n = midaDadesTessella(f);
  const dades = bytesPerCanal(f) === 2 ? new Uint16Array(n) : new Uint8Array(n);
  if (valor) dades.fill(bytesPerCanal(f) === 2 ? 65535 : 255);
  return { format: f, dades };
}

export function codificaTessella(t: DadesTessella): Uint8Array {
  const n = midaDadesTessella(t.format);
  if (t.dades.length !== n) throw new Error(`Tessel·la ${t.format}: calen ${n} valors i n'hi ha ${t.dades.length}`);
  const out = new Uint8Array(midaBinariTessella(t.format));
  out.set([0x43, 0x54, 0x4c, 0x31], 0);
  out[4] = CODI_FORMAT[t.format];
  const dv = new DataView(out.buffer);
  dv.setUint16(8, MIDA_TESSELLA, true);
  dv.setUint16(10, MIDA_TESSELLA, true);
  if (bytesPerCanal(t.format) === 2) {
    const d = t.dades as Uint16Array;
    for (let i = 0; i < n; i++) dv.setUint16(CAPCALERA_TESSELLA + i * 2, d[i], true);
  } else out.set(t.dades as Uint8Array, CAPCALERA_TESSELLA);
  return out;
}

export function descodificaTessella(bin: Uint8Array): DadesTessella {
  if (bin.length < CAPCALERA_TESSELLA || bin[0] !== 0x43 || bin[1] !== 0x54 || bin[2] !== 0x4c || bin[3] !== 0x31) throw new Error("Tessel·la: capçalera invàlida");
  const format = FORMAT_DE_CODI[bin[4]];
  if (!format) throw new Error("Tessel·la: format desconegut");
  const dv = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
  if (dv.getUint16(8, true) !== MIDA_TESSELLA || dv.getUint16(10, true) !== MIDA_TESSELLA) throw new Error("Tessel·la: mida incorrecta");
  if (bin.length !== midaBinariTessella(format)) throw new Error("Tessel·la: longitud incorrecta");
  const n = midaDadesTessella(format);
  if (bytesPerCanal(format) === 2) {
    const d = new Uint16Array(n);
    for (let i = 0; i < n; i++) d[i] = dv.getUint16(CAPCALERA_TESSELLA + i * 2, true);
    return { format, dades: d };
  }
  return { format, dades: bin.slice(CAPCALERA_TESSELLA) };
}

export function hashTessella(t: DadesTessella): Hash {
  return sha256Hex(codificaTessella(t));
}

/** La tessel·la és tota igual al valor buit (es pot ometre de la graella)? */
export function esTessellaBuida(t: DadesTessella, buit: 0 | 1 = 0): boolean {
  const d = t.dades;
  const c = canalsFormat(t.format);
  const max = bytesPerCanal(t.format) === 2 ? 65535 : 255;
  if (c === 1) {
    const v = buit ? max : 0;
    for (let i = 0; i < d.length; i++) if (d[i] !== v) return false;
    return true;
  }
  // RGBA: buida si l'alfa és 0 a tot arreu i el color també (canònica: tot zeros)
  for (let i = 0; i < d.length; i++) if (d[i] !== 0) return false;
  return true;
}

/** Ruta relativa d'una tessel·la al magatzem del servidor (DRIVE_ROOT_PATH/altaveu/imatge/tesselles/…) */
export function camiRelatiuTessella(h: Hash): string {
  return `altaveu/imatge/tesselles/${h.slice(0, 2)}/${h.slice(2, 4)}/${h}.ctl.gz`;
}

// ─── Magatzem ─────────────────────────────────────────────────────────────────

/**
 * Magatzem de tessel·les descodificades. La interfície és la que fan servir les
 * operacions, les eines i el render CPU; la Fase 0.2 en fa la versió del
 * navegador (memòria + IndexedDB + GPU) i la Fase 1.18 la del servidor (disc).
 */
export interface MagatzemTesselles {
  /** Tessel·la si és a memòria (síncron) */
  obte(h: Hash): DadesTessella | undefined;
  /** Desa una tessel·la i en retorna el hash (deduplica) */
  posa(t: DadesTessella): Hash;
  te(h: Hash): boolean;
  /** Assegura que les tessel·les són a memòria (xarxa, IndexedDB, disc) */
  carrega?(hs: Hash[]): Promise<void>;
}

export class MagatzemMemoria implements MagatzemTesselles {
  private readonly m = new Map<Hash, DadesTessella>();
  obte(h: Hash) {
    return this.m.get(h);
  }
  posa(t: DadesTessella): Hash {
    const h = hashTessella(t);
    if (!this.m.has(h)) this.m.set(h, t);
    return h;
  }
  /** Afegeix una tessel·la ja amb hash conegut (lectura d'un fitxer verificat) */
  posaAmbHash(h: Hash, t: DadesTessella): void {
    this.m.set(h, t);
  }
  te(h: Hash) {
    return this.m.has(h);
  }
  get mida(): number {
    return this.m.size;
  }
  hashes(): Hash[] {
    return Array.from(this.m.keys());
  }
  /** Esborra les tessel·les que no són a `vives` (recollida d'escombraries) */
  recull(vives: Set<Hash>): number {
    let n = 0;
    for (const h of Array.from(this.m.keys())) if (!vives.has(h)) { this.m.delete(h); n++; }
    return n;
  }
}

// ─── Edició amb còpia en escriptura ───────────────────────────────────────────

export interface CanviTessella {
  clau: string;
  abans: Hash | null;
  despres: Hash | null;
}

/**
 * Edició d'un bitmap per a eines i filtres: llegeix i escriu píxels en
 * coordenades del DOCUMENT, copia les tessel·les en tocar-les i, a `canvis()`,
 * desa les noves al magatzem i retorna la diferència per tessel·la (per a una
 * operació `tesselles`). Les tessel·les que queden buides surten com a `null`.
 *
 *   const ed = new BitmapEditable(capa.bitmap, magatzem);
 *   ed.posaPixel(x, y, [r, g, b, a]);            // valors en l'escala del format (0..255 o 0..65535)
 *   sessio.executa({ op: "tesselles", desti, canvis: ed.canvis() }, "Pinzell");
 */
export class BitmapEditable {
  private readonly brutes = new Map<string, DadesTessella>();
  readonly canals: 1 | 4;
  readonly max: number;

  constructor(
    readonly bitmap: BitmapTessellat,
    private readonly magatzem: MagatzemTesselles,
  ) {
    this.canals = canalsFormat(bitmap.format);
    this.max = bytesPerCanal(bitmap.format) === 2 ? 65535 : 255;
  }

  private llegible(tx: number, ty: number): DadesTessella | null {
    const k = clauTessella(tx, ty);
    const b = this.brutes.get(k);
    if (b) return b;
    const h = this.bitmap.tesselles[k];
    if (!h) return null;
    const t = this.magatzem.obte(h);
    if (!t) throw new Error(`Tessel·la ${h} no carregada (crida magatzem.carrega abans d'editar)`);
    return t;
  }

  private escrivible(tx: number, ty: number): DadesTessella {
    const k = clauTessella(tx, ty);
    let b = this.brutes.get(k);
    if (b) return b;
    const orig = this.llegible(tx, ty);
    b = orig ? { format: orig.format, dades: orig.dades.slice() } : tessellaBuida(this.bitmap.format, this.bitmap.buit);
    this.brutes.set(k, b);
    return b;
  }

  /** Valors del píxel (doc) en l'escala del format; fora de les tessel·les: el valor buit */
  pixel(x: number, y: number): number[] {
    const lx = Math.floor(x) - this.bitmap.x, ly = Math.floor(y) - this.bitmap.y;
    const tx = Math.floor(lx / MIDA_TESSELLA), ty = Math.floor(ly / MIDA_TESSELLA);
    const t = this.llegible(tx, ty);
    const out: number[] = [];
    if (!t) {
      for (let c = 0; c < this.canals; c++) out.push(this.bitmap.buit && this.canals === 1 ? this.max : 0);
      return out;
    }
    const i = ((ly - ty * MIDA_TESSELLA) * MIDA_TESSELLA + (lx - tx * MIDA_TESSELLA)) * this.canals;
    for (let c = 0; c < this.canals; c++) out.push(t.dades[i + c]);
    return out;
  }

  posaPixel(x: number, y: number, v: ArrayLike<number>): void {
    const lx = Math.floor(x) - this.bitmap.x, ly = Math.floor(y) - this.bitmap.y;
    const tx = Math.floor(lx / MIDA_TESSELLA), ty = Math.floor(ly / MIDA_TESSELLA);
    const t = this.escrivible(tx, ty);
    const i = ((ly - ty * MIDA_TESSELLA) * MIDA_TESSELLA + (lx - tx * MIDA_TESSELLA)) * this.canals;
    for (let c = 0; c < this.canals; c++) t.dades[i + c] = Math.max(0, Math.min(this.max, Math.round(v[c])));
  }

  /** Tessel·la escrivible (graella del bitmap) per a eines que treballen per blocs */
  tessella(tx: number, ty: number): DadesTessella {
    return this.escrivible(tx, ty);
  }

  /** Omple un rectangle del document amb un valor */
  omple(r: Rect, v: ArrayLike<number>): void {
    const x0 = Math.floor(r.x), y0 = Math.floor(r.y), x1 = Math.ceil(r.x + r.w), y1 = Math.ceil(r.y + r.h);
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) this.posaPixel(x, y, v);
  }

  get tocades(): number {
    return this.brutes.size;
  }

  /** Desa les tessel·les noves al magatzem i en retorna la diferència (sense les que no han canviat) */
  canvis(): CanviTessella[] {
    const out: CanviTessella[] = [];
    const claus = Array.from(this.brutes.keys()).sort();
    for (const k of claus) {
      const t = this.brutes.get(k)!;
      const abans = this.bitmap.tesselles[k] ?? null;
      const despres = esTessellaBuida(t, this.bitmap.buit) ? null : this.magatzem.posa(t);
      if (abans !== despres) out.push({ clau: k, abans, despres });
    }
    return out;
  }
}
