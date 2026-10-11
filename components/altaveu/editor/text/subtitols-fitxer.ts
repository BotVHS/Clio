"use client";

/** A5 · Importar i exportar subtítols .srt / .vtt (d'un clip o de la línia de temps). */

import { importaSubtitols } from "@/lib/altaveu/accions";
import { esClipAmbTram, type Clip } from "@/lib/altaveu/edicio";
import { cuesDelClip, generaSrt, generaVtt, liniesDeCues, parseSubtitols, type CueSubtitol } from "@/lib/altaveu/text/srt";
import type { EditorCtxValue } from "../EditorContext";
import { descarregaText, triaFitxer } from "./ui-text";

async function llegeix(c: EditorCtxValue, f: File): Promise<Array<CueSubtitol & { parlant: string | null }>> {
  const text = await f.text();
  if (c.dades.mode === "mock") return parseSubtitols(text);
  const r = await fetch(`/api/altaveu/projectes/${encodeURIComponent(c.projecte.id)}/subtitols/importa`, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: text });
  const d = (await r.json().catch(() => null)) as { linies?: Array<CueSubtitol & { parlant: string | null }>; error?: string } | null;
  if (!r.ok || !d?.linies) throw new Error(d?.error ?? `Error ${r.status}`);
  return d.linies;
}

/** Importa un .srt/.vtt al clip (temps relatius al clip) o, sense clip, a la línia de temps (des del capçal si `desDelCapcal`) */
export async function importaFitxerSubtitols(c: EditorCtxValue, clip: Clip | null, op: { desDelCapcal?: boolean } = {}): Promise<void> {
  const f = await triaFitxer(".srt,.vtt,text/vtt,application/x-subrip");
  if (!f) return;
  try {
    const cues = await llegeix(c, f);
    const desti = clip && esClipAmbTram(clip) ? clip : null;
    const linies = liniesDeCues(cues, desti ? { clip: desti } : { desplacament: op.desDelCapcal ? c.rep.t : 0 });
    c.ed.canvia("Importa subtítols", (e) => importaSubtitols(e, linies, { substitueix: !!desti, clipId: desti?.id ?? null }));
    c.avisa(`${linies.length} línies importades`);
  } catch (err) {
    c.avisa((err as Error).message || "No s'ha pogut llegir el fitxer", "error");
  }
}

const NO_NOM = new RegExp("[^\\p{L}\\p{N} _-]+", "gu");

export function exportaSubtitolsClip(c: EditorCtxValue, clip: Clip, format: "srt" | "vtt"): void {
  const cues = cuesDelClip(c.e, clip.id);
  if (!cues.length) {
    c.avisa("Aquest clip no té subtítols", "error");
    return;
  }
  const nom = (clip.nom || c.projecte.titol || "subtitols").replace(NO_NOM, "").trim().slice(0, 60) || "subtitols";
  descarregaText(`${nom}.${format}`, format === "srt" ? generaSrt(cues) : generaVtt(cues), format === "srt" ? "application/x-subrip" : "text/vtt");
}
