/**
 * Altaveu v3 (C1) — utilitats PURES de les rampes de velocitat, compartides per
 * l'editor (corba de velocitat), els reducers (lib/altaveu/accions/muntatge.ts)
 * i el render (lib/altaveu/render/registre/clips/rampa.ts).
 *
 * El mapatge temps de línia ↔ temps del recurs és el de lib/altaveu/temps.ts
 * (`taulaRampa`, `pDeTRampa`, `tDePRampa`): aquí només hi ha la normalització,
 * els predefinits i la discretització en trams per a ffmpeg.
 */

import type { PuntRampa } from "../edicio";
import { taulaRampa, tDePRampa, velocitatRampa } from "../temps";

export const RAMPA_V_MIN = 0.1;
export const RAMPA_V_MAX = 10;
export const RAMPA_MAX_PUNTS = 50;
/** Fora d'aquest rang, l'àudio d'una rampa se silencia (atempo sona malament i la veu no s'entén) */
export const RAMPA_AUDIO_MIN = 0.25;
export const RAMPA_AUDIO_MAX = 4;

const r4 = (x: number) => Math.round(x * 10000) / 10000;

export interface RampaPredefinida {
  id: string;
  nom: string;
  punts: PuntRampa[];
}

/** Predefinits de l'editor de corba de velocitat */
export const RAMPES_PREDEFINIDES: RampaPredefinida[] = [
  { id: "accelera", nom: "Accelera", punts: [{ p: 0, v: 1 }, { p: 1, v: 3 }] },
  { id: "alenteix", nom: "Alenteix", punts: [{ p: 0, v: 1 }, { p: 1, v: 0.35 }] },
  { id: "bala", nom: "Càmera lenta al mig", punts: [{ p: 0, v: 1.5 }, { p: 0.4, v: 0.3 }, { p: 0.6, v: 0.3 }, { p: 1, v: 1.5 }] },
  { id: "salt", nom: "Ràpid · lent · ràpid", punts: [{ p: 0, v: 3 }, { p: 0.45, v: 0.5 }, { p: 0.55, v: 0.5 }, { p: 1, v: 3 }] },
  { id: "entra-lent", nom: "Entra a poc a poc", punts: [{ p: 0, v: 0.3 }, { p: 0.3, v: 1 }, { p: 1, v: 1 }] },
];

/**
 * Rampa vàlida: ordenada per p, amb punts a p = 0 i p = 1, v ∈ [0,1, 10],
 * sense p repetides i com a molt 50 punts. Null si no en queda una de vàlida.
 */
export function normalitzaRampa(r: ReadonlyArray<PuntRampa> | null | undefined): PuntRampa[] | null {
  if (!r || r.length < 2) return null;
  const punts = r
    .filter((x) => Number.isFinite(x.p) && Number.isFinite(x.v))
    .map((x) => ({ p: r4(Math.min(1, Math.max(0, x.p))), v: r4(Math.min(RAMPA_V_MAX, Math.max(RAMPA_V_MIN, x.v))) }))
    .sort((a, b) => a.p - b.p);
  const unics: PuntRampa[] = [];
  for (const x of punts) {
    const ult = unics[unics.length - 1];
    if (ult && Math.abs(ult.p - x.p) < 1e-4) ult.v = x.v;
    else unics.push(x);
  }
  if (unics.length < 1) return null;
  if (unics[0].p > 0) unics.unshift({ p: 0, v: unics[0].v });
  if (unics[unics.length - 1].p < 1) unics.push({ p: 1, v: unics[unics.length - 1].v });
  if (unics.length < 2) return null;
  const out = unics.length > RAMPA_MAX_PUNTS ? [...unics.slice(0, RAMPA_MAX_PUNTS - 1), unics[unics.length - 1]] : unics;
  return out;
}

/** Tram de velocitat constant d'una rampa discretitzada (temps en unitats de tram) */
export interface TramRampa {
  /** posició dins del tram del recurs [pa, pb] */
  pa: number;
  pb: number;
  /** temps de línia [ta, tb] (unitats de tram: × (sortida − entrada) = segons) */
  ta: number;
  tb: number;
  /** velocitat mitjana del tram = (pb − pa) / (tb − ta) */
  v: number;
}

/** Discretitza la rampa en `n` trams iguals en p (per a l'àudio amb atempo). */
export function tramsRampa(rampa: PuntRampa[], n = 16): TramRampa[] {
  const tau = taulaRampa(rampa);
  const out: TramRampa[] = [];
  for (let i = 0; i < n; i++) {
    const pa = i / n;
    const pb = (i + 1) / n;
    const ta = tDePRampa(tau, pa);
    const tb = tDePRampa(tau, pb);
    out.push({ pa, pb, ta, tb, v: tb - ta > 1e-9 ? (pb - pa) / (tb - ta) : RAMPA_V_MAX });
  }
  return out;
}

/** Durada a la línia de temps (s) d'un tram de recurs de `tram` s amb aquesta rampa. */
export function duradaAmbRampa(rampa: PuntRampa[], tram: number): number {
  return taulaRampa(rampa).durada * tram;
}

const n6 = (x: number) => {
  const s = x.toFixed(6).replace(/0+$/, "").replace(/\.$/, "");
  return s === "-0" ? "0" : s;
};

/**
 * Expressió de `setpts` (temps de sortida en segons, en funció de `T`, temps
 * de l'entrada des de 0, en segons del recurs) que segueix la rampa: lineal a
 * trossos amb `n` nodes (els mateixos valors que tLiniaDe de temps.ts).
 * Ús: `setpts='(<expr>)/TB'`.
 */
export function exprSetptsRampa(rampa: PuntRampa[], tram: number, n = 32): string {
  const tau = taulaRampa(rampa);
  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = 0; i <= n; i++) {
    xs.push((i / n) * tram);
    ys.push(tDePRampa(tau, i / n) * tram);
  }
  // Tram final (i fora de rang): extrapolació amb el darrer pendent
  let expr = `${n6(ys[n - 1])}+(T-${n6(xs[n - 1])})*${n6((ys[n] - ys[n - 1]) / Math.max(1e-9, xs[n] - xs[n - 1]))}`;
  for (let i = n - 2; i >= 0; i--) {
    const k = (ys[i + 1] - ys[i]) / Math.max(1e-9, xs[i + 1] - xs[i]);
    expr = `if(lt(T,${n6(xs[i + 1])}),${n6(ys[i])}+(T-${n6(xs[i])})*${n6(k)},${expr})`;
  }
  return expr;
}

/** Velocitat mínima i màxima d'una rampa (per als avisos de l'editor) */
export function rangRampa(rampa: PuntRampa[]): { min: number; max: number } {
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i <= 64; i++) {
    const v = velocitatRampa(rampa, i / 64);
    min = Math.min(min, v);
    max = Math.max(max, v);
  }
  return { min, max };
}

/** Cadena d'atempo (cada filtre dins de [0,5, 2]) que multiplica el tempo per `v`. */
export function cadenaAtempo(v: number): string[] {
  const out: string[] = [];
  let r = v;
  while (r > 2 + 1e-9) {
    out.push("atempo=2");
    r /= 2;
  }
  while (r < 0.5 - 1e-9) {
    out.push("atempo=0.5");
    r /= 0.5;
  }
  if (Math.abs(r - 1) > 1e-6) out.push(`atempo=${n6(r)}`);
  return out;
}

/**
 * Velocitat instantània d'un clip amb tram a l'instant de línia `t` (per a la
 * previsualització: playbackRate del vídeo). Sense rampa, la velocitat constant.
 */
export function velocitatInstantania(c: { inici: number; entrada: number; sortida: number; velocitat: number; rampa?: PuntRampa[] | null }, t: number): number {
  if (!c.rampa || c.rampa.length < 2) return c.velocitat || 1;
  const tram = c.sortida - c.entrada;
  if (tram <= 0) return 1;
  const tau = taulaRampa(c.rampa);
  const T = (t - c.inici) / tram;
  const p = Math.min(1, Math.max(0, pDeT(tau, T)));
  return velocitatRampa(c.rampa, p);
}

function pDeT(tau: ReturnType<typeof taulaRampa>, T: number): number {
  // cerca binària sobre la taula (equivalent a pDeTRampa de temps.ts)
  if (T <= 0) return 0;
  if (T >= tau.durada) return 1;
  let lo = 0;
  let hi = tau.t.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (tau.t[mid] <= T) lo = mid;
    else hi = mid;
  }
  return lo / (tau.t.length - 1);
}
