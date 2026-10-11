/**
 * Altaveu v2 — temps de la línia de temps, fotogrames clau, subtítols projectats
 * i corba de ducking. CONTRACTE de la Fase 0 (docs/altaveu/v2-pla.md §5.3).
 *
 * Pur i compartit: el fan servir la previsualització (WebGL/WebAudio) i el
 * planificador del render (B), que genera expressions d'ffmpeg EQUIVALENTS a
 * `easing` i `avaluaKeyframes`. Si canvia una corba aquí, ha de canviar també a
 * lib/altaveu/render/expressions.ts i als shaders.
 *
 * Només importa TIPUS de ./edicio (edicio.ts importa aquest fitxer en temps d'execució).
 */

import type { Clip, ClipAmbTram, ClipFotograma, CorbaBezier, Edicio, Interpolacio, Keyframe, Keyframes, LiniaSubtitolV2, Pista, PuntRampa } from "./edicio";

// ─── Durades ──────────────────────────────────────────────────────────────────

function ambTram(c: Clip): c is ClipAmbTram {
  return c.tipus === "video" || c.tipus === "audio" || c.tipus === "sequencia" || c.tipus === "multicam";
}

/**
 * Durada d'un clip a la línia de temps: (sortida − entrada) / velocitat per als
 * mitjans (v3: ∫ dp / v(p) si té `rampa`).
 */
export function duradaClip(c: Clip): number {
  if (ambTram(c)) {
    const tram = Math.max(0, c.sortida - c.entrada);
    if (c.rampa && c.rampa.length >= 2) return taulaRampa(c.rampa).durada * tram;
    return tram / (c.velocitat || 1);
  }
  return Math.max(0, c.durada);
}

export function fiClip(c: Clip): number {
  return c.inici + duradaClip(c);
}

/** Durada del projecte: el final més tardà de qualsevol clip (edició normalitzada). */
export function duradaProjecte(e: Edicio): number {
  let d = 0;
  for (const p of e.pistes) for (const c of p.clips as Clip[]) d = Math.max(d, fiClip(c));
  return Math.round(d * 1000) / 1000;
}

/** Clip actiu a l'instant t (interval [inici, fi)). */
export function clipActiu(c: Clip, t: number): boolean {
  return t >= c.inici && t < fiClip(c);
}

// ─── Temps del recurs ↔ línia de temps ────────────────────────────────────────

/**
 * Temps del recurs que es veu/sent a l'instant tLinia (fotograma: sempre tRecurs).
 * v3: amb `rampa` (C1) segueix la corba de velocitat; amb `revers` (C2) el tram
 * es recorre de `sortida` cap a `entrada`.
 */
export function tRecursDe(clip: ClipAmbTram | ClipFotograma, tLinia: number): number {
  if (clip.tipus === "fotograma") return clip.tRecurs;
  const tRel = tLinia - clip.inici;
  const tram = clip.sortida - clip.entrada;
  let avanc: number;
  if (clip.rampa && clip.rampa.length >= 2 && tram > 0) avanc = pDeTRampa(taulaRampa(clip.rampa), tRel / tram) * tram;
  else avanc = tRel * (clip.velocitat || 1);
  return clip.revers ? clip.sortida - avanc : clip.entrada + avanc;
}

/** Instant de la línia de temps on es veu un temps del recurs (fotograma: l'inici del clip). */
export function tLiniaDe(clip: ClipAmbTram | ClipFotograma, tRecurs: number): number {
  if (clip.tipus === "fotograma") return clip.inici;
  const avanc = clip.revers ? clip.sortida - tRecurs : tRecurs - clip.entrada;
  const tram = clip.sortida - clip.entrada;
  if (clip.rampa && clip.rampa.length >= 2 && tram > 0) return clip.inici + tDePRampa(taulaRampa(clip.rampa), avanc / tram) * tram;
  return clip.inici + avanc / (clip.velocitat || 1);
}

// ─── v3: rampes de velocitat (C1) ─────────────────────────────────────────────
//
// La rampa dona la velocitat v(p) en funció de la posició p ∈ [0, 1] dins del
// tram del recurs (lineal entre punts). El temps de línia (en unitats de tram)
// fins a p és T(p) = ∫₀ᵖ dq / v(q). Es tabula amb N passos (memoritzat).

const N_RAMPA = 512;
interface TaulaRampa {
  /** T(p_i) per a p_i = i / N (unitats de tram) */
  t: Float64Array;
  /** durada total en unitats de tram */
  durada: number;
}
const memoRampa = new WeakMap<PuntRampa[], TaulaRampa>();

/** Velocitat de la rampa a la posició p (0..1). */
export function velocitatRampa(rampa: PuntRampa[], p: number): number {
  const v = avaluaKeyframes(rampa.map((x) => ({ t: x.p, v: x.v, interp: "lineal" as const })), p, 1);
  return Math.min(10, Math.max(0.1, v));
}

export function taulaRampa(rampa: PuntRampa[]): TaulaRampa {
  const m = memoRampa.get(rampa);
  if (m) return m;
  const t = new Float64Array(N_RAMPA + 1);
  for (let i = 1; i <= N_RAMPA; i++) {
    const a = velocitatRampa(rampa, (i - 1) / N_RAMPA);
    const b = velocitatRampa(rampa, i / N_RAMPA);
    t[i] = t[i - 1] + (0.5 / a + 0.5 / b) / N_RAMPA;
  }
  const out = { t, durada: t[N_RAMPA] };
  memoRampa.set(rampa, out);
  return out;
}

/** Posició p (0..1) a temps de línia T (unitats de tram). */
export function pDeTRampa(tau: TaulaRampa, T: number): number {
  if (T <= 0) return 0;
  if (T >= tau.durada) return 1;
  let lo = 0;
  let hi = N_RAMPA;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (tau.t[mid] <= T) lo = mid;
    else hi = mid;
  }
  const d = tau.t[hi] - tau.t[lo];
  return (lo + (d > 0 ? (T - tau.t[lo]) / d : 0)) / N_RAMPA;
}

/** Temps de línia (unitats de tram) a la posició p. */
export function tDePRampa(tau: TaulaRampa, p: number): number {
  const x = Math.min(1, Math.max(0, p)) * N_RAMPA;
  const i = Math.min(N_RAMPA - 1, Math.floor(x));
  return tau.t[i] + (tau.t[i + 1] - tau.t[i]) * (x - i);
}

// ─── Corbes i fotogrames clau ─────────────────────────────────────────────────

/**
 * Corbes fixes (idèntiques al GLSL i a les expressions d'ffmpeg):
 *   lineal p · suau p²(3−2p) · entrada p² · sortida 1−(1−p)² · constant 0 fins a p = 1.
 */
export function easing(interp: Interpolacio, p: number, bezier?: CorbaBezier | null): number {
  const x = p <= 0 ? 0 : p >= 1 ? 1 : p;
  switch (interp) {
    case "bezier":
      return bezier ? cubicBezier(bezier, x) : x * x * (3 - 2 * x);
    case "suau":
      return x * x * (3 - 2 * x);
    case "entrada":
      return x * x;
    case "sortida":
      return 1 - (1 - x) * (1 - x);
    case "constant":
      return x >= 1 ? 1 : 0;
    default:
      return x;
  }
}

/**
 * Valor d'una propietat amb fotogrames clau al temps relatiu a l'inici del clip.
 * Sense fotogrames clau, `valorBase`. Abans del primer i després de l'últim, es
 * manté el valor extrem.
 */
export function avaluaKeyframes(kfs: Keyframe[] | undefined | null, tRel: number, valorBase: number): number {
  if (!kfs || !kfs.length) return valorBase;
  if (tRel <= kfs[0].t) return kfs[0].v;
  const ultim = kfs[kfs.length - 1];
  if (tRel >= ultim.t) return ultim.v;
  for (let i = 0; i < kfs.length - 1; i++) {
    const a = kfs[i];
    const b = kfs[i + 1];
    if (tRel >= a.t && tRel < b.t) {
      const d = b.t - a.t;
      if (d <= 0) return b.v;
      return a.v + (b.v - a.v) * easing(a.interp, (tRel - a.t) / d, a.bezier);
    }
  }
  return ultim.v;
}

/**
 * v3 (C6): corba de Bézier cúbica com CSS `cubic-bezier(x1, y1, x2, y2)`:
 * y(x) resolent x(s) = x amb Newton i bisecció. També la fan servir les
 * expressions d'ffmpeg (mostrejada a trams lineals) i el shader no la necessita.
 */
export function cubicBezier(b: CorbaBezier, x: number): number {
  const [x1, y1, x2, y2] = b;
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  const fx = (s: number) => ((ax * s + bx) * s + cx) * s;
  const dfx = (s: number) => (3 * ax * s + 2 * bx) * s + cx;
  let s = x;
  for (let i = 0; i < 8; i++) {
    const e = fx(s) - x;
    if (Math.abs(e) < 1e-7) break;
    const d = dfx(s);
    if (Math.abs(d) < 1e-6) break;
    s -= e / d;
  }
  if (s < 0 || s > 1 || Math.abs(fx(s) - x) > 1e-5) {
    let lo = 0;
    let hi = 1;
    s = x;
    for (let i = 0; i < 40; i++) {
      if (fx(s) < x) lo = s;
      else hi = s;
      s = (lo + hi) / 2;
    }
  }
  return ((ay * s + by) * s + cy) * s;
}

/** Valor animat d'una propietat d'un clip (tRel = t − clip.inici). */
export function valorAnimat(kfs: Keyframes | undefined, prop: string, tRel: number, valorBase: number): number {
  return avaluaKeyframes(kfs?.[prop], tRel, valorBase);
}

// ─── Subtítols a la línia de temps ────────────────────────────────────────────

export type LiniaProjectada = LiniaSubtitolV2 & { paraules: Array<{ t: string; inici: number; fi: number }> | undefined };

const memoLinies = new WeakMap<Edicio, LiniaProjectada[]>();

/**
 * Projecta les línies de subtítol a la línia de temps. Les lligades a un clip
 * (temps del recurs) es retallen a [entrada, sortida] del clip, s'amaguen si hi
 * cauen fora i s'escalen per la velocitat. Resultat ordenat per inici.
 * Memoritzat per objecte d'edició (no mutis l'edició després de cridar-la).
 */
export function liniesALaLiniaDeTemps(e: Edicio): LiniaProjectada[] {
  const memo = memoLinies.get(e);
  if (memo) return memo;
  const clips = new Map<string, Clip>();
  for (const p of e.pistes) for (const c of p.clips as Clip[]) clips.set(c.id, c);
  const out: LiniaProjectada[] = [];
  for (const l of e.subtitols.linies) {
    if (!l.clipId) {
      out.push({ ...l, paraules: l.paraules });
      continue;
    }
    const c = clips.get(l.clipId);
    if (!c || !ambTram(c)) continue;
    const a = Math.max(l.inici, c.entrada);
    const b = Math.min(l.fi, c.sortida);
    if (b - a <= 0.001) continue;
    // v3: rampes i revers via tLiniaDe (amb revers, l'ordre de les paraules s'inverteix)
    const map = (t: number) => Math.round(tLiniaDe(c, t) * 1000) / 1000;
    const parell = (x: number, y: number): [number, number] => (c.revers ? [map(y), map(x)] : [map(x), map(y)]);
    const paraules = l.paraules
      ?.filter((w) => (w.inici + w.fi) / 2 >= c.entrada && (w.inici + w.fi) / 2 <= c.sortida)
      .map((w) => {
        const [i, f] = parell(Math.max(w.inici, c.entrada), Math.min(w.fi, c.sortida));
        return { t: w.t, inici: i, fi: f };
      });
    if (c.revers) paraules?.reverse();
    const [li, lf] = parell(a, b);
    out.push({ ...l, inici: li, fi: lf, paraules });
  }
  out.sort((x, y) => x.inici - y.inici);
  memoLinies.set(e, out);
  return out;
}

// ─── Ducking ──────────────────────────────────────────────────────────────────

export type PuntCorba = { t: number; db: number };

/** Buits de veu més curts que això es fusionen (no es puja la música entre frases) */
export const DUCKING_BUIT_MIN = 0.4;

const memoDucking = new WeakMap<Edicio, WeakMap<object, PuntCorba[]>>();

/** Pistes d'àudio audibles (no ocultes ni silenciades, i respectant el solo). */
export function pistaAudible(e: Edicio, p: Pista): boolean {
  if (p.oculta) return false;
  const hiHaSolo = e.pistes.some((x) => x.tipus === "audio" && x.solo);
  if (p.tipus === "audio") {
    if (p.silenciada) return false;
    return !hiHaSolo || !!p.solo;
  }
  // v3 (C9): les pistes de vídeo també es poden silenciar (l'àudio dels seus clips)
  if (p.silenciada) return false;
  return !hiHaSolo;
}

/**
 * v3 (C9): la pista visual es veu: no és oculta i, si alguna pista visual
 * (vídeo o gràfics) té «solo», només es veuen les que en tenen.
 */
export function pistaVisible(e: Edicio, p: Pista): boolean {
  if (p.oculta || p.tipus === "audio") return false;
  const hiHaSolo = e.pistes.some((x) => x.tipus !== "audio" && x.solo);
  return !hiHaSolo || !!p.solo;
}

/**
 * Intervals amb veu a la línia de temps (fusionats): els `parla` dels recursos
 * dels clips amb rol «veu» i de les pistes d'àudio de rol «veu» (si el recurs no
 * té `parla`, tot el clip compta com a veu).
 */
export function intervalsVeu(e: Edicio, recursos: Map<string, { parla?: Array<[number, number]> | null }>): Array<[number, number]> {
  const ivs: Array<[number, number]> = [];
  for (const p of e.pistes) {
    if (!pistaAudible(e, p) || p.tipus === "grafics") continue;
    for (const c of p.clips as Clip[]) {
      if (c.tipus !== "video" && c.tipus !== "audio") continue;
      const esVeu = c.audio.rol === "veu" || (p.tipus === "audio" && p.rol === "veu");
      if (!esVeu || c.audio.silenciat || !c.recursId) continue;
      const parla = recursos.get(c.recursId)?.parla;
      const fonts: Array<[number, number]> = parla && parla.length ? parla : [[c.entrada, c.sortida]];
      for (const [a, b] of fonts) {
        const ia = Math.max(a, c.entrada);
        const ib = Math.min(b, c.sortida);
        if (ib <= ia) continue;
        ivs.push([c.inici + (ia - c.entrada) / (c.velocitat || 1), c.inici + (ib - c.entrada) / (c.velocitat || 1)]);
      }
    }
  }
  ivs.sort((x, y) => x[0] - y[0]);
  const fusionats: Array<[number, number]> = [];
  for (const iv of ivs) {
    const ult = fusionats[fusionats.length - 1];
    if (ult && iv[0] - ult[1] < DUCKING_BUIT_MIN) ult[1] = Math.max(ult[1], iv[1]);
    else fusionats.push([iv[0], iv[1]]);
  }
  return fusionats;
}

/** Valor (dB) d'una corba de punts, interpolada linealment i constant fora dels extrems. */
export function avaluaCorba(corba: PuntCorba[], t: number): number {
  if (!corba.length) return 0;
  if (t <= corba[0].t) return corba[0].db;
  const ultim = corba[corba.length - 1];
  if (t >= ultim.t) return ultim.db;
  for (let i = 0; i < corba.length - 1; i++) {
    const a = corba[i];
    const b = corba[i + 1];
    if (t >= a.t && t <= b.t) return b.t - a.t <= 0 ? b.db : a.db + ((b.db - a.db) * (t - a.t)) / (b.t - a.t);
  }
  return ultim.db;
}

/**
 * Corba de guany (dB) del bus de música: 0 dB sense veu i `reduccio` amb veu,
 * amb rampes lineals d'`atac` (abans que comenci la veu) i d'`alliberament`
 * (després que acabi). Els buits curts es fusionen i, si les rampes de dos
 * intervals se solaparien, també. Els `ajustos` manuals s'hi sumen (interpolats
 * linealment, constants fora). Corba buida = sense ducking.
 * Memoritzada per (edició, mapa de recursos).
 */
export function corbaDucking(e: Edicio, recursos: Map<string, { parla?: Array<[number, number]> | null }>): PuntCorba[] {
  const m = memoDucking.get(e)?.get(recursos);
  if (m) return m;
  const d = e.ducking;
  let punts: PuntCorba[] = [];
  if (d.activat) {
    const atac = Math.max(0, d.atac);
    const alli = Math.max(0, d.alliberament);
    const ivs: Array<[number, number]> = [];
    for (const iv of intervalsVeu(e, recursos)) {
      const ult = ivs[ivs.length - 1];
      if (ult && iv[0] - atac <= ult[1] + alli) ult[1] = Math.max(ult[1], iv[1]);
      else ivs.push([iv[0], iv[1]]);
    }
    for (const [a, b] of ivs) {
      punts.push({ t: Math.max(0, a - atac), db: 0 }, { t: a, db: d.reduccio }, { t: b, db: d.reduccio }, { t: b + alli, db: 0 });
    }
    if (punts.length && punts[0].t === 0 && punts[1].t === 0) punts.shift();
  }
  const ajustos = (d.ajustos ?? []).slice().sort((a, b) => a.t - b.t);
  if (d.activat && ajustos.length) {
    const base = punts;
    const ts = Array.from(new Set([...base.map((p) => p.t), ...ajustos.map((p) => p.t)])).sort((a, b) => a - b);
    punts = ts.map((t) => ({ t, db: avaluaCorba(base, t) + avaluaCorba(ajustos, t) }));
  }
  const out = punts.map((p) => ({ t: Math.round(p.t * 1000) / 1000, db: Math.round(Math.min(12, Math.max(-60, p.db)) * 100) / 100 }));
  let mapa = memoDucking.get(e);
  if (!mapa) memoDucking.set(e, (mapa = new WeakMap()));
  mapa.set(recursos, out);
  return out;
}

/** dB → guany lineal */
export function dbALineal(db: number): number {
  return db <= -60 ? 0 : Math.pow(10, db / 20);
}
