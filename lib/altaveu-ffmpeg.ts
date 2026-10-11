/**
 * Altaveu — construcció dels arguments d'ffmpeg i yt-dlp (pur, testejable).
 * L'execució és a lib/altaveu-pipeline.ts. Comandes provades: vegeu
 * docs/altaveu/analisi-editor.md §5.2 (preparació) i §5.6 (render).
 */

import {
  FORMATS,
  duradaSortida,
  enquadreDe,
  geometriaEncaixat,
  geometriaRetall,
  type EdicioClip,
  type FormatClip,
} from "./altaveu";

// ─── yt-dlp ───────────────────────────────────────────────────────────────────

/** Selector de format: H.264 ≤ 1080p + àudio m4a (el més compatible per llegir amb ffmpeg). */
export const SELECTOR_FORMAT_YT =
  "bv*[height<=1080][vcodec^=avc1]+ba[ext=m4a]/b[height<=1080][ext=mp4]/bv*[height<=1080]+ba/b[height<=1080]/b";

/** Arguments (després dels base) per obtenir les URL directes amb `yt-dlp -J`. */
export function argsYtdlpInfo(url: string): string[] {
  return ["-J", "-f", SELECTOR_FORMAT_YT, url];
}

/** Opció B (reserva): descàrrega del tros amb --download-sections. */
export function argsYtdlpSeccions(url: string, inici: number, fi: number, sortida: string): string[] {
  return [
    "-f", SELECTOR_FORMAT_YT,
    "--download-sections", `*${inici.toFixed(3)}-${fi.toFixed(3)}`,
    "--force-keyframes-at-cuts",
    "--merge-output-format", "mp4",
    "-o", sortida,
    url,
  ];
}

export interface FontsYoutube {
  videoUrl: string;
  /** null = format combinat (vídeo i àudio a la mateixa URL) */
  audioUrl: string | null;
  headers: Record<string, string>;
  amplada: number | null;
  alcada: number | null;
  fps: number | null;
  durada: number | null;
  /** "137+140" */
  formatId: string | null;
  enDirecte: boolean;
}

interface YtFormat {
  url?: string;
  format_id?: string;
  vcodec?: string;
  acodec?: string;
  width?: number;
  height?: number;
  fps?: number;
  http_headers?: Record<string, string>;
}

/** Extreu les URL directes i capçaleres de la sortida de `yt-dlp -J`. */
export function fontsDeYtdlp(json: unknown): FontsYoutube | null {
  if (!json || typeof json !== "object") return null;
  const o = json as Record<string, unknown> & YtFormat & { requested_formats?: YtFormat[]; duration?: number; is_live?: boolean; live_status?: string };
  const enDirecte = !!o.is_live || o.live_status === "is_live" || o.live_status === "is_upcoming";
  const req = Array.isArray(o.requested_formats) ? o.requested_formats.filter((f) => f && typeof f.url === "string") : [];
  let video: YtFormat | undefined;
  let audio: YtFormat | undefined;
  if (req.length >= 2) {
    video = req.find((f) => f.vcodec && f.vcodec !== "none") ?? req[0];
    audio = req.find((f) => f !== video && f.acodec && f.acodec !== "none") ?? req.find((f) => f !== video);
  } else if (req.length === 1) {
    video = req[0];
  } else if (typeof o.url === "string") {
    video = o;
  }
  if (!video?.url) return null;
  const headers = { ...(o.http_headers ?? {}), ...(video.http_headers ?? {}) };
  return {
    videoUrl: video.url,
    audioUrl: audio?.url ?? null,
    headers,
    amplada: num(video.width ?? o.width),
    alcada: num(video.height ?? o.height),
    fps: num(video.fps ?? o.fps),
    durada: num(o.duration),
    formatId: typeof o.format_id === "string" ? o.format_id : [video.format_id, audio?.format_id].filter(Boolean).join("+") || null,
    enDirecte,
  };
}

function num(v: unknown): number | null {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
}

// ─── Comú ─────────────────────────────────────────────────────────────────────

const BASE = ["-hide_banner", "-nostdin", "-nostats", "-loglevel", "error", "-y"];

function threadsArgs(threads: number): string[] {
  return threads > 0 ? ["-threads", String(threads)] : [];
}

function t3(n: number): string {
  return (Math.round(n * 1000) / 1000).toFixed(3);
}

/** Opcions d'entrada per a una URL HTTP (capçaleres, reconnexió). */
function entradaHttp(url: string, headers: Record<string, string>, inici: number): string[] {
  const ua = headers["User-Agent"] ?? headers["user-agent"];
  const altres = Object.entries(headers)
    .filter(([k]) => k.toLowerCase() !== "user-agent")
    .map(([k, v]) => `${k}: ${v}\r\n`)
    .join("");
  return [
    ...(ua ? ["-user_agent", ua] : []),
    ...(altres ? ["-headers", altres] : []),
    "-rw_timeout", "30000000",
    "-reconnect", "1", "-reconnect_streamed", "1", "-reconnect_on_network_error", "1", "-reconnect_delay_max", "30",
    "-ss", t3(inici),
    "-i", url,
  ];
}

export interface OpcionsCodificacio {
  preset: string;
  threads: number;
}

/** Sortides font (1080p, GOP 1 s) i proxy (540p, GOP 0,5 s) d'una sola passada. */
function sortidesPreparacio(durada: number | null, mapV: string, mapA: string, fontPath: string, proxyPath: string, op: OpcionsCodificacio): string[] {
  const t = durada !== null ? ["-t", t3(durada)] : [];
  return [
    ...t, "-map", mapV, "-map", mapA,
    "-vf", "scale=w='min(1920,iw)':h='min(1080,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2,setsar=1",
    "-c:v", "libx264", "-preset", op.preset, "-crf", "18", "-g", "25", "-keyint_min", "25", "-sc_threshold", "0", "-pix_fmt", "yuv420p",
    "-c:a", "aac", "-b:a", "160k", "-ar", "48000", "-ac", "2",
    ...threadsArgs(op.threads),
    "-movflags", "+faststart", fontPath,
    ...t, "-map", mapV, "-map", mapA,
    "-vf", "scale=-2:'min(540,ih)',setsar=1",
    "-c:v", "libx264", "-preset", op.preset, "-crf", "27", "-g", "12", "-keyint_min", "12", "-sc_threshold", "0", "-pix_fmt", "yuv420p", "-profile:v", "main",
    "-c:a", "aac", "-b:a", "96k", "-ar", "48000", "-ac", "2",
    ...threadsArgs(op.threads),
    "-movflags", "+faststart", proxyPath,
  ];
}

/**
 * Preparació (opció A): llegeix les URL directes amb seek HTTP i RECODIFICA, de
 * manera que el segon 0 dels fitxers és exactament `inici` (segons del ple).
 */
export function argsPreparacio(p: {
  fonts: Pick<FontsYoutube, "videoUrl" | "audioUrl" | "headers">;
  inici: number;
  durada: number;
  fontPath: string;
  proxyPath: string;
} & OpcionsCodificacio): string[] {
  const { fonts } = p;
  return [
    ...BASE, "-progress", "pipe:1",
    ...entradaHttp(fonts.videoUrl, fonts.headers, p.inici),
    ...(fonts.audioUrl ? entradaHttp(fonts.audioUrl, fonts.headers, p.inici) : []),
    ...sortidesPreparacio(p.durada, "0:v:0", fonts.audioUrl ? "1:a:0" : "0:a:0", p.fontPath, p.proxyPath, p),
  ];
}

/** Preparació (opció B): a partir del tros descarregat per yt-dlp (ja comença a `inici`). */
export function argsPreparacioLocal(p: { entrada: string; durada: number | null; fontPath: string; proxyPath: string } & OpcionsCodificacio): string[] {
  return [...BASE, "-progress", "pipe:1", "-i", p.entrada, ...sortidesPreparacio(p.durada, "0:v:0", "0:a:0?", p.fontPath, p.proxyPath, p)];
}

// ─── Derivats ─────────────────────────────────────────────────────────────────

export interface ParametresSprite {
  /** segons entre fotogrames */
  interval: number;
  columnes: number;
  files: number;
  /** alçada de la cel·la (px) */
  alcada: number;
  n: number;
}

/** Paràmetres del sprite de miniatures: 1 fotograma cada `interval` s, 20 columnes. */
export function parametresSprite(durada: number, maxFotogrames = 400): ParametresSprite {
  let interval = 2;
  while (Math.ceil(durada / interval) > maxFotogrames) interval *= 2;
  const n = Math.max(1, Math.ceil(durada / interval));
  const columnes = Math.min(20, n);
  return { interval, columnes, files: Math.ceil(n / columnes), alcada: 90, n };
}

export function argsSprite(entrada: string, sortida: string, s: ParametresSprite, threads = 0): string[] {
  return [
    ...BASE, "-i", entrada, "-an",
    "-vf", `fps=1/${s.interval},scale=-2:${s.alcada},tile=${s.columnes}x${s.files}`,
    "-q:v", "5", "-frames:v", "1", "-update", "1",
    ...threadsArgs(threads),
    sortida,
  ];
}

/** Pòster: un fotograma (temps del fitxer) escalat a 360 px d'alt. */
export function argsPoster(entrada: string, t: number, sortida: string, alcada = 360): string[] {
  return [...BASE, "-ss", t3(Math.max(0, t)), "-i", entrada, "-frames:v", "1", "-vf", `scale=-2:${alcada}`, "-q:v", "4", "-update", "1", sortida];
}

/** Àudio PCM mono 8 kHz s16le per stdout (per calcular l'ona). */
export const ONA_MOSTREIG = 8000;
export const ONA_HZ = 50;
export function argsOna(entrada: string): string[] {
  return [...BASE, "-i", entrada, "-vn", "-ac", "1", "-ar", String(ONA_MOSTREIG), "-f", "s16le", "-"];
}

/** Pics (0-127) cada 1/hz s a partir de mostres PCM s16le. */
export function calculaPics(pcm: Int16Array, mostreig = ONA_MOSTREIG, hz = ONA_HZ): number[] {
  const finestra = Math.max(1, Math.round(mostreig / hz));
  const n = Math.ceil(pcm.length / finestra);
  const out = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    let max = 0;
    const fi = Math.min(pcm.length, (i + 1) * finestra);
    for (let j = i * finestra; j < fi; j++) {
      const v = Math.abs(pcm[j]);
      if (v > max) max = v;
    }
    out[i] = Math.min(127, Math.round((max / 32768) * 127));
  }
  return out;
}

/** Detecció de canvis de pla amb scdet; la sortida (metadata=print) va a stdout. */
export function argsPlans(entrada: string, llindar = 10): string[] {
  return [...BASE, "-i", entrada, "-an", "-vf", `scdet=threshold=${llindar}:sc_pass=0,metadata=print:file=-`, "-f", "null", "-"];
}

/** Temps (s del fitxer) dels canvis de pla a partir de la sortida de `metadata=print`. */
export function parsePlans(stdout: string, separacioMin = 1): number[] {
  const out: number[] = [];
  for (const m of Array.from(stdout.matchAll(/lavfi\.scd\.time=([\d.]+)/g))) {
    const t = parseFloat(m[1]);
    if (!Number.isFinite(t)) continue;
    if (out.length && t - out[out.length - 1] < separacioMin) continue;
    out.push(Math.round(t * 100) / 100);
  }
  return out;
}

// ─── Render ───────────────────────────────────────────────────────────────────

/** Escapa un camí per a una opció d'un filtre dins de -filter_complex. */
export function escapaCamiFiltre(p: string): string {
  if (/['\n\r]/.test(p)) throw new Error("Camí no vàlid per a ffmpeg");
  // Dins de cometes simples, el ':' i la ',' són literals; la barra invertida s'escapa
  return `'${p.replace(/\\/g, "\\\\")}'`;
}

function colorFfmpeg(hex: string | undefined, def = "0F172A"): string {
  const h = /^#?([0-9a-f]{6})$/i.exec(hex ?? "")?.[1] ?? def;
  return `0x${h.toUpperCase()}`;
}

export interface EntradaRender {
  edicio: EdicioClip;
  format: FormatClip;
  /** Segon del ple on comença el fitxer font */
  fontInici: number;
  fontAmplada: number;
  fontAlcada: number;
  fontFps: number | null;
  entrada: string;
  assPath: string | null;
  fontsDir: string | null;
  sortida: string;
  preset: string;
  threads: number;
  crf?: number;
  metadades?: { titol?: string; comentari?: string };
}

export interface ComandaRender {
  args: string[];
  /** Durada de la sortida (s): per calcular el progrés */
  durada: number;
  filtre: string;
}

/**
 * Arguments del render final: trams (trim/atrim + concat), enquadrament
 * (retall / encaixat / difuminat), subtítols i gràfics (filtre ass amb
 * fontsdir; la barra de progrés també va a l'ASS), àudio (passa-alts,
 * loudnorm, volum, foses) i H.264 High + AAC amb +faststart.
 */
export function construeixRender(p: EntradaRender): ComandaRender {
  const e = p.edicio;
  const { w: W, h: H } = FORMATS[p.format];
  const trams = e.trams;
  if (!trams.length) throw new Error("L'edició no té cap tram");
  const D = duradaSortida(trams);
  const f: string[] = [];
  const n = trams.length;
  const micro = n > 1 ? 0.02 : 0;

  trams.forEach((t, i) => {
    const s = Math.max(0, t.inici - p.fontInici);
    const fi = Math.max(s, t.fi - p.fontInici);
    const d = fi - s;
    f.push(`[0:v]trim=start=${t3(s)}:end=${t3(fi)},setpts=PTS-STARTPTS[v${i}]`);
    const fades = micro && d > 0.1 ? `,afade=t=in:d=${micro},afade=t=out:st=${t3(d - micro)}:d=${micro}` : "";
    f.push(`[0:a]atrim=start=${t3(s)}:end=${t3(fi)},asetpts=PTS-STARTPTS${fades}[a${i}]`);
  });
  if (n > 1) {
    f.push(`${trams.map((_, i) => `[v${i}][a${i}]`).join("")}concat=n=${n}:v=1:a=1[vc][ac]`);
  } else {
    f.push("[v0]null[vc]", "[a0]anull[ac]");
  }

  // Enquadrament
  const enq = enquadreDe(e, p.format);
  const sw = p.fontAmplada;
  const sh = p.fontAlcada;
  if (enq.mode === "retall") {
    const r = geometriaRetall(sw, sh, p.format, enq);
    f.push(`[vc]crop=${r.w}:${r.h}:${r.x}:${r.y},scale=${W}:${H}:flags=lanczos,setsar=1[vf]`);
  } else {
    const g = geometriaEncaixat(sw, sh, p.format);
    if (enq.mode === "encaixat") {
      f.push(`[vc]scale=${g.w}:${g.h}:flags=lanczos,pad=${W}:${H}:${g.x}:${g.y}:color=${colorFfmpeg(enq.fons)},setsar=1[vf]`);
    } else {
      // Fons difuminat a 1/4 de resolució (gblur a 1080×1920 és car) i escalat
      const bw = Math.round(W / 8) * 2;
      const bh = Math.round(H / 8) * 2;
      f.push(
        "[vc]split=2[bga][fga]",
        `[bga]scale=${bw}:${bh}:force_original_aspect_ratio=increase,crop=${bw}:${bh},gblur=sigma=8,eq=brightness=-0.08,scale=${W}:${H}[bg]`,
        `[fga]scale=${g.w}:${g.h}:flags=lanczos[fg]`,
        `[bg][fg]overlay=x=${g.x}:y=${g.y},setsar=1[vf]`,
      );
    }
  }

  // Gràfics (ASS) i foses de vídeo
  const vfx: string[] = [];
  if (p.assPath) vfx.push(`ass=filename=${escapaCamiFiltre(p.assPath)}${p.fontsDir ? `:fontsdir=${escapaCamiFiltre(p.fontsDir)}` : ""}`);
  const fe = Math.min(e.audio.fosaEntrada, D / 3);
  const fs = Math.min(e.audio.fosaSortida, D / 3);
  if (fe >= 0.05) vfx.push(`fade=t=in:st=0:d=${t3(fe)}`);
  if (fs >= 0.05) vfx.push(`fade=t=out:st=${t3(D - fs)}:d=${t3(fs)}`);
  vfx.push("format=yuv420p");
  f.push(`[vf]${vfx.join(",")}[vout]`);

  // Àudio
  const afx: string[] = ["highpass=f=80"];
  if (e.audio.normalitzar) afx.push("loudnorm=I=-14:TP=-1.5:LRA=11");
  if (e.audio.volum) afx.push(`volume=${e.audio.volum.toFixed(1)}dB`);
  if (fe >= 0.01) afx.push(`afade=t=in:st=0:d=${t3(fe)}`);
  if (fs >= 0.01) afx.push(`afade=t=out:st=${t3(D - fs)}:d=${t3(fs)}`);
  afx.push("aresample=48000");
  f.push(`[ac]${afx.join(",")}[aout]`);

  const fps = Math.min(30, Math.max(10, Math.round(p.fontFps ?? 25)));
  const filtre = f.join(";");
  const meta: string[] = [];
  if (p.metadades?.titol) meta.push("-metadata", `title=${p.metadades.titol.slice(0, 200)}`);
  if (p.metadades?.comentari) meta.push("-metadata", `comment=${p.metadades.comentari.slice(0, 500)}`);

  const args = [
    ...BASE, "-progress", "pipe:1",
    "-i", p.entrada,
    "-filter_complex", filtre,
    "-map", "[vout]", "-map", "[aout]",
    "-c:v", "libx264", "-preset", p.preset, "-crf", String(p.crf ?? 20), "-profile:v", "high", "-level:v", "4.1", "-pix_fmt", "yuv420p", "-r", String(fps),
    "-c:a", "aac", "-b:a", "128k", "-ar", "48000",
    ...threadsArgs(p.threads),
    "-t", t3(D),
    "-movflags", "+faststart",
    ...meta,
    p.sortida,
  ];
  return { args, durada: D, filtre };
}
