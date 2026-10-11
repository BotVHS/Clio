/**
 * Altaveu v3 (P6) — RENDERITZADOR GLSL PER CPU (`altaveu-gl`). NOMÉS servidor.
 *
 * Decisió del camí «per píxel» (docs/altaveu/biblioteca-efectes.md §3-§4): el
 * mateix GLSL de la previsualització s'executa amb Mesa llvmpipe (OpenGL ES 3
 * per CPU, EGL surfaceless) en un binari C petit (tools/altaveu-gl/altaveu-gl.c).
 * Canonada:  ffmpeg (descodifica → RGBA) │ altaveu-gl │ ffmpeg (codifica).
 *
 * Robustesa: un procés aïllat per finestra/clip, temps límit (SIGKILL), tots els
 * uniforms amb valor (lib/altaveu/biblioteca/glsl.ts) i, si falla o no hi és,
 * qui crida fa servir una reserva (fos d'xfade per a les transicions).
 *
 * Variables d'entorn: ALTAVEU_GL_PATH (binari), ALTAVEU_GL=0 (desactiva el camí
 * GL: sempre la reserva), ALTAVEU_GL_GPU=1 (no força llvmpipe: GPU integrada si
 * el contenidor veu /dev/dri), ALTAVEU_GL_FILS (LP_NUM_THREADS; per defecte la
 * meitat dels nuclis), ALTAVEU_GL_TIMEOUT_S (defecte 300).
 */

import { spawn, type ChildProcess } from "child_process";
import { existsSync } from "fs";
import fs from "fs/promises";
import os from "os";
import path from "path";

export class ErrorGl extends Error {}

const CANDIDATS = () => [process.env.ALTAVEU_GL_PATH, "/usr/local/bin/altaveu-gl", path.join(process.cwd(), "tools", "altaveu-gl", "altaveu-gl")];

/** Camí del binari altaveu-gl (o null si no n'hi ha o està desactivat) */
export function binariGl(): string | null {
  if (process.env.ALTAVEU_GL === "0") return null;
  for (const c of CANDIDATS()) if (c && existsSync(c)) return c;
  return null;
}

/** Entorn del procés: llvmpipe determinista (sense GPU) i fils limitats per conviure amb x264 */
export function entornGl(): NodeJS.ProcessEnv {
  const fils = Number(process.env.ALTAVEU_GL_FILS) || Math.max(1, Math.floor(os.cpus().length / 2));
  const env: NodeJS.ProcessEnv = { ...process.env, LP_NUM_THREADS: String(fils), MESA_SHADER_CACHE_DIR: path.join(os.tmpdir(), "mesa-altaveu"), EGL_LOG_LEVEL: "fatal" };
  if (process.env.ALTAVEU_GL_GPU !== "1") {
    env.GALLIUM_DRIVER = "llvmpipe";
    env.LIBGL_ALWAYS_SOFTWARE = "1";
  }
  return env;
}

export function timeoutGlMs(): number {
  const s = Number(process.env.ALTAVEU_GL_TIMEOUT_S);
  return (Number.isFinite(s) && s > 0 ? s : 300) * 1000;
}

let disponible: Promise<{ ok: boolean; renderer: string | null; error: string | null }> | null = null;

/** Comprova (un cop per procés) que el binari arrenca i té context GLES 3 */
export function estatGl(): Promise<{ ok: boolean; renderer: string | null; error: string | null }> {
  if (disponible) return disponible;
  const bin = binariGl();
  if (!bin) return (disponible = Promise.resolve({ ok: false, renderer: null, error: "altaveu-gl no és disponible" }));
  disponible = new Promise((resolve) => {
    const p = spawn(bin, ["--info", "--w", "2", "--h", "2"], { env: entornGl(), stdio: ["ignore", "ignore", "pipe"] });
    let err = "";
    const t = setTimeout(() => p.kill("SIGKILL"), 15_000);
    p.stderr.on("data", (d: Buffer) => (err += d.toString()));
    p.on("error", (e) => {
      clearTimeout(t);
      resolve({ ok: false, renderer: null, error: e.message });
    });
    p.on("close", (code) => {
      clearTimeout(t);
      const r = /GL_RENDERER=(.*)/.exec(err)?.[1]?.trim() ?? null;
      resolve(code === 0 ? { ok: true, renderer: r, error: null } : { ok: false, renderer: null, error: err.trim().slice(-300) || `codi ${code}` });
    });
  });
  return disponible;
}

/** Només per als tests */
export function reiniciaEstatGl(): void {
  disponible = null;
}

export async function glDisponible(): Promise<boolean> {
  return (await estatGl()).ok;
}

export function ffmpegBinGl(): string {
  return process.env.FFMPEG_PATH || "ffmpeg";
}

export interface Canonada {
  /** arguments d'ffmpeg que escriuen RGBA (rawvideo) a stdout */
  descodifica: string[];
  /** arguments d'altaveu-gl */
  gl: string[];
  /** arguments d'ffmpeg que llegeixen RGBA de stdin (pipe:0) */
  codifica: string[];
  signal?: AbortSignal;
  timeoutMs?: number;
}

/**
 * Executa ffmpeg │ altaveu-gl │ ffmpeg. Rebutja amb ErrorGl si qualsevol procés
 * falla, se supera el temps o s'avorta (i mata els altres).
 */
export function executaCanonada(c: Canonada): Promise<void> {
  const bin = binariGl();
  if (!bin) return Promise.reject(new ErrorGl("altaveu-gl no és disponible"));
  return new Promise((resolve, reject) => {
    if (c.signal?.aborted) return reject(new ErrorGl("Cancel·lat"));
    const procs: Array<{ nom: string; p: ChildProcess; err: string; codi: number | null }> = [];
    let acabat = false;
    const mata = () => {
      for (const x of procs) if (x.codi === null) x.p.kill("SIGKILL");
    };
    const falla = (msg: string) => {
      if (acabat) return;
      acabat = true;
      clearTimeout(timer);
      c.signal?.removeEventListener("abort", onAbort);
      mata();
      reject(new ErrorGl(msg));
    };
    const onAbort = () => falla("Cancel·lat");
    const timer = setTimeout(() => falla("altaveu-gl ha superat el temps màxim"), c.timeoutMs ?? timeoutGlMs());
    c.signal?.addEventListener("abort", onAbort, { once: true });
    const llanca = (nom: string, b: string, args: string[], env?: NodeJS.ProcessEnv) => {
      const p = spawn(b, args, { stdio: ["pipe", "pipe", "pipe"], env: env ?? process.env });
      const x = { nom, p, err: "", codi: null as number | null };
      p.stderr?.on("data", (d: Buffer) => (x.err = (x.err + d.toString()).slice(-2000)));
      p.on("error", (e) => falla(`${nom}: ${e.message}`));
      p.on("close", (codi, senyal) => {
        x.codi = codi ?? -1;
        if (acabat) return;
        if (codi !== 0) return falla(`${nom} ha fallat (${senyal ?? `codi ${codi}`}): ${x.err.trim().split("\n").slice(-2).join(" · ").slice(0, 400)}`);
        if (procs.every((y) => y.codi === 0)) {
          acabat = true;
          clearTimeout(timer);
          c.signal?.removeEventListener("abort", onAbort);
          resolve();
        }
      });
      // EPIPE quan el següent procés mor: l'error real el dona el seu codi de sortida
      p.stdin?.on("error", () => undefined);
      p.stdout?.on("error", () => undefined);
      procs.push(x);
      return p;
    };
    const dec = llanca("ffmpeg (descodifica)", ffmpegBinGl(), c.descodifica);
    const gl = llanca("altaveu-gl", bin, c.gl, entornGl());
    const enc = llanca("ffmpeg (codifica)", ffmpegBinGl(), c.codifica);
    dec.stdin?.end();
    dec.stdout!.pipe(gl.stdin!);
    gl.stdout!.pipe(enc.stdin!);
    enc.stdout?.resume();
  });
}

/** Arguments `-u nom=v` d'altaveu-gl a partir dels uniforms */
export function argsUniforms(u: Record<string, number | number[]>): string[] {
  const out: string[] = [];
  for (const [k, v] of Object.entries(u)) {
    if (!/^\w{1,60}$/.test(k)) continue;
    const vals = (Array.isArray(v) ? v : [v]).slice(0, 4).map((x) => (Number.isFinite(x) ? String(x) : "0"));
    out.push("-u", `${k}=${vals.join(",")}`);
  }
  return out;
}

/** Escriu el fragment shader en un fitxer temporal (dins de dirTmp) i en retorna el camí */
export async function escriuShader(dirTmp: string, nom: string, font: string): Promise<string> {
  await fs.mkdir(dirTmp, { recursive: true });
  const cami = path.join(dirTmp, `${nom.replace(/[^\w.-]/g, "_")}.frag`);
  await fs.writeFile(cami, font, "utf8");
  return cami;
}

const BASE_FF = ["-hide_banner", "-nostdin", "-loglevel", "error", "-y"];

/** Sortida intermèdia sense pèrdua apreciable que el graf pot llegir (movie=… o entrada) */
export function argsSortidaIntermedia(w: number, h: number, fps: number, sortida: string, extra: string[] = []): string[] {
  const entrada = [...BASE_FF, "-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${w}x${h}`, "-framerate", String(fps), "-i", "pipe:0", ...extra];
  if (/\.png$/i.test(sortida)) return [...entrada, "-frames:v", "1", "-c:v", "png", "-update", "1", sortida];
  return [...entrada, "-c:v", "libx264", "-preset", "ultrafast", "-qp", "0", "-pix_fmt", "yuv444p", "-r", String(fps), sortida];
}

export interface OpcionsTransicioGl {
  /** fragment shader complet (fsRenderTransicio) */
  frag: string;
  uniforms: Record<string, number | number[]>;
  /** fitxers amb la cua d'A i el cap de B (mateixa mida, durada ≥ durada) */
  a: string;
  b: string;
  durada: number;
  w: number;
  h: number;
  fps: number;
  dirTmp: string;
  sortida: string;
  signal?: AbortSignal;
  timeoutMs?: number;
}

/** Finestra d'una transició: N = round(durada·fps) fotogrames, progress = i/N (com xfade) */
export async function renderitzaTransicioGl(o: OpcionsTransicioGl): Promise<void> {
  const n = Math.max(1, Math.round(o.durada * o.fps));
  const frag = await escriuShader(o.dirTmp, `tr-${path.basename(o.sortida)}`, o.frag);
  const d = n / o.fps;
  await executaCanonada({
    descodifica: [
      ...BASE_FF,
      "-i", o.a,
      "-i", o.b,
      "-filter_complex",
      `[0:v]fps=${o.fps},scale=${o.w}:${o.h},setsar=1,trim=duration=${d.toFixed(4)},format=rgba[a];[1:v]fps=${o.fps},scale=${o.w}:${o.h},setsar=1,trim=duration=${d.toFixed(4)},format=rgba[b];[a][b]vstack=inputs=2,format=rgba[v]`,
      "-map", "[v]",
      "-frames:v", String(n),
      "-f", "rawvideo", "-pix_fmt", "rgba", "pipe:1",
    ],
    gl: ["--w", String(o.w), "--h", String(o.h), "--n", String(n), "--fps", String(o.fps), "--frag", frag, "--mode", "transicio", ...argsUniforms(o.uniforms)],
    codifica: argsSortidaIntermedia(o.w, o.h, o.fps, o.sortida),
    signal: o.signal,
    timeoutMs: o.timeoutMs,
  });
}

export interface OpcionsEfecteGl {
  frag: string;
  uniforms: Record<string, number | number[]>;
  /** arguments d'entrada d'ffmpeg (`-ss … -t … -i camí`) */
  entrada: string[];
  /** filtres previs (velocitat, escala) abans de passar a RGBA */
  filtres?: string[];
  w: number;
  h: number;
  fps: number;
  /** segons a generar */
  durada: number;
  /** temps inicial (u_temps) */
  t0?: number;
  dirTmp: string;
  sortida: string;
  /** mapa també l'àudio de l'entrada (sense tocar) a la sortida */
  ambAudio?: boolean;
  signal?: AbortSignal;
  timeoutMs?: number;
}

/** Aplica un efecte GLSL fotograma a fotograma a un tram d'un mitjà */
export async function renderitzaEfecteGl(o: OpcionsEfecteGl): Promise<void> {
  const frag = await escriuShader(o.dirTmp, `fx-${path.basename(o.sortida)}`, o.frag);
  const n = Math.max(1, Math.round(o.durada * o.fps));
  const fil = [...(o.filtres ?? []), `fps=${o.fps}`, `scale=${o.w}:${o.h}`, "setsar=1", "format=rgba"].join(",");
  // L'àudio es copia a part (la canonada només porta vídeo): un segon pas barat el barreja
  const video = o.ambAudio ? o.sortida.replace(/(\.\w+)$/, ".v$1") : o.sortida;
  await executaCanonada({
    descodifica: [...BASE_FF, ...o.entrada, "-map", "0:v:0", "-vf", fil, "-frames:v", String(n), "-f", "rawvideo", "-pix_fmt", "rgba", "pipe:1"],
    gl: ["--w", String(o.w), "--h", String(o.h), "--n", String(n), "--fps", String(o.fps), "--t0", String(o.t0 ?? 0), "--frag", frag, "--mode", "efecte", ...argsUniforms(o.uniforms)],
    codifica: argsSortidaIntermedia(o.w, o.h, o.fps, video),
    signal: o.signal,
    timeoutMs: o.timeoutMs,
  });
  if (o.ambAudio) {
    await executaFfmpeg([...BASE_FF, "-i", video, ...o.entrada, "-map", "0:v:0", "-map", "1:a:0?", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-t", (n / o.fps).toFixed(4), o.sortida], o.signal, 600_000);
    await fs.unlink(video).catch(() => null);
  }
}

/** Executa ffmpeg (sense canonada) amb temps límit i cancel·lació */
export function executaFfmpeg(args: string[], signal?: AbortSignal, timeoutMs = 600_000): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new ErrorGl("Cancel·lat"));
    const p = spawn(ffmpegBinGl(), args, { stdio: ["ignore", "ignore", "pipe"] });
    let err = "";
    const kill = () => p.kill("SIGKILL");
    const t = setTimeout(kill, timeoutMs);
    signal?.addEventListener("abort", kill, { once: true });
    p.stderr.on("data", (d: Buffer) => (err = (err + d.toString()).slice(-2000)));
    p.on("error", (e) => {
      clearTimeout(t);
      reject(new ErrorGl(e.message));
    });
    p.on("close", (codi) => {
      clearTimeout(t);
      signal?.removeEventListener("abort", kill);
      if (codi === 0) resolve();
      else reject(new ErrorGl(signal?.aborted ? "Cancel·lat" : `ffmpeg ha fallat (codi ${codi}): ${err.trim().split("\n").slice(-2).join(" · ").slice(0, 400)}`));
    });
  });
}
