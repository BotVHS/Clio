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

import type { Clip, ClipAudio, ClipFotograma, ClipVideo, EdicioV2, Interpolacio, Keyframe, Keyframes, LiniaSubtitolV2, Pista } from "./edicio";

// ─── Durades ──────────────────────────────────────────────────────────────────

/** Durada d'un clip a la línia de temps: (sortida − entrada) / velocitat per als mitjans. */
export function duradaClip(c: Clip): number {
  if (c.tipus === "video" || c.tipus === "audio") return Math.max(0, c.sortida - c.entrada) / (c.velocitat || 1);
  return Math.max(0, c.durada);
}

export function fiClip(c: Clip): number {
  return c.inici + duradaClip(c);
}

/** Durada del projecte: el final més tardà de qualsevol clip (edició normalitzada). */
export function duradaProjecte(e: EdicioV2): number {
  let d = 0;
  for (const p of e.pistes) for (const c of p.clips as Clip[]) d = Math.max(d, fiClip(c));
  return Math.round(d * 1000) / 1000;
}

/** Clip actiu a l'instant t (interval [inici, fi)). */
export function clipActiu(c: Clip, t: number): boolean {
  return t >= c.inici && t < fiClip(c);
}

// ─── Temps del recurs ↔ línia de temps ────────────────────────────────────────

/** Temps del recurs que es veu/sent a l'instant tLinia (fotograma: sempre tRecurs). */
export function tRecursDe(clip: ClipVideo | ClipAudio | ClipFotograma, tLinia: number): number {
  if (clip.tipus === "fotograma") return clip.tRecurs;
  return clip.entrada + (tLinia - clip.inici) * (clip.velocitat || 1);
}

/** Instant de la línia de temps on es veu un temps del recurs (fotograma: l'inici del clip). */
export function tLiniaDe(clip: ClipVideo | ClipAudio | ClipFotograma, tRecurs: number): number {
  if (clip.tipus === "fotograma") return clip.inici;
  return clip.inici + (tRecurs - clip.entrada) / (clip.velocitat || 1);
}

// ─── Corbes i fotogrames clau ─────────────────────────────────────────────────

/**
 * Corbes fixes (idèntiques al GLSL i a les expressions d'ffmpeg):
 *   lineal p · suau p²(3−2p) · entrada p² · sortida 1−(1−p)² · constant 0 fins a p = 1.
 */
export function easing(interp: Interpolacio, p: number): number {
  const x = p <= 0 ? 0 : p >= 1 ? 1 : p;
  switch (interp) {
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
      return a.v + (b.v - a.v) * easing(a.interp, (tRel - a.t) / d);
    }
  }
  return ultim.v;
}

/** Valor animat d'una propietat d'un clip (tRel = t − clip.inici). */
export function valorAnimat(kfs: Keyframes | undefined, prop: string, tRel: number, valorBase: number): number {
  return avaluaKeyframes(kfs?.[prop], tRel, valorBase);
}

// ─── Subtítols a la línia de temps ────────────────────────────────────────────

export type LiniaProjectada = LiniaSubtitolV2 & { paraules: Array<{ t: string; inici: number; fi: number }> | undefined };

const memoLinies = new WeakMap<EdicioV2, LiniaProjectada[]>();

/**
 * Projecta les línies de subtítol a la línia de temps. Les lligades a un clip
 * (temps del recurs) es retallen a [entrada, sortida] del clip, s'amaguen si hi
 * cauen fora i s'escalen per la velocitat. Resultat ordenat per inici.
 * Memoritzat per objecte d'edició (no mutis l'edició després de cridar-la).
 */
export function liniesALaLiniaDeTemps(e: EdicioV2): LiniaProjectada[] {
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
    if (!c || (c.tipus !== "video" && c.tipus !== "audio")) continue;
    const a = Math.max(l.inici, c.entrada);
    const b = Math.min(l.fi, c.sortida);
    if (b - a <= 0.001) continue;
    const map = (t: number) => Math.round((c.inici + (t - c.entrada) / (c.velocitat || 1)) * 1000) / 1000;
    const paraules = l.paraules
      ?.filter((w) => (w.inici + w.fi) / 2 >= c.entrada && (w.inici + w.fi) / 2 <= c.sortida)
      .map((w) => ({ t: w.t, inici: map(Math.max(w.inici, c.entrada)), fi: map(Math.min(w.fi, c.sortida)) }));
    out.push({ ...l, inici: map(a), fi: map(b), paraules });
  }
  out.sort((x, y) => x.inici - y.inici);
  memoLinies.set(e, out);
  return out;
}

// ─── Ducking ──────────────────────────────────────────────────────────────────

export type PuntCorba = { t: number; db: number };

/** Buits de veu més curts que això es fusionen (no es puja la música entre frases) */
export const DUCKING_BUIT_MIN = 0.4;

const memoDucking = new WeakMap<EdicioV2, WeakMap<object, PuntCorba[]>>();

/** Pistes d'àudio audibles (no ocultes ni silenciades, i respectant el solo). */
export function pistaAudible(e: EdicioV2, p: Pista): boolean {
  if (p.oculta) return false;
  const hiHaSolo = e.pistes.some((x) => x.tipus === "audio" && x.solo);
  if (p.tipus === "audio") {
    if (p.silenciada) return false;
    return !hiHaSolo || !!p.solo;
  }
  return !hiHaSolo;
}

/**
 * Intervals amb veu a la línia de temps (fusionats): els `parla` dels recursos
 * dels clips amb rol «veu» i de les pistes d'àudio de rol «veu» (si el recurs no
 * té `parla`, tot el clip compta com a veu).
 */
export function intervalsVeu(e: EdicioV2, recursos: Map<string, { parla?: Array<[number, number]> | null }>): Array<[number, number]> {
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
export function corbaDucking(e: EdicioV2, recursos: Map<string, { parla?: Array<[number, number]> | null }>): PuntCorba[] {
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
