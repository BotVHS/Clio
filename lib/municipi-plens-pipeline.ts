/**
 * Pipeline de transcripció dels plens municipals. NOMÉS servidor.
 *
 *   1. Descàrrega de l'àudio del vídeo de YouTube amb yt-dlp (+ ffmpeg), en
 *      mono 16 kHz (el que Whisper fa servir internament): mp3 per defecte
 *      (~30 MB/hora a 64 kbps) o wav (PLENS_AUDIO_FORMAT=wav, ~115 MB/hora).
 *      Enllaç directe a un fitxer (mp4, webm, HLS...): ffmpeg en llegeix
 *      directament l'àudio (mp3), després de comprovar que el host resol a
 *      adreces públiques (SSRF).
 *   2. Enllaç públic temporal de descàrrega (24 h, regenerable) servit per
 *      app/api/public/plens/audio/[token] — és el que llegeix RunPod.
 *   3. Feina al transcriptor que tria el municipi (lib/municipi-plens-transcriptor.ts):
 *      RunPod Serverless o un servidor propi amb GPU amb la mateixa API
 *      (runpod/plens-worker/local_server.py). El worker és el mateix (WhisperX
 *      amb Whisper large-v3 + diarització pyannote) i seguiment de l'estat.
 *   4. Desa la transcripció normalitzada (PleTranscripcio).
 *
 * Concurrència: cua BullMQ "municipi-plens" amb PLENS_CONCURRENCIA feines alhora
 * (per defecte 3; convé que coincideixi amb els "Max workers" de l'endpoint).
 * Sense Redis, una cua en memòria amb el mateix límit.
 *
 * Variables d'entorn:
 *   RUNPOD_API_KEY, RUNPOD_PLENS_ENDPOINT_ID     (obligatòries per transcriure)
 *   PLENS_PUBLIC_BASE_URL     URL pública de Clio accessible des d'Internet
 *   PLENS_CONCURRENCIA        1-5 (3)
 *   PLENS_AUDIO_FORMAT        mp3 | wav (mp3)
 *   PLENS_IDIOMA              codi ISO ("ca"); buit = detecció automàtica
 *   PLENS_WHISPER_MODEL       large-v3 | large-v3-turbo... (large-v3)
 *   PLENS_MAX_PARLANTS        límit superior de parlants per a la diarització (opcional)
 *   PLENS_RUNPOD_TIMEOUT_MIN  temps màxim d'execució a la GPU per ple (180)
 *   PLENS_MAX_DURADA_HORES    vídeos més llargs es rebutgen (8)
 *   PLENS_AUDIO_RETENCIO_DIES dies que es guarda l'àudio d'un ple completat (7)
 *   YTDLP_PATH, FFMPEG_PATH, PLENS_YTDLP_COOKIES (fitxer cookies.txt opcional),
 *   PLENS_YTDLP_ARGS          arguments extra per a yt-dlp
 */

import { spawn } from "child_process";
import crypto from "crypto";
import dns from "dns/promises";
import fs from "fs/promises";
import path from "path";
import { Queue, Worker } from "bullmq";
import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { logger } from "./logger";
import { createQueueConnection } from "./redis";
import { resolvePhysicalPath, ensureDir } from "./drive-storage";
import { cancelJob, getJobStatus, submitJob, RunpodError } from "./runpod";
import { configTranscriptor, resolTranscriptor } from "./municipi-plens-transcriptor-server";
import { NOM_CURT_TRANSCRIPTOR, transcriptorDeFeina, type Transcriptor } from "./municipi-plens-transcriptor";
import { argsFfmpeg, parseProgresFfmpeg } from "./parlament-transcripcio-ia-core";
import {
  esEstatActiu,
  esIpPublica,
  esPleYoutube,
  esUrlPublica,
  extreureParaules,
  metadadesDeUrlDirecta,
  urlVideoDirecte,
  normalitzarSortidaRunpod,
  parlantsDe,
  PLE_ENLLAC_HORES,
  type PleEstat,
} from "./municipi-plens";

// ─── Configuració ─────────────────────────────────────────────────────────────

function intEnv(name: string, def: number, min: number, max: number): number {
  const v = parseInt(process.env[name] ?? "", 10);
  return Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : def;
}

export function plensConcurrencia(): number {
  return intEnv("PLENS_CONCURRENCIA", 3, 1, 5);
}

function audioFormat(): "mp3" | "wav" {
  return process.env.PLENS_AUDIO_FORMAT?.toLowerCase() === "wav" ? "wav" : "mp3";
}

/** URL base pública de Clio (sense barra final), o null si no n'hi ha cap d'accessible des d'Internet. */
export function plensPublicBaseUrl(): string | null {
  const candidates = [process.env.PLENS_PUBLIC_BASE_URL, process.env.NEXT_PUBLIC_APP_URL, process.env.NEXTAUTH_URL];
  for (const c of candidates) {
    const v = c?.trim().replace(/\/+$/, "");
    if (v && esUrlPublica(v)) return v;
  }
  return null;
}

/**
 * URL base des d'on el transcriptor baixa l'àudio. RunPod: la pública. Servidor
 * propi: PLENS_LOCAL_AUDIO_BASE_URL (pot ser de la xarxa local) o, si no n'hi
 * ha, la pública.
 */
export function baseAudioPer(t: Transcriptor = "RUNPOD"): string | null {
  if (t === "LOCAL") {
    const v = process.env.PLENS_LOCAL_AUDIO_BASE_URL?.trim().replace(/\/+$/, "");
    if (v && /^https?:\/\/[^/\s]+$/i.test(v)) return v;
  }
  return plensPublicBaseUrl();
}

export function enllacAudio(token: string, t: Transcriptor = "RUNPOD"): string | null {
  const base = baseAudioPer(t);
  return base ? `${base}/api/public/plens/audio/${token}` : null;
}

const POLL_MS = 10_000;
/** Errors de xarxa consecutius tolerats en consultar l'estat a RunPod */
const MAX_ERRORS_POLL = 12;

// ─── Estat a la BD ────────────────────────────────────────────────────────────

/** Actualitza el ple només si continua en un estat actiu (no trepitja una cancel·lació). */
async function actualitzar(id: string, data: Prisma.MunicipiPleUpdateInput): Promise<boolean> {
  const r = await prisma.municipiPle.updateMany({
    where: { id, estat: { in: ["PENDENT", "DESCARREGANT", "ENVIAT", "TRANSCRIVINT"] } },
    data: data as Prisma.MunicipiPleUpdateManyMutationInput,
  });
  return r.count > 0;
}

async function estatActual(id: string): Promise<PleEstat | null> {
  const p = await prisma.municipiPle.findUnique({ where: { id }, select: { estat: true } });
  return (p?.estat as PleEstat) ?? null;
}

export class Cancellat extends Error {
  constructor() {
    super("Cancel·lat");
  }
}

/** Processos/controls en curs per poder-los aturar en cancel·lar (aquest procés). */
const controls = new Map<string, AbortController>();

export function abortarLocal(id: string): void {
  controls.get(id)?.abort();
}

// ─── Fitxers i enllaç públic ──────────────────────────────────────────────────

function dirAudio(espaiId: string): string {
  return path.join("plens", espaiId);
}

export function nouToken(): { token: string; expira: Date } {
  return {
    token: crypto.randomBytes(32).toString("base64url"),
    expira: new Date(Date.now() + PLE_ENLLAC_HORES * 3600 * 1000),
  };
}

export async function esborrarAudio(audioPath: string | null | undefined): Promise<void> {
  if (!audioPath) return;
  try {
    await fs.unlink(resolvePhysicalPath(audioPath));
  } catch {
    /* ja no hi és */
  }
}

async function existeix(rel: string | null): Promise<boolean> {
  if (!rel) return false;
  try {
    await fs.access(resolvePhysicalPath(rel));
    return true;
  } catch {
    return false;
  }
}

// ─── yt-dlp ───────────────────────────────────────────────────────────────────

interface YtMeta {
  title?: string;
  channel?: string;
  uploader?: string;
  duration?: number;
  upload_date?: string;
  release_date?: string;
  thumbnail?: string;
  live_status?: string;
  is_live?: boolean;
}

export function ytdlpBaseArgs(): string[] {
  const args = ["--no-playlist", "--no-warnings", "--no-colors", "--no-progress"];
  if (process.env.PLENS_YTDLP_COOKIES) args.push("--cookies", process.env.PLENS_YTDLP_COOKIES);
  if (process.env.FFMPEG_PATH) args.push("--ffmpeg-location", process.env.FFMPEG_PATH);
  // Arguments extra (p. ex. "--js-runtimes node --remote-components ejs:github", vegeu el Dockerfile)
  const extra = process.env.PLENS_YTDLP_ARGS?.trim();
  if (extra) args.push(...extra.split(/\s+/));
  return args;
}

export function runYtdlp(
  args: string[],
  signal: AbortSignal,
  onLine?: (line: string) => void,
  timeoutMs = 3 * 3600 * 1000
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const bin = process.env.YTDLP_PATH || "yt-dlp";
    const child = spawn(bin, args, { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    let buf = "";
    const kill = () => child.kill("SIGKILL");
    const timer = setTimeout(kill, timeoutMs);
    signal.addEventListener("abort", kill, { once: true });
    child.stdout.on("data", (d: Buffer) => {
      const s = d.toString();
      if (stdout.length < 20_000_000) stdout += s;
      if (onLine) {
        buf += s;
        const lines = buf.split(/\r?\n|\r/);
        buf = lines.pop() ?? "";
        lines.forEach(onLine);
      }
    });
    child.stderr.on("data", (d: Buffer) => {
      stderr = (stderr + d.toString()).slice(-4000);
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(
        (err as NodeJS.ErrnoException).code === "ENOENT"
          ? new Error("No s'ha trobat yt-dlp al servidor (instal·la'l o configura YTDLP_PATH)")
          : err
      );
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      signal.removeEventListener("abort", kill);
      if (signal.aborted) return reject(new Cancellat());
      if (code === 0) return resolve({ stdout, stderr });
      const msg = stderr.split("\n").filter((l) => l.includes("ERROR")).pop() ?? stderr.trim().split("\n").pop() ?? "";
      reject(new Error(`yt-dlp ha fallat (codi ${code}): ${msg.replace(/^ERROR:\s*/, "").slice(0, 300)}`));
    });
  });
}

// ─── Enllaços directes (mp4, webm, HLS...) ─────────────────────────────────────

/**
 * Valida un enllaç directe abans de llegir-lo des del servidor: format i host
 * públics (urlVideoDirecte) i que TOTES les adreces que en resol el DNS siguin
 * públiques (un nom públic no pot apuntar a la xarxa interna).
 */
export async function comprovaUrlDirecta(raw: string): Promise<string> {
  const url = urlVideoDirecte(raw);
  if (!url) throw new Error("L'enllaç del vídeo no és vàlid (cal un enllaç http(s) públic a un fitxer de vídeo)");
  const host = new URL(url).hostname.replace(/^\[|\]$/g, "");
  let adreces: Array<{ address: string }>;
  try {
    adreces = await dns.lookup(host, { all: true, verbatim: true });
  } catch {
    throw new Error(`No es pot resoldre el servidor del vídeo (${host})`);
  }
  if (!adreces.length || adreces.some((a) => !esIpPublica(a.address))) {
    throw new Error("El servidor del vídeo no és accessible des d'Internet (adreça privada o local)");
  }
  return url;
}

function ffprobeBin(): string {
  if (process.env.FFPROBE_PATH) return process.env.FFPROBE_PATH;
  const f = process.env.FFMPEG_PATH;
  return f ? path.join(path.dirname(f), path.basename(f).replace(/ffmpeg/, "ffprobe")) : "ffprobe";
}

/** Durada (s) d'un vídeo remot amb ffprobe, o null si no es pot saber. */
export function duradaMitja(url: string, signal: AbortSignal): Promise<number | null> {
  return new Promise((resolve) => {
    const child = spawn(
      ffprobeBin(),
      ["-v", "error", "-rw_timeout", "30000000", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", url],
      { stdio: ["ignore", "pipe", "ignore"] }
    );
    let out = "";
    const kill = () => child.kill("SIGKILL");
    const timer = setTimeout(kill, 90_000);
    signal.addEventListener("abort", kill, { once: true });
    child.stdout.on("data", (d: Buffer) => {
      if (out.length < 1000) out += d.toString();
    });
    const fi = (v: number | null) => {
      clearTimeout(timer);
      signal.removeEventListener("abort", kill);
      resolve(v);
    };
    child.on("error", () => fi(null));
    child.on("close", () => {
      const n = parseFloat(out.trim());
      fi(Number.isFinite(n) && n > 0 ? n : null);
    });
  });
}

/** Executa ffmpeg amb `-progress pipe:1`; `onSegons` rep els segons escrits. */
export function runFfmpeg(args: string[], signal: AbortSignal, onSegons?: (s: number) => void, timeoutMs = 4 * 3600_000): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.env.FFMPEG_PATH || "ffmpeg", args, { stdio: ["ignore", "pipe", "pipe"] });
    let stderr = "";
    let buf = "";
    const kill = () => child.kill("SIGKILL");
    const timer = setTimeout(kill, timeoutMs);
    signal.addEventListener("abort", kill, { once: true });
    child.stdout.on("data", (d: Buffer) => {
      buf += d.toString();
      const linies = buf.split(/\r?\n/);
      buf = linies.pop() ?? "";
      for (const l of linies) {
        const s = parseProgresFfmpeg(l);
        if (s !== null) onSegons?.(s);
      }
    });
    child.stderr.on("data", (d: Buffer) => {
      stderr = (stderr + d.toString()).slice(-3000);
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      reject((err as NodeJS.ErrnoException).code === "ENOENT" ? new Error("No s'ha trobat ffmpeg al servidor (instal·la'l o configura FFMPEG_PATH)") : err);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      signal.removeEventListener("abort", kill);
      if (signal.aborted) return reject(new Cancellat());
      if (code === 0) return resolve();
      reject(new Error(`ffmpeg ha fallat (codi ${code}): ${stderr.trim().split("\n").pop()?.slice(0, 300) ?? ""}`));
    });
  });
}

function parseDataYt(s: string | undefined): Date | null {
  if (!s || !/^\d{8}$/.test(s)) return null;
  const d = new Date(`${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}T12:00:00Z`);
  return isNaN(d.getTime()) ? null : d;
}

// ─── Pipeline ─────────────────────────────────────────────────────────────────

/**
 * Processa un ple de cap a peus. Reprèn on s'havia quedat: si ja té l'àudio,
 * no el torna a descarregar; si ja té una feina a RunPod, en continua el
 * seguiment (p. ex. després d'un reinici del servidor).
 */
export async function processarPle(id: string): Promise<void> {
  const ple = await prisma.municipiPle.findUnique({ where: { id } });
  if (!ple || !esEstatActiu(ple.estat)) return;

  const ctrl = new AbortController();
  controls.set(id, ctrl);
  try {
    let jobId = ple.runpodJobId;
    let transcriptor = transcriptorDeFeina(ple.transcriptor);
    if (!jobId) {
      // Transcriptor triat pel municipi (Configuració → Transcripció), abans de baixar res
      const tria = await resolTranscriptor(ple.espaiId);
      if (!tria.transcriptor) throw new Error(tria.motiu ?? "No hi ha cap transcriptor configurat");
      transcriptor = tria.transcriptor;
      if (!baseAudioPer(transcriptor)) {
        throw new Error(
          transcriptor === "LOCAL"
            ? "Cal una URL perquè el servidor propi descarregui l'àudio (PLENS_LOCAL_AUDIO_BASE_URL o PLENS_PUBLIC_BASE_URL)"
            : "Cal una URL pública perquè RunPod descarregui l'àudio (configura PLENS_PUBLIC_BASE_URL)"
        );
      }
      let audioPath = ple.audioPath;
      if (!(await existeix(audioPath))) {
        audioPath = esPleYoutube(ple)
          ? await descarregar(id, ple.espaiId, ple.youtubeUrl, ple.youtubeId, ctrl.signal)
          : await descarregarDirecte(id, ple.espaiId, ple.youtubeUrl, ctrl.signal);
      }
      jobId = await enviar(id, audioPath!, transcriptor);
    }
    await seguir(id, jobId, transcriptor, ctrl.signal);
  } catch (err) {
    if (err instanceof Cancellat || (await estatActual(id)) === "CANCELLAT") return;
    const missatge = err instanceof Error ? err.message : String(err);
    logger.warn({ err, pleId: id }, "[plens] Error processant el ple");
    await actualitzar(id, { estat: "ERROR", error: missatge.slice(0, 1000), fase: null });
  } finally {
    if (controls.get(id) === ctrl) controls.delete(id);
  }
}

async function descarregar(id: string, espaiId: string, url: string, youtubeId: string, signal: AbortSignal): Promise<string> {
  if (!(await actualitzar(id, { estat: "DESCARREGANT", progres: 1, fase: "Llegint la informació del vídeo", error: null, iniciatAt: new Date() }))) {
    throw new Cancellat();
  }

  // 1. Metadades
  const { stdout } = await runYtdlp([...ytdlpBaseArgs(), "-J", url], signal, undefined, 120_000);
  let meta: YtMeta = {};
  try {
    meta = JSON.parse(stdout) as YtMeta;
  } catch {
    /* sense metadades: es continua igualment */
  }
  if (meta.is_live || meta.live_status === "is_live" || meta.live_status === "is_upcoming") {
    throw new Error("El vídeo és una emissió en directe o programada: torna-ho a provar quan hagi acabat");
  }
  const maxHores = intEnv("PLENS_MAX_DURADA_HORES", 8, 1, 24);
  if (meta.duration && meta.duration > maxHores * 3600) {
    throw new Error(`El vídeo dura més de ${maxHores} hores (límit PLENS_MAX_DURADA_HORES)`);
  }
  const actual = await prisma.municipiPle.findUnique({ where: { id }, select: { titol: true, dataPle: true } });
  await actualitzar(id, {
    titol: actual?.titol || meta.title?.slice(0, 300) || null,
    canal: (meta.channel || meta.uploader)?.slice(0, 200) || null,
    duradaSegons: meta.duration ? Math.round(meta.duration) : null,
    dataPle: actual?.dataPle ?? parseDataYt(meta.release_date || meta.upload_date),
    miniatura: `https://i.ytimg.com/vi/${youtubeId}/mqdefault.jpg`,
    progres: 3,
    fase: "Descarregant l'àudio",
  });

  // 2. Àudio
  const format = audioFormat();
  const relDir = dirAudio(espaiId);
  const absDir = resolvePhysicalPath(relDir);
  await ensureDir(path.join(absDir, "x"));
  const base = `${id}-${Date.now()}`;

  let ultimPct = -1;
  let ultimaEscriptura = 0;
  await runYtdlp(
    [
      ...ytdlpBaseArgs().filter((a) => a !== "--no-progress"),
      "--newline",
      "--progress-template",
      "download:[plens] %(progress.downloaded_bytes)s %(progress.total_bytes)s %(progress.total_bytes_estimate)s",
      "-f", "bestaudio/best",
      "-x",
      "--audio-format", format,
      ...(format === "mp3" ? ["--audio-quality", "64K"] : []),
      "--postprocessor-args", "ExtractAudio:-ac 1 -ar 16000",
      "-o", path.join(absDir, `${base}.%(ext)s`),
      url,
    ],
    signal,
    (line) => {
      const m = line.match(/^\[plens\] (\S+) (\S+) (\S+)/);
      if (!m) return;
      const done = Number(m[1]);
      const total = Number(m[2]) || Number(m[3]);
      if (!Number.isFinite(done) || !total) return;
      const pct = Math.min(100, Math.floor((done / total) * 100));
      const now = Date.now();
      if (pct === ultimPct || (now - ultimaEscriptura < 1500 && pct < 100)) return;
      ultimPct = pct;
      ultimaEscriptura = now;
      // Descàrrega: 3% → 28% del progrés total
      void actualitzar(id, { progres: 3 + Math.round(pct * 0.25), fase: `Descarregant l'àudio · ${pct}%` }).catch(() => null);
    }
  );

  const rel = path.join(relDir, `${base}.${format}`);
  let mida: number;
  try {
    mida = (await fs.stat(resolvePhysicalPath(rel))).size;
  } catch {
    throw new Error("yt-dlp ha acabat però no s'ha trobat el fitxer d'àudio");
  }

  const anterior = await prisma.municipiPle.findUnique({ where: { id }, select: { audioPath: true } });
  const { token, expira } = nouToken();
  const ok = await actualitzar(id, {
    audioPath: rel,
    audioFormat: format,
    audioMida: mida,
    audioToken: token,
    audioTokenExpira: expira,
    progres: 30,
    fase: "Àudio preparat",
  });
  if (anterior?.audioPath && anterior.audioPath !== rel) await esborrarAudio(anterior.audioPath);
  if (!ok) {
    throw new Cancellat();
  }
  return rel;
}

/** Àudio (mp3 mono 16 kHz) d'un enllaç directe a un fitxer de vídeo, amb ffmpeg. */
async function descarregarDirecte(id: string, espaiId: string, raw: string, signal: AbortSignal): Promise<string> {
  if (!(await actualitzar(id, { estat: "DESCARREGANT", progres: 1, fase: "Llegint la informació del vídeo", error: null, iniciatAt: new Date() }))) {
    throw new Cancellat();
  }
  const url = await comprovaUrlDirecta(raw);

  // 1. Metadades: durada (ffprobe) i, si no n'hi ha, títol i data deduïts de l'enllaç
  const durada = await duradaMitja(url, signal);
  if (signal.aborted) throw new Cancellat();
  const maxHores = intEnv("PLENS_MAX_DURADA_HORES", 8, 1, 24);
  if (durada && durada > maxHores * 3600) {
    throw new Error(`El vídeo dura més de ${maxHores} hores (límit PLENS_MAX_DURADA_HORES)`);
  }
  const meta = metadadesDeUrlDirecta(url);
  const actual = await prisma.municipiPle.findUnique({ where: { id }, select: { titol: true, dataPle: true, canal: true } });
  await actualitzar(id, {
    titol: actual?.titol || meta.titol,
    canal: actual?.canal || meta.canal,
    duradaSegons: durada ? Math.round(durada) : null,
    dataPle: actual?.dataPle ?? meta.data,
    progres: 3,
    fase: "Extraient l'àudio",
  });

  // 2. Àudio
  const relDir = dirAudio(espaiId);
  const absDir = resolvePhysicalPath(relDir);
  await ensureDir(path.join(absDir, "x"));
  const rel = path.join(relDir, `${id}-${Date.now()}.mp3`);
  const abs = resolvePhysicalPath(rel);
  let ultimPct = -1;
  let ultimaEscriptura = 0;
  try {
    await runFfmpeg(argsFfmpeg(url, abs, { kbps: 64, maxSeg: maxHores * 3600 }), signal, (seg) => {
      if (!durada) return;
      const pct = Math.min(100, Math.floor((seg / durada) * 100));
      const now = Date.now();
      if (pct === ultimPct || (now - ultimaEscriptura < 1500 && pct < 100)) return;
      ultimPct = pct;
      ultimaEscriptura = now;
      // Extracció: 3% → 28% del progrés total
      void actualitzar(id, { progres: 3 + Math.round(pct * 0.25), fase: `Extraient l'àudio · ${pct}%` }).catch(() => null);
    });
  } catch (err) {
    await fs.unlink(abs).catch(() => null);
    throw err;
  }
  let mida: number;
  try {
    mida = (await fs.stat(abs)).size;
  } catch {
    throw new Error("ffmpeg ha acabat però no s'ha trobat el fitxer d'àudio");
  }
  if (mida < 10 * 1024) {
    await fs.unlink(abs).catch(() => null);
    throw new Error("El vídeo no té àudio (o l'enllaç no és accessible)");
  }

  const anterior = await prisma.municipiPle.findUnique({ where: { id }, select: { audioPath: true } });
  const { token, expira } = nouToken();
  const ok = await actualitzar(id, {
    audioPath: rel,
    audioFormat: "mp3",
    audioMida: mida,
    audioToken: token,
    audioTokenExpira: expira,
    progres: 30,
    fase: "Àudio preparat",
  });
  if (anterior?.audioPath && anterior.audioPath !== rel) await esborrarAudio(anterior.audioPath);
  if (!ok) throw new Cancellat();
  return rel;
}

async function enviar(id: string, audioPath: string, transcriptor: Transcriptor): Promise<string> {
  const cfg = configTranscriptor(transcriptor);
  if (!cfg) throw new Error(`${NOM_CURT_TRANSCRIPTOR[transcriptor]} no està configurat`);
  const nom = NOM_CURT_TRANSCRIPTOR[transcriptor];
  let ple = await prisma.municipiPle.findUniqueOrThrow({ where: { id }, select: { audioToken: true, audioTokenExpira: true } });

  // L'enllaç ha de ser vàlid mentre la feina pot estar a la cua i executant-se
  const timeoutMin = intEnv("PLENS_RUNPOD_TIMEOUT_MIN", 180, 10, 24 * 60);
  const margeMs = (timeoutMin + 120) * 60_000;
  if (!ple.audioToken || !ple.audioTokenExpira || ple.audioTokenExpira.getTime() - Date.now() < margeMs) {
    const { token, expira } = nouToken();
    await actualitzar(id, { audioToken: token, audioTokenExpira: expira });
    ple = { audioToken: token, audioTokenExpira: expira };
  }
  const audioUrl = enllacAudio(ple.audioToken!, transcriptor)!;

  await actualitzar(id, { estat: "ENVIAT", progres: 32, fase: `Enviant a ${nom}` });

  const idioma = (process.env.PLENS_IDIOMA ?? "ca").trim();
  const maxParlants = parseInt(process.env.PLENS_MAX_PARLANTS ?? "", 10);
  const job = await submitJob(
    cfg,
    {
      audio_url: audioUrl,
      audio_format: path.extname(audioPath).slice(1),
      model: process.env.PLENS_WHISPER_MODEL?.trim() || "large-v3",
      language: idioma || null,
      diarize: true,
      // Temps per paraula (Altaveu: subtítols karaoke i imantació); es desen a MunicipiPleParaules
      words: process.env.PLENS_WORDS !== "0",
      ...(Number.isFinite(maxParlants) && maxParlants > 0 ? { max_speakers: maxParlants } : {}),
    },
    { executionTimeout: timeoutMin * 60_000, ttl: Math.min(7 * 24 * 3600_000, margeMs + 24 * 3600_000) }
  );

  const ok = await actualitzar(id, { runpodJobId: job.id, transcriptor, progres: 35, fase: faseCua(transcriptor) });
  if (!ok) {
    // Cancel·lat mentre s'enviava: que la GPU no treballi de franc
    await cancelJob(cfg, job.id).catch(() => null);
    throw new Cancellat();
  }
  return job.id;
}

function faseCua(t: Transcriptor): string {
  return t === "LOCAL" ? "A la cua del servidor propi" : "A la cua de RunPod (arrencant la GPU)";
}

async function seguir(id: string, jobId: string, transcriptor: Transcriptor, signal: AbortSignal): Promise<void> {
  const cfg = configTranscriptor(transcriptor);
  const nom = NOM_CURT_TRANSCRIPTOR[transcriptor];
  if (!cfg) throw new Error(`${nom} ja no està configurat: torna a transcriure el ple`);
  // El servidor propi va per un túnel des d'un PC: tolera talls més llargs (10 min)
  const maxErrors = transcriptor === "LOCAL" ? 60 : MAX_ERRORS_POLL;
  const timeoutMin = intEnv("PLENS_RUNPOD_TIMEOUT_MIN", 180, 10, 24 * 60);
  // Temps màxim de seguiment: execució + marge generós per a la cua i l'arrencada
  const limit = Date.now() + (timeoutMin + 120) * 60_000;
  let errors = 0;

  while (true) {
    const estat = signal.aborted ? null : await estatActual(id);
    if (estat !== "ENVIAT" && estat !== "TRANSCRIVINT") {
      await cancelJob(cfg, jobId).catch(() => null);
      throw new Cancellat();
    }
    if (Date.now() > limit) {
      await cancelJob(cfg, jobId).catch(() => null);
      throw new Error(`La transcripció ha superat el temps màxim i s'ha cancel·lat a ${nom}`);
    }

    let st;
    try {
      st = await getJobStatus(cfg, jobId);
      errors = 0;
    } catch (err) {
      if (err instanceof RunpodError && err.status === 404) {
        throw new Error(
          transcriptor === "LOCAL"
            ? "El servidor propi ja no troba la feina (s'ha reiniciat?): torna-ho a provar"
            : "RunPod ja no troba la feina (ha caducat o s'ha esborrat): torna-ho a provar"
        );
      }
      if (err instanceof RunpodError && (err.status === 401 || err.status === 403)) {
        throw new Error(transcriptor === "LOCAL" ? "El servidor propi rebutja el token (PLENS_LOCAL_TOKEN)" : "RunPod rebutja la clau d'API (RUNPOD_API_KEY)");
      }
      if (++errors >= maxErrors) {
        throw transcriptor === "LOCAL" ? new Error(`El servidor propi no respon (està engegat el PC i el túnel?): ${(err as Error).message}`.slice(0, 500)) : err;
      }
      await espera(POLL_MS, signal);
      continue;
    }

    switch (st.status) {
      case "IN_QUEUE":
        await actualitzar(id, { estat: "ENVIAT", progres: 35, fase: faseCua(transcriptor) });
        break;
      case "IN_PROGRESS": {
        const p = progresWorker(st.output);
        // Transcripció: 40% → 97%
        await actualitzar(id, {
          estat: "TRANSCRIVINT",
          progres: 40 + Math.round((p.progres ?? 0) * 0.57),
          fase: p.fase ?? "Transcrivint amb Whisper",
        });
        break;
      }
      case "COMPLETED": {
        await desarResultat(id, st.output);
        return;
      }
      case "FAILED":
        throw new Error(`La transcripció ha fallat a ${nom}: ${errorText(st.error ?? st.output)}`);
      case "CANCELLED":
        throw new Error(`La feina s'ha cancel·lat a ${nom}`);
      case "TIMED_OUT":
        throw new Error(`La feina ha superat el temps màxim d'execució a ${nom} (PLENS_RUNPOD_TIMEOUT_MIN)`);
    }
    await espera(POLL_MS, signal);
  }
}

function espera(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const t = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => { clearTimeout(t); resolve(); }, { once: true });
  });
}

/** Progrés que el worker envia amb runpod.serverless.progress_update: { fase, progres } */
function progresWorker(output: unknown): { fase?: string; progres?: number } {
  let o = output;
  if (typeof output === "string") {
    try {
      o = JSON.parse(output);
    } catch {
      return { fase: output.slice(0, 120) };
    }
  }
  if (!o || typeof o !== "object") return {};
  const r = o as Record<string, unknown>;
  const progres = Number(r.progres ?? r.progress);
  return {
    fase: typeof r.fase === "string" ? r.fase.slice(0, 120) : undefined,
    progres: Number.isFinite(progres) ? Math.min(100, Math.max(0, progres)) : undefined,
  };
}

function errorText(e: unknown): string {
  if (!e) return "error desconegut";
  if (typeof e === "string") return e.slice(0, 500);
  if (typeof e === "object" && "error" in (e as object)) return errorText((e as { error: unknown }).error);
  try {
    return JSON.stringify(e).slice(0, 500);
  } catch {
    return "error desconegut";
  }
}

async function desarResultat(id: string, output: unknown): Promise<void> {
  const out = output && typeof output === "object" && "error" in (output as object) && !("segments" in (output as object))
    ? null
    : normalitzarSortidaRunpod(output);
  if (!out) throw new Error(`Resposta del worker sense transcripció: ${errorText(output)}`);
  if (!out.segments.length) throw new Error("La transcripció és buida (el vídeo no té veu reconeixible?)");

  // Mai no es perd una transcripció: l'anterior (amb les seves assignacions) s'arxiva.
  // Les assignacions es buiden perquè la nova diarització numera els parlants i els
  // segments de nou (SPEAKER_00 pot ser una altra persona).
  const anterior = await prisma.municipiPle.findUnique({
    where: { id },
    select: { transcripcio: true, parlants: true, parlantsRegidors: true, segmentsRegidors: true },
  });
  if (anterior?.transcripcio) {
    await prisma.municipiPleArxiu.create({
      data: {
        pleId: id,
        transcripcio: anterior.transcripcio as Prisma.InputJsonValue,
        parlants: (anterior.parlants ?? undefined) as Prisma.InputJsonValue | undefined,
        parlantsRegidors: (anterior.parlantsRegidors ?? undefined) as Prisma.InputJsonValue | undefined,
        segmentsRegidors: (anterior.segmentsRegidors ?? undefined) as Prisma.InputJsonValue | undefined,
        motiu: "Nova transcripció",
      },
    });
  }

  await actualitzar(id, {
    ...(anterior?.transcripcio ? { parlants: Prisma.DbNull, parlantsRegidors: Prisma.DbNull, segmentsRegidors: Prisma.DbNull } : {}),
    estat: "COMPLETAT",
    progres: 100,
    fase: null,
    error: null,
    transcripcio: out as unknown as Prisma.InputJsonValue,
    numSegments: out.segments.length,
    numParlants: parlantsDe(out.segments).length || null,
    completatAt: new Date(),
  });
  // Temps per paraula (taula a part perquè el visor no els descarregui); els d'una
  // transcripció anterior ja no corresponen als segments nous
  try {
    const paraules = extreureParaules(output);
    if (paraules) {
      const dades = paraules as unknown as Prisma.InputJsonValue;
      await prisma.municipiPleParaules.upsert({ where: { pleId: id }, create: { pleId: id, dades }, update: { dades, createdAt: new Date() } });
    } else {
      await prisma.municipiPleParaules.deleteMany({ where: { pleId: id } });
    }
  } catch (err) {
    logger.warn({ err, pleId: id }, "[plens] No s'han pogut desar els temps per paraula");
  }
  // Índex de la Cerca Global (fragments + embeddings), en segon pla
  void import("./municipi-plens-index").then((m) => m.encuarIndexacio(id)).catch(() => null);
}

// ─── Cua ──────────────────────────────────────────────────────────────────────

const QUEUE_NAME = "municipi-plens";

let queue: Queue<{ pleId: string }> | null | undefined;
function getQueue(): Queue<{ pleId: string }> | null {
  if (queue !== undefined) return queue;
  const connection = createQueueConnection();
  queue = connection
    ? new Queue<{ pleId: string }>(QUEUE_NAME, {
        connection,
        // Un sol intent: el pipeline desa ERROR ell mateix i l'usuari el pot reintentar
        defaultJobOptions: { attempts: 1, removeOnComplete: { age: 3600, count: 500 }, removeOnFail: { age: 86400 } },
      })
    : null;
  return queue;
}

// Cua en memòria (sense Redis)
const pendents: string[] = [];
const enCurs = new Set<string>();
function bombejar(): void {
  while (enCurs.size < plensConcurrencia() && pendents.length) {
    const id = pendents.shift()!;
    if (enCurs.has(id)) continue;
    enCurs.add(id);
    processarPle(id)
      .catch((err) => logger.error({ err, pleId: id }, "[plens] Error inesperat"))
      .finally(() => {
        enCurs.delete(id);
        bombejar();
      });
  }
}

/** Encua un ple (idempotent per intent). */
export async function encuarPle(pleId: string, intent: number): Promise<void> {
  const q = getQueue();
  if (q) {
    startPlensWorker();
    await q.add("ple", { pleId }, { jobId: `ple-${pleId}-${intent}` });
    return;
  }
  if (!pendents.includes(pleId) && !enCurs.has(pleId)) pendents.push(pleId);
  bombejar();
}

let workerStarted = false;

/** Arrenca el worker BullMQ (idempotent) i reprèn els plens que van quedar a mitges. */
export function startPlensWorker(): void {
  if (workerStarted) return;
  workerStarted = true;
  const conn = createQueueConnection();
  if (conn) {
    const worker = new Worker<{ pleId: string }>(QUEUE_NAME, (job) => processarPle(job.data.pleId), {
      connection: conn,
      concurrency: plensConcurrencia(),
      // Una transcripció pot durar hores: el lock es renova sol, però que un
      // worker penjat no bloquegi la cua indefinidament
      lockDuration: 120_000,
    });
    worker.on("failed", (job, err) => logger.error({ err, jobId: job?.id }, "[workers:municipi-plens] job failed"));
  }
  void recuperarPlens().catch((err) => logger.warn({ err }, "[plens] No s'han pogut reprendre els plens pendents"));
  // Plens completats sense índex de cerca (p. ex. anteriors a la Cerca Global)
  void import("./municipi-plens-index")
    .then(async (m) => (await m.plensPerIndexar()).forEach((id) => m.encuarIndexacio(id)))
    .catch((err) => logger.warn({ err }, "[plens] No s'ha pogut encuar la indexació"));
}

/** Després d'un reinici: torna a encuar els plens que estaven en curs. */
async function recuperarPlens(): Promise<void> {
  const actius = await prisma.municipiPle.findMany({
    where: { estat: { in: ["PENDENT", "DESCARREGANT", "ENVIAT", "TRANSCRIVINT"] } },
    select: { id: true, intents: true },
    orderBy: { createdAt: "asc" },
  });
  const q = getQueue();
  for (const p of actius) {
    if (q) {
      const job = await q.getJob(`ple-${p.id}-${p.intents}`);
      const st = job ? await job.getState() : null;
      if (st === "waiting" || st === "active" || st === "delayed" || st === "prioritized") continue;
      if (job) await job.remove().catch(() => null);
    }
    await encuarPle(p.id, p.intents);
  }
  if (actius.length) logger.info({ n: actius.length }, "[plens] Plens pendents represos");
}

/** Esborra l'àudio dels plens completats fa més de PLENS_AUDIO_RETENCIO_DIES (cron diari). */
export async function netejarAudiosAntics(): Promise<number> {
  const dies = intEnv("PLENS_AUDIO_RETENCIO_DIES", 7, 1, 3650);
  const limit = new Date(Date.now() - dies * 86400_000);
  const vells = await prisma.municipiPle.findMany({
    where: { estat: { in: ["COMPLETAT", "ERROR", "CANCELLAT"] }, audioPath: { not: null }, updatedAt: { lt: limit } },
    select: { id: true, audioPath: true },
  });
  for (const p of vells) {
    await esborrarAudio(p.audioPath);
    await prisma.municipiPle.update({
      where: { id: p.id },
      data: { audioPath: null, audioMida: null, audioToken: null, audioTokenExpira: null },
    });
  }
  return vells.length;
}
