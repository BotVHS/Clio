/**
 * Altaveu — cua de feines dels clips dels plens. NOMÉS servidor.
 *
 *   preparar     yt-dlp -J (URL directes) → ffmpeg: font 1080p + proxy 540p del
 *                tros [tall − marge, tall + marge] amb tall exacte; després
 *                sprite de miniatures, ona, pòster i canvis de pla.
 *                PENDENT → DESCARREGANT → PREPARANT → LLEST (o AMPLIANT → LLEST)
 *   renderitzar  ASS (lib/altaveu-ass.ts) + filter_complex (lib/altaveu-ffmpeg.ts)
 *                → MP4 H.264/AAC. PENDENT → RENDERITZANT → COMPLETAT | ERROR
 *
 * Cua BullMQ "municipi-altaveu" (o dues cues en memòria sense Redis) amb
 * semàfors separats per a preparacions i renders, perquè una descàrrega llarga
 * no bloquegi els renders. Els renders tenen prioritat.
 *
 * Fitxers (relatius a DRIVE_ROOT_PATH, fora del Drive d'usuari):
 *   altaveu/<espaiId>/<clipId>/{font.mp4, proxy.mp4, sprite.jpg, ona.json, poster.jpg}
 *   altaveu/<espaiId>/<clipId>/exports/<exportId>.{mp4,jpg,srt}
 *   altaveu/<espaiId>/<clipId>/tmp/…  (s'esborra sempre en acabar o fallar)
 *
 * Variables d'entorn (docs/altaveu/analisi-editor.md §4.5):
 *   ALTAVEU_MARGE_SEGONS (60) · ALTAVEU_MAX_TALL_SEGONS (600)
 *   ALTAVEU_CONCURRENCIA_DESCARREGA (2) · ALTAVEU_CONCURRENCIA_RENDER (1)
 *   ALTAVEU_FFMPEG_THREADS (0 = auto) · ALTAVEU_NICE (10) · ALTAVEU_PRESET (veryfast)
 *   ALTAVEU_FONT_RETENCIO_DIES (14) · ALTAVEU_EXPORT_RETENCIO_DIES (60)
 *   ALTAVEU_MIN_LLIURE_GB (10) · ALTAVEU_MAX_GB_ESPAI (50)
 *   ALTAVEU_FONTS_DIR (/app/public/fonts/altaveu; si no existeix, public/fonts/altaveu)
 *   FFMPEG_PATH, FFPROBE_PATH, YTDLP_PATH, PLENS_YTDLP_COOKIES, PLENS_YTDLP_ARGS
 */

import { spawn } from "child_process";
import crypto from "crypto";
import fs from "fs/promises";
import { existsSync } from "fs";
import path from "path";
import { Queue, Worker } from "bullmq";
import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { logger } from "./logger";
import { createQueueConnection } from "./redis";
import { resolvePhysicalPath, ensureDir } from "./drive-storage";
import { notify } from "./notificacions";
import { runYtdlp, ytdlpBaseArgs } from "./municipi-plens-pipeline";
import { parseProgresFfmpeg } from "./parlament-transcripcio-ia-core";
import {
  FORMATS,
  clauRender,
  esFormat,
  migrarEdicio,
  tallDe,
  type EdicioClip,
  type FormatClip,
  type SpriteMeta,
} from "./altaveu";
import { generarAss, srtDe } from "./altaveu-ass";
import {
  argsOna,
  argsPlans,
  argsPoster,
  argsPreparacio,
  argsPreparacioLocal,
  argsSprite,
  argsYtdlpInfo,
  argsYtdlpSeccions,
  calculaPics,
  construeixRender,
  fontsDeYtdlp,
  parametresSprite,
  parsePlans,
  ONA_HZ,
} from "./altaveu-ffmpeg";

// ─── Configuració ─────────────────────────────────────────────────────────────

function numEnv(name: string, def: number, min: number, max: number): number {
  const v = Number(process.env[name] ?? "");
  return process.env[name]?.trim() && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : def;
}

export interface AltaveuConfig {
  marge: number;
  maxTall: number;
  concDescarrega: number;
  concRender: number;
  threads: number;
  nice: number;
  preset: string;
  retencioFontDies: number;
  retencioExportDies: number;
  minLliureGb: number;
  maxGbEspai: number;
  fontsDir: string | null;
}

export function altaveuConfig(): AltaveuConfig {
  return {
    marge: numEnv("ALTAVEU_MARGE_SEGONS", 60, 10, 300),
    maxTall: numEnv("ALTAVEU_MAX_TALL_SEGONS", 600, 15, 1800),
    concDescarrega: Math.round(numEnv("ALTAVEU_CONCURRENCIA_DESCARREGA", 2, 1, 4)),
    concRender: Math.round(numEnv("ALTAVEU_CONCURRENCIA_RENDER", 1, 1, 3)),
    threads: Math.round(numEnv("ALTAVEU_FFMPEG_THREADS", 0, 0, 16)),
    nice: Math.round(numEnv("ALTAVEU_NICE", 10, 0, 19)),
    preset: /^(ultrafast|superfast|veryfast|faster|fast|medium|slow|slower|veryslow)$/.test(process.env.ALTAVEU_PRESET ?? "")
      ? process.env.ALTAVEU_PRESET!
      : "veryfast",
    retencioFontDies: numEnv("ALTAVEU_FONT_RETENCIO_DIES", 14, 1, 365),
    retencioExportDies: numEnv("ALTAVEU_EXPORT_RETENCIO_DIES", 60, 1, 3650),
    minLliureGb: numEnv("ALTAVEU_MIN_LLIURE_GB", 10, 0, 100_000),
    maxGbEspai: numEnv("ALTAVEU_MAX_GB_ESPAI", 50, 0, 100_000),
    fontsDir: fontsDir(),
  };
}

function fontsDir(): string | null {
  const candidats = [process.env.ALTAVEU_FONTS_DIR, "/app/public/fonts/altaveu", path.join(process.cwd(), "public", "fonts", "altaveu")];
  for (const c of candidats) if (c && existsSync(c)) return c;
  return null;
}

/** Hash (sha1) de la part de l'edició que afecta el render d'un format. */
export function hashRender(e: EdicioClip, format: FormatClip, fontInici: number | null): string {
  return crypto.createHash("sha1").update(clauRender(e, format, fontInici)).digest("hex");
}

// ─── Fitxers ──────────────────────────────────────────────────────────────────

export function dirClip(espaiId: string, clipId: string): string {
  return path.posix.join("altaveu", espaiId, clipId);
}

async function existeix(rel: string | null | undefined): Promise<boolean> {
  if (!rel) return false;
  try {
    await fs.access(resolvePhysicalPath(rel));
    return true;
  } catch {
    return false;
  }
}

async function esborra(rel: string | null | undefined): Promise<void> {
  if (!rel) return;
  await fs.unlink(resolvePhysicalPath(rel)).catch(() => null);
}

/** Esborra tots els fitxers d'un clip (en eliminar-lo). */
export async function esborrarFitxersClip(espaiId: string, clipId: string): Promise<void> {
  await fs.rm(resolvePhysicalPath(dirClip(espaiId, clipId)), { recursive: true, force: true }).catch(() => null);
}

export async function esborrarFitxersExport(e: { path: string | null; srtPath: string | null; posterPath: string | null }): Promise<void> {
  await Promise.all([esborra(e.path), esborra(e.srtPath), esborra(e.posterPath)]);
}

/** Espai lliure (GB) al disc del Drive, o null si no es pot saber. */
export async function espaiLliureGb(): Promise<number | null> {
  try {
    const statfs = (fs as unknown as { statfs?: (p: string) => Promise<{ bavail: number | bigint; bsize: number | bigint }> }).statfs;
    if (!statfs) return null;
    const s = await statfs(resolvePhysicalPath("."));
    return (Number(s.bavail) * Number(s.bsize)) / 1024 ** 3;
  } catch {
    return null;
  }
}

/** Ocupació (GB) dels fitxers d'Altaveu d'un espai (segons la BD). */
export async function usAltaveuGb(espaiId: string): Promise<number> {
  const [c, e] = await Promise.all([
    prisma.municipiClip.aggregate({ where: { espaiId }, _sum: { fontMida: true, proxyMida: true } }),
    prisma.municipiClipExport.aggregate({ where: { clip: { espaiId }, path: { not: null } }, _sum: { mida: true } }),
  ]);
  return ((c._sum.fontMida ?? 0) + (c._sum.proxyMida ?? 0) + (e._sum.mida ?? 0)) / 1024 ** 3;
}

/** Error si no hi ha prou espai (disc o quota de l'espai municipal). */
export async function comprovaEspai(espaiId: string): Promise<string | null> {
  const cfg = altaveuConfig();
  const lliure = await espaiLliureGb();
  if (lliure !== null && lliure < cfg.minLliureGb) return `No hi ha prou espai al disc del servidor (${lliure.toFixed(1)} GB lliures; mínim ${cfg.minLliureGb} GB)`;
  if (cfg.maxGbEspai > 0) {
    const us = await usAltaveuGb(espaiId);
    if (us >= cfg.maxGbEspai) return `S'ha arribat a la quota d'Altaveu d'aquest espai (${us.toFixed(1)} de ${cfg.maxGbEspai} GB): elimina clips o exportacions antigues`;
  }
  return null;
}

// ─── Processos ────────────────────────────────────────────────────────────────

class Cancellat extends Error {
  constructor() {
    super("Cancel·lat");
  }
}

function ffmpegBin(): string {
  return process.env.FFMPEG_PATH || "ffmpeg";
}

function ffprobeBin(): string {
  if (process.env.FFPROBE_PATH) return process.env.FFPROBE_PATH;
  const f = process.env.FFMPEG_PATH;
  return f ? path.join(path.dirname(f), path.basename(f).replace(/ffmpeg/, "ffprobe")) : "ffprobe";
}

let senseNice = false;

interface OpcionsProces {
  signal: AbortSignal;
  timeoutMs?: number;
  /** Línies de stdout (p. ex. -progress pipe:1) */
  onLine?: (line: string) => void;
  /** Recull stdout sencer en un Buffer (p. ex. PCM de l'ona) */
  binari?: boolean;
  /** Prioritat baixa (nice) */
  nice?: boolean;
}

/** Executa un procés (opcionalment amb `nice -n`) i retorna stdout. */
function executa(bin: string, args: string[], op: OpcionsProces): Promise<{ stdout: string; buffer: Buffer | null }> {
  const n = altaveuConfig().nice;
  const ambNice = !!op.nice && n > 0 && !senseNice;
  return new Promise((resolve, reject) => {
    if (op.signal.aborted) return reject(new Cancellat());
    const child = ambNice ? spawn("nice", ["-n", String(n), bin, ...args], { stdio: ["ignore", "pipe", "pipe"] }) : spawn(bin, args, { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    const chunks: Buffer[] = [];
    let stderr = "";
    let buf = "";
    const kill = () => child.kill("SIGKILL");
    const timer = setTimeout(kill, op.timeoutMs ?? 3 * 3600_000);
    op.signal.addEventListener("abort", kill, { once: true });
    child.stdout.on("data", (d: Buffer) => {
      if (op.binari) {
        chunks.push(d);
        return;
      }
      const s = d.toString();
      if (stdout.length < 5_000_000) stdout += s;
      if (op.onLine) {
        buf += s;
        const lines = buf.split(/\r?\n/);
        buf = lines.pop() ?? "";
        lines.forEach(op.onLine);
      }
    });
    child.stderr.on("data", (d: Buffer) => {
      stderr = (stderr + d.toString()).slice(-4000);
    });
    let fallat = false;
    child.on("error", (err) => {
      fallat = true;
      clearTimeout(timer);
      op.signal.removeEventListener("abort", kill);
      if ((err as NodeJS.ErrnoException).code === "ENOENT") {
        if (ambNice) {
          // Sense `nice` al sistema: es torna a provar sense
          senseNice = true;
          return executa(bin, args, op).then(resolve, reject);
        }
        return reject(new Error(`No s'ha trobat ${path.basename(bin)} al servidor`));
      }
      reject(err);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      op.signal.removeEventListener("abort", kill);
      // Si no s'ha pogut arrencar, l'event «error» ja ha resolt la promesa (o reintentat sense nice)
      if (fallat) return;
      if (op.signal.aborted) return reject(new Cancellat());
      if (code === 0) return resolve({ stdout, buffer: op.binari ? Buffer.concat(chunks) : null });
      const linia = stderr.trim().split("\n").filter(Boolean).pop() ?? "";
      reject(new Error(`${path.basename(bin)} ha fallat (codi ${code}): ${linia.slice(0, 300)}`));
    });
  });
}

function ffmpeg(args: string[], op: Omit<OpcionsProces, "nice">) {
  return executa(ffmpegBin(), args, { ...op, nice: true });
}

async function sondeja(abs: string, signal: AbortSignal): Promise<{ amplada: number; alcada: number; fps: number | null; durada: number | null } | null> {
  try {
    const { stdout } = await executa(
      ffprobeBin(),
      ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height,avg_frame_rate:format=duration", "-of", "json", abs],
      { signal, timeoutMs: 60_000 },
    );
    const j = JSON.parse(stdout) as { streams?: Array<{ width?: number; height?: number; avg_frame_rate?: string }>; format?: { duration?: string } };
    const s = j.streams?.[0];
    if (!s?.width || !s?.height) return null;
    const [a, b] = (s.avg_frame_rate ?? "").split("/").map(Number);
    return { amplada: s.width, alcada: s.height, fps: a && b ? Math.round((a / b) * 100) / 100 : null, durada: Number(j.format?.duration) || null };
  } catch (err) {
    if (err instanceof Cancellat) throw err;
    return null;
  }
}

// ─── Estat a la BD ────────────────────────────────────────────────────────────

const CLIP_ACTIUS = ["PENDENT", "DESCARREGANT", "PREPARANT", "AMPLIANT"];

async function actualitzarClip(id: string, data: Prisma.MunicipiClipUpdateManyMutationInput): Promise<boolean> {
  const r = await prisma.municipiClip.updateMany({ where: { id, estat: { in: CLIP_ACTIUS } }, data });
  return r.count > 0;
}

async function actualitzarExport(id: string, data: Prisma.MunicipiClipExportUpdateManyMutationInput): Promise<boolean> {
  const r = await prisma.municipiClipExport.updateMany({ where: { id, estat: { in: ["PENDENT", "RENDERITZANT"] } }, data });
  return r.count > 0;
}

/** Controls de les feines en curs en aquest procés (clipId o exportId). */
const controls = new Map<string, AbortController>();

/** Atura la feina local d'un clip o d'una exportació (cancel·lació o eliminació). */
export function abortarAltaveu(id: string): void {
  controls.get(id)?.abort();
}

function progresThrottle(fn: (pct: number) => Promise<unknown>): (pct: number) => void {
  let ultim = -1;
  let ultimaEscriptura = 0;
  return (pct) => {
    const p = Math.max(0, Math.min(100, Math.round(pct)));
    const ara = Date.now();
    if (p === ultim || (ara - ultimaEscriptura < 1500 && p < 100)) return;
    ultim = p;
    ultimaEscriptura = ara;
    void fn(p).catch(() => null);
  };
}

// ─── Preparació ───────────────────────────────────────────────────────────────

export interface IntervalFont {
  inici: number;
  fi: number;
}

/** Interval de la font per a un clip: tall ± marge, dins de la durada del ple. */
export function intervalFont(tallInici: number, tallFi: number, durada: number | null, marge = altaveuConfig().marge): IntervalFont {
  const inici = Math.max(0, tallInici - marge);
  const fi = durada ? Math.min(durada, tallFi + marge) : tallFi + marge;
  return { inici: Math.round(inici * 1000) / 1000, fi: Math.round(Math.max(inici + 1, fi) * 1000) / 1000 };
}

/**
 * Prepara (o amplia) la font d'un clip. `ampliar` = interval demanat (es fusiona
 * amb la font actual); sense, tall ± marge.
 */
export async function processarClip(clipId: string, ampliar?: IntervalFont | null): Promise<void> {
  const clip = await prisma.municipiClip.findUnique({
    where: { id: clipId },
    include: { ple: { select: { youtubeUrl: true, youtubeId: true, duradaSegons: true } } },
  });
  if (!clip || !CLIP_ACTIUS.includes(clip.estat)) return;
  const esAmpliacio = clip.estat === "AMPLIANT";
  const cfg = altaveuConfig();
  const ctrl = new AbortController();
  controls.set(clipId, ctrl);
  const dir = dirClip(clip.espaiId, clip.id);
  const tmpRel = path.posix.join(dir, "tmp", `prep-${Date.now()}`);
  const tmpAbs = resolvePhysicalPath(tmpRel);
  const durPle = clip.ple.duradaSegons ?? null;

  // Interval de la font
  let iv = intervalFont(clip.tallInici, clip.tallFi, durPle, cfg.marge);
  if (esAmpliacio) {
    const demanat = ampliar ?? iv;
    iv = {
      inici: Math.max(0, Math.min(demanat.inici, clip.fontInici ?? demanat.inici, iv.inici)),
      fi: Math.max(demanat.fi, clip.fontFi ?? demanat.fi, iv.fi),
    };
    if (durPle) iv.fi = Math.min(durPle, iv.fi);
  }

  const faseBase = esAmpliacio ? "Ampliant la font" : "Descarregant el tros";
  try {
    const sensEspai = await comprovaEspai(clip.espaiId);
    if (sensEspai) throw new Error(sensEspai);
    if (!(await actualitzarClip(clipId, { ...(esAmpliacio ? {} : { estat: "DESCARREGANT" }), progres: 2, fase: "Llegint la informació del vídeo", error: null }))) throw new Cancellat();

    await fs.mkdir(tmpAbs, { recursive: true });
    const fontTmp = path.join(tmpAbs, "font.mp4");
    const proxyTmp = path.join(tmpAbs, "proxy.mp4");
    const durada = Math.round((iv.fi - iv.inici) * 1000) / 1000;
    const progres = progresThrottle((pct) => actualitzarClip(clipId, { progres: 5 + Math.round(pct * 0.75), fase: `${faseBase} · ${pct}%` }));
    const onLine = (l: string) => {
      const s = parseProgresFfmpeg(l);
      if (s !== null) progres((s / durada) * 100);
    };

    // 1. URL directes (yt-dlp -J) i tall exacte amb ffmpeg (opció A)
    let formatId: string | null = null;
    let ok = false;
    let errA: unknown = null;
    try {
      const { stdout } = await runYtdlp([...ytdlpBaseArgs(), ...argsYtdlpInfo(clip.ple.youtubeUrl)], ctrl.signal, undefined, 120_000);
      const fonts = fontsDeYtdlp(JSON.parse(stdout));
      if (!fonts) throw new Error("yt-dlp no ha retornat cap URL de vídeo");
      if (fonts.enDirecte) throw new Error("El vídeo és una emissió en directe o programada");
      formatId = fonts.formatId;
      await actualitzarClip(clipId, { progres: 5, fase: `${faseBase} · 0%` });
      await ffmpeg(argsPreparacio({ fonts, inici: iv.inici, durada, fontPath: fontTmp, proxyPath: proxyTmp, preset: cfg.preset, threads: cfg.threads }), {
        signal: ctrl.signal,
        onLine,
        timeoutMs: Math.max(30 * 60_000, durada * 20_000),
      });
      ok = true;
    } catch (err) {
      if (ctrl.signal.aborted || err instanceof Cancellat) throw new Cancellat();
      errA = err;
      logger.warn({ err: String(err), clipId }, "[altaveu] Lectura directa fallida: es prova amb --download-sections");
    }

    // 2. Reserva (opció B): yt-dlp descarrega el tros i ffmpeg el recodifica
    if (!ok) {
      if (/directe o programada/.test(String((errA as Error)?.message))) throw errA;
      await actualitzarClip(clipId, { progres: 5, fase: `${faseBase} (mètode alternatiu)` });
      const raw = path.join(tmpAbs, "raw.mp4");
      await runYtdlp([...ytdlpBaseArgs(), ...argsYtdlpSeccions(clip.ple.youtubeUrl, iv.inici, iv.fi, raw)], ctrl.signal, undefined, 2 * 3600_000);
      if (!existsSync(raw)) throw new Error(`No s'ha pogut descarregar el tros del vídeo: ${(errA as Error)?.message ?? ""}`.slice(0, 500));
      await ffmpeg(argsPreparacioLocal({ entrada: raw, durada, fontPath: fontTmp, proxyPath: proxyTmp, preset: cfg.preset, threads: cfg.threads }), {
        signal: ctrl.signal,
        onLine,
        timeoutMs: Math.max(30 * 60_000, durada * 20_000),
      });
      await fs.unlink(raw).catch(() => null);
    }

    // 3. Derivats
    if (!(await actualitzarClip(clipId, { ...(esAmpliacio ? {} : { estat: "PREPARANT" }), progres: 82, fase: "Preparant miniatures i ona" }))) throw new Cancellat();
    const info = await sondeja(fontTmp, ctrl.signal);
    if (!info) throw new Error("ffmpeg no ha generat un vídeo vàlid");
    const proxyInfo = await sondeja(proxyTmp, ctrl.signal);
    const duradaReal = info.durada ?? durada;

    const sp = parametresSprite(duradaReal);
    await ffmpeg(argsSprite(proxyTmp, path.join(tmpAbs, "sprite.jpg"), sp, cfg.threads), { signal: ctrl.signal, timeoutMs: 20 * 60_000 });
    const pw = proxyInfo?.amplada ?? 960;
    const ph = proxyInfo?.alcada ?? 540;
    const spriteMeta: SpriteMeta = { columnes: sp.columnes, files: sp.files, interval: sp.interval, cw: Math.max(2, Math.round((sp.alcada * pw) / ph / 2) * 2), ch: sp.alcada, n: sp.n };
    await actualitzarClip(clipId, { progres: 88 });

    const mig = (clip.tallInici + clip.tallFi) / 2 - iv.inici;
    await ffmpeg(argsPoster(proxyTmp, Math.min(Math.max(0, mig), Math.max(0, duradaReal - 0.2)), path.join(tmpAbs, "poster.jpg")), { signal: ctrl.signal, timeoutMs: 120_000 });

    const { buffer } = await ffmpeg(argsOna(proxyTmp), { signal: ctrl.signal, binari: true, timeoutMs: 20 * 60_000 });
    const pcm = buffer ? new Int16Array(buffer.buffer, buffer.byteOffset, Math.floor(buffer.byteLength / 2)) : new Int16Array(0);
    await fs.writeFile(path.join(tmpAbs, "ona.json"), JSON.stringify({ hz: ONA_HZ, pics: calculaPics(pcm) }));
    await actualitzarClip(clipId, { progres: 93, fase: "Detectant canvis de pla" });

    let plans: number[] = [];
    try {
      const { stdout } = await ffmpeg(argsPlans(proxyTmp), { signal: ctrl.signal, timeoutMs: 30 * 60_000 });
      plans = parsePlans(stdout).map((t) => Math.round((t + iv.inici) * 100) / 100);
    } catch (err) {
      if (err instanceof Cancellat) throw err;
      logger.warn({ err: String(err), clipId }, "[altaveu] No s'han pogut detectar els canvis de pla");
    }

    // 4. Substitució atòmica dels fitxers
    const actual = await prisma.municipiClip.findUnique({ where: { id: clipId }, select: { estat: true } });
    if (!actual || !CLIP_ACTIUS.includes(actual.estat)) throw new Cancellat();
    const finals: Record<string, string> = {};
    for (const nom of ["font.mp4", "proxy.mp4", "sprite.jpg", "ona.json", "poster.jpg"]) {
      const desti = path.posix.join(dir, nom);
      await fs.rename(path.join(tmpAbs, nom), resolvePhysicalPath(desti));
      finals[nom] = desti;
    }
    const [fontSt, proxySt] = await Promise.all([fs.stat(resolvePhysicalPath(finals["font.mp4"])), fs.stat(resolvePhysicalPath(finals["proxy.mp4"]))]);

    const llest = await actualitzarClip(clipId, {
      estat: "LLEST",
      progres: 100,
      fase: null,
      error: null,
      fontInici: iv.inici,
      fontFi: Math.round((iv.inici + duradaReal) * 1000) / 1000,
      fontPath: finals["font.mp4"],
      proxyPath: finals["proxy.mp4"],
      fontMida: fontSt.size,
      proxyMida: proxySt.size,
      fontAmplada: info.amplada,
      fontAlcada: info.alcada,
      fontFps: info.fps,
      spritePath: finals["sprite.jpg"],
      spriteMeta: spriteMeta as unknown as Prisma.InputJsonValue,
      onaPath: finals["ona.json"],
      posterPath: finals["poster.jpg"],
      plans: plans as unknown as Prisma.InputJsonValue,
      fontFormat: formatId?.slice(0, 60) ?? null,
    });
    if (!llest) throw new Cancellat();
    logger.info({ clipId, durada: duradaReal, mida: fontSt.size + proxySt.size }, "[altaveu] Font preparada");
    await encuarExportacionsPendents(clipId);
  } catch (err) {
    if (err instanceof Cancellat || ctrl.signal.aborted) return;
    const missatge = (err instanceof Error ? err.message : String(err)).slice(0, 1000);
    logger.warn({ err: missatge, clipId }, "[altaveu] Error preparant el clip");
    if (esAmpliacio && clip.fontPath && (await existeix(clip.fontPath))) {
      // La font anterior continua sent vàlida: es torna a LLEST amb l'avís
      await actualitzarClip(clipId, { estat: "LLEST", progres: 100, fase: null, error: `No s'ha pogut ampliar la font: ${missatge}`.slice(0, 1000) });
    } else {
      await actualitzarClip(clipId, { estat: "ERROR", fase: null, error: missatge });
      const c = await prisma.municipiClip.findUnique({ where: { id: clipId }, select: { exportarEnLlest: true } });
      if (c?.exportarEnLlest.length) await notificarClip(clipId, "error", missatge);
    }
  } finally {
    if (controls.get(clipId) === ctrl) controls.delete(clipId);
    await fs.rm(tmpAbs, { recursive: true, force: true }).catch(() => null);
  }
}

/** En arribar a LLEST: crea i encua les exportacions demanades en crear el clip. */
async function encuarExportacionsPendents(clipId: string): Promise<void> {
  const clip = await prisma.municipiClip.findUnique({ where: { id: clipId }, select: { exportarEnLlest: true, edicio: true, autorId: true, fontInici: true } });
  if (!clip?.exportarEnLlest.length) return;
  await prisma.municipiClip.update({ where: { id: clipId }, data: { exportarEnLlest: [] } });
  let edicio: EdicioClip;
  try {
    edicio = migrarEdicio(clip.edicio);
  } catch {
    return;
  }
  for (const f of Array.from(new Set(clip.exportarEnLlest))) {
    if (!esFormat(f)) continue;
    const ja = await prisma.municipiClipExport.findFirst({ where: { clipId, format: f, estat: { in: ["PENDENT", "RENDERITZANT"] } }, select: { id: true } });
    if (ja) {
      // Exportació que esperava la font: nou intent perquè BullMQ no la descarti com a repetida
      // (amb l'edició actual: pot haver canviat mentre es preparava la font)
      const r = await prisma.municipiClipExport.update({
        where: { id: ja.id },
        data: { intents: { increment: 1 }, estat: "PENDENT", fase: "A la cua", edicio: edicio as unknown as Prisma.InputJsonValue, edicioHash: hashRender(edicio, f, clip.fontInici) },
      });
      await encuarRender(ja.id, r.intents);
      continue;
    }
    const exp = await prisma.municipiClipExport.create({
      data: { clipId, autorId: clip.autorId, format: f, edicio: edicio as unknown as Prisma.InputJsonValue, edicioHash: hashRender(edicio, f, clip.fontInici) },
    });
    await encuarRender(exp.id, 0);
  }
}

// ─── Render ───────────────────────────────────────────────────────────────────

export async function renderitzarExport(exportId: string): Promise<void> {
  const exp = await prisma.municipiClipExport.findUnique({
    where: { id: exportId },
    include: {
      clip: {
        select: {
          id: true, espaiId: true, estat: true, titol: true, fontInici: true, fontFi: true, fontPath: true, fontAmplada: true, fontAlcada: true, fontFps: true,
          ple: { select: { titol: true, dataPle: true, youtubeId: true } },
        },
      },
    },
  });
  if (!exp || !["PENDENT", "RENDERITZANT"].includes(exp.estat)) return;
  const clip = exp.clip;
  if (!esFormat(exp.format)) {
    await actualitzarExport(exportId, { estat: "ERROR", error: "Format desconegut" });
    return;
  }
  const format = exp.format;
  // La font encara s'està preparant: en arribar a LLEST s'encuarà (exportarEnLlest)
  if (clip.estat !== "LLEST") {
    if (CLIP_ACTIUS.includes(clip.estat) && clip.estat !== "AMPLIANT") {
      await prisma.municipiClip.update({ where: { id: clip.id }, data: { exportarEnLlest: { push: format } } }).catch(() => null);
      await actualitzarExport(exportId, { estat: "PENDENT", fase: "Esperant que la font estigui llesta" });
      return;
    }
    if (clip.estat !== "AMPLIANT") {
      await actualitzarExport(exportId, { estat: "ERROR", error: "La font del clip no està disponible (prepara o restaura el clip)" });
      await notificarExport(exportId, "error");
      return;
    }
  }

  const cfg = altaveuConfig();
  const ctrl = new AbortController();
  controls.set(exportId, ctrl);
  const dir = dirClip(clip.espaiId, clip.id);
  const tmpRel = path.posix.join(dir, "tmp", `exp-${exportId}-${Date.now()}`);
  const tmpAbs = resolvePhysicalPath(tmpRel);
  const t0 = Date.now();
  try {
    if (!clip.fontPath || clip.fontInici === null || clip.fontFi === null || !clip.fontAmplada || !clip.fontAlcada || !(await existeix(clip.fontPath))) {
      throw new Error("La font del clip no està disponible (restaura-la o torna a preparar el clip)");
    }
    const edicio = migrarEdicio(exp.edicio);
    const { inici, fi } = tallDe(edicio.trams);
    if (inici < clip.fontInici - 0.05 || fi > clip.fontFi + 0.05) throw new Error("Cal ampliar la font: el tall surt del tros descarregat");
    const lliure = await espaiLliureGb();
    if (lliure !== null && lliure < Math.min(1, cfg.minLliureGb)) throw new Error("No hi ha prou espai al disc del servidor");

    if (!(await actualitzarExport(exportId, { estat: "RENDERITZANT", progres: 1, fase: `Renderitzant ${format}`, error: null }))) throw new Cancellat();
    await fs.mkdir(tmpAbs, { recursive: true });

    const titol = edicio.textos.find((t) => t.tipus === "ganxo" || t.tipus === "titol")?.text || clip.titol || clip.ple.titol || "Clip";
    const assAbs = path.join(tmpAbs, "subtitols.ass");
    await fs.writeFile(assAbs, generarAss(edicio, format, { titol }), "utf8");
    const sortidaTmp = path.join(tmpAbs, "render.mp4");
    const data = clip.ple.dataPle ? clip.ple.dataPle.toISOString().slice(0, 10) : null;
    const cmd = construeixRender({
      edicio, format,
      fontInici: clip.fontInici, fontAmplada: clip.fontAmplada, fontAlcada: clip.fontAlcada, fontFps: clip.fontFps,
      entrada: resolvePhysicalPath(clip.fontPath),
      assPath: assAbs,
      fontsDir: cfg.fontsDir,
      sortida: sortidaTmp,
      preset: cfg.preset,
      threads: cfg.threads,
      metadades: {
        titol,
        comentari: [clip.ple.titol, data, `https://youtu.be/${clip.ple.youtubeId}?t=${Math.floor(inici)}`].filter(Boolean).join(" · "),
      },
    });
    const progres = progresThrottle((pct) => actualitzarExport(exportId, { progres: Math.min(97, Math.max(1, pct)), fase: `Renderitzant ${format} · ${pct}%` }));
    await ffmpeg(cmd.args, {
      signal: ctrl.signal,
      timeoutMs: Math.max(20 * 60_000, cmd.durada * 60_000),
      onLine: (l) => {
        const s = parseProgresFfmpeg(l);
        if (s !== null) progres((s / cmd.durada) * 100);
      },
    });
    const st = await fs.stat(sortidaTmp).catch(() => null);
    if (!st || st.size < 1000) throw new Error("ffmpeg no ha generat el vídeo");

    // Pòster i subtítols tancats
    await ffmpeg(argsPoster(sortidaTmp, cmd.durada / 2, path.join(tmpAbs, "poster.jpg"), 640), { signal: ctrl.signal, timeoutMs: 120_000 }).catch((err) => {
      if (err instanceof Cancellat) throw err;
    });
    await fs.writeFile(path.join(tmpAbs, "subtitols.srt"), srtDe(edicio), "utf8");

    const exportsRel = path.posix.join(dir, "exports");
    await ensureDir(path.join(resolvePhysicalPath(exportsRel), "x"));
    const mp4 = path.posix.join(exportsRel, `${exportId}.mp4`);
    const jpg = path.posix.join(exportsRel, `${exportId}.jpg`);
    const srt = path.posix.join(exportsRel, `${exportId}.srt`);
    await fs.rename(sortidaTmp, resolvePhysicalPath(mp4));
    await fs.rename(path.join(tmpAbs, "subtitols.srt"), resolvePhysicalPath(srt));
    const teJpg = existsSync(path.join(tmpAbs, "poster.jpg"));
    if (teJpg) await fs.rename(path.join(tmpAbs, "poster.jpg"), resolvePhysicalPath(jpg));

    const ok = await actualitzarExport(exportId, {
      estat: "COMPLETAT",
      progres: 100,
      fase: null,
      error: null,
      path: mp4,
      srtPath: srt,
      posterPath: teJpg ? jpg : null,
      mida: st.size,
      durada: Math.round(cmd.durada * 100) / 100,
      amplada: FORMATS[format].w,
      alcada: FORMATS[format].h,
      renderMs: Date.now() - t0,
      completatAt: new Date(),
      // El hash es fixa amb la font amb què s'ha renderitzat de debò
      edicioHash: hashRender(edicio, format, clip.fontInici),
    });
    if (!ok) {
      await esborrarFitxersExport({ path: mp4, srtPath: srt, posterPath: teJpg ? jpg : null });
      throw new Cancellat();
    }
    logger.info({ exportId, format, ms: Date.now() - t0, mida: st.size }, "[altaveu] Exportació completada");
    await notificarExport(exportId, "ok");
  } catch (err) {
    if (err instanceof Cancellat || ctrl.signal.aborted) return;
    const missatge = (err instanceof Error ? err.message : String(err)).slice(0, 1000);
    logger.warn({ err: missatge, exportId }, "[altaveu] Error renderitzant");
    if (await actualitzarExport(exportId, { estat: "ERROR", fase: null, error: missatge })) await notificarExport(exportId, "error");
  } finally {
    if (controls.get(exportId) === ctrl) controls.delete(exportId);
    await fs.rm(tmpAbs, { recursive: true, force: true }).catch(() => null);
  }
}

// ─── Notificacions ────────────────────────────────────────────────────────────

async function urlClip(espaiId: string, clipId: string): Promise<string | null> {
  const espai = await prisma.espaiMunicipal.findUnique({ where: { id: espaiId }, select: { slug: true } });
  return espai ? `/municipi/${espai.slug}/altaveu?clip=${encodeURIComponent(clipId)}` : null;
}

function nomClip(c: { titol: string | null; ple: { titol: string | null } }): string {
  return c.titol || c.ple.titol || "clip del ple";
}

async function notificarExport(exportId: string, resultat: "ok" | "error"): Promise<void> {
  const e = await prisma.municipiClipExport.findUnique({
    where: { id: exportId },
    select: { format: true, error: true, autorId: true, clip: { select: { id: true, espaiId: true, autorId: true, titol: true, ple: { select: { titol: true } } } } },
  });
  if (!e) return;
  const dest = e.autorId ?? e.clip.autorId;
  if (!dest) return;
  await notify([dest], {
    tipus: "ALTAVEU",
    titol: resultat === "ok" ? `Clip exportat (${e.format}): ${nomClip(e.clip)}` : `No s'ha pogut exportar el clip (${e.format}): ${nomClip(e.clip)}`,
    cos: resultat === "error" ? e.error : null,
    url: await urlClip(e.clip.espaiId, e.clip.id),
    entitatId: e.clip.id,
  });
}

async function notificarClip(clipId: string, _resultat: "error", missatge: string): Promise<void> {
  const c = await prisma.municipiClip.findUnique({ where: { id: clipId }, select: { id: true, espaiId: true, autorId: true, titol: true, ple: { select: { titol: true } } } });
  if (!c?.autorId) return;
  await notify([c.autorId], {
    tipus: "ALTAVEU",
    titol: `No s'ha pogut preparar el clip: ${nomClip(c)}`,
    cos: missatge,
    url: await urlClip(c.espaiId, c.id),
    entitatId: c.id,
  });
}

// ─── Cua ──────────────────────────────────────────────────────────────────────

const QUEUE_NAME = "municipi-altaveu";

type JobData = { clipId: string; ampliar?: IntervalFont | null } | { exportId: string };

class Semafor {
  private actius = 0;
  private espera: Array<() => void> = [];
  constructor(private max: () => number) {}
  async adquirir(): Promise<() => void> {
    if (this.actius >= this.max()) await new Promise<void>((r) => this.espera.push(r));
    this.actius++;
    let alliberat = false;
    return () => {
      if (alliberat) return;
      alliberat = true;
      this.actius--;
      this.espera.shift()?.();
    };
  }
  get ocupat(): boolean {
    return this.actius >= this.max();
  }
}

const semPreparar = new Semafor(() => altaveuConfig().concDescarrega);
const semRender = new Semafor(() => altaveuConfig().concRender);

async function executaPreparacio(clipId: string, ampliar?: IntervalFont | null): Promise<void> {
  const allibera = await semPreparar.adquirir();
  try {
    await processarClip(clipId, ampliar);
  } finally {
    allibera();
  }
}

async function executaRender(exportId: string): Promise<void> {
  const allibera = await semRender.adquirir();
  try {
    await renderitzarExport(exportId);
  } finally {
    allibera();
  }
}

let queue: Queue<JobData> | null | undefined;
function getQueue(): Queue<JobData> | null {
  if (queue !== undefined) return queue;
  const connection = createQueueConnection();
  queue = connection
    ? new Queue<JobData>(QUEUE_NAME, {
        connection,
        defaultJobOptions: { attempts: 1, removeOnComplete: { age: 3600, count: 500 }, removeOnFail: { age: 86400 } },
      })
    : null;
  return queue;
}

// Cues en memòria (sense Redis)
const pendentsPrep: Array<{ clipId: string; ampliar?: IntervalFont | null }> = [];
const pendentsRender: string[] = [];
const enCurs = new Set<string>();

function bombejar(): void {
  // Renders primer (l'usuari està esperant)
  while (!semRender.ocupat && pendentsRender.length) {
    const id = pendentsRender.shift()!;
    if (enCurs.has(id)) continue;
    enCurs.add(id);
    executaRender(id)
      .catch((err) => logger.error({ err, exportId: id }, "[altaveu] Error inesperat renderitzant"))
      .finally(() => {
        enCurs.delete(id);
        bombejar();
      });
  }
  while (!semPreparar.ocupat && pendentsPrep.length) {
    const job = pendentsPrep.shift()!;
    if (enCurs.has(job.clipId)) continue;
    enCurs.add(job.clipId);
    executaPreparacio(job.clipId, job.ampliar)
      .catch((err) => logger.error({ err, clipId: job.clipId }, "[altaveu] Error inesperat preparant"))
      .finally(() => {
        enCurs.delete(job.clipId);
        bombejar();
      });
  }
}

/** Encua la preparació (o ampliació) de la font d'un clip. Idempotent per intent. */
export async function encuarPreparacio(clipId: string, intent: number, ampliar?: IntervalFont | null): Promise<void> {
  const q = getQueue();
  if (q) {
    startAltaveuWorker();
    await q.add("preparar", { clipId, ampliar: ampliar ?? null }, { jobId: `prep-${clipId}-${intent}`, priority: 5 });
    return;
  }
  if (!pendentsPrep.some((p) => p.clipId === clipId) && !enCurs.has(clipId)) pendentsPrep.push({ clipId, ampliar });
  bombejar();
}

/** Encua el render d'una exportació. Idempotent per intent. */
export async function encuarRender(exportId: string, intent: number): Promise<void> {
  const q = getQueue();
  if (q) {
    startAltaveuWorker();
    await q.add("renderitzar", { exportId }, { jobId: `exp-${exportId}-${intent}`, priority: 1 });
    return;
  }
  if (!pendentsRender.includes(exportId) && !enCurs.has(exportId)) pendentsRender.push(exportId);
  bombejar();
}

let workerStarted = false;

/** Arrenca el worker (idempotent) i reprèn les feines que van quedar a mitges. */
export function startAltaveuWorker(): void {
  if (workerStarted) return;
  workerStarted = true;
  const conn = createQueueConnection();
  if (conn) {
    const cfg = altaveuConfig();
    const worker = new Worker<JobData>(
      QUEUE_NAME,
      (job) => ("exportId" in job.data ? executaRender(job.data.exportId) : executaPreparacio(job.data.clipId, job.data.ampliar)),
      { connection: conn, concurrency: cfg.concDescarrega + cfg.concRender, lockDuration: 120_000 },
    );
    worker.on("failed", (job, err) => logger.error({ err, jobId: job?.id }, "[workers:municipi-altaveu] job failed"));
  }
  void recuperarAltaveu().catch((err) => logger.warn({ err }, "[altaveu] No s'han pogut reprendre les feines pendents"));
}

/** Després d'un reinici: torna a encuar clips i exportacions que estaven en curs. */
async function recuperarAltaveu(): Promise<void> {
  const [clips, exps] = await Promise.all([
    prisma.municipiClip.findMany({ where: { estat: { in: CLIP_ACTIUS } }, select: { id: true, intents: true }, orderBy: { createdAt: "asc" } }),
    prisma.municipiClipExport.findMany({ where: { estat: { in: ["PENDENT", "RENDERITZANT"] } }, select: { id: true, intents: true }, orderBy: { createdAt: "asc" } }),
  ]);
  const q = getQueue();
  const viu = async (jobId: string) => {
    if (!q) return false;
    const job = await q.getJob(jobId);
    const st = job ? await job.getState() : null;
    if (st === "waiting" || st === "active" || st === "delayed" || st === "prioritized" || st === "waiting-children") return true;
    if (job) await job.remove().catch(() => null);
    return false;
  };
  for (const c of clips) if (!(await viu(`prep-${c.id}-${c.intents}`))) await encuarPreparacio(c.id, c.intents);
  for (const e of exps) if (!(await viu(`exp-${e.id}-${e.intents}`))) await encuarRender(e.id, e.intents);
  if (clips.length || exps.length) logger.info({ clips: clips.length, exportacions: exps.length }, "[altaveu] Feines represes");
}

/** Posicions a la cua dels clips PENDENT (1 = el següent), de tots els espais. */
export async function posicionsCua(): Promise<Map<string, number>> {
  const pendents = await prisma.municipiClip.findMany({ where: { estat: "PENDENT" }, select: { id: true }, orderBy: { createdAt: "asc" }, take: 1000 });
  return new Map(pendents.map((p, i) => [p.id, i + 1]));
}

// ─── Neteja (cron diari) ──────────────────────────────────────────────────────

/**
 * Retenció: arxiva les fonts sense editar fa ALTAVEU_FONT_RETENCIO_DIES (es
 * poden restaurar), esborra les exportacions de fa més
 * d'ALTAVEU_EXPORT_RETENCIO_DIES (la fila es conserva), els fitxers dels clips
 * en ERROR/CANCELLAT de fa més de 7 dies i els temporals i directoris orfes.
 */
export async function netejarAltaveu(): Promise<{ arxivats: number; exportacions: number; errors: number; orfes: number }> {
  const cfg = altaveuConfig();
  const ara = Date.now();
  const limitFont = new Date(ara - cfg.retencioFontDies * 86400_000);
  const limitExport = new Date(ara - cfg.retencioExportDies * 86400_000);
  const limitErrors = new Date(ara - 7 * 86400_000);

  // 1. Fonts antigues → ARXIVAT
  const vells = await prisma.municipiClip.findMany({
    where: { estat: "LLEST", updatedAt: { lt: limitFont }, OR: [{ editatAt: null }, { editatAt: { lt: limitFont } }] },
    select: { id: true, fontPath: true, proxyPath: true, spritePath: true, onaPath: true, exportacions: { where: { estat: { in: ["PENDENT", "RENDERITZANT"] } }, select: { id: true } } },
  });
  let arxivats = 0;
  for (const c of vells) {
    if (c.exportacions.length) continue;
    const r = await prisma.municipiClip.updateMany({
      where: { id: c.id, estat: "LLEST" },
      data: { estat: "ARXIVAT", fontPath: null, proxyPath: null, spritePath: null, onaPath: null, spriteMeta: Prisma.DbNull, fontMida: null, proxyMida: null, fase: null },
    });
    if (!r.count) continue;
    await Promise.all([esborra(c.fontPath), esborra(c.proxyPath), esborra(c.spritePath), esborra(c.onaPath)]);
    arxivats++;
  }

  // 2. Exportacions antigues: s'esborra el fitxer, es conserva la fila
  const exps = await prisma.municipiClipExport.findMany({
    where: { estat: "COMPLETAT", path: { not: null }, completatAt: { lt: limitExport } },
    select: { id: true, path: true, srtPath: true, posterPath: true },
  });
  for (const e of exps) {
    await esborrarFitxersExport(e);
    await prisma.municipiClipExport.update({ where: { id: e.id }, data: { path: null, srtPath: null, posterPath: null } });
  }

  // 3. Clips amb error o cancel·lats
  const errors = await prisma.municipiClip.findMany({
    where: { estat: { in: ["ERROR", "CANCELLAT"] }, updatedAt: { lt: limitErrors }, OR: [{ fontPath: { not: null } }, { proxyPath: { not: null } }, { posterPath: { not: null } }] },
    select: { id: true, espaiId: true },
  });
  for (const c of errors) {
    await fs.rm(resolvePhysicalPath(path.posix.join(dirClip(c.espaiId, c.id))), { recursive: true, force: true }).catch(() => null);
    await prisma.municipiClip.update({
      where: { id: c.id },
      data: { fontPath: null, proxyPath: null, spritePath: null, onaPath: null, posterPath: null, spriteMeta: Prisma.DbNull, fontMida: null, proxyMida: null },
    });
    await prisma.municipiClipExport.updateMany({ where: { clipId: c.id }, data: { path: null, srtPath: null, posterPath: null } });
  }

  // 4. Temporals i directoris orfes
  let orfes = 0;
  try {
    const arrel = resolvePhysicalPath("altaveu");
    const espais = await fs.readdir(arrel).catch(() => [] as string[]);
    for (const espaiId of espais) {
      const clipsDir = path.join(arrel, espaiId);
      const ids = await fs.readdir(clipsDir).catch(() => [] as string[]);
      if (!ids.length) continue;
      const existents = new Set(
        (await prisma.municipiClip.findMany({ where: { id: { in: ids } }, select: { id: true } })).map((c) => c.id),
      );
      for (const id of ids) {
        const abs = path.join(clipsDir, id);
        if (!existents.has(id)) {
          await fs.rm(abs, { recursive: true, force: true }).catch(() => null);
          orfes++;
          continue;
        }
        const tmp = path.join(abs, "tmp");
        for (const t of await fs.readdir(tmp).catch(() => [] as string[])) {
          const st = await fs.stat(path.join(tmp, t)).catch(() => null);
          // Els temporals en ús tenen menys de 12 h (les feines tenen temps màxim)
          if (st && ara - st.mtimeMs > 12 * 3600_000) {
            await fs.rm(path.join(tmp, t), { recursive: true, force: true }).catch(() => null);
            orfes++;
          }
        }
      }
    }
  } catch (err) {
    logger.warn({ err: String(err) }, "[altaveu] Error netejant temporals");
  }

  return { arxivats, exportacions: exps.length, errors: errors.length, orfes };
}
