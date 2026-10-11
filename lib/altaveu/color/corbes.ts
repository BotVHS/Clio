/**
 * B1 · Corbes RGB + lluminositat. Referència pura = algorisme de `vf_curves`
 * d'ffmpeg (spline cúbica natural, `interp=natural`), perquè el render faci
 * servir el filtre `curves` tal qual i la previsualització (GLSL) avaluï la
 * MATEIXA spline amb els coeficients calculats aquí.
 *
 *   - Els punts es normalitzen: x quantitzada a 1/255 (així el desplaçament de
 *     la quadrícula de 8 bits de vf_curves coincideix amb l'avaluació contínua),
 *     ordenats, sense x repetides i com a molt `MAX_PUNTS_CORBA`.
 *   - Fora de [x0, xN] el valor és constant (y0 / yN) i tot es retalla a [0, 1].
 *   - Ordre d'aplicació (vf_curves): primer la corba del canal i després la
 *     de lluminositat («master»): out = master(canal(x)).
 */

import { clamp01 } from "./comuns";

export type PuntCorba = [number, number];
export const MAX_PUNTS_CORBA = 12;
export const CORBA_IDENTITAT: PuntCorba[] = [
  [0, 0],
  [1, 1],
];

/** Llegeix un paràmetre «corba» (JSON `[[x,y],…]`) i el normalitza. */
export function parseCorba(v: unknown): PuntCorba[] {
  let raw: unknown = v;
  if (typeof v === "string") {
    try {
      raw = JSON.parse(v);
    } catch {
      raw = null;
    }
  }
  if (!Array.isArray(raw)) return CORBA_IDENTITAT.map((p) => [...p] as PuntCorba);
  const pts: PuntCorba[] = [];
  for (const p of raw) {
    if (!Array.isArray(p) || p.length < 2) continue;
    const x = Number(p[0]);
    const y = Number(p[1]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    pts.push([Math.round(clamp01(x) * 255) / 255, clamp01(y)]);
  }
  pts.sort((a, b) => a[0] - b[0]);
  const unics: PuntCorba[] = [];
  for (const p of pts) {
    if (unics.length && Math.abs(unics[unics.length - 1][0] - p[0]) < 1e-9) unics[unics.length - 1] = p;
    else unics.push(p);
  }
  if (unics.length > MAX_PUNTS_CORBA) {
    // Conserva els extrems i els interiors repartits
    const out: PuntCorba[] = [];
    for (let i = 0; i < MAX_PUNTS_CORBA; i++) out.push(unics[Math.round((i * (unics.length - 1)) / (MAX_PUNTS_CORBA - 1))]);
    return out;
  }
  return unics.length ? unics : CORBA_IDENTITAT.map((p) => [...p] as PuntCorba);
}

export function serialitzaCorba(p: PuntCorba[]): string {
  return JSON.stringify(p.map(([x, y]) => [Math.round(x * 1e4) / 1e4, Math.round(y * 1e4) / 1e4]));
}

export function esIdentitat(p: PuntCorba[]): boolean {
  // Qualsevol corba amb tots els punts sobre la diagonal és la identitat
  return p.length >= 2 && p[0][0] <= 1e-9 && p[p.length - 1][0] >= 1 - 1e-9 && p.every(([x, y]) => Math.abs(x - y) < 1e-4);
}

/** Tram d'spline: y = a + b·t + c·t² + d·t³ amb t = x − x0 */
export interface TramSpline {
  x0: number;
  x1: number;
  a: number;
  b: number;
  c: number;
  d: number;
}

/** Coeficients de l'spline natural (port literal d'`interpolate` de vf_curves.c). */
export function trams(points: PuntCorba[]): TramSpline[] {
  const n = points.length;
  if (n < 2) return [];
  const h: number[] = [];
  for (let i = 0; i < n - 1; i++) h.push(points[i + 1][0] - points[i][0]);
  const r = new Array<number>(n).fill(0);
  for (let i = 1; i < n - 1; i++) {
    const yp = points[i - 1][1];
    const yc = points[i][1];
    const yn = points[i + 1][1];
    r[i] = 6 * ((yn - yc) / h[i] - (yc - yp) / h[i - 1]);
  }
  const BD = 0;
  const MD = 1;
  const AD = 2;
  const m: number[][] = Array.from({ length: n }, () => [0, 0, 0]);
  m[0][MD] = 1;
  m[n - 1][MD] = 1;
  for (let i = 1; i < n - 1; i++) {
    m[i][BD] = h[i - 1];
    m[i][MD] = 2 * (h[i - 1] + h[i]);
    m[i][AD] = h[i];
  }
  for (let i = 1; i < n; i++) {
    const den = m[i][MD] - m[i][BD] * m[i - 1][AD];
    const k = den ? 1 / den : 1;
    m[i][AD] *= k;
    r[i] = (r[i] - m[i][BD] * r[i - 1]) * k;
  }
  for (let i = n - 2; i >= 0; i--) r[i] = r[i] - m[i][AD] * r[i + 1];
  const out: TramSpline[] = [];
  for (let i = 0; i < n - 1; i++) {
    const yc = points[i][1];
    const yn = points[i + 1][1];
    out.push({
      x0: points[i][0],
      x1: points[i + 1][0],
      a: yc,
      b: (yn - yc) / h[i] - (h[i] * r[i]) / 2 - (h[i] * (r[i + 1] - r[i])) / 6,
      c: r[i] / 2,
      d: (r[i + 1] - r[i]) / (6 * h[i]),
    });
  }
  return out;
}

/** Valor continu de la corba en x ∈ [0, 1] (referència de la previsualització). */
export function avaluaCorba(points: PuntCorba[], x: number, ts: TramSpline[] = trams(points)): number {
  if (points.length === 0) return clamp01(x);
  if (points.length === 1) return clamp01(points[0][1]);
  if (x <= points[0][0]) return clamp01(points[0][1]);
  const ultim = points[points.length - 1];
  if (x >= ultim[0]) return clamp01(ultim[1]);
  for (const s of ts) {
    if (x <= s.x1) {
      const t = x - s.x0;
      return clamp01(s.a + s.b * t + s.c * t * t + s.d * t * t * t);
    }
  }
  return clamp01(ultim[1]);
}

/** Taula de 256 entrades EXACTAMENT com la de vf_curves a 8 bits (truncament inclòs). */
export function lut8Corba(points: PuntCorba[]): Uint8Array {
  const y = new Uint8Array(256);
  const scale = 255;
  const clip = (v: number) => Math.trunc(Math.min(255, Math.max(0, v)));
  if (points.length === 0) {
    for (let i = 0; i < 256; i++) y[i] = i;
    return y;
  }
  if (points.length === 1) {
    y.fill(clip(points[0][1] * scale));
    return y;
  }
  const ts = trams(points);
  for (let i = 0; i < Math.trunc(points[0][0] * scale); i++) y[i] = clip(points[0][1] * scale);
  ts.forEach((s) => {
    const xs = Math.trunc(s.x0 * scale);
    const xe = Math.trunc(s.x1 * scale);
    for (let x = xs; x <= xe; x++) {
      const xx = (x - xs) / scale;
      y[x] = clip((s.a + s.b * xx + s.c * xx * xx + s.d * xx * xx * xx) * scale);
    }
  });
  const ul = points[points.length - 1];
  for (let i = Math.trunc(ul[0] * scale); i < 256; i++) y[i] = clip(ul[1] * scale);
  return y;
}

/** Opció de `curves` d'ffmpeg: "x/y x/y …" */
export function puntsFfmpeg(points: PuntCorba[]): string {
  return points.map(([x, y]) => `${+x.toFixed(6)}/${+y.toFixed(6)}`).join(" ");
}

export interface ParamsCorbes {
  master: PuntCorba[];
  r: PuntCorba[];
  g: PuntCorba[];
  b: PuntCorba[];
}

export function corbesDeParams(p: Record<string, unknown>): ParamsCorbes {
  return { master: parseCorba(p.master), r: parseCorba(p.r), g: parseCorba(p.g), b: parseCorba(p.b) };
}

/** Referència contínua de l'efecte «corbes-rgb» sobre un color. */
export function aplicaCorbes(c: [number, number, number], p: ParamsCorbes): [number, number, number] {
  const m = (v: number) => avaluaCorba(p.master, v);
  return [m(avaluaCorba(p.r, c[0])), m(avaluaCorba(p.g, c[1])), m(avaluaCorba(p.b, c[2]))];
}

// ─── GLSL ─────────────────────────────────────────────────────────────────────

/**
 * Uniforms per al GLSL: per a cada corba k (0 r, 1 g, 2 b, 3 master) i tram i,
 * `u_cA[k*MAX+i] = (x0, a, b, c)`, `u_cD[i][k] = d`, i `u_cN[k] = nombre de punts`
 * (`u_cY0`/`u_cY1`: valors fora de rang). 60 vectors uniformes en total.
 */
export function uniformsCorbes(p: ParamsCorbes): Record<string, number[]> {
  const M = MAX_PUNTS_CORBA;
  const A = new Array<number>(4 * M * 4).fill(0);
  const D = new Array<number>(M * 4).fill(0);
  const N: number[] = [];
  const Y0: number[] = [];
  const Y1: number[] = [];
  const X: number[] = [];
  [p.r, p.g, p.b, p.master].forEach((pts, k) => {
    const ts = trams(pts);
    N.push(pts.length);
    Y0.push(pts[0]?.[1] ?? 0);
    Y1.push(pts[pts.length - 1]?.[1] ?? 1);
    X.push(pts[pts.length - 1]?.[0] ?? 1);
    ts.forEach((s, i) => {
      const o = (k * M + i) * 4;
      A[o] = s.x0;
      A[o + 1] = s.a;
      A[o + 2] = s.b;
      A[o + 3] = s.c;
      D[i * 4 + k] = s.d;
    });
    // primer punt (per al tram de l'esquerra)
    if (!ts.length) A[(k * M) * 4] = pts[0]?.[0] ?? 0;
  });
  return { u_cA: A, u_cD: D, u_cN: N, u_cY0: Y0, u_cY1: Y1, u_cXN: X };
}

export const GLSL_CORBES = `
uniform vec4 u_cA[${4 * MAX_PUNTS_CORBA}];
uniform vec4 u_cD[${MAX_PUNTS_CORBA}];
uniform vec4 u_cN;
uniform vec4 u_cY0;
uniform vec4 u_cY1;
uniform vec4 u_cXN;
float corba(int k, float x) {
  float n = u_cN[k];
  if (n < 1.5) return clamp(n < 0.5 ? x : u_cY0[k], 0.0, 1.0);
  if (x <= u_cA[k * ${MAX_PUNTS_CORBA}].x) return clamp(u_cY0[k], 0.0, 1.0);
  if (x >= u_cXN[k]) return clamp(u_cY1[k], 0.0, 1.0);
  int nt = int(n + 0.5) - 1;
  for (int i = 0; i < ${MAX_PUNTS_CORBA - 1}; i++) {
    if (i >= nt) break;
    float x1 = (i + 1 < nt) ? u_cA[k * ${MAX_PUNTS_CORBA} + i + 1].x : u_cXN[k];
    if (x <= x1 || i == nt - 1) {
      vec4 s = u_cA[k * ${MAX_PUNTS_CORBA} + i];
      float t = x - s.x;
      return clamp(s.y + s.z * t + s.w * t * t + u_cD[i][k] * t * t * t, 0.0, 1.0);
    }
  }
  return clamp(u_cY1[k], 0.0, 1.0);
}`;
