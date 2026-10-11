/**
 * Altaveu v2 — preparació de recursos amb ffmpeg i yt-dlp (paquet D;
 * docs/altaveu/v2-pla.md §8). Port de la part de preparació de la V1
 * (lib/altaveu-ffmpeg.ts) + normalització (mezzanine CFR), proxys 540p/360p,
 * HDR → BT.709, pista muda, VAD per al ducking.
 *
 * Les funcions `args*`, `parse*`, `calcula*` i `detectaParla` són pures
 * (testejables). `executa`/`ffmpeg`/`ffprobe` llancen processos (NOMÉS servidor).
 */

import { spawn } from "child_process";
import path from "path";

// ─── yt-dlp ───────────────────────────────────────────────────────────────────

/** Selector de format: H.264 ≤ 1080p + àudio m4a (el més compatible per llegir amb ffmpeg). */
export const SELECTOR_FORMAT_YT =
  "bv*[height<=1080][vcodec^=avc1]+ba[ext=m4a]/b[height<=1080][ext=mp4]/bv*[height<=1080]+ba/b[height<=1080]/b";

/**
 * Seguretat (revisio-seguretat S4): yt-dlp només rep URL https de YouTube i
 * sempre després de `--` (un valor que comencés per «-» seria una opció, p. ex.
 * `--exec`; un altre host activaria l'extractor genèric i faria SSRF).
 */
export function urlYoutubeSegura(url: string): string {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    throw new Error("Enllaç de YouTube no vàlid");
  }
  const host = u.hostname.toLowerCase();
  const ok = u.protocol === "https:" && !u.username && !u.password && !u.port && /^(?:(?:www|m|music)\.)?(?:youtube\.com|youtube-nocookie\.com)$|^youtu\.be$/.test(host);
  if (!ok) throw new Error("Enllaç de YouTube no vàlid");
  return u.toString();
}

/** Arguments (després dels base) per obtenir les URL directes amb `yt-dlp -J`. */
export function argsYtdlpInfo(url: string): string[] {
  return ["-J", "-f", SELECTOR_FORMAT_YT, "--", urlYoutubeSegura(url)];
}

/** Reserva: descàrrega del tros amb --download-sections (sense interval: el vídeo sencer). */
export function argsYtdlpSeccions(url: string, inici: number | null, fi: number | null, sortida: string): string[] {
  return [
    "-f", SELECTOR_FORMAT_YT,
    ...(inici !== null && fi !== null ? ["--download-sections", `*${inici.toFixed(3)}-${fi.toFixed(3)}`, "--force-keyframes-at-cuts"] : []),
    "--merge-output-format", "mp4",
    "-o", sortida,
    "--",
    urlYoutubeSegura(url),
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
  /** Metadades per a l'atribució */
  titol: string | null;
  canal: string | null;
  urlPagina: string | null;
  youtubeId: string | null;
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

function num(v: unknown): number | null {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function str(v: unknown): string | null {
  return typeof v === "string" && v.trim() ? v.trim() : null;
}

/** Extreu les URL directes, les capçaleres i les metadades de la sortida de `yt-dlp -J`. */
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
    titol: str(o.title),
    canal: str(o.channel) ?? str(o.uploader),
    urlPagina: str(o.webpage_url),
    youtubeId: str(o.id),
  };
}

/** Error de yt-dlp en llenguatge humà (el detall tècnic queda al log). */
export function missatgeErrorYtdlp(err: string): string {
  if (/private video|video unavailable|has been removed|not available/i.test(err)) return "Vídeo privat o eliminat a YouTube";
  if (/sign in to confirm|age/i.test(err)) return "YouTube demana iniciar sessió per veure aquest vídeo";
  if (/HTTP Error 429|too many requests/i.test(err)) return "YouTube ha limitat les descàrregues. Torna-ho a provar més tard";
  if (/directe o programada/.test(err)) return err;
  return err.slice(0, 300);
}

// ─── Comú ─────────────────────────────────────────────────────────────────────

export const BASE = ["-hide_banner", "-nostdin", "-nostats", "-loglevel", "error", "-y"];

function threadsArgs(threads: number): string[] {
  return threads > 0 ? ["-threads", String(threads)] : [];
}

export function t3(n: number): string {
  return (Math.round(n * 1000) / 1000).toFixed(3);
}

/** Opcions d'entrada per a una URL HTTP (capçaleres, reconnexió, seek). */
export function entradaHttp(url: string, headers: Record<string, string>, inici: number | null): string[] {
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
    ...(inici !== null && inici > 0 ? ["-ss", t3(inici)] : []),
    "-i", url,
  ];
}

export interface OpcionsCodificacio {
  preset: string;
  threads: number;
}

// ─── Sondeig (ffprobe) ────────────────────────────────────────────────────────

export interface InfoMitja {
  teVideo: boolean;
  teAudio: boolean;
  amplada: number | null;
  alcada: number | null;
  /** fps mitjà (avg_frame_rate) */
  fps: number | null;
  durada: number | null;
  /** Graus (90, -90, 180) segons la matriu de rotació o l'etiqueta rotate */
  rotacio: number;
  /** smpte2084 (PQ) o arib-std-b67 (HLG) */
  hdr: boolean;
  /** Canals d'àudio */
  canals: number | null;
  /** El vídeo és una imatge fixa (mjpeg/png amb 1 fotograma) */
  imatgeFixa: boolean;
  codecVideo: string | null;
}

export function argsSondeig(entrada: string): string[] {
  return ["-v", "error", "-show_entries", "stream=codec_type,codec_name,width,height,avg_frame_rate,r_frame_rate,color_transfer,channels,nb_frames,duration:stream_tags=rotate:stream_side_data=rotation:format=duration,format_name", "-of", "json", entrada];
}

function fraccio(v: unknown): number | null {
  if (typeof v !== "string") return null;
  const [a, b] = v.split("/").map(Number);
  if (!a || !b) return null;
  const f = a / b;
  return Number.isFinite(f) && f > 0 && f < 1000 ? Math.round(f * 1000) / 1000 : null;
}

/** Interpreta la sortida JSON d'ffprobe (argsSondeig). */
export function parseSondeig(json: unknown): InfoMitja {
  const j = (json ?? {}) as {
    streams?: Array<Record<string, unknown> & { tags?: Record<string, string>; side_data_list?: Array<Record<string, unknown>> }>;
    format?: { duration?: string; format_name?: string };
  };
  const streams = Array.isArray(j.streams) ? j.streams : [];
  const v = streams.find((s) => s.codec_type === "video" && !["png", "mjpeg", "bmp", "webp", "gif"].includes(String(s.codec_name))) ??
    streams.find((s) => s.codec_type === "video");
  const a = streams.find((s) => s.codec_type === "audio");
  let rotacio = 0;
  if (v) {
    const sd = v.side_data_list?.find((d) => typeof d.rotation === "number");
    const r = sd ? Number(sd.rotation) : Number(v.tags?.rotate ?? 0);
    if (Number.isFinite(r)) rotacio = ((Math.round(r) % 360) + 360) % 360;
  }
  const codec = v ? String(v.codec_name ?? "") : null;
  const formatName = String(j.format?.format_name ?? "");
  const imatgeFixa = !!v && (["png", "mjpeg", "bmp", "webp"].includes(codec ?? "") && (/image2|png_pipe|jpeg_pipe|webp_pipe/.test(formatName) || Number(v.nb_frames) <= 1));
  let w = num(v?.width);
  let h = num(v?.height);
  if (rotacio === 90 || rotacio === 270) [w, h] = [h, w];
  const durada = num(j.format?.duration) ?? num(v?.duration) ?? num(a?.duration);
  const transfer = String(v?.color_transfer ?? "");
  return {
    teVideo: !!v && !imatgeFixa,
    teAudio: !!a,
    amplada: w,
    alcada: h,
    fps: fraccio(v?.avg_frame_rate) ?? fraccio(v?.r_frame_rate),
    durada,
    rotacio,
    hdr: transfer === "smpte2084" || transfer === "arib-std-b67",
    canals: num(a?.channels),
    imatgeFixa,
    codecVideo: codec,
  };
}

// ─── Normalització (mezzanine + proxys) ───────────────────────────────────────

/** fps CFR del mezzanine: el de la font arrodonit a 24/25/30 (màxim 30). */
export function fpsCfr(fps: number | null | undefined): 24 | 25 | 30 {
  if (!fps || !Number.isFinite(fps)) return 25;
  if (fps < 24.5) return 24;
  if (fps < 27.5) return 25;
  return 30;
}

/** Escala que limita el costat curt a `curt` i el llarg a `llarg` sense ampliar (parell). */
export function filtreEscala(curt: number, llarg: number): string {
  return `scale=w='if(gte(iw,ih),min(${llarg},iw),min(${curt},iw))':h='if(gte(iw,ih),min(${curt},ih),min(${llarg},ih))':force_original_aspect_ratio=decrease:force_divisible_by=2`;
}

/**
 * Proxy: costat curt = `curt` (sense ampliar). Lanczos en lloc del bicúbic per
 * defecte: el proxy és el que es veu a l'editor i la reducció conserva més detall
 * (text de les pantalles i rètols del ple) sense halos visibles.
 */
export function filtreEscalaProxy(curt: number): string {
  return `scale=w='if(gte(iw,ih),-2,min(${curt},iw))':h='if(gte(iw,ih),min(${curt},ih),-2)':flags=lanczos`;
}

/** HDR (HLG/PQ dels mòbils) → BT.709 SDR. */
export const FILTRE_HDR = "zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv";

export interface EntradaNormalitzacio {
  /** Arguments d'entrada del vídeo (p. ex. entradaHttp o ["-ss", x, "-i", camí]) */
  entradaVideo: string[];
  /** Entrada d'àudio separada (YouTube amb vídeo i àudio a part) */
  entradaAudio?: string[] | null;
  /** La font té àudio (si no, es genera una pista muda amb anullsrc) */
  teAudio: boolean;
  /** Durada a llegir (s); null = fins al final */
  durada: number | null;
  fps: number | null;
  hdr?: boolean;
  /** Mezzanine, proxy 540p i proxy 360p */
  sortides: { font: string; proxy: string; proxyMobil: string };
}

/**
 * Proxys per a l'editor (rendiment i qualitat, docs/altaveu/rendiment.md): sense
 * fotogrames B (un seek només descodifica cap endavant des del fotograma clau,
 * cada 0,5 s). Ja NO es fa servir `-tune fastdecode`: desactivava el filtre de
 * desbloqueig i, amb CRF 27/30, els proxys es veien plens de blocs (la queixa de
 * «baixa qualitat»); els descodificadors per maquinari ni ho noten. CRF 23 (540p)
 * i 25 (360p) amb `-tune film` (conserva el gra i les vores). No cal un proxy
 * «all-intra»: el pitjor seek són 15 fotogrames (30 fps) i l'scrub fa servir el
 * sprite com a substitut immediat mentre es descodifica.
 */
const PROXY_RAPID = ["-profile:v", "main", "-bf", "0", "-tune", "film"];
/** CRF dels proxys (540p i 360p) */
export const CRF_PROXY = 23;
export const CRF_PROXY_MOBIL = 25;

/**
 * Normalització d'un vídeo en una sola passada: mezzanine H.264 High CFR
 * (≤ 1080 al costat curt, ≤ 1920 al llarg, GOP d'1 s, SAR 1, AAC 48 kHz estèreo)
 * + proxy 540p (GOP 0,5 s, CRF 23) + proxy 360p (GOP 0,5 s, CRF 25, main).
 * La rotació s'aplica automàticament (autorotate d'ffmpeg). Sense àudio: anullsrc.
 */
export function argsNormalitzaVideo(p: EntradaNormalitzacio & OpcionsCodificacio): string[] {
  const fps = fpsCfr(p.fps);
  const gop = fps;
  const gopProxy = Math.max(1, Math.round(fps / 2));
  const t = p.durada !== null ? ["-t", t3(p.durada)] : [];
  const entrades: string[] = [...p.entradaVideo];
  let idxAudio = 0;
  if (p.entradaAudio?.length) {
    entrades.push(...p.entradaAudio);
    idxAudio = 1;
  } else if (!p.teAudio) {
    entrades.push("-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo");
    idxAudio = 1;
  }
  const pre = [p.hdr ? FILTRE_HDR : null, `fps=${fps}`, filtreEscala(1080, 1920), "setsar=1", "format=yuv420p"].filter(Boolean).join(",");
  const filtre = [
    `[0:v:0]${pre},split=3[vf][v5][v3]`,
    `[v5]${filtreEscalaProxy(540)},setsar=1[vp]`,
    `[v3]${filtreEscalaProxy(360)},setsar=1[vm]`,
    `[${idxAudio}:a:0]aresample=48000,aformat=channel_layouts=stereo,asplit=3[af][ap][am]`,
  ].join(";");
  const x264 = (crf: number, g: number, extra: string[] = []) => [
    "-c:v", "libx264", "-preset", p.preset, "-crf", String(crf), "-g", String(g), "-keyint_min", String(g), "-sc_threshold", "0", "-pix_fmt", "yuv420p", ...extra,
  ];
  const aac = (kbps: number) => ["-c:a", "aac", "-b:a", `${kbps}k`, "-ar", "48000", "-ac", "2"];
  return [
    ...BASE, "-progress", "pipe:1",
    ...entrades,
    "-filter_complex", filtre,
    ...t, "-map", "[vf]", "-map", "[af]", ...x264(18, gop, ["-profile:v", "high"]), ...aac(160), ...threadsArgs(p.threads), "-movflags", "+faststart", p.sortides.font,
    ...t, "-map", "[vp]", "-map", "[ap]", ...x264(CRF_PROXY, gopProxy, PROXY_RAPID), ...aac(128), ...threadsArgs(p.threads), "-movflags", "+faststart", p.sortides.proxy,
    ...t, "-map", "[vm]", "-map", "[am]", ...x264(CRF_PROXY_MOBIL, gopProxy, PROXY_RAPID), ...aac(96), ...threadsArgs(p.threads), "-movflags", "+faststart", p.sortides.proxyMobil,
  ];
}

/** Àudio: font.m4a (AAC 48 kHz estèreo). Mono → estèreo. */
export function argsNormalitzaAudio(p: { entrada: string[]; durada: number | null; sortida: string } & Pick<OpcionsCodificacio, "threads">): string[] {
  return [
    ...BASE, "-progress", "pipe:1",
    ...p.entrada,
    ...(p.durada !== null ? ["-t", t3(p.durada)] : []),
    "-map", "0:a:0", "-vn",
    "-af", "aresample=48000,aformat=channel_layouts=stereo",
    "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2",
    ...threadsArgs(p.threads),
    "-movflags", "+faststart", p.sortida,
  ];
}

/** Entrada local amb seek: [-ss inici] -i camí */
export function entradaLocal(cami: string, inici: number | null): string[] {
  return [...(inici !== null && inici > 0 ? ["-ss", t3(inici)] : []), "-i", cami];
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
  let interval = durada <= 60 ? 1 : 2;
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

/** Energia RMS (0-1) per finestra de 1/hz s: per al VAD. */
export function calculaRms(pcm: Int16Array, mostreig = ONA_MOSTREIG, hz = ONA_HZ): number[] {
  const finestra = Math.max(1, Math.round(mostreig / hz));
  const n = Math.ceil(pcm.length / finestra);
  const out = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    const a = i * finestra;
    const fi = Math.min(pcm.length, a + finestra);
    for (let j = a; j < fi; j++) s += (pcm[j] / 32768) ** 2;
    out[i] = Math.sqrt(s / Math.max(1, fi - a));
  }
  return out;
}

/**
 * VAD per energia: llindar adaptatiu (soroll de fons = percentil 20 de l'energia
 * en dB; parla = soroll + 12 dB, mínim −45 dBFS), forats de < 300 ms tapats i
 * trams de < 250 ms descartats. Retorna intervals [a, b] (s del fitxer).
 */
export function detectaParla(energia: number[], hz = ONA_HZ, opcions: { minParla?: number; maxForat?: number; margeDb?: number } = {}): Array<[number, number]> {
  const { minParla = 0.25, maxForat = 0.3, margeDb = 12 } = opcions;
  if (!energia.length) return [];
  const db = energia.map((e) => 20 * Math.log10(Math.max(1e-6, e)));
  const ordenat = [...db].sort((a, b) => a - b);
  const soroll = ordenat[Math.floor(ordenat.length * 0.2)];
  const pic = ordenat[Math.floor(ordenat.length * 0.98)];
  // Senyal pla (silenci o to constant): o tot és parla o res
  if (pic - soroll < 6) return pic > -45 ? [[0, Math.round((energia.length / hz) * 100) / 100]] : [];
  const llindar = Math.max(-45, Math.min(soroll + margeDb, pic - 6));
  const trams: Array<[number, number]> = [];
  let inici = -1;
  for (let i = 0; i <= db.length; i++) {
    const actiu = i < db.length && db[i] >= llindar;
    if (actiu && inici < 0) inici = i;
    if (!actiu && inici >= 0) {
      trams.push([inici / hz, i / hz]);
      inici = -1;
    }
  }
  const units: Array<[number, number]> = [];
  for (const t of trams) {
    const prev = units[units.length - 1];
    if (prev && t[0] - prev[1] < maxForat) prev[1] = t[1];
    else units.push([t[0], t[1]]);
  }
  return units.filter(([a, b]) => b - a >= minParla).map(([a, b]) => [Math.round(a * 100) / 100, Math.round(b * 100) / 100]);
}

/** Fusiona intervals [a, b] (ordenats o no) que se solapen o queden a menys de `forat` s. */
export function fusionaIntervals(iv: Array<[number, number]>, forat = 0.3): Array<[number, number]> {
  const o = iv.filter(([a, b]) => b > a).map(([a, b]) => [a, b] as [number, number]).sort((x, y) => x[0] - y[0]);
  const out: Array<[number, number]> = [];
  for (const [a, b] of o) {
    const p = out[out.length - 1];
    if (p && a - p[1] <= forat) p[1] = Math.max(p[1], b);
    else out.push([a, b]);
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

/** Segons processats a partir d'una línia de `-progress` d'ffmpeg (null si no n'és cap). */
export function parseProgresFfmpeg(linia: string): number | null {
  const us = linia.match(/^out_time_(?:us|ms)=(\d+)/);
  if (us) return parseInt(us[1], 10) / 1e6;
  const t = linia.match(/^out_time=(\d+):(\d{2}):(\d{2}(?:\.\d+)?)/);
  if (t) return parseInt(t[1], 10) * 3600 + parseInt(t[2], 10) * 60 + parseFloat(t[3]);
  return null;
}

// ─── Interval de l'origen ─────────────────────────────────────────────────────

export interface Interval {
  inici: number;
  fi: number;
}

const r3 = (t: number) => Math.round(t * 1000) / 1000;

/** Interval a descarregar per a un tall: tall ± marge, dins de [0, durada]. */
export function intervalAmbMarge(tallInici: number, tallFi: number, durada: number | null, marge: number): Interval {
  const inici = Math.max(0, tallInici - marge);
  const fi = durada ? Math.min(durada, tallFi + marge) : tallFi + marge;
  return { inici: r3(inici), fi: r3(Math.max(inici + 1, fi)) };
}

/** Interval ampliat: unió de l'actual i el demanat, limitat a [0, durada]. */
export function intervalAmpliat(actual: Interval | null, demanat: Interval, durada: number | null): Interval {
  const inici = Math.max(0, Math.min(demanat.inici, actual?.inici ?? demanat.inici));
  let fi = Math.max(demanat.fi, actual?.fi ?? demanat.fi);
  if (durada) fi = Math.min(durada, fi);
  return { inici: r3(inici), fi: r3(Math.max(inici + 0.5, fi)) };
}

// ─── Processos ────────────────────────────────────────────────────────────────

export class Cancellat extends Error {
  constructor() {
    super("Cancel·lat");
    this.name = "Cancellat";
  }
}

export function ffmpegBin(): string {
  return process.env.FFMPEG_PATH || "ffmpeg";
}

export function ffprobeBin(): string {
  if (process.env.FFPROBE_PATH) return process.env.FFPROBE_PATH;
  const f = process.env.FFMPEG_PATH;
  return f ? path.join(path.dirname(f), path.basename(f).replace(/ffmpeg/, "ffprobe")) : "ffprobe";
}

let senseNice = false;

export interface OpcionsProces {
  signal: AbortSignal;
  timeoutMs?: number;
  /** Línies de stdout (p. ex. -progress pipe:1) */
  onLine?: (line: string) => void;
  /** Recull stdout sencer en un Buffer (p. ex. PCM de l'ona) */
  binari?: boolean;
  /** Prioritat baixa (nice -n N; 0 = sense) */
  nice?: number;
}

/** Executa un procés (opcionalment amb `nice -n`) i retorna stdout. */
export function executa(bin: string, args: string[], op: OpcionsProces): Promise<{ stdout: string; buffer: Buffer | null }> {
  const n = op.nice ?? 0;
  const ambNice = n > 0 && !senseNice;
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
      if (fallat) return;
      if (op.signal.aborted) return reject(new Cancellat());
      if (code === 0) return resolve({ stdout, buffer: op.binari ? Buffer.concat(chunks) : null });
      const linia = stderr.trim().split("\n").filter(Boolean).pop() ?? "";
      reject(new Error(`${path.basename(bin)} ha fallat (codi ${code}): ${linia.slice(0, 300)}`));
    });
  });
}

/** Sondeja un fitxer o URL amb ffprobe. null si no és un mitjà llegible. */
export async function sondeja(entrada: string, signal: AbortSignal): Promise<InfoMitja | null> {
  try {
    const { stdout } = await executa(ffprobeBin(), argsSondeig(entrada), { signal, timeoutMs: 120_000 });
    const info = parseSondeig(JSON.parse(stdout));
    return info.teVideo || info.teAudio || info.imatgeFixa ? info : null;
  } catch (err) {
    if (err instanceof Cancellat) throw err;
    return null;
  }
}
