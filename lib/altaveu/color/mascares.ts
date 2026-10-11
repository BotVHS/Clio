/**
 * B9 · Màscares Bézier (punts amb nanses, ploma, expansió, invertir, animables)
 * i utilitats de màscares compartides pel render (filtres.ts → registre de
 * màscares) i la previsualització (Compositor: textura de la màscara).
 *
 * La màscara es rasteritza amb la MATEIXA funció a tots dos costats, a
 * 1/MASCARA_REDUCCIO de la sortida, i s'escala amb bilineal:
 *   d = distància amb signe a la vora (px de referència; + a dins) + expansió
 *   valor = ploma > 0 ? clip(d/ploma + ½, 0, 1) : (d ≥ 0)   (= valorMascara v2)
 * El farciment és parell-senar (el camí es tanca sempre).
 */

import type { Keyframes, Mascara, PuntBezier } from "../edicio";
import { valorAnimat } from "../temps";
import { clamp01 } from "./comuns";

/** Trams rectes per corba cúbica (fix: determinista) */
export const SUBDIVISIONS_BEZIER = 10;

/** Clau d'extensió del clip amb dades de màscara que no són al model (expansió). */
export const EXT_MASCARES = "p2.mascares";
export type ExtMascares = Record<string, { expansio?: number }>;

export function expansioDe(ext: Record<string, unknown> | undefined, mascaraId: string): number {
  const x = (ext?.[EXT_MASCARES] as ExtMascares | undefined)?.[mascaraId]?.expansio;
  return typeof x === "number" && Number.isFinite(x) ? x : 0;
}

/** Punts de la màscara amb els fotogrames clau `mask:<id>:p<i>x|y` avaluats (i la ploma). */
export function mascaraAvaluada(m: Mascara, kfs: Keyframes | undefined, tRel: number): Mascara {
  if (!kfs) return m;
  const punts = m.punts?.map((p, i) => ({ ...p, x: valorAnimat(kfs, `mask:${m.id}:p${i}x`, tRel, p.x), y: valorAnimat(kfs, `mask:${m.id}:p${i}y`, tRel, p.y) }));
  return { ...m, punts, ploma: Math.max(0, valorAnimat(kfs, `mask:${m.id}:ploma`, tRel, m.ploma)) };
}

/** La forma de la màscara canvia amb el temps */
export function mascaraBezierAnimada(m: Mascara, kfs: Keyframes | undefined): boolean {
  if (!kfs) return false;
  const pref = `mask:${m.id}:`;
  return Object.entries(kfs).some(([k, v]) => k.startsWith(pref) && /^(p\d+[xy]|ploma)$/.test(k.slice(pref.length)) && v.length > 1 && v.some((x) => Math.abs(x.v - v[0].v) > 1e-9));
}

/** Polígon (px de referència) d'un camí Bézier tancat */
export function poligonBezier(punts: PuntBezier[], Wref: number, Href: number): Array<[number, number]> {
  const n = punts.length;
  const out: Array<[number, number]> = [];
  if (!n) return out;
  for (let i = 0; i < n; i++) {
    const a = punts[i];
    const b = punts[(i + 1) % n];
    const p0: [number, number] = [a.x * Wref, a.y * Href];
    const p3: [number, number] = [b.x * Wref, b.y * Href];
    out.push(p0);
    if (n < 2) break;
    if (!a.sor && !b.ent) continue;
    const p1: [number, number] = [(a.x + (a.sor?.[0] ?? 0)) * Wref, (a.y + (a.sor?.[1] ?? 0)) * Href];
    const p2: [number, number] = [(b.x + (b.ent?.[0] ?? 0)) * Wref, (b.y + (b.ent?.[1] ?? 0)) * Href];
    for (let k = 1; k < SUBDIVISIONS_BEZIER; k++) {
      const t = k / SUBDIVISIONS_BEZIER;
      const u = 1 - t;
      const w0 = u * u * u;
      const w1 = 3 * u * u * t;
      const w2 = 3 * u * t * t;
      const w3 = t * t * t;
      out.push([w0 * p0[0] + w1 * p1[0] + w2 * p2[0] + w3 * p3[0], w0 * p0[1] + w1 * p1[1] + w2 * p2[1] + w3 * p3[1]]);
    }
  }
  return out;
}

/** Distància amb signe (+ a dins) d'un punt al polígon */
export function distanciaPoligon(poli: Array<[number, number]>, x: number, y: number): number {
  const n = poli.length;
  if (n < 3) return -1e9;
  let dentro = false;
  let d2 = Infinity;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const [xi, yi] = poli[i];
    const [xj, yj] = poli[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) dentro = !dentro;
    const ex = xi - xj;
    const ey = yi - yj;
    const l2 = ex * ex + ey * ey;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - xj) * ex + (y - yj) * ey) / l2)) : 0;
    const dx = x - (xj + t * ex);
    const dy = y - (yj + t * ey);
    const dd = dx * dx + dy * dy;
    if (dd < d2) d2 = dd;
  }
  const d = Math.sqrt(d2);
  return dentro ? d : -d;
}

export function valorBezier(poli: Array<[number, number]>, x: number, y: number, ploma: number, expansio: number, invertida: boolean): number {
  const d = distanciaPoligon(poli, x, y) + expansio;
  const v = ploma > 0 ? clamp01(d / ploma + 0.5) : d >= 0 ? 1 : 0;
  return invertida ? 1 - v : v;
}

/**
 * Rasteritza una màscara Bézier a w×h (mostres als centres dels píxels; el
 * quadre de referència és Wref×Href). Retorna 0..255 per píxel (fila 0 = dalt).
 */
export function rasteritzaBezier(m: Mascara, w: number, h: number, Wref: number, Href: number, expansio = 0): Uint8Array {
  const out = new Uint8Array(w * h);
  const poli = poligonBezier(m.punts ?? [], Wref, Href);
  if (poli.length < 3) {
    if (m.invertida) out.fill(255);
    return out;
  }
  // Caixa d'influència: fora (més enllà de ploma/2 + expansió) el valor és constant
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const [x, y] of poli) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  const marge = m.ploma / 2 + Math.max(0, expansio) + 1;
  const fora = valorBezier(poli, x1 + marge + 10, y1 + marge + 10, m.ploma, expansio, m.invertida);
  const sx = Wref / w;
  const sy = Href / h;
  for (let j = 0; j < h; j++) {
    const y = (j + 0.5) * sy;
    for (let i = 0; i < w; i++) {
      const x = (i + 0.5) * sx;
      const v = x < x0 - marge || x > x1 + marge || y < y0 - marge || y > y1 + marge ? fora : valorBezier(poli, x, y, m.ploma, expansio, m.invertida);
      out[j * w + i] = Math.round(v * 255);
    }
  }
  return out;
}

/** PGM ASCII (P2): ffmpeg el llegeix amb `movie=` (fitxer auxiliar de text del render) */
export function pgmAscii(dades: Uint8Array, w: number, h: number): string {
  const linies = [`P2`, `${w} ${h}`, `255`];
  for (let j = 0; j < h; j++) linies.push(Array.from(dades.subarray(j * w, (j + 1) * w)).join(" "));
  return linies.join("\n") + "\n";
}

/** La màscara és v3 (la fan el registre de màscares del render i la secció P2 del Compositor) */
export function esMascaraV3(m: Pick<Mascara, "forma" | "efecte">): boolean {
  return m.forma === "bezier" || m.forma === "qualificador" || m.efecte === "limita" || m.efecte === "alfa";
}

/** Una màscara «fa alguna cosa» al render/previsualització per si sola (no és només «limita» sense efectes) */
export function mascaraVisible(m: Mascara): boolean {
  return m.efecte !== "limita";
}

/** Nova màscara Bézier (rectangle arrodonit al centre) */
export function mascaraBezierNova(id: string): Mascara {
  return {
    id,
    forma: "bezier",
    cx: 0.5,
    cy: 0.5,
    w: 0.4,
    h: 0.3,
    rotacio: 0,
    ploma: 16,
    efecte: "limita",
    intensitat: 20,
    invertida: false,
    tancada: true,
    punts: [
      { x: 0.3, y: 0.35, ent: null, sor: null },
      { x: 0.7, y: 0.35, ent: null, sor: null },
      { x: 0.7, y: 0.65, ent: null, sor: null },
      { x: 0.3, y: 0.65, ent: null, sor: null },
    ],
  };
}
