/**
 * Altaveu v3 · P1 (A5) — importar i exportar subtítols .srt / .vtt a
 * qualsevol clip (o a la línia de temps). Pur. L'export de tota l'edició ja
 * és a lib/altaveu/render/ass.ts (`srtV2`, `vttV2`).
 */

import { nouId } from "../base";
import type { Clip, Edicio, LiniaSubtitolV2 } from "../edicio";
import { esClipAmbTram } from "../edicio";

export interface CueSubtitol {
  inici: number;
  fi: number;
  text: string;
}

const TEMPS = /(?:(\d{1,3}):)?(\d{1,2}):(\d{2})[.,](\d{1,3})/;

function segons(m: RegExpMatchArray): number {
  const h = m[1] ? parseInt(m[1], 10) : 0;
  return h * 3600 + parseInt(m[2], 10) * 60 + parseInt(m[3], 10) + parseInt(m[4].padEnd(3, "0"), 10) / 1000;
}

/** Neteja d'etiquetes (<i>, {\an8}, <c.groc>, <v Nom>) */
function netejaText(t: string): { text: string; parlant: string | null } {
  let parlant: string | null = null;
  const v = t.match(/<v(?:\.[^ >]*)?\s+([^>]+)>/);
  if (v) parlant = v[1].trim();
  const text = t
    .replace(/<[^>]+>/g, "")
    .replace(/\{\\[^}]*\}/g, "")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .join("\n");
  return { text, parlant };
}

/** Llegeix un .srt o un .vtt (detecció automàtica). Cues ordenades, sense buides. */
export function parseSubtitols(contingut: string): Array<CueSubtitol & { parlant: string | null }> {
  const txt = contingut.replace(/^﻿/, "").replace(/\r\n?/g, "\n");
  const blocs = txt.split(/\n{2,}/);
  const out: Array<CueSubtitol & { parlant: string | null }> = [];
  for (const bloc of blocs) {
    const linies = bloc.split("\n");
    const iT = linies.findIndex((l) => l.includes("-->"));
    if (iT < 0) continue;
    const [esq, dre] = linies[iT].split("-->");
    const a = esq.match(TEMPS);
    const b = dre?.match(TEMPS);
    if (!a || !b) continue;
    const inici = segons(a);
    const fi = segons(b);
    if (!(fi > inici)) continue;
    const { text, parlant } = netejaText(linies.slice(iT + 1).join("\n"));
    if (!text) continue;
    out.push({ inici: r3(inici), fi: r3(fi), text: text.slice(0, 500), parlant });
  }
  return out.sort((x, y) => x.inici - y.inici);
}

/**
 * Cues → línies de l'edició. Amb `clip` (vídeo o àudio), els temps del fitxer
 * són relatius a l'inici del clip i passen a temps del recurs (lligades al
 * clip); sense clip, són temps de la línia de temps (desplaçats `desplacament`).
 */
export function liniesDeCues(cues: Array<CueSubtitol & { parlant?: string | null }>, desti: { clip?: Clip | null; desplacament?: number } = {}): LiniaSubtitolV2[] {
  const c = desti.clip && esClipAmbTram(desti.clip) ? desti.clip : null;
  const d = desti.desplacament ?? 0;
  return cues.map((q) => {
    const base: LiniaSubtitolV2 = { id: nouId("l"), inici: 0, fi: 0, text: q.text, manual: true, ...(q.parlant ? { parlant: q.parlant.slice(0, 60) } : {}) };
    if (c) {
      const v = c.velocitat || 1;
      return { ...base, clipId: c.id, inici: r3(c.entrada + q.inici * v), fi: r3(c.entrada + q.fi * v) };
    }
    return { ...base, clipId: null, inici: r3(Math.max(0, q.inici + d)), fi: r3(Math.max(0, q.fi + d)) };
  });
}

function tempsCue(s: number, sep: "," | "."): string {
  const ms = Math.max(0, Math.round(s * 1000));
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const ss = Math.floor((ms % 60000) / 1000);
  const x = ms % 1000;
  const p = (n: number, k = 2) => String(n).padStart(k, "0");
  return `${p(h)}:${p(m)}:${p(ss)}${sep}${p(x, 3)}`;
}

/** Cues d'un clip, amb temps relatius a l'inici del clip (el que es veu del clip) */
export function cuesDelClip(e: Edicio, clipId: string): CueSubtitol[] {
  let clip: Clip | null = null;
  for (const p of e.pistes) for (const c of p.clips as Clip[]) if (c.id === clipId) clip = c;
  if (!clip || !esClipAmbTram(clip)) return [];
  const c = clip;
  const v = c.velocitat || 1;
  return e.subtitols.linies
    .filter((l) => l.clipId === clipId)
    .map((l) => ({ inici: Math.max(l.inici, c.entrada), fi: Math.min(l.fi, c.sortida), text: l.text }))
    .filter((l) => l.fi - l.inici > 0.001)
    .map((l) => ({ inici: r3((l.inici - c.entrada) / v), fi: r3((l.fi - c.entrada) / v), text: l.text }))
    .sort((x, y) => x.inici - y.inici);
}

export function generaSrt(cues: CueSubtitol[]): string {
  return cues.map((c, i) => `${i + 1}\n${tempsCue(c.inici, ",")} --> ${tempsCue(c.fi, ",")}\n${c.text}\n`).join("\n");
}

export function generaVtt(cues: CueSubtitol[]): string {
  return `WEBVTT\n\n${cues.map((c) => `${tempsCue(c.inici, ".")} --> ${tempsCue(c.fi, ".")}\n${c.text.replace(/-->/g, "->")}\n`).join("\n")}`;
}

const r3 = (t: number) => Math.round(t * 1000) / 1000;
