/**
 * Accions d'edició del grup «muntatge» — paquet P3 (C1-C3, C5-C9, C13, C14:
 * moviment i muntatge). Reducers purs (vegeu ./comuns.ts): retornen una
 * edició nova i normalitzada o la MATEIXA referència si no hi ha res a fer.
 * Les seqüències (C4, C10) són a ./sequencies.ts.
 */

import { FORMATS, escalaFormat, nouId, type FormatClip } from "../base";
import {
  actualitzaClip,
  afegeixPista,
  clipDeRecurs,
  divideixClip,
  eliminaClips,
  insereixClip,
  retallaClip,
  rollEdicio,
  type LimitsDe,
  type RecursPerClip,
} from "../accions-edicio";
import { transformPerCaixa } from "../cataleg";
import { capaForma } from "../capes/forma";
import {
  esClipAmbTram,
  pistaPrincipal,
  trobaClip,
  type Clip,
  type ClipAmbTram,
  type ClipAudio,
  type ClipCapa,
  type ClipVisual,
  type CorbaBezier,
  type Edicio,
  type Interpolacio,
  type Keyframe,
  type Pista,
  type PistaAudio,
  type PuntRampa,
  type Vora,
} from "../edicio";
import { duradaClip, fiClip, tRecursDe } from "../temps";
import { CLAU_NANSES, nansesDe, type NansaCami } from "../muntatge/cami";
import { caixesAmbSeparacio, plantillaDividida } from "../muntatge/dividida";
import { RAMPES_PREDEFINIDES, normalitzaRampa } from "../muntatge/rampa";
import { CLAU_SEGUIMENT, CLAU_SEGUIMENT_MASCARES, puntSeguiment, vinclesMascares, type VincleMascara } from "../muntatge/seguiment";
import { clamp, clona, muta, r3 } from "./comuns";

const EPS = 1e-4;
const DURADA_MIN = 0.1;

function clipsDe(p: Pista): Clip[] {
  return p.clips as Clip[];
}
function pistaPerId(e: Edicio, id: string): Pista | null {
  return e.pistes.find((p) => p.id === id) ?? null;
}
function pistaDe(e: Edicio, clipId: string): Pista | null {
  return e.pistes.find((p) => clipsDe(p).some((c) => c.id === clipId)) ?? null;
}
const esPrincipal = (p: Pista | null) => !!p && p.tipus === "video" && p.principal;

// ═══ C1 · Rampes de velocitat ══════════════════════════════════════════════════

/**
 * Posa (o treu, amb null) la rampa de velocitat d'un clip amb tram. Amb rampa,
 * la velocitat constant queda a 1 (la rampa la substitueix i així els talls i
 * les vores no l'apliquen dues vegades).
 */
export function posaRampa(e0: Edicio, clipId: string, rampa: PuntRampa[] | null): Edicio {
  const f = trobaClip(e0, clipId);
  if (!f || !esClipAmbTram(f.clip) || f.pista.bloquejada) return e0;
  const nova = rampa ? normalitzaRampa(rampa) : null;
  const actual = f.clip.rampa ?? null;
  if (JSON.stringify(nova) === JSON.stringify(actual)) return e0;
  return actualitzaClip(e0, clipId, (c) => {
    if (!esClipAmbTram(c)) return;
    if (nova) {
      c.rampa = nova;
      c.velocitat = 1;
    } else delete c.rampa;
  });
}

export function aplicaRampaPredefinida(e0: Edicio, clipId: string, id: string): Edicio {
  const p = RAMPES_PREDEFINIDES.find((x) => x.id === id);
  return p ? posaRampa(e0, clipId, p.punts) : e0;
}

function rampaDe(e: Edicio, clipId: string): PuntRampa[] | null {
  const f = trobaClip(e, clipId);
  return f && esClipAmbTram(f.clip) ? f.clip.rampa ?? null : null;
}

/** Afegeix un punt a la posició p (0..1) amb la velocitat interpolada (o v). */
export function afegeixPuntRampa(e0: Edicio, clipId: string, p: number, v?: number): Edicio {
  const f = trobaClip(e0, clipId);
  if (!f || !esClipAmbTram(f.clip)) return e0;
  const r = f.clip.rampa ?? [{ p: 0, v: f.clip.velocitat || 1 }, { p: 1, v: f.clip.velocitat || 1 }];
  if (r.some((x) => Math.abs(x.p - p) < 0.01)) return e0;
  let vv = v;
  if (vv == null) {
    const i = r.findIndex((x) => x.p > p);
    const a = r[Math.max(0, i - 1)];
    const b = r[Math.max(0, i)];
    vv = b.p > a.p ? a.v + ((b.v - a.v) * (p - a.p)) / (b.p - a.p) : a.v;
  }
  return posaRampa(e0, clipId, [...r, { p, v: vv }]);
}

/** Mou el punt i (els extrems conserven p = 0 i p = 1; els interiors no poden passar els veïns). */
export function mouPuntRampa(e0: Edicio, clipId: string, i: number, punt: { p?: number; v?: number }): Edicio {
  const r = rampaDe(e0, clipId);
  if (!r || !r[i]) return e0;
  const nova = r.map((x) => ({ ...x }));
  const x = nova[i];
  if (punt.v != null) x.v = punt.v;
  if (punt.p != null && i > 0 && i < nova.length - 1) x.p = clamp(punt.p, nova[i - 1].p + 0.01, nova[i + 1].p - 0.01);
  return posaRampa(e0, clipId, nova);
}

export function treuPuntRampa(e0: Edicio, clipId: string, i: number): Edicio {
  const r = rampaDe(e0, clipId);
  if (!r || i <= 0 || i >= r.length - 1) return e0;
  return posaRampa(e0, clipId, r.filter((_, j) => j !== i));
}

/** Com es conserva el to de l'àudio quan la velocitat no és 1 */
export function posaModeTo(e0: Edicio, clipId: string, to: "atempo" | "rubberband" | "cap"): Edicio {
  const f = trobaClip(e0, clipId);
  if (!f || !esClipAmbTram(f.clip) || (f.clip.to ?? "atempo") === to) return e0;
  return actualitzaClip(e0, clipId, (c) => {
    if (esClipAmbTram(c)) c.to = to;
  });
}

// ═══ C2 · Revers ═══════════════════════════════════════════════════════════════

/** Tram màxim de recurs (s) que es pot posar al revés (el render el pre-renderitza per trossos) */
export const REVERS_MAX_TRAM = 60;

/** Activa o desactiva el revers. Retorna la mateixa edició si el tram és massa llarg. */
export function alternaRevers(e0: Edicio, clipId: string, valor?: boolean): Edicio {
  const f = trobaClip(e0, clipId);
  if (!f || !esClipAmbTram(f.clip) || f.pista.bloquejada) return e0;
  const nou = valor ?? !f.clip.revers;
  if (nou === !!f.clip.revers) return e0;
  if (nou && f.clip.sortida - f.clip.entrada > REVERS_MAX_TRAM + EPS) return e0;
  return actualitzaClip(e0, clipId, (c) => {
    if (!esClipAmbTram(c)) return;
    if (nou) c.revers = true;
    else delete c.revers;
  });
}

// ═══ C3 · Eines de muntatge ════════════════════════════════════════════════════

/**
 * Slide: mou un clip a la línia de temps sense canviar-ne el contingut; els
 * veïns l'absorbeixen (l'anterior s'allarga i el següent s'escurça, o a
 * l'inrevés). A la principal, amb els dos veïns; a les lliures, dins del buit
 * entre els veïns.
 */
export function slideClipMuntatge(e0: Edicio, clipId: string, delta: number, opcions: { limits?: LimitsDe } = {}): Edicio {
  const f = trobaClip(e0, clipId);
  if (!f || f.pista.bloquejada || Math.abs(delta) < EPS) return e0;
  const clips = clipsDe(f.pista);
  const i = f.index;
  if (!esPrincipal(f.pista)) {
    const ant = clips[i - 1];
    const seg = clips[i + 1];
    const min = ant ? fiClip(ant) : 0;
    const max = seg ? seg.inici - duradaClip(f.clip) : Infinity;
    const t = r3(clamp(f.clip.inici + delta, min, max));
    if (Math.abs(t - f.clip.inici) < EPS) return e0;
    return actualitzaClip(e0, clipId, (c) => (c.inici = t));
  }
  const ant = clips[i - 1];
  const seg = clips[i + 1];
  if (!ant || !seg) return e0;
  // Límits: durades mínimes i material disponible dels veïns
  let dMin = -(duradaClip(ant) - DURADA_MIN);
  let dMax = duradaClip(seg) - DURADA_MIN;
  const lim = (c: Clip) => ("recursId" in c && c.recursId ? opcions.limits?.(c.recursId) ?? null : null);
  if (esClipAmbTram(ant) && !ant.rampa) {
    const l = lim(ant);
    if (l) dMax = Math.min(dMax, (l.fi - ant.sortida) / (ant.velocitat || 1));
  }
  if (esClipAmbTram(seg) && !seg.rampa) {
    const l = lim(seg);
    if (l) dMin = Math.max(dMin, (l.inici - seg.entrada) / (seg.velocitat || 1));
  }
  const d = r3(clamp(delta, dMin, dMax));
  if (Math.abs(d) < EPS) return e0;
  return muta(e0, (e) => {
    const p = pistaPerId(e, f.pista.id)!;
    const a = clipsDe(p)[i - 1];
    const b = clipsDe(p)[i + 1];
    canviaDuradaFi(a, duradaClip(a) + d);
    canviaInici(b, d);
  });
}

/** Allarga/escurça per la vora final (mitjans: mou la sortida) */
function canviaDuradaFi(c: Clip, d: number): void {
  if (esClipAmbTram(c)) c.sortida = r3(c.entrada + d * (c.rampa ? 1 : c.velocitat || 1));
  else c.durada = r3(d);
}
/** Retalla `d` segons de línia de l'inici (mitjans: mou l'entrada; fotogrames clau desplaçats) */
function canviaInici(c: Clip, d: number): void {
  if (esClipAmbTram(c)) c.entrada = r3(c.entrada + d * (c.rampa ? 1 : c.velocitat || 1));
  else c.durada = r3(c.durada - d);
  if (c.keyframes) for (const l of Object.values(c.keyframes)) for (const k of l) k.t = r3(k.t - d);
}

export interface FontReemplacament {
  recursId: string;
  tipus: "VIDEO" | "AUDIO" | "IMATGE";
  /** temps del recurs on comença el clip nou (marca In de la font); si no, el mateix que l'actual */
  entrada?: number | null;
}

/**
 * Reemplaça el recurs d'un clip conservant-ne la posició, la durada, els
 * efectes, la transformació, les màscares, els fotogrames clau i l'àudio. Si
 * el recurs nou no té prou material, no fa res (`motiu`).
 */
export function reemplacaClip(e0: Edicio, clipId: string, font: FontReemplacament, opcions: { limits?: LimitsDe } = {}): { e: Edicio; motiu: string | null } {
  const f = trobaClip(e0, clipId);
  if (!f || f.pista.bloquejada) return { e: e0, motiu: "No hi ha cap clip per reemplaçar" };
  const c = f.clip;
  if (c.tipus === "imatge" || c.tipus === "fotograma") {
    if (font.tipus !== "IMATGE" && c.tipus === "imatge") return { e: e0, motiu: "Una imatge només es pot reemplaçar per una altra imatge" };
    if (c.tipus === "fotograma") {
      if (font.tipus !== "VIDEO") return { e: e0, motiu: "Cal un vídeo" };
      return { e: actualitzaClip(e0, clipId, (x) => x.tipus === "fotograma" && ((x.recursId = font.recursId), (x.tRecurs = r3(font.entrada ?? x.tRecurs)))), motiu: null };
    }
    return { e: actualitzaClip(e0, clipId, (x) => x.tipus === "imatge" && (x.recursId = font.recursId)), motiu: null };
  }
  if (c.tipus !== "video" && c.tipus !== "audio") return { e: e0, motiu: "Aquest clip no es pot reemplaçar" };
  if (c.tipus === "video" && font.tipus !== "VIDEO") return { e: e0, motiu: "Un vídeo només es pot reemplaçar per un altre vídeo" };
  if (c.tipus === "audio" && font.tipus === "IMATGE") return { e: e0, motiu: "Cal un àudio o un vídeo" };
  const tram = c.sortida - c.entrada;
  const lim = opcions.limits?.(font.recursId) ?? null;
  let entrada = font.entrada ?? c.entrada;
  if (lim) {
    if (lim.fi - lim.inici < tram - EPS) return { e: e0, motiu: "El recurs nou és més curt que el clip" };
    entrada = clamp(entrada, lim.inici, lim.fi - tram);
  }
  const e = actualitzaClip(e0, clipId, (x) => {
    if (x.tipus !== "video" && x.tipus !== "audio") return;
    x.recursId = font.recursId;
    x.entrada = r3(entrada);
    x.sortida = r3(entrada + tram);
    delete x.nom;
  });
  return { e, motiu: null };
}

/** Marques In/Out de la font (temps del recurs) i de la seqüència (temps de línia) */
export interface MarquesMuntatge {
  font?: { recursId: string; in?: number | null; out?: number | null } | null;
  seq?: { in?: number | null; out?: number | null } | null;
}

export interface ResolucioPunts {
  /** inici a la línia de temps */
  t: number;
  entrada: number;
  sortida: number;
  velocitat: number;
  /** nombre de punts que s'han fet servir (3 o 4) */
  punts: number;
}

/**
 * Retall de 3 i 4 punts (com Premiere): a partir de les marques que hi hagi
 * resol on va el clip i quin tros del recurs fa servir. Amb 2 punts de font o
 * de seqüència, el tercer és el capçal (In de seqüència) o el final del
 * recurs. Amb 4 punts de durades diferents, `ajust4` decideix: «velocitat»
 * (ajusta la velocitat, 0,25..4) o «retalla» (manté l'In de font i la durada de la seqüència).
 */
export function resolTresPunts(
  m: MarquesMuntatge,
  context: { capcal: number; limitsFont: { inici: number; fi: number } | null; ajust4?: "velocitat" | "retalla" },
): ResolucioPunts | { error: string } {
  const fIn = m.font?.in ?? null;
  const fOut = m.font?.out ?? null;
  const sIn = m.seq?.in ?? null;
  const sOut = m.seq?.out ?? null;
  const lim = context.limitsFont;
  const n = [fIn, fOut, sIn, sOut].filter((x) => x != null).length;
  if (n === 4) {
    const dFont = fOut! - fIn!;
    const dSeq = sOut! - sIn!;
    if (dFont <= EPS || dSeq <= EPS) return { error: "Les marques In i Out estan invertides" };
    if (Math.abs(dFont - dSeq) < 1e-3 || context.ajust4 === "retalla") return { t: sIn!, entrada: fIn!, sortida: fIn! + dSeq, velocitat: 1, punts: 4 };
    const v = dFont / dSeq;
    if (v < 0.25 || v > 4) return { error: "Per encaixar els 4 punts caldria una velocitat fora de 0,25×–4×" };
    return { t: sIn!, entrada: fIn!, sortida: fOut!, velocitat: Math.round(v * 1000) / 1000, punts: 4 };
  }
  let t: number | null = sIn;
  let entrada: number | null = fIn;
  let sortida: number | null = fOut;
  if (sIn != null && sOut != null) {
    const d = sOut - sIn;
    if (d <= EPS) return { error: "L'Out de la seqüència és abans de l'In" };
    if (entrada != null) sortida = entrada + d;
    else if (sortida != null) entrada = sortida - d;
    else entrada = lim?.inici ?? 0;
    sortida = entrada + d;
  } else {
    entrada ??= sortida != null ? Math.max(lim?.inici ?? 0, sortida - 5) : lim?.inici ?? 0;
    sortida ??= lim ? lim.fi : entrada + 5;
    if (sortida - entrada <= EPS) return { error: "L'Out de la font és abans de l'In" };
    if (sOut != null && sIn == null) t = sOut - (sortida - entrada);
    t ??= context.capcal;
  }
  if (lim && (entrada < lim.inici - EPS || sortida > lim.fi + EPS)) return { error: "No hi ha prou material a la font per a aquestes marques" };
  return { t: Math.max(0, t ?? context.capcal), entrada, sortida, velocitat: 1, punts: Math.min(3, n + 1) };
}

/**
 * Insereix un clip amb ripple (`,` com a Premiere): a la principal talla el
 * clip que hi ha a `t` i hi encaixa el nou (la resta es desplaça); a una pista
 * lliure talla el clip que creua `t` i desplaça els posteriors de la pista.
 */
export function insereixAmbRipple(e0: Edicio, clip: Clip, desti: { pistaId: string | null; t: number }): Edicio {
  const t = r3(Math.max(0, desti.t));
  const p0 = desti.pistaId ? pistaPerId(e0, desti.pistaId) : null;
  if (p0?.bloquejada) return e0;
  const dur = duradaClip(clip);
  if (esPrincipal(p0) || (!p0 && (clip.tipus === "video" || clip.tipus === "imatge") && !desti.pistaId)) {
    const pp = pistaPrincipal(e0)!;
    let e = e0;
    const tall = pp.clips.find((c) => t > c.inici + EPS && t < fiClip(c) - EPS);
    if (tall) e = divideixClip(e, tall.id, t).e;
    const ppe = pistaPrincipal(e)!;
    const idx = ppe.clips.findIndex((c) => c.inici >= t - EPS);
    // Pistes lliures: el material posterior es desplaça per mantenir la sincronia
    return muta(e, (x) => {
      const p = pistaPrincipal(x)!;
      const c = clona(clip) as ClipVisual;
      p.clips.splice(idx < 0 ? p.clips.length : idx, 0, c);
      for (const q of x.pistes) {
        if (q === p || q.bloquejada) continue;
        for (const k of clipsDe(q)) if (k.inici >= t - EPS) k.inici = r3(k.inici + dur);
      }
    });
  }
  if (!p0) return insereixClip(e0, clip, { pistaId: null, t });
  let e = e0;
  const tall = clipsDe(p0).find((c) => t > c.inici + EPS && t < fiClip(c) - EPS);
  if (tall) e = divideixClip(e, tall.id, t).e;
  return muta(e, (x) => {
    const p = pistaPerId(x, p0.id)!;
    const posteriors = clipsDe(p).filter((k) => k.inici >= t - EPS);
    for (const k of posteriors) k.inici = r3(k.inici + dur);
    const c = clona(clip);
    c.inici = t;
    (p.clips as Clip[]).push(c);
  });
}

/**
 * Sobreescriu (`.` com a Premiere): el clip ocupa [t, t + durada] i el que hi
 * havia en aquest rang a la pista es talla o s'elimina; la resta no es mou.
 */
export function sobreescriuClip(e0: Edicio, clip: Clip, desti: { pistaId: string | null; t: number }): Edicio {
  const t = r3(Math.max(0, desti.t));
  const p0 = desti.pistaId ? pistaPerId(e0, desti.pistaId) : null;
  if (p0?.bloquejada) return e0;
  const dur = duradaClip(clip);
  const fi = r3(t + dur);
  const principal = esPrincipal(p0) || (!p0 && !desti.pistaId && (clip.tipus === "video" || clip.tipus === "imatge"));
  const pistaId = principal ? pistaPrincipal(e0)!.id : p0?.id;
  if (!pistaId) return insereixClip(e0, clip, { pistaId: null, t });
  let e = e0;
  // Talls a t i a t + durada
  for (const tt of [t, fi]) {
    const p = pistaPerId(e, pistaId)!;
    const c = clipsDe(p).find((x) => tt > x.inici + EPS && tt < fiClip(x) - EPS);
    if (c) e = divideixClip(e, c.id, tt).e;
  }
  const p = pistaPerId(e, pistaId)!;
  const dins = clipsDe(p).filter((x) => x.inici >= t - EPS && fiClip(x) <= fi + EPS).map((x) => x.id);
  if (dins.length) e = eliminaClips(e, dins, { ripple: false });
  if (principal) {
    const pp = pistaPrincipal(e)!;
    const fiPrincipal = pp.clips.length ? fiClip(pp.clips[pp.clips.length - 1]) : 0;
    return muta(e, (x) => {
      const q = pistaPrincipal(x)!;
      const c = clona(clip) as ClipVisual;
      if (t > fiPrincipal + EPS) {
        // Més enllà del final: un buit de color negre fins a t (la principal és magnètica)
        q.clips.push({ id: nouId("c"), tipus: "color", inici: fiPrincipal, durada: r3(t - fiPrincipal), color: "#000000" });
        q.clips.push(c);
        return;
      }
      const idx = q.clips.findIndex((k) => k.inici >= t - EPS);
      // eliminaClips ja ha tret el rang de la principal (magnètica): el clip nou el torna a ocupar
      q.clips.splice(idx < 0 ? q.clips.length : idx, 0, c);
    });
  }
  return muta(e, (x) => {
    const q = pistaPerId(x, pistaId)!;
    const c = clona(clip);
    c.inici = t;
    (q.clips as Clip[]).push(c);
  });
}

/**
 * Edició de 3/4 punts: crea el clip del recurs segons les marques i l'insereix
 * (`insert`) o el sobreescriu (`overwrite`) a la pista indicada.
 */
export function editaTresPunts(
  e0: Edicio,
  recurs: RecursPerClip,
  m: MarquesMuntatge,
  opcions: { mode: "insert" | "overwrite"; pistaId: string | null; capcal: number; limits?: LimitsDe; ajust4?: "velocitat" | "retalla" },
): { e: Edicio; clipId: string | null; error?: string } {
  const lim = opcions.limits?.(recurs.id) ?? (recurs.origenInici != null && recurs.origenFi != null ? { inici: recurs.origenInici, fi: recurs.origenFi } : null);
  const res = resolTresPunts({ ...m, font: m.font && m.font.recursId === recurs.id ? m.font : { recursId: recurs.id } }, { capcal: opcions.capcal, limitsFont: lim, ajust4: opcions.ajust4 });
  if ("error" in res) return { e: e0, clipId: null, error: res.error };
  const p = opcions.pistaId ? pistaPerId(e0, opcions.pistaId) : null;
  const principal = esPrincipal(p) || (!p && recurs.tipus !== "AUDIO");
  const clip = clipDeRecurs(recurs, { principal, entrada: res.entrada, sortida: res.sortida, ...(p?.tipus === "audio" ? { rolAudio: p.rol } : {}) });
  if (esClipAmbTram(clip)) clip.velocitat = res.velocitat;
  if (clip.tipus === "imatge") clip.durada = r3(Math.max(DURADA_MIN, (m.seq?.out ?? 0) - (m.seq?.in ?? 0)) || 4);
  const desti = { pistaId: principal ? pistaPrincipal(e0)?.id ?? null : opcions.pistaId, t: res.t };
  const e = opcions.mode === "insert" ? insereixAmbRipple(e0, clip, desti) : sobreescriuClip(e0, clip, desti);
  return e === e0 ? { e, clipId: null, error: "No s'ha pogut col·locar el clip" } : { e, clipId: clip.id };
}

// ═══ C8 · Clips enllaçats i talls J/L ══════════════════════════════════════════

const NOM_PISTA_ENLLACADA = "Àudio dels vídeos";

/**
 * Separa l'àudio d'un clip de vídeo en un ClipAudio enllaçat (mateix grupId) a
 * la pista «Àudio dels vídeos» (o una de nova). El vídeo queda silenciat.
 */
export function separaAudio(e0: Edicio, clipId: string): { e: Edicio; audioId: string | null } {
  const f = trobaClip(e0, clipId);
  if (!f || f.clip.tipus !== "video" || !f.clip.recursId || f.clip.audio.silenciat || f.pista.bloquejada) return { e: e0, audioId: null };
  const v = f.clip;
  const grupId = v.grupId ?? nouId("g");
  const audio: ClipAudio = {
    id: nouId("c"),
    tipus: "audio",
    inici: v.inici,
    recursId: v.recursId,
    entrada: v.entrada,
    sortida: v.sortida,
    velocitat: v.velocitat,
    ...(v.rampa ? { rampa: clona(v.rampa) } : {}),
    ...(v.revers ? { revers: true } : {}),
    ...(v.to ? { to: v.to } : {}),
    audio: { ...clona(v.audio), silenciat: false },
    grupId,
    ...(v.keyframes?.volum ? { keyframes: { volum: clona(v.keyframes.volum) } } : {}),
  };
  let e = e0;
  const ini = v.inici;
  const fi = fiClip(v);
  let pista = e.pistes.find((p): p is PistaAudio => p.tipus === "audio" && p.nom === NOM_PISTA_ENLLACADA && !p.bloquejada && !p.clips.some((c) => c.inici < fi - EPS && fiClip(c) > ini + EPS));
  if (!pista) {
    const r = afegeixPista(e, "audio", { rol: v.audio.rol, nom: NOM_PISTA_ENLLACADA });
    if (!r.pistaId) return { e: e0, audioId: null };
    e = r.e;
    pista = pistaPerId(e, r.pistaId) as PistaAudio;
  }
  const pistaId = pista.id;
  const out = muta(e, (x) => {
    const c = trobaClip(x, clipId)!.clip;
    if (c.tipus !== "video") return;
    c.grupId = grupId;
    c.audio = { ...c.audio, silenciat: true };
    if (c.keyframes?.volum) delete c.keyframes.volum;
    (pistaPerId(x, pistaId)!.clips as Clip[]).push(audio);
  });
  return { e: out, audioId: audio.id };
}

/** Enllaça clips (≥ 2): es mouen i es tallen junts */
export function enllacaClips(e0: Edicio, ids: string[]): Edicio {
  const trobats = ids.filter((id) => trobaClip(e0, id));
  if (trobats.length < 2) return e0;
  const g = nouId("g");
  return muta(e0, (e) => {
    for (const id of trobats) trobaClip(e, id)!.clip.grupId = g;
  });
}

/** Desenllaça els clips (i, si un grup es queda amb un sol clip, també aquest) */
export function desenllacaClips(e0: Edicio, ids: string[]): Edicio {
  const grups = new Set(ids.map((id) => trobaClip(e0, id)?.clip.grupId).filter((x): x is string => !!x));
  if (!grups.size) return e0;
  return muta(e0, (e) => {
    for (const p of e.pistes) for (const c of clipsDe(p)) if (ids.includes(c.id)) c.grupId = null;
    for (const g of Array.from(grups)) {
      const resta = e.pistes.flatMap((p) => clipsDe(p)).filter((c) => c.grupId === g);
      if (resta.length === 1) resta[0].grupId = null;
    }
  });
}

/** Clips enllaçats amb aquest (sense incloure'l) */
export function enllacatsDe(e: Edicio, clipId: string): Clip[] {
  const c = trobaClip(e, clipId)?.clip;
  if (!c?.grupId) return [];
  return e.pistes.flatMap((p) => clipsDe(p)).filter((x) => x.id !== clipId && x.grupId === c.grupId);
}

function audioEnllacat(e: Edicio, clipId: string): ClipAudio | null {
  return (enllacatsDe(e, clipId).find((x) => x.tipus === "audio") as ClipAudio | undefined) ?? null;
}

/**
 * Tall L (`costat: "fi"`) o J (`costat: "inici"`): mou NOMÉS el punt d'edició
 * de l'àudio enllaçat d'un clip de vídeo `segons` (positiu = l'àudio continua
 * després del vídeo, L; o comença abans, J). Si el vídeo encara porta l'àudio
 * a dins, primer el separa (també el del veí de la principal). Si l'àudio
 * enllaçat del veí és a la mateixa pista i s'hi toca, és un roll de l'àudio.
 */
export function tallJL(e0: Edicio, clipId: string, costat: "inici" | "fi", segons: number, opcions: { limits?: LimitsDe } = {}): Edicio {
  const f = trobaClip(e0, clipId);
  if (!f || f.clip.tipus !== "video" || Math.abs(segons) < EPS) return e0;
  let e = e0;
  // Separa l'àudio del clip i del veí a la principal (perquè el tall sigui un roll de l'àudio)
  const veiDe = (x: Edicio) => {
    const ff = trobaClip(x, clipId);
    if (!ff || !esPrincipal(ff.pista)) return null;
    return ff.pista.clips[ff.index + (costat === "fi" ? 1 : -1)] ?? null;
  };
  for (const id of [clipId, veiDe(e)?.id]) {
    if (!id) continue;
    if (!audioEnllacat(e, id)) e = separaAudio(e, id).e;
  }
  const a = audioEnllacat(e, clipId);
  if (!a) return e0;
  const vei = veiDe(e);
  const b = vei ? audioEnllacat(e, vei.id) : null;
  const pa = pistaDe(e, a.id)!;
  const adjacents = b && pistaDe(e, b.id) === pa && (costat === "fi" ? Math.abs(b.inici - fiClip(a)) < 0.02 : Math.abs(a.inici - fiClip(b)) < 0.02);
  if (adjacents && b) {
    const r = costat === "fi" ? rollEdicio(e, a.id, segons, opcions) : rollEdicio(e, b.id, -segons, opcions);
    return r === e ? e0 : r;
  }
  const r = costat === "fi" ? retallaClip(e, a.id, "fi", fiClip(a) + segons, opcions) : retallaClip(e, a.id, "inici", a.inici - segons, opcions);
  return r === e ? (e === e0 ? e0 : e) : r;
}

// ═══ C9 · Grups i pistes ═══════════════════════════════════════════════════════

/** Agrupa clips (grup d'usuari, EdicioV3.grups): es seleccionen i es mouen junts. */
export function agrupaClips(e0: Edicio, ids: string[], nom?: string): { e: Edicio; grupId: string | null } {
  const trobats = ids.filter((id) => trobaClip(e0, id));
  if (trobats.length < 2) return { e: e0, grupId: null };
  const id = nouId("gr");
  const e = muta(e0, (x) => {
    // Un clip només és a un grup: el treu dels anteriors
    x.grups = (x.grups ?? []).map((g) => ({ ...g, clipIds: g.clipIds.filter((c) => !trobats.includes(c)) })).filter((g) => g.clipIds.length > 1);
    x.grups.push({ id, nom: nom ?? `Grup ${x.grups.length + 1}`, clipIds: trobats });
    for (const c of trobats) trobaClip(x, c)!.clip.agrupacioId = id;
  });
  return { e, grupId: id };
}

/** Desfà els grups que contenen algun d'aquests clips */
export function desagrupaClips(e0: Edicio, ids: string[]): Edicio {
  const grups = (e0.grups ?? []).filter((g) => g.clipIds.some((c) => ids.includes(c)));
  if (!grups.length) return e0;
  const fora = new Set(grups.map((g) => g.id));
  return muta(e0, (e) => {
    e.grups = (e.grups ?? []).filter((g) => !fora.has(g.id));
    if (!e.grups.length) delete e.grups;
    for (const p of e.pistes) for (const c of clipsDe(p)) if (c.agrupacioId && fora.has(c.agrupacioId)) delete c.agrupacioId;
  });
}

/** Tots els clips del grup d'usuari del clip (inclòs), o només el clip */
export function membresGrup(e: Edicio, clipId: string): string[] {
  const g = (e.grups ?? []).find((x) => x.clipIds.includes(clipId));
  return g ? g.clipIds.filter((id) => trobaClip(e, id)) : [clipId];
}

export type EstatPista = "bloquejada" | "silenciada" | "oculta" | "solo";

/** Alterna (o posa) un estat d'una pista: bloquejar, silenciar, amagar o solo. */
export function alternaEstatPista(e0: Edicio, pistaId: string, prop: EstatPista, valor?: boolean): Edicio {
  const p = pistaPerId(e0, pistaId);
  if (!p) return e0;
  const nou = valor ?? !p[prop];
  if (nou === !!p[prop]) return e0;
  return muta(e0, (e) => {
    const q = pistaPerId(e, pistaId)!;
    if (nou) q[prop] = true;
    else delete q[prop];
  });
}

/** Solo exclusiu (Alt+clic): només aquesta pista del seu grup (visuals o d'àudio) té solo */
export function soloExclusiu(e0: Edicio, pistaId: string): Edicio {
  const p = pistaPerId(e0, pistaId);
  if (!p) return e0;
  const audio = p.tipus === "audio";
  return muta(e0, (e) => {
    for (const q of e.pistes) {
      if ((q.tipus === "audio") !== audio) continue;
      if (q.id === pistaId) q.solo = true;
      else delete q.solo;
    }
  });
}

// ═══ C6 · Corbes d'easing dels fotogrames clau ═════════════════════════════════

export const EASINGS_PREDEFINITS: Array<{ id: string; nom: string; bezier: CorbaBezier }> = [
  { id: "lineal", nom: "Lineal", bezier: [0, 0, 1, 1] },
  { id: "ease", nom: "Suau", bezier: [0.25, 0.1, 0.25, 1] },
  { id: "ease-in", nom: "Entrada (ease-in)", bezier: [0.42, 0, 1, 1] },
  { id: "ease-out", nom: "Sortida (ease-out)", bezier: [0, 0, 0.58, 1] },
  { id: "ease-in-out", nom: "Entrada i sortida", bezier: [0.42, 0, 0.58, 1] },
  { id: "rebot", nom: "Rebot (sobrepassa)", bezier: [0.34, 1.56, 0.64, 1] },
  { id: "anticipa", nom: "Anticipa", bezier: [0.36, 0, 0.66, -0.56] },
  { id: "expo", nom: "Exponencial", bezier: [0.16, 1, 0.3, 1] },
];

/**
 * Posa la corba del fotograma clau a `tRel` de `prop` (cap al següent): una
 * Bézier (C6) o una interpolació predefinida. x1 i x2 es limiten a [0, 1].
 */
export function posaEasingKeyframe(e0: Edicio, clipId: string, prop: string, tRel: number, corba: CorbaBezier | Interpolacio): Edicio {
  const f = trobaClip(e0, clipId);
  const llista = f?.clip.keyframes?.[prop];
  const i = llista?.findIndex((k) => Math.abs(k.t - tRel) < 1 / 60) ?? -1;
  if (!f || !llista || i < 0) return e0;
  const k0 = llista[i];
  const nou: Keyframe = typeof corba === "string" ? { t: k0.t, v: k0.v, interp: corba } : { t: k0.t, v: k0.v, interp: "bezier", bezier: [clamp(corba[0], 0, 1), clamp(corba[1], -2, 3), clamp(corba[2], 0, 1), clamp(corba[3], -2, 3)].map((x) => Math.round(x * 1000) / 1000) as CorbaBezier };
  if (JSON.stringify(nou) === JSON.stringify({ t: k0.t, v: k0.v, interp: k0.interp, ...(k0.bezier ? { bezier: k0.bezier } : {}) })) return e0;
  return actualitzaClip(e0, clipId, (c) => {
    const l = c.keyframes![prop];
    l[i] = nou;
  });
}

/** Aplica la mateixa corba a tots els fotogrames clau de totes les propietats del clip */
export function posaEasingClip(e0: Edicio, clipId: string, corba: CorbaBezier | Interpolacio, props?: string[]): Edicio {
  const f = trobaClip(e0, clipId);
  if (!f?.clip.keyframes) return e0;
  let e = e0;
  for (const [prop, l] of Object.entries(f.clip.keyframes)) {
    if (props && !props.includes(prop)) continue;
    for (const k of l.slice(0, -1)) e = posaEasingKeyframe(e, clipId, prop, k.t, corba);
  }
  return e;
}

// ═══ C7 · Camins de moviment ═══════════════════════════════════════════════════

/** Interpolació espacial de la posició: «lineal» (rectes) o «corba» (Bézier amb nanses) */
export function posaCamiClip(e0: Edicio, clipId: string, cami: "lineal" | "corba"): Edicio {
  const f = trobaClip(e0, clipId);
  if (!f || !(f.clip.tipus === "video" || f.clip.tipus === "imatge" || f.clip.tipus === "fotograma" || f.clip.tipus === "capa" || f.clip.tipus === "sequencia" || f.clip.tipus === "multicam")) return e0;
  const c = f.clip as Clip & { cami?: "lineal" | "corba" };
  if ((c.cami ?? "lineal") === cami) return e0;
  return actualitzaClip(e0, clipId, (x) => {
    const y = x as Clip & { cami?: "lineal" | "corba" };
    if (cami === "corba") y.cami = "corba";
    else delete y.cami;
  });
}

/** Posa (o treu, amb null) les nanses del node del camí a `tNode` */
export function posaNansaCami(e0: Edicio, clipId: string, tNode: number, nansa: { ent?: [number, number] | null; sor?: [number, number] | null } | null, simetrica = true): Edicio {
  const f = trobaClip(e0, clipId);
  if (!f) return e0;
  const actuals = nansesDe(f.clip).filter((h) => Math.abs(h.t - tNode) >= 1e-3);
  let nova: NansaCami | null = null;
  if (nansa) {
    const r = (v: [number, number] | null | undefined) => (v ? ([Math.round(v[0] * 10000) / 10000, Math.round(v[1] * 10000) / 10000] as [number, number]) : null);
    let ent = r(nansa.ent);
    let sor = r(nansa.sor);
    if (simetrica) {
      if (sor && !nansa.ent) ent = [-sor[0], -sor[1]];
      if (ent && !nansa.sor) sor = [-ent[0], -ent[1]];
    }
    nova = { t: r3(tNode), ent, sor };
  }
  const llista = nova ? [...actuals, nova].sort((a, b) => a.t - b.t) : actuals;
  return actualitzaClip(e0, clipId, (c) => {
    if (llista.length) c.ext = { ...(c.ext ?? {}), [CLAU_NANSES]: llista };
    else if (c.ext) {
      delete c.ext[CLAU_NANSES];
      if (!Object.keys(c.ext).length) delete c.ext;
    }
  });
}

/** Mou el node del camí a `tNode` (fotogrames clau de x i y) */
export function mouNodeCami(e0: Edicio, clipId: string, tNode: number, x: number, y: number): Edicio {
  const f = trobaClip(e0, clipId);
  if (!f || !("transform" in f.clip)) return e0;
  return actualitzaClip(e0, clipId, (c) => {
    c.keyframes ??= {};
    for (const [prop, v] of [["x", x], ["y", y]] as const) {
      const l = (c.keyframes[prop] ??= []);
      const k = l.find((kk) => Math.abs(kk.t - tNode) < 1 / 60);
      if (k) k.v = Math.round(v * 10000) / 10000;
      else {
        l.push({ t: r3(tNode), v: Math.round(v * 10000) / 10000, interp: "lineal" });
        l.sort((a, b) => a.t - b.t);
      }
    }
  });
}

// ═══ C5 · Seguiment manual assistit ════════════════════════════════════════════

/** Crea un seguiment sobre un clip (temps relatiu a aquest clip) */
export function creaSeguiment(e0: Edicio, clipId: string, nom?: string): { e: Edicio; id: string | null } {
  if (!trobaClip(e0, clipId) || (e0.seguiments?.length ?? 0) >= 20) return { e: e0, id: null };
  const id = nouId("sg");
  const e = muta(e0, (x) => {
    (x.seguiments ??= []).push({ id, nom: nom ?? `Seguiment ${(x.seguiments?.length ?? 0) + 1}`, clipId, punts: [] });
  });
  return { e, id };
}

export function renomenaSeguiment(e0: Edicio, id: string, nom: string): Edicio {
  if (!e0.seguiments?.some((s) => s.id === id)) return e0;
  return muta(e0, (e) => {
    e.seguiments!.find((s) => s.id === id)!.nom = nom.slice(0, 80);
  });
}

/** Posa (o substitueix) el punt del seguiment a l'instant `t` (relatiu al clip seguit) */
export function posaPuntSeguiment(e0: Edicio, id: string, t: number, x: number, y: number, escala?: number): Edicio {
  const s = e0.seguiments?.find((q) => q.id === id);
  if (!s) return e0;
  const tt = r3(Math.max(0, t));
  const ja = s.punts.find((p) => Math.abs(p.t - tt) < 1 / 120);
  const punt = { t: tt, x: Math.round(clamp(x, -1, 2) * 10000) / 10000, y: Math.round(clamp(y, -1, 2) * 10000) / 10000, ...(escala != null ? { escala: clamp(escala, 0.05, 8) } : {}) };
  if (ja && ja.x === punt.x && ja.y === punt.y && ja.escala === punt.escala) return e0;
  return muta(e0, (e) => {
    const q = e.seguiments!.find((z) => z.id === id)!;
    q.punts = [...q.punts.filter((p) => Math.abs(p.t - tt) >= 1 / 120), punt].sort((a, b) => a.t - b.t).slice(0, 2000);
  });
}

export function treuPuntSeguiment(e0: Edicio, id: string, t: number): Edicio {
  const s = e0.seguiments?.find((q) => q.id === id);
  if (!s || !s.punts.some((p) => Math.abs(p.t - t) < 1 / 120)) return e0;
  return muta(e0, (e) => {
    const q = e.seguiments!.find((z) => z.id === id)!;
    q.punts = q.punts.filter((p) => Math.abs(p.t - t) >= 1 / 120);
  });
}

/** Elimina un seguiment i desvincula els clips i màscares que el seguien */
export function eliminaSeguiment(e0: Edicio, id: string): Edicio {
  if (!e0.seguiments?.some((s) => s.id === id)) return e0;
  return muta(e0, (e) => {
    e.seguiments = e.seguiments!.filter((s) => s.id !== id);
    if (!e.seguiments.length) delete e.seguiments;
    for (const p of e.pistes)
      for (const c of clipsDe(p)) {
        if ("seguiment" in c && c.seguiment?.seguimentId === id) c.seguiment = null;
        const ext = c.ext;
        if (!ext) continue;
        if ((ext[CLAU_SEGUIMENT] as { seguimentId?: string } | undefined)?.seguimentId === id) delete ext[CLAU_SEGUIMENT];
        const vm = vinclesMascares(c).filter((v) => v.seguimentId !== id);
        if (vm.length) ext[CLAU_SEGUIMENT_MASCARES] = vm;
        else delete ext[CLAU_SEGUIMENT_MASCARES];
        if (!Object.keys(ext).length) delete c.ext;
      }
  });
}

/** Posició base (normalitzada) del clip al temps relatiu, sense fotogrames clau */
function posicioClip(c: Clip): { x: number; y: number } | null {
  if ("transform" in c && c.transform && typeof (c.transform as { x?: number }).x === "number") return { x: (c.transform as { x: number }).x, y: (c.transform as { y: number }).y };
  return null;
}

/**
 * Vincula la posició d'un clip al seguiment (null = desvincula). El
 * desplaçament per defecte manté el clip on és a l'instant `tLinia`.
 */
export function vinculaSeguiment(e0: Edicio, clipId: string, seguimentId: string | null, opcions: { tLinia?: number; escala?: boolean } = {}): Edicio {
  const f = trobaClip(e0, clipId);
  if (!f) return e0;
  const c = f.clip;
  const visual = c.tipus === "video" || c.tipus === "imatge" || c.tipus === "fotograma" || c.tipus === "sequencia" || c.tipus === "multicam" || c.tipus === "capa";
  if (!seguimentId) {
    const te = (visual && "seguiment" in c && c.seguiment) || c.ext?.[CLAU_SEGUIMENT];
    if (!te) return e0;
    return actualitzaClip(e0, clipId, (x) => {
      if ("seguiment" in x) x.seguiment = null;
      if (x.ext) {
        delete x.ext[CLAU_SEGUIMENT];
        if (!Object.keys(x.ext).length) delete x.ext;
      }
    });
  }
  const s = e0.seguiments?.find((q) => q.id === seguimentId);
  const pos = posicioClip(c);
  if (!s || !pos || !s.punts.length) return e0;
  const seguit = trobaClip(e0, s.clipId)?.clip;
  const tL = opcions.tLinia ?? c.inici;
  const p = puntSeguiment(s, tL - (seguit?.inici ?? 0))!;
  const vincle = { seguimentId, dx: Math.round(clamp(pos.x - p.x, -2, 2) * 10000) / 10000, dy: Math.round(clamp(pos.y - p.y, -2, 2) * 10000) / 10000, ...(opcions.escala ? { escala: true } : {}) };
  return actualitzaClip(e0, clipId, (x) => {
    if (visual && "transform" in x) (x as ClipVisual & { seguiment?: unknown }).seguiment = vincle;
    else x.ext = { ...(x.ext ?? {}), [CLAU_SEGUIMENT]: vincle };
  });
}

/** Vincula el centre d'una màscara del clip (difuminat, pixelat…) al seguiment */
export function vinculaMascaraSeguiment(e0: Edicio, clipId: string, mascaraId: string, seguimentId: string | null, opcions: { tLinia?: number } = {}): Edicio {
  const f = trobaClip(e0, clipId);
  if (!f || !("mascares" in f.clip) || !f.clip.mascares?.some((m) => m.id === mascaraId)) return e0;
  const m = f.clip.mascares.find((x) => x.id === mascaraId)!;
  const actuals = vinclesMascares(f.clip).filter((v) => v.mascaraId !== mascaraId);
  let nou: VincleMascara | null = null;
  if (seguimentId) {
    const s = e0.seguiments?.find((q) => q.id === seguimentId);
    if (!s || !s.punts.length) return e0;
    const seguit = trobaClip(e0, s.clipId)?.clip;
    const p = puntSeguiment(s, (opcions.tLinia ?? f.clip.inici) - (seguit?.inici ?? 0))!;
    nou = { mascaraId, seguimentId, dx: Math.round(clamp(m.cx - p.x, -2, 2) * 10000) / 10000, dy: Math.round(clamp(m.cy - p.y, -2, 2) * 10000) / 10000 };
  } else if (actuals.length === vinclesMascares(f.clip).length) return e0;
  const llista = nou ? [...actuals, nou] : actuals;
  return actualitzaClip(e0, clipId, (x) => {
    if (llista.length) x.ext = { ...(x.ext ?? {}), [CLAU_SEGUIMENT_MASCARES]: llista };
    else if (x.ext) {
      delete x.ext[CLAU_SEGUIMENT_MASCARES];
      if (!Object.keys(x.ext).length) delete x.ext;
    }
  });
}

// ═══ C13 · Congelat amb zoom i destacats ═══════════════════════════════════════

export type FormaDestacat = "cercle" | "rectangle" | "subratllat";

export interface OpcionsCongelaZoom {
  format: FormatClip;
  /** durada del fotograma congelat (s) */
  durada?: number;
  /** escala final del zoom (1..4) */
  zoom?: number;
  /** punt d'interès (normalitzat a la sortida) on s'apropa el zoom */
  punt?: { x: number; y: number };
  /** temps de l'apropament (s) */
  tempsZoom?: number;
  destacat?: { forma: FormaDestacat; color?: string; w?: number; h?: number; gruix?: number } | null;
}

/**
 * Congela el fotograma al capçal (C13): divideix el clip, hi insereix un
 * fotograma congelat amb un zoom animat cap al punt i, opcionalment, una capa
 * «forma» de destacat (cercle, rectangle o subratllat) animada al punt.
 */
export function congelaAmbZoom(e0: Edicio, clipId: string, t: number, op: OpcionsCongelaZoom): { e: Edicio; fotogramaId: string | null; destacatId: string | null } {
  const f = trobaClip(e0, clipId);
  if (!f || f.clip.tipus !== "video" || !f.clip.recursId || f.pista.bloquejada) return { e: e0, fotogramaId: null, destacatId: null };
  const c = f.clip;
  const durada = clamp(op.durada ?? 3, 0.5, 30);
  const zoom = clamp(op.zoom ?? 1.6, 1, 4);
  const tz = clamp(op.tempsZoom ?? 0.6, 0, durada);
  const punt = op.punt ?? { x: 0.5, y: 0.5 };
  const tRecurs = r3(tRecursDe(c, t));
  const base = c.transform;
  // El punt s'apropa al centre: posició = 0,5 − (punt − centre del clip) × zoom
  const xf = clamp(0.5 - (punt.x - base.x) * zoom, -1, 2);
  const yf = clamp(0.5 - (punt.y - base.y) * zoom, -1, 2);
  const kf = (a: number, b: number): Keyframe[] => (tz > 0 ? [{ t: 0, v: a, interp: "bezier", bezier: [0.42, 0, 0.58, 1] }, { t: r3(tz), v: Math.round(b * 10000) / 10000, interp: "lineal" }] : [{ t: 0, v: Math.round(b * 10000) / 10000, interp: "lineal" }]);
  const fot = {
    id: nouId("c"),
    tipus: "fotograma" as const,
    inici: r3(t),
    recursId: c.recursId!,
    tRecurs,
    durada: r3(durada),
    transform: clona(base),
    ...(c.encaix ? { encaix: clona(c.encaix) } : {}),
    efectes: clona(c.efectes),
    mascares: clona(c.mascares),
    keyframes: zoom > 1.001 ? { escala: kf(base.escala, base.escala * zoom), x: kf(base.x, xf), y: kf(base.y, yf) } : undefined,
    nom: "Congelat",
  };
  if (!fot.keyframes) delete fot.keyframes;
  let e: Edicio;
  if (esPrincipal(f.pista)) {
    const { e: e1, nous } = divideixClip(e0, clipId, t);
    e = muta(e1, (x) => {
      const p = pistaPrincipal(x)!;
      const idx = nous.length ? p.clips.findIndex((k) => k.id === nous[0]) : p.clips.findIndex((k) => k.id === clipId) + 1;
      p.clips.splice(idx, 0, fot);
    });
  } else e = insereixAmbRipple(e0, fot, { pistaId: f.pista.id, t });
  let destacatId: string | null = null;
  if (op.destacat) {
    const d = op.destacat;
    const k = 1 / escalaFormat(op.format);
    const { h: H } = FORMATS[op.format];
    const forma = d.forma === "cercle" ? "el·lipse" : "rectangle";
    const w = d.w ?? (d.forma === "subratllat" ? 420 : 360) * (1 / k);
    const h = d.h ?? (d.forma === "subratllat" ? 14 : d.forma === "cercle" ? 360 : 240) * (1 / k);
    const color = d.color ?? "#FACC15";
    const props = {
      ...capaForma.defecte(op.format),
      forma,
      w: Math.round(w),
      h: Math.round(h),
      farciment: d.forma === "subratllat" ? color : null,
      opacitatFarciment: 1,
      contorn: d.forma === "subratllat" ? null : color,
      gruix: d.forma === "subratllat" ? 0 : d.gruix ?? 10,
      radi: d.forma === "rectangle" ? 12 : d.forma === "subratllat" ? 7 : 0,
    };
    // El punt es veu al centre del quadre al final del zoom
    const yPunt = zoom > 1.001 ? 0.5 : punt.y;
    const xPunt = zoom > 1.001 ? 0.5 : punt.x;
    const capa: ClipCapa = {
      id: nouId("c"),
      tipus: "capa",
      capa: "forma",
      inici: r3(t + tz),
      durada: r3(Math.max(DURADA_MIN, durada - tz)),
      transform: { x: xPunt, y: d.forma === "subratllat" ? Math.min(1, yPunt + (h / H) * 2 + 0.03) : yPunt, escala: 1, rotacio: 0, opacitat: 1, retall: { dalt: 0, baix: 0, esquerra: 0, dreta: 0 }, mirallH: false, mirallV: false },
      props,
      animEntrada: { id: d.forma === "subratllat" ? "llisca-e" : "pop", durada: 0.35 },
      animSortida: { id: "fosa", durada: 0.25 },
      nom: d.forma === "cercle" ? "Destacat (cercle)" : d.forma === "rectangle" ? "Destacat (rectangle)" : "Destacat (subratllat)",
    };
    let pistaId = e.pistes.filter((p) => p.tipus === "grafics" && !p.bloquejada && !clipsDe(p).some((x) => x.inici < capa.inici + capa.durada - EPS && fiClip(x) > capa.inici + EPS)).at(-1)?.id ?? null;
    if (!pistaId) {
      const r = afegeixPista(e, "grafics", { nom: "Destacats" });
      e = r.e;
      pistaId = r.pistaId;
    }
    if (pistaId) {
      const e2 = insereixClip(e, capa, { pistaId, t: capa.inici });
      if (e2 !== e) {
        e = e2;
        destacatId = capa.id;
      }
    }
  }
  return { e, fotogramaId: fot.id, destacatId };
}

// ═══ C14 · Pantalla dividida de 2, 3 i 4 ═══════════════════════════════════════

export interface OpcionsDividida {
  format: FormatClip;
  /** separació entre panells (px de referència) */
  separacio?: number;
  /** marge exterior (px de referència) */
  marge?: number;
  vora?: Vora | null;
  /** entrada animada: els panells hi entren lliscant i la vora creix (0 = sense) */
  animacio?: number;
}

/**
 * Col·loca 2-4 clips visuals en una plantilla de pantalla dividida: el primer
 * es queda (a la principal o a la seva pista) i la resta van a superposicions
 * diferents, tots a l'inici del primer i retallats per omplir la caixa.
 */
export function aplicaPantallaDividida(e0: Edicio, ids: string[], plantillaId: string, midaRecurs: (recursId: string | null) => { w: number; h: number }, op: OpcionsDividida): Edicio {
  const pl = plantillaDividida(plantillaId);
  if (!pl) return e0;
  const usats = ids.filter((id) => {
    const c = trobaClip(e0, id)?.clip;
    return !!c && (c.tipus === "video" || c.tipus === "imatge" || c.tipus === "fotograma" || c.tipus === "sequencia");
  }).slice(0, pl.panells);
  if (usats.length < 2) return e0;
  const caixes = caixesAmbSeparacio(pl, op.format, op.separacio ?? 0, op.marge ?? 0);
  const primer = trobaClip(e0, usats[0])!;
  const t0 = primer.clip.inici;
  let e = e0;
  // Una pista de vídeo diferent per a cada panell (per sobre de la del primer)
  let anterior = primer.pista.id;
  for (const id of usats.slice(1)) {
    const idxAnt = e.pistes.findIndex((p) => p.id === anterior);
    const dur = duradaClip(trobaClip(e, id)!.clip);
    let desti = e.pistes.find((p, i) => i > idxAnt && p.tipus === "video" && !p.bloquejada && (clipsDe(p).every((c) => c.id === id || c.inici >= t0 + dur - EPS || fiClip(c) <= t0 + EPS)));
    if (!desti) {
      const r = afegeixPista(e, "video", { despresDe: anterior });
      if (!r.pistaId) return e0;
      e = r.e;
      desti = pistaPerId(e, r.pistaId)!;
    }
    const destiId = desti.id;
    const f = trobaClip(e, id)!;
    e = muta(e, (x) => {
      const src = pistaPerId(x, f.pista.id)!;
      const c = clipsDe(src).find((k) => k.id === id)!;
      (src as { clips: Clip[] }).clips = clipsDe(src).filter((k) => k.id !== id);
      c.inici = t0;
      (pistaPerId(x, destiId)!.clips as Clip[]).push(c);
    });
    anterior = destiId;
  }
  const anim = Math.max(0, op.animacio ?? 0);
  return muta(e, (x) => {
    usats.forEach((id, i) => {
      const c = trobaClip(x, id)?.clip;
      if (!c || !("transform" in c)) return;
      const mida = midaRecurs("recursId" in c ? (c.recursId as string | null) : null);
      const tr = transformPerCaixa(caixes[i], mida.w, mida.h, op.format);
      const v = c as ClipVisual & { transform: { x: number; y: number; escala: number; retall: { dalt: number; baix: number; esquerra: number; dreta: number } } };
      v.transform = { ...v.transform, ...tr };
      if (c.tipus !== "fotograma" && "ajust" in c) (c as { ajust?: string }).ajust = "contenir";
      if (c.tipus === "fotograma" || c.tipus === "video" || c.tipus === "imatge" || c.tipus === "sequencia") {
        if (op.vora) (c as ClipVisual & { vora?: Vora | null }).vora = { ...op.vora };
        else delete (c as { vora?: unknown }).vora;
      }
      c.keyframes ??= {};
      for (const p of ["x", "y", "escala", "vora:gruix"]) delete c.keyframes[p];
      if (anim > 0) {
        // Entra lliscant des del costat més proper i la vora creix
        const b = caixes[i];
        const dx = b.cx < 0.5 - 1e-3 ? -1 : b.cx > 0.5 + 1e-3 ? 1 : 0;
        const dy = dx === 0 ? (b.cy < 0.5 ? -1 : 1) : 0;
        const ease: CorbaBezier = [0.16, 1, 0.3, 1];
        if (dx) c.keyframes.x = [{ t: 0, v: Math.round((tr.x + dx * (b.w + 0.05)) * 10000) / 10000, interp: "bezier", bezier: ease }, { t: r3(anim), v: tr.x, interp: "lineal" }];
        if (dy) c.keyframes.y = [{ t: 0, v: Math.round((tr.y + dy * (b.h + 0.05)) * 10000) / 10000, interp: "bezier", bezier: ease }, { t: r3(anim), v: tr.y, interp: "lineal" }];
        if (op.vora && op.vora.gruix > 0) c.keyframes["vora:gruix"] = [{ t: 0, v: 0, interp: "suau" }, { t: r3(anim), v: op.vora.gruix, interp: "lineal" }];
      }
      if (!Object.keys(c.keyframes).length) delete c.keyframes;
    });
  });
}

/** Clips de la selecció que admeten pantalla dividida */
export function clipsDividibles(e: Edicio, ids: string[]): ClipAmbTram[] | Clip[] {
  return ids.map((id) => trobaClip(e, id)?.clip).filter((c): c is Clip => !!c && (c.tipus === "video" || c.tipus === "imatge" || c.tipus === "fotograma" || c.tipus === "sequencia"));
}
