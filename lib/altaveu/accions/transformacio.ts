/**
 * Accions d'edició del grup «transformació al visor»: manipulació directa dels
 * elements de la previsualització (components/altaveu/editor/visor/transformacio).
 * Pur (sense DOM): geometria de la caixa de selecció i de les nanses, imantació,
 * conversió escala → mida de font i aplicació d'una caixa nova al model de
 * cada tipus d'element amb les regles de fotogrames clau de l'inspector
 * (`canviaPropietat`: si la propietat està animada, crea o actualitza el
 * fotograma clau al capçal; si no, canvia el valor base o el del format).
 *
 * Unitats: píxels de SORTIDA del format (FORMATS[format].w × h); rotació en
 * graus horaris (com CSS i `CapaVisual.desti.rotacio`), al voltant del centre.
 */

import { ENQUADRE_DEFECTE, FORMATS, posicioRetolDefecte, type FormatClip } from "../base";
import { actualitzaClip, actualitzaEdicio, canviaPropietat } from "../accions-edicio";
import { midaCapa } from "../capes";
import { LIMITS_DISPOSICIO, ampladaUtil, disposicioSubtitols, escalaRetol, posicioLogo } from "../disposicio";
import { trobaClip, type Clip, type ClipCapa, type ClipText, type Edicio, type MarcaV2 } from "../edicio";
import { transformAvaluada } from "../escena";

// ─── Geometria ────────────────────────────────────────────────────────────────

/** Caixa (rectangle girat) d'un element: centre, mida i rotació, px de sortida */
export interface CaixaVisor {
  cx: number;
  cy: number;
  w: number;
  h: number;
  rot: number;
}

/** Nanses: vores (n, s, e, o) i cantonades (ne, no, se, so) */
export type NansaVisor = "n" | "s" | "e" | "o" | "ne" | "no" | "se" | "so";
export const NANSES_CANTONADA: readonly NansaVisor[] = ["no", "ne", "se", "so"];
export const NANSES_VORA: readonly NansaVisor[] = ["n", "e", "s", "o"];
export const DIRECCIO_NANSA: Readonly<Record<NansaVisor, readonly [number, number]>> = {
  n: [0, -1],
  s: [0, 1],
  e: [1, 0],
  o: [-1, 0],
  ne: [1, -1],
  no: [-1, -1],
  se: [1, 1],
  so: [-1, 1],
};

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const arr = (v: number, dec: number) => Math.round(v * 10 ** dec) / 10 ** dec;

/** Gira un vector (graus horaris en coordenades amb y cap avall) */
export function giraVector(x: number, y: number, graus: number): [number, number] {
  const a = (graus * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [x * c - y * s, x * s + y * c];
}

/** Posició (px de sortida) d'una nansa de la caixa */
export function puntNansa(c: CaixaVisor, n: NansaVisor): { x: number; y: number } {
  const [ux, uy] = DIRECCIO_NANSA[n];
  const [gx, gy] = giraVector((ux * c.w) / 2, (uy * c.h) / 2, c.rot);
  return { x: c.cx + gx, y: c.cy + gy };
}

/** Posició de la nansa de rotació: a `dist` px per sobre de la vora superior */
export function puntRotacio(c: CaixaVisor, dist: number): { x: number; y: number } {
  const [gx, gy] = giraVector(0, -c.h / 2 - dist, c.rot);
  return { x: c.cx + gx, y: c.cy + gy };
}

/** El punt és dins de la caixa (girada)? `marge` en px de sortida */
export function dinsCaixa(c: CaixaVisor, x: number, y: number, marge = 0): boolean {
  const [lx, ly] = giraVector(x - c.cx, y - c.cy, -c.rot);
  return Math.abs(lx) <= c.w / 2 + marge && Math.abs(ly) <= c.h / 2 + marge;
}

/** Rectangle alineat amb els eixos que conté la caixa */
export function aabbCaixa(c: CaixaVisor): { x0: number; y0: number; x1: number; y1: number } {
  const a = (c.rot * Math.PI) / 180;
  const hw = (Math.abs(Math.cos(a)) * c.w + Math.abs(Math.sin(a)) * c.h) / 2;
  const hh = (Math.abs(Math.sin(a)) * c.w + Math.abs(Math.cos(a)) * c.h) / 2;
  return { x0: c.cx - hw, y0: c.cy - hh, x1: c.cx + hw, y1: c.cy + hh };
}

export interface OpcionsRedimensio {
  /** mantenir la proporció */
  proporcio: boolean;
  /** escalar des del centre (Alt) */
  desDelCentre: boolean;
  /** costat mínim (px de sortida) */
  min?: number;
}

/**
 * Caixa resultant d'arrossegar la nansa `n` un desplaçament (dx, dy) de
 * pantalla convertit a px de sortida. Sense `desDelCentre`, la vora o
 * cantonada oposada queda fixa; amb `proporcio`, la mida s'escala amb un sol
 * factor (projecció del desplaçament sobre la diagonal de la nansa).
 */
export function redimensionaCaixa(c0: CaixaVisor, n: NansaVisor, dx: number, dy: number, op: OpcionsRedimensio): CaixaVisor {
  const min = op.min ?? 4;
  const [lx, ly] = giraVector(dx, dy, -c0.rot);
  const [ux, uy] = DIRECCIO_NANSA[n];
  const m = op.desDelCentre ? 2 : 1;
  let w = c0.w;
  let h = c0.h;
  if (op.proporcio) {
    let r: number;
    if (ux && uy) {
      const dxl = (ux * c0.w) / 2;
      const dyl = (uy * c0.h) / 2;
      r = 1 + (m * (lx * dxl + ly * dyl)) / (2 * Math.max(1e-9, dxl * dxl + dyl * dyl));
    } else if (ux) r = 1 + (m * ux * lx) / Math.max(1e-9, c0.w);
    else r = 1 + (m * uy * ly) / Math.max(1e-9, c0.h);
    r = Math.max(r, min / Math.max(1e-9, Math.min(c0.w, c0.h)));
    w = c0.w * r;
    h = c0.h * r;
  } else {
    if (ux) w = Math.max(min, c0.w + m * ux * lx);
    if (uy) h = Math.max(min, c0.h + m * uy * ly);
  }
  if (op.desDelCentre) return { ...c0, w, h };
  const [gx, gy] = giraVector((ux * (w - c0.w)) / 2, (uy * (h - c0.h)) / 2, c0.rot);
  return { cx: c0.cx + gx, cy: c0.cy + gy, w, h, rot: c0.rot };
}

/** Normalitza un angle a (−180, 180] */
export function normalitzaAngle(a: number): number {
  let x = ((a % 360) + 360) % 360;
  if (x > 180) x -= 360;
  return x;
}

/** Rotació nova en arrossegar la nansa de rotació de p0 a p1 (px de sortida); `pas` en graus (Maj: 15) */
export function rotaCaixa(c0: CaixaVisor, p0: { x: number; y: number }, p1: { x: number; y: number }, pas?: number): CaixaVisor {
  const a0 = Math.atan2(p0.y - c0.cy, p0.x - c0.cx);
  const a1 = Math.atan2(p1.y - c0.cy, p1.x - c0.cx);
  let rot = c0.rot + ((a1 - a0) * 180) / Math.PI;
  if (pas) rot = Math.round(rot / pas) * pas;
  return { ...c0, rot: arr(normalitzaAngle(rot), 1) };
}

/**
 * Pinça amb dos dits: desplaçament del punt mitjà, escala (distància) i
 * rotació (angle) entre la posició inicial (a1, a2) i l'actual (b1, b2), px de sortida.
 */
export function pincaCaixa(
  c0: CaixaVisor,
  a1: { x: number; y: number },
  a2: { x: number; y: number },
  b1: { x: number; y: number },
  b2: { x: number; y: number },
  op: { rota: boolean },
): CaixaVisor {
  const d0 = Math.max(1, Math.hypot(a2.x - a1.x, a2.y - a1.y));
  const d1 = Math.hypot(b2.x - b1.x, b2.y - b1.y);
  const r = Math.max(0.01, d1 / d0);
  const da = ((Math.atan2(b2.y - b1.y, b2.x - b1.x) - Math.atan2(a2.y - a1.y, a2.x - a1.x)) * 180) / Math.PI;
  return {
    cx: c0.cx + (b1.x + b2.x - a1.x - a2.x) / 2,
    cy: c0.cy + (b1.y + b2.y - a1.y - a2.y) / 2,
    w: c0.w * r,
    h: c0.h * r,
    rot: op.rota ? arr(normalitzaAngle(c0.rot + da), 1) : c0.rot,
  };
}

// ─── Imantació ────────────────────────────────────────────────────────────────

/** Línies d'imantació (px de sortida): verticals (x) i horitzontals (y) */
export interface GuiesVisor {
  v: number[];
  h: number[];
}

/** Centre del quadre, vores i zona segura del format, i vores i centres dels altres elements */
export function objectiusImantacio(format: FormatClip, altres: CaixaVisor[] = []): GuiesVisor {
  const { w: W, h: H, safe } = FORMATS[format];
  const v = [0, W / 2, W, safe.esquerra * W, (1 - safe.dreta) * W];
  const h = [0, H / 2, H, safe.dalt * H, (1 - safe.baix) * H];
  for (const c of altres) {
    const b = aabbCaixa(c);
    v.push(b.x0, (b.x0 + b.x1) / 2, b.x1);
    h.push(b.y0, (b.y0 + b.y1) / 2, b.y1);
  }
  return { v, h };
}

function mesProper(punts: number[], objectius: number[], llindar: number): { delta: number; guia: number } | null {
  let millor: { delta: number; guia: number } | null = null;
  for (const p of punts)
    for (const t of objectius) {
      const d = t - p;
      if (Math.abs(d) <= llindar && (!millor || Math.abs(d) < Math.abs(millor.delta))) millor = { delta: d, guia: t };
    }
  return millor;
}

export interface Imantat {
  caixa: CaixaVisor;
  guiaV: number | null;
  guiaH: number | null;
}

/** Imanta una caixa que es mou: vores i centre (del rectangle que la conté) a les guies més properes */
export function imantaMoviment(c: CaixaVisor, g: GuiesVisor, llindar: number): Imantat {
  const b = aabbCaixa(c);
  const mx = mesProper([b.x0, c.cx, b.x1], g.v, llindar);
  const my = mesProper([b.y0, c.cy, b.y1], g.h, llindar);
  return { caixa: { ...c, cx: c.cx + (mx?.delta ?? 0), cy: c.cy + (my?.delta ?? 0) }, guiaV: mx?.guia ?? null, guiaH: my?.guia ?? null };
}

/**
 * Imanta les vores que mou una nansa (només sense rotació i sense mantenir la
 * proporció: imantar una sola vora la trencaria).
 */
export function imantaRedimensio(c: CaixaVisor, n: NansaVisor, g: GuiesVisor, llindar: number, desDelCentre: boolean): Imantat {
  if (Math.abs(normalitzaAngle(c.rot)) > 0.01) return { caixa: c, guiaV: null, guiaH: null };
  const [ux, uy] = DIRECCIO_NANSA[n];
  const out = { ...c };
  let guiaV: number | null = null;
  let guiaH: number | null = null;
  if (ux) {
    const m = mesProper([c.cx + (ux * c.w) / 2], g.v, llindar);
    if (m) {
      out.w = Math.max(1, c.w + ux * m.delta * (desDelCentre ? 2 : 1));
      if (!desDelCentre) out.cx = c.cx + m.delta / 2;
      guiaV = m.guia;
    }
  }
  if (uy) {
    const m = mesProper([c.cy + (uy * c.h) / 2], g.h, llindar);
    if (m) {
      out.h = Math.max(1, c.h + uy * m.delta * (desDelCentre ? 2 : 1));
      if (!desDelCentre) out.cy = c.cy + m.delta / 2;
      guiaH = m.guia;
    }
  }
  return { caixa: out, guiaV, guiaH };
}

// ─── Escala → mida de font ────────────────────────────────────────────────────

/** Mida de font escalada (px de referència, mig píxel), dins dels límits del model */
export function midaFontEscalada(mida: number, r: number): number {
  return clamp(Math.round(mida * r * 2) / 2, LIMITS_DISPOSICIO.midaFont.min, LIMITS_DISPOSICIO.midaFont.max);
}

/** Amplada màxima (fracció de l'amplada útil) perquè el bloc faci `ampleSortida` px de sortida */
export function ampladaMaxDeAmple(ampleSortida: number, format: FormatClip, escala = 1): number {
  return arr(clamp(ampleSortida / Math.max(1e-6, escala) / ampladaUtil(format), LIMITS_DISPOSICIO.ampladaMax.min, LIMITS_DISPOSICIO.ampladaMax.max), 3);
}

/** Punts tipogràfics d'una mida en px (1 pt = 4/3 px) */
export function pxAPt(px: number): number {
  return Math.round(px * 0.75 * 2) / 2;
}

// ─── Elements i modes ─────────────────────────────────────────────────────────

/** Element manipulable del visor: un clip, els subtítols o el logo de la marca */
export type ElementVisor = { tipus: "clip"; clipId: string } | { tipus: "subtitols" } | { tipus: "logo" };

/**
 * Com es tradueix la caixa al model:
 *   encaix     pista principal amb encaix «retall»: moure = reenquadrar, escalar = zoom
 *   transform  vídeo, imatge, fotograma, seqüència, multicàmera (PiP), adhesiu i capes sense mida pròpia
 *   capa-mida  capes del registre amb `props.w/h` (formes, gràfics de dades): les vores canvien la mida
 *   text       textos (ganxo, títol, cita…): escalar = mida de la font; vores laterals = amplada màxima
 *   subtitols  posició, mida i amplada màxima per format
 *   retol      posició i escala per format
 *   logo       posició i escala per format a l'edició
 */
export type ModeElement = "encaix" | "transform" | "capa-mida" | "text" | "subtitols" | "retol" | "logo" | "cap";

export function clauElement(el: ElementVisor): string {
  return el.tipus === "clip" ? el.clipId : el.tipus;
}

/** La capa del registre té la mida a `props.w/h` (es pot redimensionar lliurement) */
export function capaAmbMida(c: ClipCapa, format: FormatClip): boolean {
  const p = c.props as { w?: unknown; h?: unknown };
  if (typeof p.w !== "number" || typeof p.h !== "number") return false;
  const m = midaCapa(c.capa, c.props, format);
  return m.w === p.w && m.h === p.h;
}

export function modeElement(e: Edicio, el: ElementVisor, format: FormatClip, op: { fontEncaix?: boolean } = {}): ModeElement {
  if (el.tipus === "subtitols") return "subtitols";
  if (el.tipus === "logo") return "logo";
  const f = trobaClip(e, el.clipId);
  if (!f) return "cap";
  const c = f.clip;
  switch (c.tipus) {
    case "text":
      return "text";
    case "retol":
      return "retol";
    case "adhesiu":
      return "transform";
    case "capa":
      return capaAmbMida(c, format) ? "capa-mida" : "transform";
    case "video":
    case "imatge":
    case "fotograma":
    case "sequencia":
    case "multicam": {
      const principal = f.pista.tipus === "video" && f.pista.principal && !("ajust" in c && c.ajust);
      const enc = "encaix" in c ? (c.encaix?.[format] ?? ENQUADRE_DEFECTE) : null;
      return principal && enc?.mode === "retall" && op.fontEncaix !== false ? "encaix" : "transform";
    }
    default:
      return "cap";
  }
}

export interface CapacitatsElement {
  nanses: readonly NansaVisor[];
  rota: boolean;
  /** proporció per defecte (Maj l'inverteix si el tipus ho permet) */
  proporcio: boolean;
  /** Maj allibera la proporció */
  potLliure: boolean;
  imanta: boolean;
}

const TOTES: readonly NansaVisor[] = [...NANSES_CANTONADA, ...NANSES_VORA];

export function capacitatsElement(mode: ModeElement): CapacitatsElement {
  switch (mode) {
    case "encaix":
      return { nanses: NANSES_CANTONADA, rota: false, proporcio: true, potLliure: false, imanta: false };
    case "transform":
      return { nanses: TOTES, rota: true, proporcio: true, potLliure: false, imanta: true };
    case "capa-mida":
      return { nanses: TOTES, rota: true, proporcio: false, potLliure: true, imanta: true };
    case "text":
      return { nanses: TOTES, rota: true, proporcio: true, potLliure: false, imanta: true };
    case "subtitols":
      return { nanses: TOTES, rota: false, proporcio: true, potLliure: false, imanta: true };
    case "retol":
    case "logo":
      return { nanses: NANSES_CANTONADA, rota: false, proporcio: true, potLliure: false, imanta: true };
    default:
      return { nanses: [], rota: false, proporcio: true, potLliure: false, imanta: false };
  }
}

/** La nansa canvia només l'amplada (vores laterals: amplada màxima del text o dels subtítols) */
export function esNansaLateral(n: NansaVisor | null | undefined): boolean {
  return n === "e" || n === "o";
}

// ─── Aplicació al model ───────────────────────────────────────────────────────

export interface CtxManipulacio {
  format: FormatClip;
  /** temps del capçal (línia de temps): fotogrames clau al capçal */
  t: number;
  /** kit de marca (posició del logo per defecte) */
  marca?: Pick<MarcaV2, "logoPosicio"> | null;
  /** encaix «retall» de la principal: retall de la font (px) i mida del recurs */
  encaix?: { origenW: number; origenH: number; sw: number; sh: number } | null;
}

export interface CanviCaixa {
  c0: CaixaVisor;
  c1: CaixaVisor;
  nansa?: NansaVisor | null;
}

type PropTransform = "x" | "y" | "escala" | "rotacio";

/**
 * Canvia x/y/escala/rotació d'un clip amb les regles de l'inspector: si la
 * propietat té fotogrames clau, crea o actualitza el del capçal; si no, i el
 * format té un valor propi (`transformPerFormat`), canvia aquest; si no, el base.
 */
export function transformaClipVisor(e: Edicio, id: string, canvis: Partial<Record<PropTransform, number>>, tRel: number, format: FormatClip): Edicio {
  let out = e;
  for (const [prop, v] of Object.entries(canvis) as Array<[PropTransform, number]>) {
    const f = trobaClip(out, id);
    if (!f) return e;
    const c = f.clip as Clip & { transformPerFormat?: Partial<Record<FormatClip, Partial<Record<string, number>>>> };
    const animat = !!c.keyframes?.[prop]?.length;
    if (!animat && prop !== "rotacio" && c.transformPerFormat?.[format]?.[prop] != null) {
      out = actualitzaClip(out, id, (x) => {
        const xx = x as typeof c;
        xx.transformPerFormat = { ...xx.transformPerFormat, [format]: { ...xx.transformPerFormat?.[format], [prop]: v } };
      });
    } else out = canviaPropietat(out, id, prop, v, tRel);
  }
  return out;
}

interface Deltes {
  dcx: number;
  dcy: number;
  rW: number;
  rH: number;
  /** factor uniforme */
  r: number;
  drot: number;
  pos: boolean;
  mida: boolean;
  rot: boolean;
}

function deltes(k: CanviCaixa): Deltes {
  const { c0, c1, nansa } = k;
  const rW = c1.w / Math.max(1e-9, c0.w);
  const rH = c1.h / Math.max(1e-9, c0.h);
  const r = esNansaLateral(nansa) ? rW : nansa === "n" || nansa === "s" ? rH : Math.sqrt(rW * rH);
  const drot = c1.rot - c0.rot;
  const dcx = c1.cx - c0.cx;
  const dcy = c1.cy - c0.cy;
  return { dcx, dcy, rW, rH, r, drot, pos: Math.abs(dcx) > 1e-6 || Math.abs(dcy) > 1e-6, mida: Math.abs(rW - 1) > 1e-6 || Math.abs(rH - 1) > 1e-6, rot: Math.abs(drot) > 1e-6 };
}

function canvisTransform(c: Clip, d: Deltes, format: FormatClip, tRel: number, ambEscala: boolean): Partial<Record<PropTransform, number>> {
  const { w: W, h: H } = FORMATS[format];
  const v = transformAvaluada(c as Parameters<typeof transformAvaluada>[0], format, tRel);
  const out: Partial<Record<PropTransform, number>> = {};
  if (d.pos) {
    out.x = arr(v.x + d.dcx / W, 4);
    out.y = arr(v.y + d.dcy / H, 4);
  }
  if (ambEscala && d.mida) out.escala = arr(clamp(v.escala * d.r, 0.05, 8), 4);
  if (d.rot) out.rotacio = arr(normalitzaAngle(v.rotacio + d.drot), 1);
  return out;
}

/** Escala la mida de la font d'un text (estil, trams i amplada màxima perquè no canviï l'ajust de línia) */
function escalaFontText(c: ClipText, r: number): void {
  c.estil = { ...c.estil, mida: midaFontEscalada(c.estil.mida, r) };
  if (c.trams?.length) c.trams = c.trams.map((t) => (t.estil.mida != null ? { ...t, estil: { ...t.estil, mida: midaFontEscalada(t.estil.mida, r) } } : t));
  c.ampladaMax = arr(clamp(c.ampladaMax * r, LIMITS_DISPOSICIO.ampladaMax.min, LIMITS_DISPOSICIO.ampladaMax.max), 3);
}

/**
 * Aplica al model el pas de la caixa `c0` a `c1` (un gest del visor). Els
 * canvis són relatius (deltes de posició, factor d'escala i diferència
 * d'angle), així les animacions d'entrada/sortida que ja desplacen o escalen
 * la caixa no s'incorporen al valor base.
 */
export function aplicaCaixaVisor(e: Edicio, el: ElementVisor, k: CanviCaixa, ctx: CtxManipulacio): Edicio {
  const { format } = ctx;
  const { w: W, h: H } = FORMATS[format];
  const d = deltes(k);
  if (!d.pos && !d.mida && !d.rot) return e;
  const mode = modeElement(e, el, format, { fontEncaix: !!ctx.encaix });

  if (mode === "subtitols") {
    const s = e.subtitols;
    const disp = disposicioSubtitols(s, format);
    const al = s.estil.alineacio;
    const ancora = (c: CaixaVisor) => (al === "esquerra" ? c.cx - c.w / 2 : al === "dreta" ? c.cx + c.w / 2 : c.cx);
    const dax = ancora(k.c1) - ancora(k.c0);
    const nou: { x?: number; mida?: number; ampladaMax?: number } = {};
    if (Math.abs(dax) > 1e-6) nou.x = arr(clamp(disp.x + dax / W, 0, 1), 4);
    if (d.mida) {
      if (esNansaLateral(k.nansa)) nou.ampladaMax = ampladaMaxDeAmple(k.c1.w, format);
      else {
        nou.mida = midaFontEscalada(disp.mida, d.r);
        if (disp.ampladaMax != null) nou.ampladaMax = arr(clamp(disp.ampladaMax * d.r, LIMITS_DISPOSICIO.ampladaMax.min, LIMITS_DISPOSICIO.ampladaMax.max), 3);
      }
    }
    const y = Math.abs(d.dcy) > 1e-6 ? arr(clamp(disp.y + d.dcy / H, 0.02, 0.98), 4) : null;
    return actualitzaEdicio(e, (x) => {
      if (y != null) x.subtitols.posicioY = { ...x.subtitols.posicioY, [format]: y };
      if (Object.keys(nou).length) x.subtitols.disposicio = { ...x.subtitols.disposicio, [format]: { ...x.subtitols.disposicio?.[format], ...nou } };
    });
  }

  if (mode === "logo") {
    const p = posicioLogo(e, ctx.marca, format);
    const nou = {
      x: arr(clamp(p.x + d.dcx / W, 0, 1), 4),
      y: arr(clamp(p.y + d.dcy / H, 0, 1), 4),
      escala: d.mida ? arr(clamp(p.escala * d.r, LIMITS_DISPOSICIO.escalaLogo.min, LIMITS_DISPOSICIO.escalaLogo.max), 3) : p.escala,
    };
    return actualitzaEdicio(e, (x) => {
      x.marca = { ...x.marca, logoPosicio: { ...x.marca.logoPosicio, [format]: nou } };
    });
  }

  if (el.tipus !== "clip" || mode === "cap") return e;
  const f = trobaClip(e, el.clipId);
  if (!f) return e;
  const c = f.clip;
  const tRel = Math.max(0, ctx.t - c.inici);

  switch (mode) {
    case "encaix": {
      if (!("encaix" in c) || !ctx.encaix) return e;
      const enc = c.encaix?.[format] ?? ENQUADRE_DEFECTE;
      const nou = { ...enc };
      if (d.mida) nou.zoom = arr(clamp(enc.zoom * d.r, 1, 3), 2);
      else if (d.pos) {
        nou.cx = arr(clamp(enc.cx - ((d.dcx / W) * ctx.encaix.origenW) / Math.max(1, ctx.encaix.sw), 0, 1), 4);
        nou.cy = arr(clamp(enc.cy - ((d.dcy / H) * ctx.encaix.origenH) / Math.max(1, ctx.encaix.sh), 0, 1), 4);
      } else return e;
      return actualitzaClip(e, c.id, (x) => {
        if ("encaix" in x) x.encaix = { ...x.encaix, [format]: nou };
      });
    }
    case "transform":
      return transformaClipVisor(e, c.id, canvisTransform(c, d, format, tRel, true), tRel, format);
    case "capa-mida": {
      const out = transformaClipVisor(e, c.id, canvisTransform(c, d, format, tRel, false), tRel, format);
      if (!d.mida || c.tipus !== "capa") return out;
      const p = c.props as { w: number; h: number };
      return actualitzaClip(out, c.id, (x) => {
        if (x.tipus === "capa") x.props = { ...x.props, w: arr(clamp(p.w * d.rW, 2, 4000), 1), h: arr(clamp(p.h * d.rH, 2, 4000), 1) };
      });
    }
    case "text": {
      if (c.tipus !== "text") return e;
      const escalaAnimada = !!c.keyframes?.escala?.length;
      const lateral = esNansaLateral(k.nansa);
      // Escala amb fotogrames clau: es manté l'animació (fotograma clau d'escala al capçal)
      let out = transformaClipVisor(e, c.id, canvisTransform(c, d, format, tRel, escalaAnimada && !lateral), tRel, format);
      if (!d.mida || (escalaAnimada && !lateral)) return out;
      const v = transformAvaluada(c, format, tRel);
      out = actualitzaClip(out, c.id, (x) => {
        if (x.tipus !== "text") return;
        if (lateral) x.ampladaMax = ampladaMaxDeAmple(k.c1.w, format, v.escala);
        else escalaFontText(x, d.r);
      });
      return out;
    }
    case "retol": {
      if (c.tipus !== "retol") return e;
      const p0 = c.posicio[format] ?? posicioRetolDefecte(format);
      const esc0 = escalaRetol(c, format);
      // Ancoratge: cantonada inferior esquerra
      const bl = (q: CaixaVisor) => ({ x: q.cx - q.w / 2, y: q.cy + q.h / 2 });
      const a = bl(k.c0);
      const b = bl(k.c1);
      const pos = { x: arr(clamp(p0.x + (b.x - a.x) / W, -0.5, 1.5), 4), y: arr(clamp(p0.y + (b.y - a.y) / H, -0.5, 1.5), 4) };
      const esc = d.mida ? arr(clamp(esc0 * d.r, LIMITS_DISPOSICIO.escalaRetol.min, LIMITS_DISPOSICIO.escalaRetol.max), 3) : esc0;
      return actualitzaClip(e, c.id, (x) => {
        if (x.tipus !== "retol") return;
        x.posicio = { ...x.posicio, [format]: pos };
        if (d.mida) x.escala = { ...x.escala, [format]: esc };
      });
    }
  }
  return e;
}

/** Mou un element `dx`, `dy` px de sortida (fletxes del teclat) */
export function mouElementVisor(e: Edicio, el: ElementVisor, dx: number, dy: number, ctx: CtxManipulacio): Edicio {
  const c0: CaixaVisor = { cx: 0, cy: 0, w: 100, h: 100, rot: 0 };
  return aplicaCaixaVisor(e, el, { c0, c1: { ...c0, cx: dx, cy: dy } }, ctx);
}

// ─── Lectura de valors (indicador i camps numèrics) ───────────────────────────

export interface ValorsElement {
  /** posició (fracció de W/H): centre, ancoratge dels subtítols o cantonada inferior esquerra del rètol */
  x: number;
  y: number;
  escala?: number;
  rotacio?: number;
  /** mida de la font (px de referència) */
  mida?: number;
  ampladaMax?: number | null;
  /** capes amb mida pròpia (px de referència) */
  amplada?: number;
  alcada?: number;
  zoom?: number;
}

export function valorsElement(e: Edicio, el: ElementVisor, ctx: CtxManipulacio): ValorsElement | null {
  const { format } = ctx;
  if (el.tipus === "subtitols") {
    const d = disposicioSubtitols(e.subtitols, format);
    return { x: d.x, y: d.y, mida: d.mida, ampladaMax: d.ampladaMax };
  }
  if (el.tipus === "logo") {
    const p = posicioLogo(e, ctx.marca, format);
    return { x: p.x, y: p.y, escala: p.escala };
  }
  const f = trobaClip(e, el.clipId);
  if (!f) return null;
  const c = f.clip;
  const tRel = Math.max(0, ctx.t - c.inici);
  if (c.tipus === "retol") {
    const p = c.posicio[format] ?? posicioRetolDefecte(format);
    return { x: p.x, y: p.y, escala: escalaRetol(c, format) };
  }
  if (!("transform" in c) || !c.transform) return null;
  const v = transformAvaluada(c as Parameters<typeof transformAvaluada>[0], format, tRel);
  const out: ValorsElement = { x: v.x, y: v.y, escala: v.escala, rotacio: v.rotacio };
  if (c.tipus === "text") Object.assign(out, { mida: c.estil.mida, ampladaMax: c.ampladaMax });
  if (c.tipus === "capa" && capaAmbMida(c, format)) {
    const p = c.props as { w: number; h: number };
    Object.assign(out, { amplada: p.w, alcada: p.h });
  }
  if (modeElement(e, el, format, { fontEncaix: !!ctx.encaix }) === "encaix" && "encaix" in c) {
    const enc = c.encaix?.[format] ?? ENQUADRE_DEFECTE;
    Object.assign(out, { x: enc.cx, y: enc.cy, zoom: enc.zoom });
  }
  return out;
}

export type GestVisor = "mou" | "escala" | "rota";

/** Text de l'indicador (valors visibles mentre s'arrossega) */
export function textIndicador(mode: ModeElement, v: ValorsElement, gest: GestVisor, format: FormatClip, nansa?: NansaVisor | null): string {
  const { w: W, h: H } = FORMATS[format];
  const pct = (x: number) => `${Math.round(x * 100)} %`;
  if (gest === "rota") return `${arr(v.rotacio ?? 0, 1)}°`;
  if (gest === "mou") {
    if (mode === "encaix") return `Enquadre ${pct(v.x)} · ${pct(v.y)}`;
    return `X ${Math.round(v.x * W)} · Y ${Math.round(v.y * H)} px`;
  }
  switch (mode) {
    case "text":
    case "subtitols": {
      const font = `${v.mida} px · ${pxAPt(v.mida ?? 0)} pt`;
      const ample = v.ampladaMax != null ? `amplada ${pct(v.ampladaMax)}` : null;
      return esNansaLateral(nansa) && ample ? ample : font;
    }
    case "capa-mida":
      return `${Math.round(v.amplada ?? 0)} × ${Math.round(v.alcada ?? 0)} px`;
    case "encaix":
      return `Zoom ${arr(v.zoom ?? 1, 2)}×`;
    default:
      return pct(v.escala ?? 1);
  }
}

// ─── Camps numèrics (inspector «Disposició») ──────────────────────────────────

export type CampElement = "x" | "y" | "escala" | "rotacio" | "mida" | "ampladaMax" | "amplada" | "alcada" | "zoom";

/**
 * Fixa un valor absolut (els mateixos que mostra `valorsElement`) amb les
 * mateixes regles que la manipulació al visor. `ampladaMax: null` treu
 * l'amplada màxima dels subtítols (sense ajust automàtic).
 */
export function fixaValorElement(e: Edicio, el: ElementVisor, camp: CampElement, valor: number | null, ctx: CtxManipulacio): Edicio {
  const { format } = ctx;
  const mode = modeElement(e, el, format, { fontEncaix: !!ctx.encaix });
  const v = valorsElement(e, el, ctx);
  if (!v) return e;
  const n = valor ?? 0;
  if (mode === "subtitols") {
    return actualitzaEdicio(e, (x) => {
      if (camp === "y") x.subtitols.posicioY = { ...x.subtitols.posicioY, [format]: arr(clamp(n, 0.02, 0.98), 4) };
      else if (camp === "x" || camp === "mida" || camp === "ampladaMax") {
        const d = { ...x.subtitols.disposicio?.[format] };
        if (camp === "x") d.x = arr(clamp(n, 0, 1), 4);
        else if (camp === "mida") d.mida = clamp(Math.round(n * 2) / 2, LIMITS_DISPOSICIO.midaFont.min, LIMITS_DISPOSICIO.midaFont.max);
        else if (valor == null) delete d.ampladaMax;
        else d.ampladaMax = arr(clamp(n, LIMITS_DISPOSICIO.ampladaMax.min, LIMITS_DISPOSICIO.ampladaMax.max), 3);
        x.subtitols.disposicio = { ...x.subtitols.disposicio, [format]: d };
      }
    });
  }
  if (mode === "logo") {
    const p = { x: v.x, y: v.y, escala: v.escala ?? 1 };
    if (camp === "x" || camp === "y") p[camp] = arr(clamp(n, 0, 1), 4);
    else if (camp === "escala") p.escala = arr(clamp(n, LIMITS_DISPOSICIO.escalaLogo.min, LIMITS_DISPOSICIO.escalaLogo.max), 3);
    else return e;
    return actualitzaEdicio(e, (x) => {
      x.marca = { ...x.marca, logoPosicio: { ...x.marca.logoPosicio, [format]: p } };
    });
  }
  if (el.tipus !== "clip") return e;
  const f = trobaClip(e, el.clipId);
  if (!f) return e;
  const c = f.clip;
  const tRel = Math.max(0, ctx.t - c.inici);
  if (mode === "retol") {
    return actualitzaClip(e, c.id, (x) => {
      if (x.tipus !== "retol") return;
      if (camp === "x" || camp === "y") x.posicio = { ...x.posicio, [format]: { x: v.x, y: v.y, [camp]: arr(clamp(n, -0.5, 1.5), 4) } };
      else if (camp === "escala") x.escala = { ...x.escala, [format]: arr(clamp(n, LIMITS_DISPOSICIO.escalaRetol.min, LIMITS_DISPOSICIO.escalaRetol.max), 3) };
    });
  }
  if (mode === "encaix") {
    if (camp !== "x" && camp !== "y" && camp !== "zoom") return e;
    return actualitzaClip(e, c.id, (x) => {
      if (!("encaix" in x)) return;
      const enc = { ...(x.encaix?.[format] ?? ENQUADRE_DEFECTE) };
      if (camp === "zoom") enc.zoom = arr(clamp(n, 1, 3), 2);
      else enc[camp === "x" ? "cx" : "cy"] = arr(clamp(n, 0, 1), 4);
      x.encaix = { ...x.encaix, [format]: enc };
    });
  }
  if (camp === "x" || camp === "y" || camp === "escala" || camp === "rotacio") {
    const val = camp === "escala" ? clamp(n, 0.05, 8) : camp === "rotacio" ? normalitzaAngle(n) : n;
    return transformaClipVisor(e, c.id, { [camp]: arr(val, 4) }, tRel, format);
  }
  if (mode === "text" && c.tipus === "text" && (camp === "mida" || camp === "ampladaMax")) {
    return actualitzaClip(e, c.id, (x) => {
      if (x.tipus !== "text") return;
      if (camp === "ampladaMax") x.ampladaMax = arr(clamp(n, LIMITS_DISPOSICIO.ampladaMax.min, LIMITS_DISPOSICIO.ampladaMax.max), 3);
      else {
        const r = clamp(n, LIMITS_DISPOSICIO.midaFont.min, LIMITS_DISPOSICIO.midaFont.max) / x.estil.mida;
        const amplada = x.ampladaMax;
        escalaFontText(x, r);
        x.ampladaMax = amplada;
      }
    });
  }
  if (mode === "capa-mida" && (camp === "amplada" || camp === "alcada")) {
    return actualitzaClip(e, c.id, (x) => {
      if (x.tipus === "capa") x.props = { ...x.props, [camp === "amplada" ? "w" : "h"]: arr(clamp(n, 2, 4000), 1) };
    });
  }
  return e;
}
