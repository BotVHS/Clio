/**
 * Altaveu v2 — utilitats comunes de les fonts i de la preparació (paquet D).
 * NOMÉS servidor (excepte les funcions pures, que es poden provar).
 */

import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import type { TipusRecurs } from "../base";
import { resolvePhysicalPath } from "../../drive-storage";

/** Error de resolució d'una font: les rutes el tradueixen a una resposta HTTP. */
export class ErrorFont extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly codi: string,
    readonly extra?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "ErrorFont";
  }
}

function numEnv(name: string, def: number, min: number, max: number): number {
  const raw = process.env[name];
  const v = Number(raw ?? "");
  return raw?.trim() && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : def;
}

export interface ConfigRecursos {
  /** Marge a banda i banda d'un tros de ple (s) */
  marge: number;
  /** Durada màxima d'un tall de ple o del Parlament (s) */
  maxTall: number;
  /** Durada màxima d'un recurs de YouTube (s) */
  maxYoutube: number;
  /** Durada màxima d'un fitxer descarregat d'un ple (tall + marges + ampliacions) */
  maxTros: number;
  maxPujadaBytes: number;
  maxGbUsuari: number;
  maxGbEspai: number;
  minLliureGb: number;
  threads: number;
  nice: number;
  preset: string;
}

export function configRecursos(): ConfigRecursos {
  const maxTall = numEnv("ALTAVEU_MAX_TALL_SEGONS", 600, 15, 3600);
  const marge = numEnv("ALTAVEU_MARGE_SEGONS", 60, 10, 300);
  return {
    marge,
    maxTall,
    maxYoutube: numEnv("ALTAVEU_MAX_YOUTUBE_SEGONS", 1800, 60, 4 * 3600),
    maxTros: numEnv("ALTAVEU_MAX_TROS_SEGONS", Math.max(1800, maxTall + 2 * marge), 120, 6 * 3600),
    maxPujadaBytes: numEnv("ALTAVEU_MAX_PUJADA_GB", 4, 0.01, 64) * 1024 ** 3,
    maxGbUsuari: numEnv("ALTAVEU_MAX_GB_USUARI", 20, 0, 100_000),
    maxGbEspai: numEnv("ALTAVEU_MAX_GB_ESPAI", 50, 0, 100_000),
    minLliureGb: numEnv("ALTAVEU_MIN_LLIURE_GB", 10, 0, 100_000),
    threads: Math.round(numEnv("ALTAVEU_FFMPEG_THREADS", 0, 0, 16)),
    nice: Math.round(numEnv("ALTAVEU_NICE", 10, 0, 19)),
    preset: /^(ultrafast|superfast|veryfast|faster|fast|medium|slow|slower|veryslow)$/.test(process.env.ALTAVEU_PRESET ?? "") ? process.env.ALTAVEU_PRESET! : "veryfast",
  };
}

/** Directori dels fitxers d'un recurs (relatiu a DRIVE_ROOT_PATH). */
export function dirRecurs(recursId: string): string {
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(recursId)) throw new Error("Id de recurs no vàlid");
  return path.posix.join("altaveu", "recursos", recursId);
}

export function sha1(s: string): string {
  return crypto.createHash("sha1").update(s).digest("hex");
}

/** Hash d'origen per deduplicar: origen + referència + interval (ms). */
export function hashOrigen(tipus: string, ref: string, inici?: number | null, fi?: number | null): string {
  const iv = inici != null && fi != null ? `:${Math.round(inici * 1000)}-${Math.round(fi * 1000)}` : "";
  return sha1(`${tipus}:${ref}${iv}`);
}

const r3 = (t: number) => Math.round(t * 1000) / 1000;

/** «1:23» o «1:02:03» */
export function hms(s: number): string {
  const t = Math.max(0, Math.floor(s));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const sec = t % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}` : `${m}:${String(sec).padStart(2, "0")}`;
}

// ─── Tipus de fitxer ──────────────────────────────────────────────────────────

const EXT_VIDEO = ["mp4", "mov", "m4v", "webm", "mkv"];
const EXT_AUDIO = ["mp3", "m4a", "wav", "ogg", "oga", "opus", "flac", "aac", "weba"];
const EXT_IMATGE = ["jpg", "jpeg", "png", "webp", "gif", "heic", "heif"];

/** Extensions acceptades a les pujades (§8). */
export const EXTENSIONS_PERMESES = [...EXT_VIDEO, ...EXT_AUDIO, ...EXT_IMATGE];

export function extensio(nom: string): string {
  const m = /\.([A-Za-z0-9]{1,5})$/.exec(nom.trim());
  return m ? m[1].toLowerCase() : "";
}

/**
 * Tipus de recurs a partir del MIME i del nom. null si no és un tipus permès.
 * `audio/webm` (MediaRecorder) és àudio; `video/webm` sense vídeo es detecta en preparar-lo.
 */
export function tipusDeFitxer(mime: string | null | undefined, nom: string): TipusRecurs | null {
  const m = (mime ?? "").toLowerCase().split(";")[0].trim();
  const ext = extensio(nom);
  if (m.startsWith("image/")) return EXT_IMATGE.includes(ext) || !ext ? "IMATGE" : EXT_IMATGE.includes(m.slice(6)) ? "IMATGE" : null;
  if (m.startsWith("audio/")) return "AUDIO";
  if (m.startsWith("video/")) return "VIDEO";
  if (EXT_VIDEO.includes(ext)) return "VIDEO";
  if (EXT_AUDIO.includes(ext)) return "AUDIO";
  if (EXT_IMATGE.includes(ext)) return "IMATGE";
  return null;
}

/**
 * Seguretat (revisio-seguretat S3): signatura binària d'un fitxer multimèdia admès.
 * Abans de passar un fitxer local a ffprobe/ffmpeg es comprova que comença com un
 * contenidor real (MP4/MOV, Matroska/WebM, MP3, WAV, Ogg, FLAC, AAC, MPEG-TS/PS, AVI,
 * imatges). Així una llista HLS (.m3u8) o un guió `ffconcat` pujats o importats del
 * Drive no poden fer que ffmpeg llegeixi fitxers d'altres usuaris o URL internes.
 */
export function signaturaMedia(b: Uint8Array): "video" | "audio" | "imatge" | null {
  if (b.length < 4) return null;
  const asc = (i: number, n: number) => String.fromCharCode(...Array.from(b.subarray(i, i + n)));
  const box = b.length >= 8 ? asc(4, 4) : "";
  if (["ftyp", "moov", "mdat", "wide", "free", "skip", "pnot"].includes(box)) return "video";
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return "video";
  if (asc(0, 4) === "RIFF" && b.length >= 12) {
    const f = asc(8, 4);
    if (f === "WAVE") return "audio";
    if (f === "AVI ") return "video";
    if (f === "WEBP") return "imatge";
    return null;
  }
  if (asc(0, 4) === "OggS" || asc(0, 4) === "fLaC" || asc(0, 3) === "ID3" || asc(0, 4) === "FORM" || asc(0, 4) === "caff") return "audio";
  if (b[0] === 0xff && (b[1] & 0xe0) === 0xe0 && b[1] !== 0xff) return "audio"; // trama MPEG/ADTS
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "imatge";
  if (b[0] === 0x89 && asc(1, 3) === "PNG") return "imatge";
  if (asc(0, 4) === "GIF8") return "imatge";
  if (b[0] === 0x47 && b.length >= 189 && b[188] === 0x47) return "video"; // MPEG-TS
  if (b[0] === 0 && b[1] === 0 && b[2] === 1 && (b[3] === 0xba || b[3] === 0xb3)) return "video"; // MPEG-PS
  if (b[0] === 0x30 && b[1] === 0x26 && b[2] === 0xb2 && b[3] === 0x75) return "video"; // ASF/WMV
  return null;
}

/** Llença si el fitxer local no té una signatura multimèdia admesa (vegeu `signaturaMedia`). */
export async function comprovaSignaturaMedia(abs: string): Promise<void> {
  const fh = await fs.open(abs, "r");
  try {
    const buf = Buffer.alloc(512);
    const { bytesRead } = await fh.read(buf, 0, buf.length, 0);
    if (!signaturaMedia(buf.subarray(0, bytesRead))) throw new ErrorFont("El fitxer no és un vídeo, un àudio ni una imatge reconeguda", 415, "TIPUS_NO_SUPORTAT");
  } finally {
    await fh.close();
  }
}

/** Nom net per a un recurs (sense camins ni caràcters de control). */
export function nomNet(nom: string, def = "Recurs"): string {
  const n = nom.replace(/[\\/]/g, " ").replace(/[\u0000-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim();
  return (n || def).slice(0, 200);
}

// ─── Reutilització de trossos (plens) ─────────────────────────────────────────

export interface Tros {
  id: string;
  estat: string;
  origenInici: number | null;
  origenFi: number | null;
}

export type DecisioTros =
  | { tipus: "reutilitza"; id: string }
  | { tipus: "amplia"; id: string; inici: number; fi: number }
  | { tipus: "crea" };

const TOL = 0.05;
const ACTIUS_SENSE_AMPLIAR = ["DESCARREGANT", "PREPARANT", "AMPLIANT"];

/**
 * Decideix si un tall [tall.inici, tall.fi] d'un origen es pot servir amb un tros
 * existent (§8): si algun el cobreix, es reutilitza (preferint LLEST); si un tros
 * LLEST o PENDENT se solapa o queda a menys d'un `marge`, s'amplia fins a
 * `demanat` (tall ± marge) sempre que el resultat no superi `maxTros`; si no, se
 * n'ha de crear un de nou.
 */
export function decideixTros(candidats: Tros[], tall: { inici: number; fi: number }, demanat: { inici: number; fi: number }, opcions: { marge: number; maxTros: number }): DecisioTros {
  const valids = candidats.filter((c) => c.origenInici != null && c.origenFi != null && !["ERROR", "CANCELLAT", "ARXIVAT"].includes(c.estat));
  const cobreix = valids
    .filter((c) => c.origenInici! <= tall.inici + TOL && c.origenFi! >= tall.fi - TOL)
    .sort((a, b) => Number(b.estat === "LLEST") - Number(a.estat === "LLEST") || (b.origenFi! - b.origenInici!) - (a.origenFi! - a.origenInici!));
  if (cobreix.length) return { tipus: "reutilitza", id: cobreix[0].id };

  let millor: { c: Tros; solap: number } | null = null;
  for (const c of valids) {
    if (ACTIUS_SENSE_AMPLIAR.includes(c.estat)) continue;
    const solap = Math.min(c.origenFi!, demanat.fi) - Math.max(c.origenInici!, demanat.inici);
    if (solap < -opcions.marge) continue;
    const unio = Math.max(c.origenFi!, demanat.fi) - Math.min(c.origenInici!, demanat.inici);
    if (unio > opcions.maxTros) continue;
    if (!millor || solap > millor.solap) millor = { c, solap };
  }
  if (millor) {
    return {
      tipus: "amplia",
      id: millor.c.id,
      inici: r3(Math.min(millor.c.origenInici!, demanat.inici)),
      fi: r3(Math.max(millor.c.origenFi!, demanat.fi)),
    };
  }
  return { tipus: "crea" };
}

/** Espai lliure (GB) al disc del Drive, o null si no es pot saber. */
export async function espaiLliureGb(): Promise<number | null> {
  try {
    const s = await fs.statfs(resolvePhysicalPath("."));
    return (Number(s.bavail) * Number(s.bsize)) / 1024 ** 3;
  } catch {
    return null;
  }
}
