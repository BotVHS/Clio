/**
 * Accions d'edició del grup «text» — paquet P1 (A1-A8 edició per text, C11
 * multicàmera, C12 plans, D4 sincronització). Reducers purs (vegeu
 * ./comuns.ts): edició nova i normalitzada, o la mateixa referència si no hi
 * ha res a fer. ./index.ts les reexporta.
 */

import { generarLinies, nouId, paraulesDelRang, type SegmentContext } from "../base";
import { divideixClip, indexInsercio, type LimitsDe } from "../accions-edicio";
import {
  LIMITS_EDICIO,
  LIMITS_EDICIO_V3,
  audioDeClipDefecte,
  desaVistaSequencia,
  esClipAmbTram,
  nouClipVideo,
  normalitzaEdicio,
  normalitzaDesDe,
  pistaPrincipal,
  totsElsClips,
  transformDefecte,
  trobaClip,
  trobaSequencia,
  vistaSequencia,
  type AngleMulticam,
  type Clip,
  type ClipAmbTram,
  type ClipMulticam,
  type ClipVideo,
  type Edicio,
  type Keyframe,
  type Keyframes,
  type LiniaSubtitolV2,
  type Pista,
  type PistaVideo,
} from "../edicio";
import { avaluaKeyframes, duradaClip, fiClip, tLiniaDe } from "../temps";
import { CLAU_CROSSES, detectaCrosses, llistaCrosses } from "../text/crosses";
import { liniaCorregida, registraCorreccio } from "../text/correccions";
import { paraulesDelClip, tramsDeParaules, type Transcripcions } from "../text/paraules";
import { silencisDelTram } from "../text/silencis";
import { clona, muta, r3 } from "./comuns";
import { creaSequencia } from "./sequencies";

/** Durada mínima d'un tros que es conserva (s de línia de temps) */
const MIN_TROS = 0.1;
/** Fosa curta als talls interns (evita clics a l'àudio) */
const FOSA_TALL = 0.02;
const EPS = 1e-3;

type ClipTram = ClipAmbTram;

function clipsDe(p: Pista): Clip[] {
  return p.clips as Clip[];
}

function fusiona(iv: Array<[number, number]>): Array<[number, number]> {
  const o = iv.filter(([a, b]) => b - a > EPS).map(([a, b]) => [a, b] as [number, number]).sort((x, y) => x[0] - y[0]);
  const out: Array<[number, number]> = [];
  for (const [a, b] of o) {
    const p = out[out.length - 1];
    if (p && a <= p[1] + EPS) p[1] = Math.max(p[1], b);
    else out.push([a, b]);
  }
  return out;
}

/** Complement de `treure` dins de [0, d], sense trossos de menys de MIN_TROS */
function trossosQueEsConserven(d: number, treure: Array<[number, number]>): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  let cur = 0;
  for (const [a, b] of fusiona(treure)) {
    if (a > cur) out.push([cur, Math.min(a, d)]);
    cur = Math.max(cur, b);
  }
  if (cur < d) out.push([cur, d]);
  return out.filter(([a, b]) => b - a >= MIN_TROS - EPS);
}

/** Fotogrames clau d'un clip retallats a [s, f] (relatius) i rebasats a 0 */
export function retallaKeyframes(kfs: Keyframes | undefined, s: number, f: number): Keyframes | undefined {
  if (!kfs) return undefined;
  const out: Keyframes = {};
  for (const [prop, llista] of Object.entries(kfs)) {
    if (!llista.length) continue;
    if (llista.length === 1) {
      out[prop] = [{ ...llista[0], t: 0 }];
      continue;
    }
    const interpA = (t: number) => {
      let i: Keyframe["interp"] = llista[0].interp;
      for (const k of llista) if (k.t <= t + EPS) i = k.interp;
      return i;
    };
    const nova: Keyframe[] = [{ t: 0, v: avaluaKeyframes(llista, s, llista[0].v), interp: interpA(s) }];
    for (const k of llista) if (k.t > s + EPS && k.t < f - EPS) nova.push({ ...k, t: r3(k.t - s) });
    nova.push({ t: r3(f - s), v: avaluaKeyframes(llista, f, llista[0].v), interp: "lineal" });
    out[prop] = nova;
  }
  return Object.keys(out).length ? out : undefined;
}

/** Desplaçament d'un instant de línia de temps quan es treuen els intervals `R` (ordenats, absoluts) */
function mapaTemps(R: Array<[number, number]>): (t: number) => number {
  return (t) => {
    let d = 0;
    for (const [s, f] of R) {
      if (f <= t + EPS) d += f - s;
      else if (s < t) d += t - s;
    }
    return r3(Math.max(0, t - d));
  };
}

/**
 * Treu de la línia de temps els intervals RELATIUS `rel` (s des de l'inici)
 * d'un clip amb tram i dels seus enllaçats (grupId). Muta `e`.
 */
function treuDeClip(e: Edicio, clipId: string, rel: Array<[number, number]>, arrossega: boolean): void {
  const f = trobaClip(e, clipId);
  if (!f || !esClipAmbTram(f.clip) || f.pista.bloquejada) return;
  const c = f.clip;
  const d = duradaClip(c);
  const conservar = trossosQueEsConserven(d, rel.map(([a, b]) => [Math.max(0, a), Math.min(d, b)] as [number, number]));
  // Intervals relatius que realment es treuen (complement del que es conserva)
  const treure: Array<[number, number]> = [];
  let cur = 0;
  for (const [a, b] of conservar) {
    if (a - cur > EPS) treure.push([cur, a]);
    cur = b;
  }
  if (d - cur > EPS) treure.push([cur, d]);
  if (!treure.length) return;
  const R = treure.map(([a, b]) => [r3(c.inici + a), r3(c.inici + b)] as [number, number]);

  const membres: Array<{ clip: ClipTram; pista: Pista }> = [];
  for (const p of e.pistes) for (const x of clipsDe(p)) if ((x.id === c.id || (c.grupId && x.grupId === c.grupId)) && esClipAmbTram(x) && !p.bloquejada) membres.push({ clip: x, pista: p });
  const ids = new Set(membres.map((m) => m.clip.id));
  const grupsNous: string[] = [];
  const reanomena = new Map<string, string>();
  const novesLinies: LiniaSubtitolV2[] = [];
  const liniesFora = new Set<string>();

  for (const { clip: m, pista } of membres) {
    const dm = duradaClip(m);
    const desp = m.inici - c.inici;
    const relM: Array<[number, number]> = treure.map(([a, b]) => [a - desp, b - desp] as [number, number]).filter(([a, b]) => b > 0 && a < dm);
    const keep = trossosQueEsConserven(dm, relM);
    const v = m.velocitat || 1;
    const principal = pista.tipus === "video" && pista.principal;
    const peces: ClipTram[] = keep.map(([s, fi], k) => {
      const p = clona(m);
      if (k > 0) {
        p.id = nouId("c");
        if (m.grupId) p.grupId = grupsNous[k] ??= nouId("g");
      }
      p.entrada = r3(m.entrada + s * v);
      p.sortida = r3(m.entrada + fi * v);
      const kf = retallaKeyframes(m.keyframes, s, fi);
      if (kf) p.keyframes = kf;
      else delete p.keyframes;
      if ("audio" in p && "audio" in m) {
        p.audio = { ...p.audio, fosaEntrada: k === 0 && s < EPS ? m.audio.fosaEntrada : FOSA_TALL, fosaSortida: k === keep.length - 1 && dm - fi < EPS ? m.audio.fosaSortida : FOSA_TALL };
      }
      if (k > 0 && "animEntrada" in p) (p as { animEntrada?: unknown }).animEntrada = null;
      if (k < keep.length - 1 && "animSortida" in p) (p as { animSortida?: unknown }).animSortida = null;
      return p;
    });
    // Posició: a la principal la deriva la normalització; a les lliures, contigus des de l'inici
    if (!principal) {
      let t = m.inici + (keep[0]?.[0] ?? 0);
      for (const p of peces) {
        p.inici = r3(t);
        t += duradaClip(p);
      }
    }
    const llista = clipsDe(pista);
    const idx = llista.findIndex((x) => x.id === m.id);
    llista.splice(idx, 1, ...peces);
    if (!arrossega && !principal) {
      const tret = dm - peces.reduce((s, p) => s + duradaClip(p), 0);
      const fiOrig = m.inici + dm;
      for (const x of llista) if (!peces.includes(x as ClipTram) && x.inici >= fiOrig - EPS) x.inici = r3(x.inici - tret);
    }
    // Transicions i subtítols lligats
    const ultim = peces[peces.length - 1];
    if (ultim && ultim.id !== m.id) reanomena.set(m.id, ultim.id);
    if (!peces.length) reanomena.set(m.id, "");
    for (const l of e.subtitols.linies) {
      if (l.clipId !== m.id) continue;
      let primera = true;
      for (const p of peces) {
        const a = Math.max(l.inici, p.entrada);
        const b = Math.min(l.fi, p.sortida);
        if (b - a <= 0.05) continue;
        const paraules = l.paraules?.filter((w) => (w.inici + w.fi) / 2 >= p.entrada && (w.inici + w.fi) / 2 <= p.sortida);
        if (l.paraules?.length && !paraules?.length) continue;
        const text = paraules && l.paraules && paraules.length < l.paraules.length ? paraules.map((w) => w.t).join(" ") : l.text;
        const nova: LiniaSubtitolV2 = { ...clona(l), id: primera ? l.id : nouId("l"), clipId: p.id, inici: r3(a), fi: r3(b), text, ...(paraules ? { paraules } : {}) };
        novesLinies.push(nova);
        primera = false;
      }
      liniesFora.add(l.id);
    }
  }

  e.subtitols.linies = [...e.subtitols.linies.filter((l) => !liniesFora.has(l.id)), ...novesLinies].sort((a, b) => a.inici - b.inici);
  e.transicions = e.transicions
    .map((t) => {
      const a = reanomena.get(t.clipA);
      return a === undefined ? t : a ? { ...t, clipA: a } : null;
    })
    .filter((t): t is NonNullable<typeof t> => !!t && reanomena.get(t.clipB) !== "");

  if (arrossega) {
    const mapa = mapaTemps(R);
    for (const p of e.pistes) {
      if (p.tipus === "video" && p.principal) continue;
      for (const x of clipsDe(p)) if (!ids.has(x.id) && !p.bloquejada && x.inici > R[0][0] - EPS) x.inici = mapa(x.inici);
    }
    e.marcadors = e.marcadors.map((mk) => (mk.t > R[0][0] - EPS ? { ...mk, t: mapa(mk.t) } : mk));
    e.subtitols.linies = e.subtitols.linies.map((l) => (l.clipId ? l : { ...l, inici: mapa(l.inici), fi: Math.max(mapa(l.inici) + 0.1, mapa(l.fi)) }));
  }
}

export interface OpcionsTreuTrams {
  /**
   * Desplaça també la resta de pistes (gràfics, música, superposicions),
   * els marcadors i els subtítols lliures perquè quedin al lloc (defecte: sí).
   */
  arrossega?: boolean;
}

/**
 * A1/A2/A3 · Treu trams (temps del RECURS) dels clips indicats: cada clip es
 * divideix en els trossos que es conserven (el primer manté l'id) i la
 * principal es tanca sola. Els clips enllaçats es tallen igual; els subtítols
 * lligats es reparteixen pels trossos. Clips amb revers o rampa: s'ignoren.
 */
export function treuTrams(e0: Edicio, perClip: Record<string, Array<[number, number]>>, op: OpcionsTreuTrams = {}): Edicio {
  const arrossega = op.arrossega ?? true;
  const objectius: Array<{ id: string; inici: number; rel: Array<[number, number]> }> = [];
  for (const [id, trams] of Object.entries(perClip)) {
    const f = trobaClip(e0, id);
    if (!f || !esClipAmbTram(f.clip) || f.pista.bloquejada || f.clip.revers || (f.clip.rampa && f.clip.rampa.length >= 2)) continue;
    const c = f.clip;
    const v = c.velocitat || 1;
    const rel = fusiona(trams.map(([a, b]) => [(Math.max(a, c.entrada) - c.entrada) / v, (Math.min(b, c.sortida) - c.entrada) / v] as [number, number]));
    if (rel.length) objectius.push({ id, inici: c.inici, rel });
  }
  if (!objectius.length) return e0;
  const e = clona(e0);
  // De l'últim al primer: els talls posteriors no mouen els anteriors
  objectius.sort((a, b) => b.inici - a.inici);
  for (const o of objectius) treuDeClip(e, o.id, o.rel, arrossega);
  const n = normalitzaDesDe(e0, e);
  return JSON.stringify(n) === JSON.stringify(e0) ? e0 : n;
}

// ─── A1 · Edició per text ─────────────────────────────────────────────────────

/** Esborra paraules (índexs de les paraules de cada clip, temps del recurs) */
export function eliminaParaules(e0: Edicio, perClip: Record<string, { paraules: Array<{ inici: number; fi: number }>; esborra: number[] }>, op: OpcionsTreuTrams = {}): Edicio {
  const trams: Record<string, Array<[number, number]>> = {};
  for (const [id, x] of Object.entries(perClip)) {
    const f = trobaClip(e0, id);
    if (!f || !esClipAmbTram(f.clip) || !x.esborra.length) continue;
    trams[id] = tramsDeParaules(f.clip, x.paraules, x.esborra);
  }
  return treuTrams(e0, trams, op);
}

/** Reordena els clips de la pista principal (`ordre`: tots els ids, en l'ordre nou) */
export function reordenaFrases(e0: Edicio, ordre: string[]): Edicio {
  const p = pistaPrincipal(e0);
  if (!p || p.bloquejada) return e0;
  const actuals = p.clips.map((c) => c.id);
  if (ordre.length !== actuals.length || new Set(ordre).size !== ordre.length || !ordre.every((id) => actuals.includes(id))) return e0;
  if (ordre.every((id, i) => id === actuals[i])) return e0;
  return muta(e0, (e) => {
    const pp = pistaPrincipal(e)!;
    const per = new Map(pp.clips.map((c) => [c.id, c]));
    pp.clips = ordre.map((id) => per.get(id)!);
  });
}

/**
 * Separa el tram [a, b] (temps del recurs) d'un clip en un clip propi.
 * Retorna l'id del clip del tram (null si no s'ha pogut).
 */
export function separaFrase(e0: Edicio, clipId: string, a: number, b: number): { e: Edicio; id: string | null } {
  const f = trobaClip(e0, clipId);
  if (!f || !esClipAmbTram(f.clip) || f.clip.revers) return { e: e0, id: null };
  let e = e0;
  let id = clipId;
  const c = f.clip;
  if (b < c.sortida - 0.05) e = divideixClip(e, clipId, tLiniaDe(c, b)).e;
  if (a > c.entrada + 0.05) {
    const c2 = trobaClip(e, clipId)!.clip as ClipTram;
    const r = divideixClip(e, clipId, tLiniaDe(c2, a));
    e = r.e;
    const pista = trobaClip(e, clipId)!.pista;
    const llista = clipsDe(pista);
    id = llista[llista.findIndex((x) => x.id === clipId) + 1]?.id ?? clipId;
  }
  return { e, id };
}

/** Mou una frase (tram [a, b] d'un clip de la principal) un lloc amunt (−1) o avall (+1) */
export function mouFrase(e0: Edicio, clipId: string, a: number, b: number, dir: -1 | 1): { e: Edicio; id: string | null } {
  const s = separaFrase(e0, clipId, a, b);
  if (!s.id) return { e: e0, id: null };
  const p = pistaPrincipal(s.e);
  if (!p) return { e: e0, id: null };
  const ids = p.clips.map((c) => c.id);
  const i = ids.indexOf(s.id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= ids.length) return s.e === e0 ? { e: e0, id: null } : { e: s.e, id: s.id };
  [ids[i], ids[j]] = [ids[j], ids[i]];
  return { e: reordenaFrases(s.e, ids), id: s.id };
}

// ─── A2 · Silencis ────────────────────────────────────────────────────────────

/**
 * Treu els silencis (temps del recurs, per recurs: `detectaSilencis`) dels
 * clips de la pista principal (o dels indicats).
 */
export function treuSilencis(e0: Edicio, silencisPerRecurs: Record<string, Array<[number, number]>>, op: OpcionsTreuTrams & { clipIds?: string[] } = {}): Edicio {
  return treuTrams(e0, tramsDeSilencis(e0, silencisPerRecurs, op.clipIds), op);
}

/** Trams que `treuSilencis` trauria, per clip (per a la previsualització) */
export function tramsDeSilencis(e: Edicio, silencisPerRecurs: Record<string, Array<[number, number]>>, clipIds?: string[]): Record<string, Array<[number, number]>> {
  const ids = clipIds ? new Set(clipIds) : null;
  const out: Record<string, Array<[number, number]>> = {};
  const clips = ids ? totsElsClips(e).map((x) => x.clip).filter((c) => ids.has(c.id)) : ((pistaPrincipal(e)?.clips ?? []) as Clip[]);
  for (const c of clips) {
    if ((c.tipus !== "video" && c.tipus !== "audio") || !c.recursId) continue;
    const s = silencisPerRecurs[c.recursId];
    if (!s?.length) continue;
    const t = silencisDelTram(s, c.entrada, c.sortida);
    if (t.length) out[c.id] = t;
  }
  return out;
}

// ─── A3 · Crosses ─────────────────────────────────────────────────────────────

/** Trams de crosses per clip (principal o els indicats) amb la llista del projecte */
export function tramsDeCrosses(e: Edicio, trans: Transcripcions, clipIds?: string[]): Record<string, Array<[number, number]>> {
  const llista = llistaCrosses(e.ext);
  const ids = clipIds ? new Set(clipIds) : null;
  const clips = ids ? totsElsClips(e).map((x) => x.clip).filter((c) => ids.has(c.id)) : ((pistaPrincipal(e)?.clips ?? []) as Clip[]);
  const out: Record<string, Array<[number, number]>> = {};
  for (const c of clips) {
    const ws = paraulesDelClip(c, trans);
    if (!ws.length || !esClipAmbTram(c)) continue;
    const idx: number[] = [];
    for (const x of detectaCrosses(ws, llista)) for (let i = x.a; i <= x.b; i++) idx.push(i);
    if (idx.length) out[c.id] = tramsDeParaules(c, ws, idx);
  }
  return out;
}

export function treuCrosses(e0: Edicio, trans: Transcripcions, op: OpcionsTreuTrams & { clipIds?: string[] } = {}): Edicio {
  return treuTrams(e0, tramsDeCrosses(e0, trans, op.clipIds), op);
}

/** Desa la llista de crosses del projecte (null = la de per defecte) */
export function posaCrosses(e0: Edicio, llista: string[] | null): Edicio {
  return muta(e0, (e) => {
    const ext = { ...(e.ext ?? {}) };
    if (llista) ext[CLAU_CROSSES] = llista.map((x) => x.trim().toLowerCase()).filter(Boolean).slice(0, 100);
    else delete ext[CLAU_CROSSES];
    if (Object.keys(ext).length) e.ext = ext;
    else delete e.ext;
  });
}

// ─── A4 · Correccions ─────────────────────────────────────────────────────────

/** Corregeix el text d'una línia de subtítol i, si és d'un clip amb recurs, ho registra com a correcció */
export function corregeixLinia(e0: Edicio, liniaId: string, nouText: string): Edicio {
  const l = e0.subtitols.linies.find((x) => x.id === liniaId);
  if (!l || l.text === nouText) return e0;
  return muta(e0, (e) => {
    const i = e.subtitols.linies.findIndex((x) => x.id === liniaId);
    const ori = e.subtitols.linies[i];
    const f = ori.clipId ? trobaClip(e, ori.clipId) : null;
    const recursId = f && (f.clip.tipus === "video" || f.clip.tipus === "audio") ? f.clip.recursId : null;
    if (recursId) registraCorreccio(e, recursId, ori, nouText);
    e.subtitols.linies[i] = liniaCorregida(ori, nouText);
  });
}

/** Marca correccions com a proposades al ple */
export function marcaCorreccions(e0: Edicio, ids: string[], estat: "proposada" | "acceptada" | "rebutjada", propostaId: string | null = null): Edicio {
  const set = new Set(ids);
  if (!(e0.correccions ?? []).some((c) => set.has(c.id))) return e0;
  return muta(e0, (e) => {
    e.correccions = (e.correccions ?? []).map((c) => (set.has(c.id) ? { ...c, estat, propostaId: propostaId ?? c.propostaId ?? null } : c));
  });
}

export function treuCorreccio(e0: Edicio, id: string): Edicio {
  if (!(e0.correccions ?? []).some((c) => c.id === id)) return e0;
  return muta(e0, (e) => {
    e.correccions = (e.correccions ?? []).filter((c) => c.id !== id);
    if (!e.correccions.length) delete e.correccions;
  });
}

// ─── A5 · Importar subtítols ──────────────────────────────────────────────────

/** Afegeix línies importades (`liniesDeCues`). `substitueix`: treu primer les del mateix destí. */
export function importaSubtitols(e0: Edicio, linies: LiniaSubtitolV2[], op: { substitueix?: boolean; clipId?: string | null } = {}): Edicio {
  if (!linies.length) return e0;
  return muta(e0, (e) => {
    let resta = e.subtitols.linies;
    if (op.substitueix) resta = resta.filter((l) => (op.clipId ? l.clipId !== op.clipId : !!l.clipId));
    e.subtitols.linies = [...resta, ...linies].sort((a, b) => a.inici - b.inici).slice(0, LIMITS_EDICIO.liniesSubtitol);
    e.subtitols.activat = true;
  });
}

// ─── A7 · Muntatge de cites ───────────────────────────────────────────────────

export interface Cita {
  recursId: string;
  /** temps del recurs */
  inici: number;
  fi: number;
}

export interface OpcionsCites {
  nom?: string;
  /** «sequencia» = seqüència nova (defecte); «principal» = al final de la principal */
  desti?: "sequencia" | "principal";
  /** tipus del recurs (AUDIO → clip d'àudio a una pista de veu) */
  tipusDe?: (recursId: string) => "VIDEO" | "AUDIO" | "IMATGE" | null;
  /** transcripcions per generar els subtítols de cada cita */
  transcripcions?: Record<string, { segments: SegmentContext[] }>;
  /** marge abans i després de cada cita (s) */
  marge?: number;
}

/** Clips de les cites, en ordre, i les línies de subtítol lligades */
function clipsDeCites(e: Edicio, cites: Cita[], op: OpcionsCites): { clips: ClipVideo[]; linies: LiniaSubtitolV2[] } {
  const marge = op.marge ?? 0.15;
  const clips: ClipVideo[] = [];
  const linies: LiniaSubtitolV2[] = [];
  for (const q of cites) {
    if (!(q.fi > q.inici) || op.tipusDe?.(q.recursId) === "IMATGE") continue;
    const c = nouClipVideo(q.recursId, Math.max(0, q.inici - marge), q.fi + marge, { nom: "Cita" });
    clips.push(c);
    const segs = op.transcripcions?.[q.recursId]?.segments;
    if (segs?.length) {
      const { paraules } = paraulesDelRang(segs, c.entrada, c.sortida);
      for (const l of generarLinies(paraules, [{ inici: c.entrada, fi: c.sortida }], { maxCaractersLinia: e.subtitols.maxCaractersLinia, maxLinies: e.subtitols.maxLinies })) linies.push({ ...l, clipId: c.id });
    }
  }
  return { clips, linies };
}

/**
 * Munta les frases seleccionades (en l'ordre donat) en una SEQÜÈNCIA nova (o
 * al final de la principal), amb els subtítols generats de la transcripció.
 * Els recursos d'àudio sols no tenen imatge: es descarten a la seqüència.
 */
export function muntaCites(e0: Edicio, cites: Cita[], op: OpcionsCites = {}): { e: Edicio; sequenciaId: string | null; clipIds: string[] } {
  const filtrades = cites.filter((q) => op.tipusDe?.(q.recursId) !== "AUDIO");
  const { clips, linies } = clipsDeCites(e0, filtrades, op);
  if (!clips.length) return { e: e0, sequenciaId: null, clipIds: [] };
  if (op.desti === "principal") {
    const e = muta(e0, (x) => {
      const p = pistaPrincipal(x)!;
      p.clips.push(...clips);
      x.subtitols.linies = [...x.subtitols.linies, ...linies].sort((a, b) => a.inici - b.inici);
    });
    return { e, sequenciaId: null, clipIds: clips.map((c) => c.id) };
  }
  if ((e0.sequencies?.length ?? 0) >= LIMITS_EDICIO_V3.sequencies) return { e: e0, sequenciaId: null, clipIds: [] };
  const { e: e1, id } = creaSequencia(e0, { nom: op.nom ?? "Cites", tipus: "linia" });
  const vista = vistaSequencia(e1, id);
  const v2 = clona(vista);
  (v2.pistes.find((p) => p.tipus === "video" && p.principal) as PistaVideo).clips.push(...clips);
  v2.subtitols = { ...clona(e0.subtitols), linies, activat: e0.subtitols.activat || linies.length > 0 };
  return { e: normalitzaEdicio(desaVistaSequencia(e1, id, v2)), sequenciaId: id, clipIds: clips.map((c) => c.id) };
}

// ─── A8 · Transparència ───────────────────────────────────────────────────────

export function posaTransparencia(e0: Edicio, canvi: Partial<NonNullable<Edicio["transparencia"]>>): Edicio {
  const act = e0.transparencia ?? { marcaTalls: false, avisos: false };
  const nou = { ...act, ...canvi };
  if (nou.marcaTalls === act.marcaTalls && nou.avisos === act.avisos && e0.transparencia) return e0;
  return muta(e0, (e) => {
    e.transparencia = nou;
    const ext = { ...(e.ext ?? {}) };
    if (nou.marcaTalls) ext["p1.marca-talls"] = true;
    else delete ext["p1.marca-talls"];
    if (Object.keys(ext).length) e.ext = ext;
    else delete e.ext;
  });
}

// ─── C11 · Multicàmera ────────────────────────────────────────────────────────

export interface AngleNou {
  recursId: string;
  nom?: string;
  /** temps del recurs que correspon a l'instant 0 del rellotge comú (D4) */
  offset: number;
  audioMestre?: boolean;
}

/**
 * Rellotge comú: desplaça els offsets perquè l'instant 0 sigui el primer en
 * què tots els angles tenen material i en retorna la durada (null si els
 * límits no es coneixen).
 */
export function rellotgeComu(angles: AngleNou[], limits?: LimitsDe): { angles: AngleNou[]; durada: number | null } {
  if (!limits) return { angles, durada: null };
  let ini = -Infinity;
  let fi = Infinity;
  for (const a of angles) {
    const l = limits(a.recursId);
    if (!l) return { angles, durada: null };
    ini = Math.max(ini, l.inici - a.offset);
    fi = Math.min(fi, l.fi - a.offset);
  }
  if (!(fi - ini > 0.5)) return { angles, durada: 0 };
  return { angles: angles.map((a) => ({ ...a, offset: r3(a.offset + ini) })), durada: r3(fi - ini) };
}

/**
 * Crea una seqüència multicàmera (2-6 angles) i, si s'indica `t`, n'insereix
 * un ClipMulticam a la pista principal (amb l'angle 1 actiu).
 */
export function creaMulticam(
  e0: Edicio,
  op: { angles: AngleNou[]; nom?: string; limits?: LimitsDe; durada?: number; t?: number | null },
): { e: Edicio; sequenciaId: string | null; clipId: string | null } {
  if (op.angles.length < 2 || op.angles.length > LIMITS_EDICIO_V3.angles) return { e: e0, sequenciaId: null, clipId: null };
  if ((e0.sequencies?.length ?? 0) >= LIMITS_EDICIO_V3.sequencies) return { e: e0, sequenciaId: null, clipId: null };
  const rc = rellotgeComu(op.angles, op.limits);
  const durada = rc.durada ?? op.durada ?? 60;
  if (!(durada > 0.5)) return { e: e0, sequenciaId: null, clipId: null };
  const angles: AngleMulticam[] = rc.angles.map((a, i) => ({ id: nouId("a"), nom: a.nom?.slice(0, 80) || `Angle ${i + 1}`, recursId: a.recursId, offset: r3(a.offset), ...(a.audioMestre ? { audioMestre: true } : {}) }));
  const { e: e1, id } = creaSequencia(e0, { nom: op.nom ?? "Multicàmera", tipus: "multicam" });
  const v = clona(vistaSequencia(e1, id));
  const principal = v.pistes.find((p) => p.tipus === "video" && p.principal) as PistaVideo;
  angles.forEach((a, i) => {
    const c = nouClipVideo(a.recursId, a.offset, a.offset + durada, { nom: a.nom });
    if (i === 0) principal.clips.push(c);
    else v.pistes.push({ id: nouId("p"), nom: a.nom, tipus: "video", principal: false, oculta: true, clips: [{ ...c, ajust: "contenir" }] });
  });
  let e2 = desaVistaSequencia(e1, id, v);
  e2 = { ...e2, sequencies: (e2.sequencies ?? []).map((q) => (q.id === id ? { ...q, angles } : q)) };
  e2 = normalitzaEdicio(e2);
  if (op.t == null) return { e: e2, sequenciaId: id, clipId: null };
  const clip: ClipMulticam = { ...clipMulticamBase(durada), id: nouId("c"), sequenciaId: id, angle: angles[0].id, nom: op.nom ?? "Multicàmera" };
  // (insereixClip no accepta clips «multicam»: pistaPerClip els tracta com a gràfics)
  const t = op.t;
  const e3 = muta(e2, (x) => {
    const p = pistaPrincipal(x)!;
    p.clips.splice(indexInsercio(p, t), 0, clip);
  });
  return { e: e3, sequenciaId: id, clipId: clip.id };
}

function clipMulticamBase(durada: number): Omit<ClipMulticam, "id" | "sequenciaId" | "angle"> {
  return { tipus: "multicam", inici: 0, recursId: null, entrada: 0, sortida: r3(durada), velocitat: 1, transform: transformDefecte(), efectes: [], mascares: [], audio: audioDeClipDefecte("veu") };
}

/** Clip multicàmera de la principal a l'instant t (o null) */
export function multicamA(e: Edicio, t: number): ClipMulticam | null {
  const p = pistaPrincipal(e);
  const c = p?.clips.find((x) => x.tipus === "multicam" && t >= x.inici - EPS && t < fiClip(x) - EPS);
  return (c as ClipMulticam | undefined) ?? null;
}

/** Canvia l'angle d'un tram multicàmera */
export function canviaAngle(e0: Edicio, clipId: string, angle: string): Edicio {
  const f = trobaClip(e0, clipId);
  if (!f || f.clip.tipus !== "multicam" || f.clip.angle === angle) return e0;
  const q = trobaSequencia(e0, f.clip.sequenciaId);
  if (!q?.angles?.some((a) => a.id === angle)) return e0;
  return muta(e0, (e) => {
    (trobaClip(e, clipId)!.clip as ClipMulticam).angle = angle;
  });
}

/**
 * Tall en directe (tecles 1-6): divideix el tram multicàmera a l'instant t i
 * posa `angle` al tros nou. A tocar de l'inici del tram, només canvia l'angle.
 */
export function tallaAngle(e0: Edicio, clipId: string, t: number, angle: string): { e: Edicio; id: string | null } {
  const f = trobaClip(e0, clipId);
  if (!f || f.clip.tipus !== "multicam") return { e: e0, id: null };
  const c = f.clip;
  if (t - c.inici < 0.12) return { e: canviaAngle(e0, clipId, angle), id: clipId };
  if (fiClip(c) - t < 0.12) return { e: e0, id: null };
  if (c.angle === angle) return { e: e0, id: null };
  const r = divideixClip(e0, clipId, t);
  if (r.e === e0) return { e: e0, id: null };
  const g = trobaClip(r.e, clipId)!;
  const nou = clipsDe(g.pista)[g.index + 1];
  if (!nou) return { e: e0, id: null };
  return { e: canviaAngle(r.e, nou.id, angle), id: nou.id };
}

/**
 * D4: aplica offsets de sincronització (tRef = tRecurs + offset, per recurs)
 * als angles d'una multicàmera. L'angle de referència conserva el seu offset.
 */
export function sincronitzaAngles(e0: Edicio, sequenciaId: string, referenciaId: string, offsets: Record<string, number>): Edicio {
  const q = trobaSequencia(e0, sequenciaId);
  const ref = q?.angles?.find((a) => a.recursId === referenciaId);
  if (!q || !ref) return e0;
  return muta(e0, (e) => {
    const qq = e.sequencies!.find((x) => x.id === sequenciaId)!;
    qq.angles = qq.angles!.map((a) => (a.recursId !== referenciaId && offsets[a.recursId] != null ? { ...a, offset: r3(ref.offset - offsets[a.recursId]) } : a));
  });
}

/** Offsets dels angles (temps del recurs a l'instant 0) a partir de la sincronització respecte d'una referència */
export function anglesSincronitzats(recursos: Array<{ recursId: string; nom?: string }>, referenciaId: string, offsets: Record<string, number>, offsetReferencia = 0): AngleNou[] {
  return recursos.map((r) => ({ recursId: r.recursId, nom: r.nom, offset: r.recursId === referenciaId ? offsetReferencia : r3(offsetReferencia - (offsets[r.recursId] ?? 0)), ...(r.recursId === referenciaId ? { audioMestre: true } : {}) }));
}

// ─── C12 · Canvis de pla ──────────────────────────────────────────────────────

/** Divideix un clip als canvis de pla (temps del recurs) que hi cauen a dins */
export function divideixPerPlans(e0: Edicio, clipId: string, plans: number[]): { e: Edicio; nous: string[] } {
  const f = trobaClip(e0, clipId);
  if (!f || !esClipAmbTram(f.clip) || f.clip.revers) return { e: e0, nous: [] };
  const c = f.clip;
  const dins = plans.filter((t) => t > c.entrada + 0.2 && t < c.sortida - 0.2).sort((a, b) => b - a);
  let e = e0;
  const nous: string[] = [];
  for (const t of dins) {
    const cc = trobaClip(e, clipId)!.clip as ClipTram;
    const r = divideixClip(e, clipId, tLiniaDe(cc, t));
    e = r.e;
    nous.push(...r.nous);
  }
  return { e, nous };
}

/** Marcadors «pla» als canvis de pla dels clips (principal o els indicats). No en duplica. */
export function marcadorsDePlans(e0: Edicio, plansPerRecurs: Record<string, number[]>, clipIds?: string[]): Edicio {
  const ids = clipIds ? new Set(clipIds) : null;
  const clips = ids ? totsElsClips(e0).map((x) => x.clip).filter((c) => ids.has(c.id)) : ((pistaPrincipal(e0)?.clips ?? []) as Clip[]);
  const ts: number[] = [];
  for (const c of clips) {
    if ((c.tipus !== "video" && c.tipus !== "audio") || !c.recursId || c.revers) continue;
    for (const p of plansPerRecurs[c.recursId] ?? []) if (p > c.entrada + 0.04 && p < c.sortida - 0.04) ts.push(r3(tLiniaDe(c, p)));
  }
  const existents = e0.marcadors.filter((m) => m.tipus === "pla").map((m) => m.t);
  const nous = ts.filter((t) => !existents.some((x) => Math.abs(x - t) < 0.05));
  if (!nous.length) return e0;
  return muta(e0, (e) => {
    for (const t of nous) e.marcadors.push({ id: nouId("m"), t, nom: "Pla", color: "#8A8A8A", tipus: "pla" });
  });
}

/** Treu tots els marcadors de pla */
export function treuMarcadorsPlans(e0: Edicio): Edicio {
  if (!e0.marcadors.some((m) => m.tipus === "pla")) return e0;
  return muta(e0, (e) => {
    e.marcadors = e.marcadors.filter((m) => m.tipus !== "pla");
  });
}
