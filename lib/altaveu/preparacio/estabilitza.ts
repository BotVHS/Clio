/**
 * B5 · Estabilització amb vidstab en DUES PASSADES (CPU; l'ffmpeg d'Alpine
 * 8.0.1 té libvidstab: docs/altaveu/biblioteca-efectes.md §8). NOMÉS servidor.
 *
 *   1. vidstabdetect (shakiness, accuracy) → fitxer .trf
 *   2. vidstabtransform (smoothing = suavitat en fotogrames, zoom %) → MP4
 *
 * Les dues passades treballen a la MATEIXA mida (la del pre-render), perquè
 * les transformacions del .trf són en px dels fotogrames analitzats. El
 * resultat és un derivat del tram del recurs que el registre de clips
 * (lib/altaveu/render/registre/clips/estabilitza.ts) desa a la memòria cau.
 */

import { escapaCamiFiltre } from "../render/efectes-ffmpeg";

export interface ParamsEstabilitza {
  /** fotogrames de suavitzat (1..60) */
  suavitat: number;
  /** zoom fix en % (0..20) per amagar les vores */
  zoom: number;
}

export interface TramEstabilitza {
  cami: string;
  /** segons del fitxer on comença */
  ss: number;
  /** durada del tram (s del recurs, velocitat 1) */
  tram: number;
  w: number;
  h: number;
  fps: number;
  teAudio: boolean;
}

const BASE = ["-hide_banner", "-nostdin", "-nostats", "-loglevel", "error", "-y"];
const n3 = (x: number) => (Math.round(x * 1000) / 1000).toFixed(3);

function entrada(t: TramEstabilitza): string[] {
  return ["-ss", n3(Math.max(0, t.ss)), "-t", n3(t.tram), "-i", t.cami];
}

function escala(t: TramEstabilitza): string {
  return `setpts=PTS-STARTPTS,scale=${t.w}:${t.h}:flags=bicubic,setsar=1,fps=${t.fps}`;
}

export function argsDetecta(t: TramEstabilitza, trf: string): string[] {
  return [...BASE, ...entrada(t), "-an", "-vf", `${escala(t)},vidstabdetect=shakiness=6:accuracy=12:result=${escapaCamiFiltre(trf)}`, "-f", "null", "-"];
}

export function argsTransforma(t: TramEstabilitza, trf: string, p: ParamsEstabilitza, sortida: string): string[] {
  const s = Math.round(Math.min(60, Math.max(1, p.suavitat)));
  const z = Math.min(20, Math.max(0, p.zoom));
  const vf = `${escala(t)},vidstabtransform=input=${escapaCamiFiltre(trf)}:smoothing=${s}:zoom=${z}:optzoom=0:interpol=bicubic,unsharp=5:5:0.6:3:3:0.3,format=yuv420p`;
  const audio = t.teAudio ? ["-map", "0:a?", "-c:a", "aac", "-b:a", "192k"] : ["-an"];
  return [...BASE, ...entrada(t), "-map", "0:v:0", "-vf", vf, ...audio, "-c:v", "libx264", "-preset", "veryfast", "-crf", "16", "-pix_fmt", "yuv420p", "-movflags", "+faststart", sortida];
}

/** Executa les dues passades amb `exec` (ffmpeg amb nice/cancel·lació del cridador) */
export async function estabilitzaTram(t: TramEstabilitza, p: ParamsEstabilitza, sortida: string, exec: (args: string[]) => Promise<unknown>): Promise<void> {
  const trf = `${sortida}.trf`;
  await exec(argsDetecta(t, trf));
  await exec(argsTransforma(t, trf, p, sortida));
}
