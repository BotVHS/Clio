/**
 * Altaveu v3 (C1, C2, C4) — RETEMPORITZACIÓ d'un tram de mitjà per als
 * pre-renders del registre de clips (rampes de velocitat, revers i
 * velocitat de les seqüències niades). NOMÉS servidor.
 *
 *   origen (fitxer, ss, tram) ──[revers: trossos de 2 s amb reverse/areverse]──►
 *     ──[vídeo: setpts per expressió (rampa) o /v; àudio: atempo per trams]──► MP4
 *
 * - El vídeo segueix exactament el mapatge de lib/altaveu/temps.ts (tRecursDe):
 *   `setpts` amb una expressió lineal a trossos de 32 nodes (exprSetptsRampa).
 * - L'àudio es talla en 16 trams de velocitat constant amb `atempo` (ffmpeg
 *   d'Alpine no té rubberband; si el binari en té i el clip el demana, s'usa);
 *   fora de 0,25×–4× el tram se silencia. `to: "cap"` canvia el to
 *   (asetrate), com una cinta.
 * - El revers es fa per trossos (memòria acotada: `reverse` guarda el tros
 *   sencer) i es limita a REVERS_MAX_TRAM segons de recurs.
 * - Memòria cau: si el pre-render té un directori de memòria cau
 *   (`dirCachePrerender`), els resultats es desen per clau (fitxer + mtime +
 *   paràmetres) i es reutilitzen entre exportacions.
 */

import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import type { PuntRampa } from "../../../edicio";
import { RAMPA_AUDIO_MAX, RAMPA_AUDIO_MIN, cadenaAtempo, duradaAmbRampa, exprSetptsRampa, tramsRampa } from "../../../muntatge/rampa";
import { ErrorRender } from "../../planificador";
import type { CtxPrerender, FitxerPrerender } from "../tipus";

/** Tram màxim de recurs per al revers (s): igual que el reducer (accions/muntatge.ts) */
export const REVERS_MAX_TRAM = 60;
/** Durada dels trossos del revers (s) */
export const REVERS_TROS = 2;

// ─── Memòria cau ──────────────────────────────────────────────────────────────

const dirsCache = new WeakMap<object, string>();

/** Associa un directori de memòria cau a un context de pre-render (el fa servir prerender.ts). */
export function posaDirCache(ctx: object, dir: string | null | undefined): void {
  if (dir) dirsCache.set(ctx, dir);
}
export function dirCachePrerender(ctx: object): string | null {
  return dirsCache.get(ctx) ?? null;
}

async function claudeFitxer(cami: string): Promise<string> {
  const st = await fs.stat(cami).catch(() => null);
  return st ? `${cami}|${st.size}|${Math.round(st.mtimeMs)}` : cami;
}

/** Busca un fitxer a la memòria cau o el genera amb `fes(sortida)` i l'hi desa. */
export async function ambCache(ctx: CtxPrerender, clau: unknown, ext: string, fes: (sortida: string) => Promise<void>): Promise<string> {
  const hash = createHash("sha1").update(JSON.stringify(clau)).digest("hex").slice(0, 24);
  const dir = dirCachePrerender(ctx);
  if (dir) {
    const c = path.join(dir, `${hash}${ext}`);
    if (existsSync(c)) {
      const ara = new Date();
      await fs.utimes(c, ara, ara).catch(() => null);
      return c;
    }
  }
  const tmp = path.join(ctx.dirTmp, `pre-${hash}${ext}`);
  if (!existsSync(tmp)) await fes(tmp);
  if (dir) {
    try {
      await fs.mkdir(dir, { recursive: true });
      const desti = path.join(dir, `${hash}${ext}`);
      await fs.copyFile(tmp, `${desti}.part`);
      await fs.rename(`${desti}.part`, desti);
      return desti;
    } catch {
      /* sense memòria cau: es fa servir el temporal */
    }
  }
  return tmp;
}

/** Poda la memòria cau: fora els fitxers no usats en 14 dies i, si n'hi ha més de 60, els més antics. */
export async function podaCache(dir: string | null | undefined): Promise<void> {
  if (!dir) return;
  try {
    const noms = await fs.readdir(dir);
    const fitxers = (await Promise.all(noms.map(async (n) => ({ n, st: await fs.stat(path.join(dir, n)).catch(() => null) })))).filter((x) => x.st?.isFile());
    fitxers.sort((a, b) => b.st!.mtimeMs - a.st!.mtimeMs);
    const limit = Date.now() - 14 * 86400_000;
    await Promise.all(fitxers.filter((x, i) => i >= 60 || x.st!.mtimeMs < limit).map((x) => fs.unlink(path.join(dir, x.n)).catch(() => null)));
  } catch {
    /* sense memòria cau */
  }
}

// ─── Processos ────────────────────────────────────────────────────────────────

export function ffmpegBinari(): string {
  return process.env.FFMPEG_PATH || "ffmpeg";
}

let senseNice = false;

/** Executa ffmpeg (amb `nice` si n'hi ha) i rebutja amb un missatge breu si falla. */
export function executaFfmpeg(args: string[], op: { signal?: AbortSignal; timeoutMs?: number } = {}): Promise<string> {
  const nivell = Number(process.env.ALTAVEU_NICE ?? 10);
  const ambNice = !senseNice && nivell > 0 && process.platform !== "win32";
  return new Promise((resolve, reject) => {
    if (op.signal?.aborted) return reject(new Error("Cancel·lat"));
    const bin = ffmpegBinari();
    const child = ambNice ? spawn("nice", ["-n", String(Math.min(19, nivell)), bin, ...args], { stdio: ["ignore", "pipe", "pipe"] }) : spawn(bin, args, { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    const kill = () => child.kill("SIGKILL");
    const timer = setTimeout(kill, op.timeoutMs ?? 30 * 60_000);
    op.signal?.addEventListener("abort", kill, { once: true });
    child.stdout.on("data", (d: Buffer) => {
      if (stdout.length < 200_000) stdout += d.toString();
    });
    child.stderr.on("data", (d: Buffer) => {
      stderr = (stderr + d.toString()).slice(-3000);
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      if ((err as NodeJS.ErrnoException).code === "ENOENT" && ambNice) {
        senseNice = true;
        executaFfmpeg(args, op).then(resolve, reject);
        return;
      }
      reject(err);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      op.signal?.removeEventListener("abort", kill);
      if (op.signal?.aborted) return reject(new Error("Cancel·lat"));
      if (code === 0) return resolve(stdout);
      reject(new ErrorRender(`El pre-render ha fallat: ${stderr.trim().split("\n").slice(-2).join(" · ").slice(0, 300)}`, "RECURS"));
    });
  });
}

let teRubberband: Promise<boolean> | null = null;
/** El binari d'ffmpeg té el filtre `rubberband` (l'Alpine 3.23 no: biblioteca-efectes.md §6) */
export function ffmpegTeRubberband(): Promise<boolean> {
  teRubberband ??= executaFfmpeg(["-hide_banner", "-filters"], { timeoutMs: 15_000 })
    .then((s) => /\srubberband\s/.test(s))
    .catch(() => false);
  return teRubberband;
}

// ─── Retemporització ──────────────────────────────────────────────────────────

export interface OrigenTram {
  cami: string;
  /** segons del fitxer on comença el tram */
  ss: number;
  /** durada del tram (s de recurs) */
  tram: number;
  teVideo: boolean;
  teAudio: boolean;
  /** mida natural de la font (px); la sortida es redueix a ≤ 1920 px de costat llarg × escala */
  w: number;
  h: number;
}

export interface ParamsRetemps {
  velocitat: number;
  rampa?: PuntRampa[] | null;
  revers?: boolean;
  to?: "atempo" | "rubberband" | "cap";
}

const n6 = (x: number) => x.toFixed(6).replace(/0+$/, "").replace(/\.$/, "");
const parell = (x: number) => Math.max(2, Math.round(x / 2) * 2);

/** Durada a la línia de temps del tram amb aquests paràmetres */
export function duradaRetemps(tram: number, p: ParamsRetemps): number {
  if (p.rampa && p.rampa.length >= 2) return duradaAmbRampa(p.rampa, tram);
  return tram / (p.velocitat || 1);
}

/** Mida de sortida d'un pre-render de vídeo (parell, costat llarg ≤ 1920 × escala) */
export function midaSortida(w: number, h: number, escala: number): { w: number; h: number } {
  const max = Math.max(160, 1920 * Math.min(1, Math.max(0.1, escala)));
  const k = Math.min(1, max / Math.max(w, h, 1));
  return { w: parell(w * k), h: parell(h * k) };
}

/** Cadena d'àudio d'un tram de velocitat constant `v` segons el mode de to */
function tempoAudio(v: number, to: ParamsRetemps["to"], rubberband: boolean): string[] {
  if (Math.abs(v - 1) < 1e-6) return [];
  if (to === "cap") return [`asetrate=${Math.round(48000 * v)}`, "aresample=48000"];
  if (to === "rubberband" && rubberband) return [`rubberband=tempo=${n6(v)}`];
  return cadenaAtempo(v);
}

/** Filtre d'àudio complet `[0:a]…[a]` per a la rampa o la velocitat constant */
export function filtreAudioRetemps(p: ParamsRetemps, tram: number, D: number, rubberband = false, trossos = 16): string {
  const base = "[0:a]asetpts=PTS-STARTPTS,aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo";
  const fi = `apad=whole_dur=${n6(D)},atrim=duration=${n6(D)}`;
  if (!p.rampa || p.rampa.length < 2) {
    const v = p.velocitat || 1;
    const mut = v < RAMPA_AUDIO_MIN - 1e-6 || v > RAMPA_AUDIO_MAX + 1e-6;
    return `${base},${[...tempoAudio(v, p.to, rubberband), mut ? "volume=0" : null, fi].filter(Boolean).join(",")}[a]`;
  }
  const trams = tramsRampa(p.rampa, trossos);
  const parts: string[] = [`${base},asplit=${trams.length}${trams.map((_, i) => `[s${i}]`).join("")}`];
  trams.forEach((t, i) => {
    const mut = t.v < RAMPA_AUDIO_MIN - 1e-6 || t.v > RAMPA_AUDIO_MAX + 1e-6;
    const fs = [`atrim=start=${n6(t.pa * tram)}:end=${n6(t.pb * tram)}`, "asetpts=PTS-STARTPTS", ...tempoAudio(t.v, p.to, rubberband), mut ? "volume=0" : null].filter(Boolean);
    parts.push(`[s${i}]${fs.join(",")}[t${i}]`);
  });
  parts.push(`${trams.map((_, i) => `[t${i}]`).join("")}concat=n=${trams.length}:v=0:a=1,${fi}[a]`);
  return parts.join(";");
}

/** Filtre de vídeo `[0:v]…[v]` que retemporitza i normalitza (fps, mida, durada exacta) */
export function filtreVideoRetemps(p: ParamsRetemps, tram: number, D: number, w: number, h: number, fps: number): string {
  let temps: string;
  if (p.rampa && p.rampa.length >= 2) temps = `setpts=PTS-STARTPTS,setpts='(${exprSetptsRampa(p.rampa, tram)})/TB'`;
  else temps = Math.abs((p.velocitat || 1) - 1) < 1e-6 ? "setpts=PTS-STARTPTS" : `setpts=(PTS-STARTPTS)/${n6(p.velocitat)}`;
  return `[0:v]scale=${w}:${h}:flags=bicubic,setsar=1,${temps},fps=${fps},format=yuv420p,tpad=stop_mode=clone:stop_duration=${n6(Math.min(5, D + 1))},trim=duration=${n6(D)},setpts=PTS-STARTPTS[v]`;
}

/**
 * Revers per trossos: genera un fitxer intermedi (Matroska, H.264 quasi sense
 * pèrdua + PCM) amb el tram al revés i a velocitat 1.
 */
async function reversa(o: OrigenTram, mida: { w: number; h: number }, fps: number, dir: string, signal?: AbortSignal): Promise<string> {
  if (o.tram > REVERS_MAX_TRAM + 1e-3) throw new ErrorRender(`El revers està limitat a ${REVERS_MAX_TRAM} s de material`, "RECURS");
  await fs.mkdir(dir, { recursive: true });
  const n = Math.max(1, Math.ceil(o.tram / REVERS_TROS - 1e-6));
  const trossos: string[] = [];
  for (let k = n - 1; k >= 0; k--) {
    const a = o.ss + k * REVERS_TROS;
    const len = Math.min(REVERS_TROS, o.tram - k * REVERS_TROS);
    if (len <= 1e-3) continue;
    const out = path.join(dir, `tros-${k}.mkv`);
    const args = ["-hide_banner", "-nostdin", "-loglevel", "error", "-y", "-ss", n6(Math.max(0, a)), "-t", n6(len), "-i", o.cami];
    if (o.teVideo) args.push("-map", "0:v:0", "-vf", `scale=${mida.w}:${mida.h}:flags=bicubic,setsar=1,fps=${fps},reverse`, "-c:v", "libx264", "-preset", "ultrafast", "-crf", "12", "-pix_fmt", "yuv420p");
    if (o.teAudio) args.push("-map", "0:a:0?", "-af", "aresample=48000,areverse", "-c:a", "pcm_s16le", "-ac", "2");
    args.push(out);
    await executaFfmpeg(args, { signal, timeoutMs: 10 * 60_000 });
    trossos.push(out);
  }
  const llista = path.join(dir, "trossos.txt");
  await fs.writeFile(llista, trossos.map((t) => `file '${t.replace(/'/g, "'\\''")}'`).join("\n"), "utf8");
  const sortida = path.join(dir, "revers.mkv");
  await executaFfmpeg(["-hide_banner", "-nostdin", "-loglevel", "error", "-y", "-f", "concat", "-safe", "0", "-i", llista, "-c", "copy", sortida], { signal });
  return sortida;
}

/**
 * Retemporitza un tram (rampa, velocitat constant i/o revers) a un fitxer de
 * durada exacta = durada a la línia de temps, a `fps`. Amb memòria cau.
 */
export async function retemporitza(ctx: CtxPrerender, o: OrigenTram, p: ParamsRetemps, opcions: { etiqueta: string }): Promise<FitxerPrerender> {
  if (o.tram <= 1e-3) throw new ErrorRender("El tram del clip és buit", "RECURS");
  const fps = ctx.fps || 30;
  const D = duradaRetemps(o.tram, p);
  const mida = o.teVideo ? midaSortida(o.w, o.h, ctx.escala) : { w: 0, h: 0 };
  const rubberband = o.teAudio && p.to === "rubberband" ? await ffmpegTeRubberband() : false;
  const ext = o.teVideo ? ".mp4" : ".m4a";
  const rapid = ctx.escala < 0.99;
  const clau = { v: 1, f: await claudeFitxer(o.cami), ss: o.ss, tram: o.tram, p, mida, fps, rapid, rubberband, video: o.teVideo, audio: o.teAudio };
  const cami = await ambCache(ctx, clau, ext, async (sortida) => {
    let font = o.cami;
    let ss = o.ss;
    if (p.revers) {
      font = await reversa(o, mida, fps, path.join(ctx.dirTmp, `revers-${opcions.etiqueta}`), ctx.signal);
      ss = 0;
    }
    const filtres: string[] = [];
    if (o.teVideo) filtres.push(filtreVideoRetemps(p, o.tram, D, mida.w, mida.h, fps));
    if (o.teAudio) filtres.push(filtreAudioRetemps(p, o.tram, D, rubberband));
    const args = ["-hide_banner", "-nostdin", "-loglevel", "error", "-y", "-ss", n6(Math.max(0, ss)), "-t", n6(o.tram + 0.05), "-i", font, "-filter_complex", filtres.join(";")];
    if (o.teVideo) args.push("-map", "[v]", "-c:v", "libx264", "-preset", rapid ? "ultrafast" : "veryfast", "-crf", rapid ? "24" : "16", "-pix_fmt", "yuv420p", "-r", String(fps), "-g", String(fps));
    if (o.teAudio) args.push("-map", "[a]", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2");
    args.push("-t", n6(D), "-movflags", "+faststart", sortida);
    await executaFfmpeg(args, { signal: ctx.signal, timeoutMs: Math.round((20 * D + 120) * 1000) });
  });
  return { cami, amplada: mida.w, alcada: mida.h, durada: Math.round(D * 1000) / 1000, teAudio: o.teAudio };
}
