/**
 * Atles — utilitats geomètriques del mapa SVG (mòdul PUR, per al client i els tests).
 *
 * Els fitxers public/maps/atles-*.v1.json fan servir una projecció equirectangular
 * amb factor cos(lat mitjana) i coordenades enteres dins el viewBox:
 *   x = (lon − lon0)·kx·s + marge ;  y = (lat0 − lat)·s + marge
 * La subvista de Barcelona usa la mateixa projecció multiplicada per `factor` (20).
 */

export interface Projeccio {
  lon0: number;
  lat0: number;
  kx: number;
  s: number;
  marge: number;
}

export type Bbox = [number, number, number, number];

/** Transformació del mapa: punt de pantalla = (punt del mapa)·k + (x, y). */
export interface Transformacio {
  k: number;
  x: number;
  y: number;
}

export function projecta(lon: number, lat: number, p: Projeccio): [number, number] {
  return [(lon - p.lon0) * p.kx * p.s + p.marge, (p.lat0 - lat) * p.s + p.marge];
}

export function desprojecta(x: number, y: number, p: Projeccio): [number, number] {
  return [(x - p.marge) / (p.kx * p.s) + p.lon0, p.lat0 - (y - p.marge) / p.s];
}

/** km per unitat del mapa (1 grau de latitud ≈ 111,32 km). */
export function kmPerUnitat(p: Projeccio): number {
  return 111.32 / p.s;
}

/** Transformació que encabeix `bb` dins un viewport de `w`×`h` px amb un marge (px). */
export function ajustaBbox(bb: Bbox, w: number, h: number, marge = 16, limits: { min?: number; max?: number } = {}): Transformacio {
  const bw = Math.max(1, bb[2] - bb[0]);
  const bh = Math.max(1, bb[3] - bb[1]);
  let k = Math.min((w - 2 * marge) / bw, (h - 2 * marge) / bh);
  if (limits.min !== undefined) k = Math.max(limits.min, k);
  if (limits.max !== undefined) k = Math.min(limits.max, k);
  const cx = (bb[0] + bb[2]) / 2;
  const cy = (bb[1] + bb[3]) / 2;
  return { k, x: w / 2 - cx * k, y: h / 2 - cy * k };
}

/**
 * Zoom mantenint fix el punt de pantalla (px, py): el punt del mapa que hi havia
 * sota el cursor hi continua després del zoom. `factor` > 1 apropa.
 */
export function zoomAlPunt(t: Transformacio, factor: number, px: number, py: number, kMin = 0.1, kMax = 400): Transformacio {
  const k = Math.min(kMax, Math.max(kMin, t.k * factor));
  const f = k / t.k;
  return { k, x: px - (px - t.x) * f, y: py - (py - t.y) * f };
}

export function aMapa(t: Transformacio, px: number, py: number): [number, number] {
  return [(px - t.x) / t.k, (py - t.y) / t.k];
}

export function aPantalla(t: Transformacio, mx: number, my: number): [number, number] {
  return [mx * t.k + t.x, my * t.k + t.y];
}

/** Cert si l'etiqueta d'un element d'amplada `amplada` (unitats del mapa) es pot mostrar. */
export function etiquetaVisible(amplada: number, k: number, minPx = 40): boolean {
  return amplada * k >= minPx;
}

export type NivellDetall = "catalunya" | "comarca" | "municipi" | "barri";

/** Nivell de detall segons el zoom relatiu a la vista general (k / kInicial). */
export function nivellDetall(kRelatiu: number): NivellDetall {
  if (kRelatiu < 3) return "catalunya";
  if (kRelatiu < 6) return "comarca";
  if (kRelatiu < 14) return "municipi";
  return "barri";
}

export function dinsBbox(bb: Bbox, x: number, y: number, tol = 0): boolean {
  return x >= bb[0] - tol && x <= bb[2] + tol && y >= bb[1] - tol && y <= bb[3] + tol;
}
