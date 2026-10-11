/**
 * Altaveu v2 — preparació de recursos (paquet D; docs/altaveu/v2-pla.md §8).
 * La cua (lib/altaveu/cua.ts) crida `processarRecurs`. NOMÉS servidor.
 *
 *   PENDENT → DESCARREGANT → PREPARANT → LLEST   (o AMPLIANT → LLEST)
 *
 * Vídeo: mezzanine CFR (font.mp4) + proxy 540p + proxy 360p d'una passada,
 *        sprite, pòster, ona, plans i `parla` (transcripció o VAD).
 * Àudio: font.m4a (AAC 48 kHz estèreo) + ona + `parla`.
 * Imatge: sharp (orientació EXIF, sRGB, ≤ 4096 px) → imatge.png|jpg + proxy.webp + pòster.
 *
 * Fitxers a `altaveu/recursos/<id>/` (relatius a DRIVE_ROOT_PATH); el treball
 * es fa a `tmp/` i se substitueix de cop en acabar (els fitxers anteriors
 * continuen vàlids durant una ampliació). En acabar, s'encuen les exportacions
 * pendents (`exportarEnLlest`) dels projectes amb tots els recursos LLEST.
 */

import crypto from "crypto";
import fs from "fs/promises";
import { existsSync } from "fs";
import path from "path";
import { Prisma, type VideoRecurs } from "@prisma/client";
import { prisma } from "../../prisma";
import { logger } from "../../logger";
import { resolvePhysicalPath } from "../../drive-storage";
import { runYtdlp, ytdlpBaseArgs } from "../../municipi-plens-pipeline";
import type { SpriteMeta, TipusRecurs } from "../base";
import { comprovaSignaturaMedia, configRecursos, dirRecurs } from "../fonts/comu";
import { fontDe, type EntradaPreparacio } from "../fonts";
import {
  Cancellat,
  ONA_HZ,
  argsNormalitzaAudio,
  argsNormalitzaVideo,
  argsOna,
  argsPlans,
  argsPoster,
  argsSprite,
  argsYtdlpInfo,
  argsYtdlpSeccions,
  calculaPics,
  calculaRms,
  detectaParla,
  entradaHttp,
  entradaLocal,
  executa,
  ffmpegBin,
  fontsDeYtdlp,
  intervalAmpliat,
  missatgeErrorYtdlp,
  parametresSprite,
  parsePlans,
  parseProgresFfmpeg,
  sondeja,
  type InfoMitja,
  type Interval,
} from "./ffmpeg";

export interface OpcionsPreparacio {
  /** S'avorta en cancel·lar el recurs o aturar el servidor */
  signal?: AbortSignal;
  /** Intent (1 = el primer) per als reintents */
  intent?: number;
}

const ACTIUS = ["PENDENT", "DESCARREGANT", "PREPARANT", "AMPLIANT"];

async function actualitza(id: string, data: Prisma.VideoRecursUpdateManyMutationInput): Promise<boolean> {
  const r = await prisma.videoRecurs.updateMany({ where: { id, estat: { in: ACTIUS } }, data });
  return r.count > 0;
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

const r2 = (t: number) => Math.round(t * 100) / 100;
const r3 = (t: number) => Math.round(t * 1000) / 1000;

interface Resultat {
  /** nom final → camí absolut temporal */
  fitxers: Record<string, string>;
  dades: Prisma.VideoRecursUpdateManyMutationInput;
  /** Camps de camí: camp → nom final */
  camins: Partial<Record<"fontPath" | "proxyPath" | "proxyMobilPath" | "spritePath" | "onaPath" | "posterPath", string>>;
}

interface Context {
  recurs: VideoRecurs;
  tmp: string;
  signal: AbortSignal;
  esAmpliacio: boolean;
  faseBase: string;
}

function ff(args: string[], signal: AbortSignal, extra: { onLine?: (l: string) => void; binari?: boolean; timeoutMs?: number } = {}) {
  return executa(ffmpegBin(), args, { signal, nice: configRecursos().nice, ...extra });
}

// ─── Entrada ──────────────────────────────────────────────────────────────────

interface FontFfmpeg {
  video: string[];
  audio: string[] | null;
  /** Durada a llegir (s) o null = fins al final */
  durada: number | null;
  info: Partial<InfoMitja> & { teAudio: boolean };
  /** Metadades per a origenMeta (YouTube) */
  meta?: Record<string, unknown>;
}

/** Converteix l'entrada de la font en arguments d'ffmpeg (yt-dlp -J per a YouTube i plens). */
async function resolEntrada(c: Context, e: EntradaPreparacio, iv: Interval | null): Promise<FontFfmpeg> {
  const inici = iv?.inici ?? null;
  const durada = iv ? r3(iv.fi - iv.inici) : null;
  if (e.tipus === "fitxer") {
    // Seguretat (S3): ni llistes HLS ni guions ffconcat (llegirien fitxers d'altri o URL internes)
    await comprovaSignaturaMedia(e.path);
    const info = await sondeja(e.path, c.signal);
    if (!info) throw new Error("El fitxer no és un vídeo ni un àudio llegible");
    const d = durada ?? info.durada ?? null;
    return { video: entradaLocal(e.path, inici), audio: null, durada: d && info.durada && inici !== null ? Math.min(d, Math.max(0.5, info.durada - inici)) : d, info };
  }
  if (e.tipus === "url") {
    return { video: entradaHttp(e.url, e.capcaleres ?? {}, inici), audio: null, durada, info: { teAudio: true, teVideo: true } };
  }
  const { stdout } = await runYtdlp([...ytdlpBaseArgs(), ...argsYtdlpInfo(e.url)], c.signal, undefined, 120_000).catch((err: Error) => {
    if (c.signal.aborted) throw new Cancellat();
    throw new Error(missatgeErrorYtdlp(err.message));
  });
  const fonts = fontsDeYtdlp(JSON.parse(stdout));
  if (!fonts) throw new Error("yt-dlp no ha retornat cap URL de vídeo");
  if (fonts.enDirecte) throw new Error("El vídeo és una emissió en directe o programada");
  if (!iv && e.maxDurada && fonts.durada && fonts.durada > e.maxDurada) {
    throw new Error(`El vídeo dura ${Math.round(fonts.durada / 60)} min: tria un interval de com a màxim ${Math.round(e.maxDurada / 60)} min`);
  }
  return {
    video: entradaHttp(fonts.videoUrl, fonts.headers, inici),
    audio: fonts.audioUrl ? entradaHttp(fonts.audioUrl, fonts.headers, inici) : null,
    durada: durada ?? fonts.durada,
    info: { teAudio: true, teVideo: true, fps: fonts.fps, amplada: fonts.amplada, alcada: fonts.alcada, durada: fonts.durada },
    meta: { titol: fonts.titol, canal: fonts.canal, url: fonts.urlPagina, youtubeId: fonts.youtubeId, formatId: fonts.formatId, duradaOrigen: fonts.durada },
  };
}

// ─── Vídeo i àudio ────────────────────────────────────────────────────────────

async function prepMedia(c: Context, e: EntradaPreparacio, iv: Interval | null, tipusDeclarat: TipusRecurs): Promise<Resultat> {
  const cfg = configRecursos();
  const { recurs, tmp, signal } = c;
  let font = await resolEntrada(c, e, iv);
  let tipus: TipusRecurs = tipusDeclarat;
  if (tipus === "VIDEO" && font.info.teVideo === false) tipus = "AUDIO";
  if (tipus === "AUDIO" && !font.info.teAudio) throw new Error("El fitxer no té àudio");
  if (!(await actualitza(recurs.id, { ...(c.esAmpliacio ? {} : { estat: "DESCARREGANT" }), progres: 5, fase: `${c.faseBase} · 0 %` }))) throw new Cancellat();

  const duradaEst = font.durada ?? font.info.durada ?? null;
  const progres = progresThrottle((pct) => actualitza(recurs.id, { progres: 5 + Math.round(pct * 0.75), fase: `${c.faseBase} · ${pct} %` }));
  const onLine = (l: string) => {
    const s = parseProgresFfmpeg(l);
    if (s !== null && duradaEst) progres((s / duradaEst) * 100);
  };
  const timeoutMs = Math.max(30 * 60_000, (duradaEst ?? 3600) * 20_000);
  const fontNom = tipus === "VIDEO" ? "font.mp4" : "font.m4a";
  const fontTmp = path.join(tmp, fontNom);
  const proxyTmp = path.join(tmp, "proxy.mp4");
  const proxyMobilTmp = path.join(tmp, "proxy-360.mp4");

  const codifica = (f: FontFfmpeg) =>
    tipus === "VIDEO"
      ? ff(
          argsNormalitzaVideo({
            entradaVideo: f.video,
            entradaAudio: f.audio,
            teAudio: f.info.teAudio,
            durada: f.durada,
            fps: f.info.fps ?? null,
            hdr: !!f.info.hdr,
            sortides: { font: fontTmp, proxy: proxyTmp, proxyMobil: proxyMobilTmp },
            preset: cfg.preset,
            threads: cfg.threads,
          }),
          signal,
          { onLine, timeoutMs },
        )
      : ff(argsNormalitzaAudio({ entrada: f.audio ?? f.video, durada: f.durada, sortida: fontTmp, threads: cfg.threads }), signal, { onLine, timeoutMs });

  try {
    await codifica(font);
  } catch (err) {
    if (signal.aborted || err instanceof Cancellat) throw new Cancellat();
    if (e.tipus !== "ytdlp") throw err;
    // Reserva: yt-dlp descarrega el tros (o el vídeo) i ffmpeg el recodifica
    logger.warn({ err: String(err), recursId: recurs.id }, "[altaveu] Lectura directa fallida: es prova amb --download-sections");
    await actualitza(recurs.id, { progres: 5, fase: `${c.faseBase} (mètode alternatiu)` });
    const raw = path.join(tmp, "raw.mp4");
    await runYtdlp([...ytdlpBaseArgs(), ...argsYtdlpSeccions(e.url, iv?.inici ?? null, iv?.fi ?? null, raw)], signal, undefined, 2 * 3600_000).catch((e2: Error) => {
      if (signal.aborted) throw new Cancellat();
      throw new Error(missatgeErrorYtdlp(e2.message));
    });
    if (!existsSync(raw)) throw new Error(`No s'ha pogut descarregar el vídeo: ${(err as Error)?.message ?? ""}`.slice(0, 500));
    const info = await sondeja(raw, signal);
    if (!info) throw new Error("El vídeo descarregat no és llegible");
    font = { ...font, video: entradaLocal(raw, null), audio: null, durada: iv ? r3(iv.fi - iv.inici) : info.durada, info };
    await codifica(font);
    await fs.unlink(raw).catch(() => null);
  }

  // Derivats
  if (!(await actualitza(recurs.id, { ...(c.esAmpliacio ? {} : { estat: "PREPARANT" }), progres: 82, fase: "Preparant miniatures i ona" }))) throw new Cancellat();
  const info = await sondeja(fontTmp, signal);
  if (!info) throw new Error("ffmpeg no ha generat un fitxer vàlid");
  const durada = info.durada ?? font.durada ?? 0;
  const offset = iv?.inici ?? 0;
  const fitxers: Record<string, string> = { [fontNom]: fontTmp };
  const camins: Resultat["camins"] = { fontPath: fontNom };
  let spriteMeta: SpriteMeta | null = null;
  let plans: number[] = [];

  if (tipus === "VIDEO") {
    fitxers["proxy.mp4"] = proxyTmp;
    fitxers["proxy-360.mp4"] = proxyMobilTmp;
    camins.proxyPath = "proxy.mp4";
    camins.proxyMobilPath = "proxy-360.mp4";
    const pinfo = await sondeja(proxyMobilTmp, signal);
    const sp = parametresSprite(durada);
    await ff(argsSprite(proxyMobilTmp, path.join(tmp, "sprite.jpg"), sp, cfg.threads), signal, { timeoutMs: 20 * 60_000 });
    const pw = pinfo?.amplada ?? 640;
    const ph = pinfo?.alcada ?? 360;
    spriteMeta = { columnes: sp.columnes, files: sp.files, interval: sp.interval, cw: Math.max(2, Math.round((sp.alcada * pw) / ph / 2) * 2), ch: sp.alcada, n: sp.n };
    fitxers["sprite.jpg"] = path.join(tmp, "sprite.jpg");
    camins.spritePath = "sprite.jpg";
    await actualitza(recurs.id, { progres: 87 });
    await ff(argsPoster(proxyTmp, Math.min(Math.max(0, durada / 2), Math.max(0, durada - 0.2)), path.join(tmp, "poster.jpg")), signal, { timeoutMs: 120_000 });
    fitxers["poster.jpg"] = path.join(tmp, "poster.jpg");
    camins.posterPath = "poster.jpg";
  }

  const { buffer } = await ff(argsOna(fontTmp), signal, { binari: true, timeoutMs: 20 * 60_000 });
  const pcm = buffer ? new Int16Array(buffer.buffer, buffer.byteOffset, Math.floor(buffer.byteLength / 2)) : new Int16Array(0);
  await fs.writeFile(path.join(tmp, "ona.json"), JSON.stringify({ hz: ONA_HZ, pics: calculaPics(pcm) }));
  fitxers["ona.json"] = path.join(tmp, "ona.json");
  camins.onaPath = "ona.json";

  if (tipus === "VIDEO") {
    await actualitza(recurs.id, { progres: 92, fase: "Detectant canvis de pla" });
    try {
      const { stdout } = await ff(argsPlans(proxyMobilTmp), signal, { timeoutMs: 30 * 60_000 });
      plans = parsePlans(stdout).map((t) => r2(t + offset));
    } catch (err) {
      if (err instanceof Cancellat) throw err;
      logger.warn({ err: String(err), recursId: recurs.id }, "[altaveu] No s'han pogut detectar els canvis de pla");
    }
  }

  // Parla (ducking): transcripció de la font o, si no n'hi ha, VAD per energia
  await actualitza(recurs.id, { progres: 96, fase: "Analitzant la veu" });
  const fontRec = fontDe(recurs.origenTipus);
  const trans = fontRec?.transcripcio ? await fontRec.transcripcio({ ...recurs, origenInici: iv?.inici ?? recurs.origenInici, origenFi: iv?.fi ?? recurs.origenFi }).catch(() => null) : null;
  const parla = trans?.parla?.length ? trans.parla : info.teAudio && pcm.length ? detectaParla(calculaRms(pcm)).map(([a, b]) => [r2(a + offset), r2(b + offset)] as [number, number]) : [];

  const ytMeta = font.meta;
  const origenMeta = ytMeta && recurs.origenTipus === "YOUTUBE" ? { ...((recurs.origenMeta as Record<string, unknown>) ?? {}), ...ytMeta } : undefined;
  return {
    fitxers,
    camins,
    dades: {
      tipus,
      durada: r3(durada),
      amplada: tipus === "VIDEO" ? info.amplada : null,
      alcada: tipus === "VIDEO" ? info.alcada : null,
      fps: tipus === "VIDEO" ? info.fps : null,
      teVideo: tipus === "VIDEO",
      teAudio: true,
      fitxerOffset: offset,
      ...(iv ? { origenInici: iv.inici, origenFi: r3(iv.inici + durada) } : {}),
      spriteMeta: spriteMeta ? (spriteMeta as unknown as Prisma.InputJsonValue) : Prisma.DbNull,
      plans: plans as unknown as Prisma.InputJsonValue,
      parla: parla as unknown as Prisma.InputJsonValue,
      transcripcio: trans?.segments?.length ? (trans.segments as unknown as Prisma.InputJsonValue) : Prisma.DbNull,
      ...(origenMeta ? { origenMeta: origenMeta as Prisma.InputJsonValue } : {}),
      ...(origenMeta && (recurs.origenMeta as { nomAutomatic?: boolean } | null)?.nomAutomatic && typeof ytMeta?.titol === "string" ? { nom: String(ytMeta.titol).slice(0, 200) } : {}),
    },
  };
}

// ─── Imatges ──────────────────────────────────────────────────────────────────

async function prepImatge(c: Context, e: EntradaPreparacio): Promise<Resultat> {
  if (e.tipus !== "fitxer") throw new Error("Les imatges només es poden preparar des d'un fitxer");
  if (!(await actualitza(c.recurs.id, { estat: "PREPARANT", progres: 20, fase: "Preparant la imatge" }))) throw new Cancellat();
  const sharp = (await import("sharp")).default;
  let meta: import("sharp").Metadata;
  try {
    meta = await sharp(e.path, { failOn: "none", pages: 1 }).metadata();
  } catch (err) {
    const m = String((err as Error)?.message ?? err);
    if (/heif|heic/i.test(m) || /\.hei[cf]$/i.test(c.recurs.nom)) throw new Error("No es poden llegir imatges HEIC en aquest servidor: converteix-la a JPG o PNG");
    throw new Error("El fitxer no és una imatge llegible");
  }
  const alfa = !!meta.hasAlpha;
  const nom = alfa ? "imatge.png" : "imatge.jpg";
  const base = () => sharp(e.path, { failOn: "none", pages: 1 }).rotate().toColorspace("srgb");
  const sortida = path.join(c.tmp, nom);
  const info = alfa
    ? await base().resize({ width: 4096, height: 4096, fit: "inside", withoutEnlargement: true }).png({ compressionLevel: 8 }).toFile(sortida)
    : await base().resize({ width: 4096, height: 4096, fit: "inside", withoutEnlargement: true }).flatten({ background: "#ffffff" }).jpeg({ quality: 90, mozjpeg: true }).toFile(sortida);
  await actualitza(c.recurs.id, { progres: 70 });
  await base().resize({ width: 1280, height: 1280, fit: "inside", withoutEnlargement: true }).webp({ quality: 82 }).toFile(path.join(c.tmp, "proxy.webp"));
  await base().resize({ height: 360, withoutEnlargement: true }).flatten({ background: "#1b1b1b" }).jpeg({ quality: 80 }).toFile(path.join(c.tmp, "poster.jpg"));
  return {
    fitxers: { [nom]: sortida, "proxy.webp": path.join(c.tmp, "proxy.webp"), "poster.jpg": path.join(c.tmp, "poster.jpg") },
    camins: { fontPath: nom, proxyPath: "proxy.webp", posterPath: "poster.jpg" },
    dades: { tipus: "IMATGE", amplada: info.width, alcada: info.height, durada: null, fps: null, teVideo: false, teAudio: false, fitxerOffset: 0 },
  };
}

// ─── Feina ────────────────────────────────────────────────────────────────────

/**
 * Descarrega (o llegeix) l'origen, normalitza el mezzanine i genera proxys,
 * sprite, ona, pòster, plans, `parla` i transcripció. Amb `ampliar`, estén
 * l'interval descarregat i incrementa `fitxerRevisio`. En acabar, encua les
 * exportacions pendents (`exportarEnLlest`) dels projectes amb tots els
 * recursos LLEST.
 */
export async function processarRecurs(recursId: string, ampliar?: { inici: number; fi: number } | null, opcions: OpcionsPreparacio = {}): Promise<void> {
  const recurs = await prisma.videoRecurs.findUnique({ where: { id: recursId } });
  if (!recurs || !ACTIUS.includes(recurs.estat)) return;
  const signal = opcions.signal ?? new AbortController().signal;
  const esAmpliacio = recurs.estat === "AMPLIANT";
  const dir = dirRecurs(recurs.id);
  const tmpRel = path.posix.join(dir, "tmp", `prep-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`);
  const tmp = resolvePhysicalPath(tmpRel);
  let entrada: EntradaPreparacio | null = null;
  const faseBase = esAmpliacio ? "Ampliant" : recurs.origenTipus === "PLE_MUNICIPAL" || recurs.origenTipus === "YOUTUBE" ? "Descarregant" : "Preparant";

  try {
    const font = fontDe(recurs.origenTipus);
    if (!font) throw new Error(`Origen no suportat: ${recurs.origenTipus}`);
    if (!(await actualitza(recursId, { ...(esAmpliacio ? {} : { estat: "DESCARREGANT" }), progres: 2, fase: "Llegint l'origen", error: null }))) throw new Cancellat();
    await fs.mkdir(tmp, { recursive: true });
    entrada = await font.entrada(recurs, signal);

    // Interval (temps de l'origen)
    const meta = (recurs.origenMeta ?? {}) as { duradaOrigen?: number | null };
    let iv: Interval | null = recurs.origenInici != null && recurs.origenFi != null ? { inici: recurs.origenInici, fi: recurs.origenFi } : null;
    if (!iv && entrada.inici != null && entrada.fi != null) iv = { inici: entrada.inici, fi: entrada.fi };
    if (esAmpliacio && ampliar) iv = intervalAmpliat(iv, ampliar, meta.duradaOrigen ?? null);

    const c: Context = { recurs, tmp, signal, esAmpliacio, faseBase };
    const res = recurs.tipus === "IMATGE" ? await prepImatge(c, entrada) : await prepMedia(c, entrada, iv, recurs.tipus as TipusRecurs);

    // Substitució dels fitxers (només si el recurs continua actiu)
    const actual = await prisma.videoRecurs.findUnique({ where: { id: recursId }, select: { estat: true, fitxerRevisio: true, fontPath: true } });
    if (!actual || !ACTIUS.includes(actual.estat)) throw new Cancellat();
    await fs.mkdir(resolvePhysicalPath(dir), { recursive: true });
    let mida = 0;
    for (const [nom, abs] of Object.entries(res.fitxers)) {
      const desti = resolvePhysicalPath(path.posix.join(dir, nom));
      await fs.rename(abs, desti);
      mida += (await fs.stat(desti)).size;
    }
    // L'original d'una pujada es conserva (no es purga mentre s'usi)
    const original = (recurs.origenMeta as { original?: string } | null)?.original;
    if (original && (recurs.origenTipus === "PUJADA" || recurs.origenTipus === "GRAVACIO")) {
      const st = await fs.stat(resolvePhysicalPath(path.posix.join(dir, original))).catch(() => null);
      if (st) mida += st.size;
    }
    const camins = Object.fromEntries(Object.entries(res.camins).map(([k, v]) => [k, path.posix.join(dir, v!)]));
    const buits = { fontPath: null, proxyPath: null, proxyMobilPath: null, spritePath: null, onaPath: null, posterPath: null };
    const llest = await actualitza(recursId, {
      ...res.dades,
      ...buits,
      ...camins,
      estat: "LLEST",
      progres: 100,
      fase: null,
      error: null,
      mida: BigInt(mida),
      ...(actual.fontPath ? { fitxerRevisio: { increment: 1 } } : {}),
    });
    if (!llest) throw new Cancellat();
    logger.info({ recursId, tipus: res.dades.tipus, mida }, "[altaveu] Recurs preparat");
    await encuarExportacionsEnLlest(recursId).catch((err) => logger.warn({ err: String(err), recursId }, "[altaveu] No s'han pogut encuar les exportacions pendents"));
  } catch (err) {
    if (err instanceof Cancellat || signal.aborted) return;
    const missatge = (err instanceof Error ? err.message : String(err)).slice(0, 1000);
    logger.warn({ err: missatge, recursId }, "[altaveu] Error preparant el recurs");
    if (esAmpliacio && recurs.fontPath && existsSync(resolvePhysicalPath(recurs.fontPath))) {
      await actualitza(recursId, { estat: "LLEST", progres: 100, fase: null, error: `No s'ha pogut ampliar: ${missatge}`.slice(0, 1000) });
    } else {
      await actualitza(recursId, { estat: "ERROR", fase: null, error: missatge });
    }
  } finally {
    await fs.rm(tmp, { recursive: true, force: true }).catch(() => null);
    if (entrada?.tipus === "fitxer" && entrada.temporal) await fs.rm(entrada.path, { force: true }).catch(() => null);
  }
}

// ─── Exportacions en espera ───────────────────────────────────────────────────

/**
 * Per a cada projecte que fa servir el recurs i té `exportarEnLlest`, crea i
 * encua les exportacions si tots els seus recursos són LLEST
 * (`encuaExportarEnLlest` de lib/altaveu/db.ts, idempotent).
 */
export async function encuarExportacionsEnLlest(recursId: string): Promise<number> {
  const projectes = await prisma.videoProjecte.findMany({
    where: { recursos: { some: { recursId } }, exportarEnLlest: { not: Prisma.DbNull } },
    select: { id: true },
  });
  if (!projectes.length) return 0;
  const { encuaExportarEnLlest } = await import("../db");
  let n = 0;
  for (const p of projectes) n += (await encuaExportarEnLlest(p.id)).length;
  return n;
}
