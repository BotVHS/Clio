/**
 * Mitjans sintètics per als tests d'integració d'Altaveu (render i preparació):
 * vídeo `testsrc2` + to `sine`, àudio `sine` i imatge `testsrc2`, generats amb
 * ffmpeg (lavfi). Si no hi ha ffmpeg al PATH retornen null i el test s'ha de
 * saltar (`it.skipIf(!teFfmpeg())`).
 */

import { execFileSync, spawnSync } from "node:child_process";
import { join } from "node:path";

export function teFfmpeg(): boolean {
  try {
    return spawnSync("ffmpeg", ["-hide_banner", "-version"], { stdio: "ignore" }).status === 0;
  } catch {
    return false;
  }
}

function ffmpeg(args: string[]): void {
  execFileSync("ffmpeg", ["-hide_banner", "-nostdin", "-loglevel", "error", "-y", ...args], { stdio: "ignore" });
}

/** Vídeo H.264 + AAC (mezzanine semblant al de la preparació): w×h, fps, durada en s. */
export function videoSintetic(dir: string, opcions: { nom?: string; durada?: number; w?: number; h?: number; fps?: number; freq?: number } = {}): string | null {
  if (!teFfmpeg()) return null;
  const { nom = "video.mp4", durada = 4, w = 1280, h = 720, fps = 30, freq = 440 } = opcions;
  const out = join(dir, nom);
  ffmpeg([
    "-f", "lavfi", "-i", `testsrc2=size=${w}x${h}:rate=${fps}:duration=${durada}`,
    "-f", "lavfi", "-i", `sine=frequency=${freq}:sample_rate=48000:duration=${durada}`,
    "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-g", String(fps),
    "-c:a", "aac", "-ac", "2", "-shortest", "-movflags", "+faststart", out,
  ]);
  return out;
}

/** Àudio AAC estèreo 48 kHz (m4a). */
export function audioSintetic(dir: string, opcions: { nom?: string; durada?: number; freq?: number } = {}): string | null {
  if (!teFfmpeg()) return null;
  const { nom = "audio.m4a", durada = 4, freq = 220 } = opcions;
  const out = join(dir, nom);
  ffmpeg(["-f", "lavfi", "-i", `sine=frequency=${freq}:sample_rate=48000:duration=${durada}`, "-c:a", "aac", "-ac", "2", out]);
  return out;
}

/** Imatge PNG d'un fotograma de testsrc2. */
export function imatgeSintetica(dir: string, opcions: { nom?: string; w?: number; h?: number } = {}): string | null {
  if (!teFfmpeg()) return null;
  const { nom = "imatge.png", w = 1600, h = 1000 } = opcions;
  const out = join(dir, nom);
  ffmpeg(["-f", "lavfi", "-i", `testsrc2=size=${w}x${h}:rate=1:duration=1`, "-frames:v", "1", out]);
  return out;
}
