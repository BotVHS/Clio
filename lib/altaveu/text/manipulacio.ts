/**
 * Altaveu v3 · P1 (A8) — avisos de manipulació del muntatge: ordre
 * cronològic alterat, frases tallades, velocitat canviada i revers. Pur.
 *
 * El fan servir la fila «Avisos» de l'editor, l'expansor `marca-talls` i la
 * procedència de l'exportació (P7, `ManifestProcedencia.avisos`). Temps dels
 * avisos: línia de temps de l'edició rebuda (la principal o la vista d'una
 * seqüència).
 */

import type { SegmentContext } from "../base";
import { pistaPrincipal, type Clip, type ClipAmbTram, type Edicio } from "../edicio";
import { duradaClip, fiClip } from "../temps";
import { acabaFrase, paraulesDeSegments, type Transcripcions } from "./paraules";

export type TipusAvis = "ordre" | "frase-tallada" | "velocitat" | "revers";

export interface AvisManipulacio {
  tipus: TipusAvis;
  /** línia de temps */
  inici: number;
  fi: number;
  text: string;
  /** clips implicats */
  clips: string[];
}

export const NOMS_AVIS: Record<TipusAvis, string> = {
  ordre: "Ordre alterat",
  "frase-tallada": "Frase tallada",
  velocitat: "Velocitat",
  revers: "Al revés",
};

const r3 = (t: number) => Math.round(t * 1000) / 1000;
/** Durada que es marca al voltant d'un tall (s) */
const ENTORN_TALL = 0.4;

function mediaAmbVeu(c: Clip): c is Extract<ClipAmbTram, { tipus: "video" | "audio" }> {
  return (c.tipus === "video" || c.tipus === "audio") && !!c.recursId && !c.audio.silenciat;
}

/**
 * Un tall a l'instant `t` (temps del recurs) és dins d'una frase si hi ha
 * paraules a banda i banda a menys d'1 s i la de l'esquerra no acaba frase.
 */
export function tallaFrase(segments: SegmentContext[], t: number): boolean {
  const ws = paraulesDeSegments(segments);
  let ant = -1;
  for (let i = 0; i < ws.length; i++) {
    if ((ws[i].inici + ws[i].fi) / 2 < t) ant = i;
    else break;
  }
  const a = ws[ant];
  const b = ws[ant + 1];
  if (!a || !b) return false;
  if (a.seg !== b.seg && acabaFrase(a.t)) return false;
  if (b.inici - a.fi > 1) return false;
  return !acabaFrase(a.t) && t - a.fi < 1 && b.inici - t < 1;
}

/**
 * Avisos de manipulació de la pista principal (i de les pistes d'àudio de veu
 * per a la velocitat i el revers).
 *   - ordre: un clip mostra un moment ANTERIOR del mateix recurs que el clip previ;
 *   - frase-tallada: un tall (entrada o sortida d'un clip, o un salt dins del
 *     mateix recurs) cau enmig d'una frase (cal la transcripció);
 *   - velocitat / revers: veu accelerada, alentida o al revés.
 */
export function avisosManipulacio(e: Edicio, transcripcions?: Transcripcions): AvisManipulacio[] {
  const out: AvisManipulacio[] = [];
  const p = pistaPrincipal(e);
  const clips = (p?.clips ?? []) as Clip[];
  const ultimPerRecurs = new Map<string, ClipAmbTram>();
  for (let i = 0; i < clips.length; i++) {
    const c = clips[i];
    if (!mediaAmbVeu(c)) continue;
    const prev = ultimPerRecurs.get(c.recursId!);
    if (prev && c.entrada < prev.sortida - 0.05 && !c.revers && !prev.revers) {
      out.push({ tipus: "ordre", inici: r3(c.inici), fi: r3(Math.min(fiClip(c), c.inici + Math.max(ENTORN_TALL, duradaClip(c)))), text: `Mostra un moment anterior al clip previ (${Math.round(prev.sortida - c.entrada)} s abans)`, clips: [prev.id, c.id] });
    }
    ultimPerRecurs.set(c.recursId!, c);
  }
  if (transcripcions) {
    for (let i = 0; i < clips.length; i++) {
      const c = clips[i];
      if (!mediaAmbVeu(c) || c.revers) continue;
      const segs = transcripcions[c.recursId!]?.segments;
      if (!segs?.length) continue;
      const iv = (t: number) => ({ inici: r3(Math.max(0, t - ENTORN_TALL / 2)), fi: r3(t + ENTORN_TALL / 2) });
      if (tallaFrase(segs, c.entrada)) out.push({ tipus: "frase-tallada", ...iv(c.inici), text: "Comença enmig d'una frase", clips: [c.id] });
      if (tallaFrase(segs, c.sortida)) out.push({ tipus: "frase-tallada", ...iv(fiClip(c)), text: "Acaba enmig d'una frase", clips: [c.id] });
    }
  }
  for (const pista of e.pistes) {
    if (pista.tipus === "grafics") continue;
    for (const c of pista.clips as Clip[]) {
      if (!mediaAmbVeu(c) || c.audio.rol !== "veu") continue;
      const rampa = !!(c.rampa && c.rampa.length >= 2);
      if (rampa || Math.abs((c.velocitat || 1) - 1) > 0.01) out.push({ tipus: "velocitat", inici: r3(c.inici), fi: r3(fiClip(c)), text: rampa ? "Velocitat variable" : `Velocitat ×${c.velocitat}`, clips: [c.id] });
      if (c.revers) out.push({ tipus: "revers", inici: r3(c.inici), fi: r3(fiClip(c)), text: "Reproduït al revés", clips: [c.id] });
    }
  }
  // Un mateix tall pot sortir dues vegades (sortida d'A i entrada de B): es fusionen
  out.sort((a, b) => a.inici - b.inici || a.tipus.localeCompare(b.tipus));
  const fusionats: AvisManipulacio[] = [];
  for (const a of out) {
    const f = fusionats.find((x) => x.tipus === a.tipus && Math.abs(x.inici - a.inici) < 0.05);
    if (f) {
      f.clips = Array.from(new Set([...f.clips, ...a.clips]));
      if (a.text !== f.text) f.text = "Tall enmig d'una frase";
    } else fusionats.push({ ...a });
  }
  return fusionats;
}

/** Instants dels talls de la pista principal entre clips del mateix recurs amb material tret (salts) */
export function tallsAmbSalt(e: Edicio): number[] {
  const p = pistaPrincipal(e);
  const clips = (p?.clips ?? []) as Clip[];
  const out: number[] = [];
  for (let i = 1; i < clips.length; i++) {
    const a = clips[i - 1];
    const b = clips[i];
    if ((a.tipus === "video" || a.tipus === "audio") && (b.tipus === "video" || b.tipus === "audio") && a.recursId && a.recursId === b.recursId && Math.abs(b.entrada - a.sortida) > 0.05) out.push(r3(b.inici));
  }
  return out;
}
