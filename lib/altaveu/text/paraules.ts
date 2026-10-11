/**
 * Altaveu v3 · P1 (A1, A3, A7, A8) — paraules i frases de la transcripció
 * d'un recurs, i paraules visibles de cada clip. Pur (client i servidor).
 *
 * Temps: sempre del RECURS (com `SegmentContext`, `LiniaSubtitolV2` lligada a
 * un clip i `ClipMedia.entrada/sortida`).
 */

import { paraulesProporcionals, type SegmentContext } from "../base";
import { pistaPrincipal, type Clip, type ClipAmbTram, type Edicio } from "../edicio";

export interface ParaulaRecurs {
  t: string;
  inici: number;
  fi: number;
  parlant: string | null;
  /** índex del segment d'origen */
  seg: number;
}

export type Transcripcions = Record<string, { segments: SegmentContext[]; paraulesReals?: boolean }>;

const memo = new WeakMap<SegmentContext[], ParaulaRecurs[]>();

/** Totes les paraules d'una transcripció, en ordre (temps reals o proporcionals). */
export function paraulesDeSegments(segments: SegmentContext[]): ParaulaRecurs[] {
  const m = memo.get(segments);
  if (m) return m;
  const out: ParaulaRecurs[] = [];
  segments.forEach((s, i) => {
    const parlant = s.regidorId ?? s.speaker ?? null;
    const ws = s.paraules?.length ? s.paraules.map(([a, b, t]) => ({ t, inici: a, fi: b })) : paraulesProporcionals(s.start, s.end, s.text);
    for (const w of ws) if (w.t.trim()) out.push({ t: w.t.trim(), inici: w.inici, fi: Math.max(w.inici, w.fi), parlant, seg: s.idx ?? i });
  });
  out.sort((a, b) => a.inici - b.inici);
  memo.set(segments, out);
  return out;
}

/** Normalitza una paraula per comparar-la (minúscules, sense puntuació als extrems). */
const EXTREMS = new RegExp("^[^\\p{L}\\p{N}]+|[^\\p{L}\\p{N}]+$", "gu");

export function normalitzaParaula(w: string): string {
  return w.toLowerCase().replace(/[’`]/g, "'").replace(EXTREMS, "");
}

export function acabaFrase(w: string): boolean {
  return /[.?!…]["»”)]*$/.test(w.trim());
}

export interface Frase {
  /** índex de la primera i última paraula (inclusiu) a la llista de paraules */
  a: number;
  b: number;
  inici: number;
  fi: number;
  text: string;
  parlant: string | null;
}

/**
 * Frases: es tallen en acabar en . ? ! …, en canviar de parlant o de segment,
 * o en una pausa de més de `pausa` s.
 */
export function frasesDe(paraules: ParaulaRecurs[], pausa = 1.2): Frase[] {
  const out: Frase[] = [];
  let a = 0;
  for (let i = 0; i < paraules.length; i++) {
    const w = paraules[i];
    const seg = paraules[i + 1];
    const tanca = !seg || acabaFrase(w.t) || seg.parlant !== w.parlant || seg.seg !== w.seg || seg.inici - w.fi > pausa;
    if (!tanca) continue;
    const ws = paraules.slice(a, i + 1);
    out.push({ a, b: i, inici: ws[0].inici, fi: ws[ws.length - 1].fi, text: ws.map((x) => x.t).join(" "), parlant: ws[0].parlant });
    a = i + 1;
  }
  return out;
}

/** Clips de mitjà que admeten edició per text (vídeo o àudio amb recurs, sense revers ni rampa) */
export function esClipDeText(c: Clip): c is Extract<ClipAmbTram, { tipus: "video" | "audio" }> {
  return (c.tipus === "video" || c.tipus === "audio") && !!c.recursId && !c.revers && !(c.rampa && c.rampa.length >= 2);
}

export interface ParaulaDeClip extends ParaulaRecurs {
  clipId: string;
  /** índex dins de les paraules del clip */
  i: number;
}

/** Paraules del recurs que es veuen dins d'un clip (punt mig dins [entrada, sortida]). */
export function paraulesDelClip(c: Clip, trans: Transcripcions): ParaulaDeClip[] {
  if (!esClipDeText(c)) return [];
  const t = trans[c.recursId!];
  if (!t) return [];
  const out: ParaulaDeClip[] = [];
  for (const w of paraulesDeSegments(t.segments)) {
    const mig = (w.inici + w.fi) / 2;
    if (mig >= c.entrada && mig <= c.sortida) out.push({ ...w, clipId: c.id, i: out.length });
  }
  return out;
}

/** Document de l'edició per text: clips de la pista principal amb transcripció, en ordre. */
export function documentDeText(e: Edicio, trans: Transcripcions): Array<{ clip: Clip; paraules: ParaulaDeClip[] }> {
  const p = pistaPrincipal(e);
  if (!p) return [];
  return (p.clips as Clip[]).map((clip) => ({ clip, paraules: paraulesDelClip(clip, trans) }));
}

/**
 * Trams (temps del recurs) que cal treure per esborrar les paraules `esborra`
 * (índexs de `paraules`, totes d'un mateix clip): cada bloc continu va de
 * l'inici de la primera paraula fins just abans de la paraula següent que es
 * conserva (o fins als extrems del clip).
 */
export function tramsDeParaules(clip: { entrada: number; sortida: number }, paraules: Array<{ inici: number; fi: number }>, esborra: Iterable<number>, preroll = 0.04): Array<[number, number]> {
  const set = new Set(esborra);
  const out: Array<[number, number]> = [];
  let i = 0;
  while (i < paraules.length) {
    if (!set.has(i)) {
      i++;
      continue;
    }
    let j = i;
    while (j + 1 < paraules.length && set.has(j + 1)) j++;
    const ant = paraules[i - 1];
    const seg = paraules[j + 1];
    const a = i === 0 ? clip.entrada : Math.max(ant.fi, paraules[i].inici - 0.02);
    const b = !seg ? clip.sortida : Math.max(a, seg.inici - preroll);
    if (b - a > 0.005) out.push([Math.round(a * 1000) / 1000, Math.round(b * 1000) / 1000]);
    i = j + 1;
  }
  return out;
}
