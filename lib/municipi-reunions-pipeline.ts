/**
 * Reunions — pipeline de transcripció de l'àudio pujat. NOMÉS servidor.
 *
 *   SENSE_AUDIO → PUJAT → [Transcriure] → PENDENT → PREPARANT (ffmpeg)
 *   → ENVIAT (RunPod, cua) → TRANSCRIVINT → COMPLETAT   (actiu → ERROR | CANCELLAT)
 *
 *   1. PREPARANT: els fitxers pujats (àudio o vídeo, un o diversos en ordre) es
 *      converteixen/concatenen a l'àudio de treball (mp3 mono 16 kHz 64 kbps),
 *      que és el que s'escolta al navegador. Opcionalment es retalla
 *      [retallInici, retallFi] en un fitxer d'enviament perquè RunPod no
 *      factura la xerrada d'abans i de després.
 *   2. ENVIAT/TRANSCRIVINT: enllaç públic temporal (24 h) servit per
 *      app/api/public/reunions/audio/[token] i feina a RunPod
 *      (lib/transcripcio-runpod.ts).
 *   3. COMPLETAT: la transcripció es desa amb els temps desplaçats +retallInici
 *      (absoluts sobre l'àudio de treball). L'anterior s'arxiva.
 *
 * Les reunions NO s'indexen a la Cerca Global ni alimenten cap altre mòdul.
 *
 * Variables d'entorn:
 *   RUNPOD_API_KEY + RUNPOD_REUNIONS_ENDPOINT_ID (opcional; per defecte el dels plens)
 *   PLENS_PUBLIC_BASE_URL         URL pública de Clio (la mateixa que els plens)
 *   REUNIONS_CONCURRENCIA         1-3 (2)
 *   REUNIONS_AUDIO_MAX_MB         mida màxima d'un fitxer pujat (1500)
 *   REUNIONS_MAX_DURADA_HORES     (6)
 *   REUNIONS_RUNPOD_TIMEOUT_MIN   (120)
 *   REUNIONS_AUDIO_RETENCIO_DIES  (90)
 *   REUNIONS_CONSERVAR_ORIGINALS  1 = no esborra els originals després de convertir
 *   REUNIONS_NORMALITZAR          0 = sense highpass+dynaudnorm (per defecte 1)
 *   REUNIONS_MAX_TRANSCRIPCIONS_DIA per espai (20)
 *   REUNIONS_WHISPER_MODEL        (per defecte PLENS_WHISPER_MODEL o large-v3)
 */

import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import { Queue, Worker } from "bullmq";
import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { logger } from "./logger";
import { createQueueConnection } from "./redis";
import { ensureDir, moveFile, resolvePhysicalPath } from "./drive-storage";
import { cancelJob, runpodPlensConfig, type RunpodConfig } from "./runpod";
import { extreureParaules, normalitzarSortidaRunpod, parlantsDe } from "./municipi-plens";
import { plensPublicBaseUrl } from "./municipi-plens-pipeline";
import { argsSondeig, Cancellat as CancellatFfmpeg, executa, ffmpegBin, ffprobeBin, parseProgresFfmpeg, parseSondeig } from "./altaveu/preparacio/ffmpeg";
import {
  CancellatTranscripcio,
  enviarFeinaRunpod,
  errorTextRunpod,
  intEnv,
  margeFeinaMs,
  nouTokenAudio,
  seguirFeinaRunpod,
  type ControlTranscripcio,
} from "./transcripcio-runpod";
import { dirReunio, ReunioError } from "./municipi-reunions-server";
import { ESTATS_GRAVACIO_ACTIUS, esExtensioAudio, type FitxerAudio } from "./municipi-reunions";
import {
  argsConversio,
  argsRetall,
  desplacarParaules,
  desplacarTranscripcio,
  errorRetall,
  pistaParlants,
  planConversio,
  type ParaulesReunio,
} from "./municipi-reunions-audio";

// ─── Configuració ─────────────────────────────────────────────────────────────

export function runpodReunionsConfig(): RunpodConfig | null {
  const plens = runpodPlensConfig();
  const apiKey = process.env.RUNPOD_API_KEY?.trim();
  const endpointId = process.env.RUNPOD_REUNIONS_ENDPOINT_ID?.trim();
  if (apiKey && endpointId && /^[a-z0-9-]{4,64}$/i.test(endpointId)) return { apiKey, endpointId };
  return plens;
}

export function reunionsConcurrencia(): number {
  return intEnv("REUNIONS_CONCURRENCIA", 2, 1, 3);
}
export const audioMaxBytes = () => intEnv("REUNIONS_AUDIO_MAX_MB", 1500, 1, 2000) * 1024 * 1024;
export const maxDuradaHores = () => intEnv("REUNIONS_MAX_DURADA_HORES", 6, 1, 24);
const timeoutMin = () => intEnv("REUNIONS_RUNPOD_TIMEOUT_MIN", 120, 10, 24 * 60);
const retencioDies = () => intEnv("REUNIONS_AUDIO_RETENCIO_DIES", 90, 1, 3650);
const conservarOriginals = () => process.env.REUNIONS_CONSERVAR_ORIGINALS === "1";
const normalitzar = () => process.env.REUNIONS_NORMALITZAR !== "0";
export const maxTranscripcionsDia = () => intEnv("REUNIONS_MAX_TRANSCRIPCIONS_DIA", 20, 1, 1000);
const whisperModel = () => process.env.REUNIONS_WHISPER_MODEL?.trim() || process.env.PLENS_WHISPER_MODEL?.trim() || "large-v3";

export function enllacAudioReunio(token: string): string | null {
  const base = plensPublicBaseUrl();
  return base ? `${base}/api/public/reunions/audio/${token}` : null;
}

/** Estat de la configuració (per a la UI: es pot transcriure?). */
export function configTranscripcioReunions(): { runpod: boolean; urlPublica: boolean; maxMb: number; maxHores: number; retencioDies: number } {
  return { runpod: !!runpodReunionsConfig(), urlPublica: !!plensPublicBaseUrl(), maxMb: audioMaxBytes() / 1024 / 1024, maxHores: maxDuradaHores(), retencioDies: retencioDies() };
}

const ACTIUS = ESTATS_GRAVACIO_ACTIUS as string[];

// ─── Estat a la BD ────────────────────────────────────────────────────────────

/** Actualitza la gravació només si continua en un estat actiu (no trepitja una cancel·lació). */
async function actualitzar(id: string, data: Prisma.MunicipiReunioGravacioUpdateManyMutationInput): Promise<boolean> {
  const r = await prisma.municipiReunioGravacio.updateMany({ where: { id, estat: { in: ACTIUS } }, data });
  return r.count > 0;
}

async function estatActual(id: string): Promise<string | null> {
  const g = await prisma.municipiReunioGravacio.findUnique({ where: { id }, select: { estat: true } });
  return g?.estat ?? null;
}

function control(id: string): ControlTranscripcio {
  return { actualitzar: (d) => actualitzar(id, d), estat: () => estatActual(id) };
}

class Cancellat extends Error {
  constructor() {
    super("Cancel·lat");
  }
}
const esCancellacio = (e: unknown) => e instanceof Cancellat || e instanceof CancellatTranscripcio || e instanceof CancellatFfmpeg;

const controls = new Map<string, AbortController>();
export function abortarLocal(gravacioId: string): void {
  controls.get(gravacioId)?.abort();
}

// ─── Fitxers ──────────────────────────────────────────────────────────────────

export const dirAudioReunio = (espaiId: string, reunioId: string) => path.join(dirReunio(espaiId, reunioId), "audio");

async function existeix(rel: string | null | undefined): Promise<boolean> {
  if (!rel) return false;
  try {
    await fs.access(resolvePhysicalPath(rel));
    return true;
  } catch {
    return false;
  }
}

export async function esborrarFitxerRel(rel: string | null | undefined): Promise<void> {
  if (!rel) return;
  try {
    await fs.unlink(resolvePhysicalPath(rel));
  } catch {
    /* ja no hi és */
  }
}

/** Fitxer lateral de l'àudio de treball: ids dels fitxers que conté, en ordre. */
const relIncorporats = (audioPath: string) => `${audioPath}.json`;

export async function llegirIncorporats(audioPath: string | null | undefined): Promise<string[] | null> {
  if (!audioPath) return null;
  try {
    const j = JSON.parse(await fs.readFile(resolvePhysicalPath(relIncorporats(audioPath)), "utf8")) as { fitxers?: unknown };
    return Array.isArray(j.fitxers) ? j.fitxers.filter((x): x is string => typeof x === "string") : null;
  } catch {
    return null;
  }
}

async function esborrarTreball(audioPath: string | null | undefined): Promise<void> {
  if (!audioPath) return;
  await esborrarFitxerRel(audioPath);
  await esborrarFitxerRel(relIncorporats(audioPath));
}

interface SondeigAudio {
  durada: number | null;
  teAudio: boolean;
  teVideo: boolean;
  codec: string | null;
}

/** ffprobe d'un fitxer local (durada, pistes i còdec d'àudio). null si no és un mitjà llegible. */
export async function sondejarAudio(abs: string): Promise<SondeigAudio | null> {
  try {
    const { stdout } = await executa(ffprobeBin(), argsSondeig(abs), { signal: AbortSignal.timeout(120_000), timeoutMs: 120_000 });
    const json = JSON.parse(stdout) as { streams?: Array<{ codec_type?: string; codec_name?: string }> };
    const info = parseSondeig(json);
    const a = (json.streams ?? []).find((s) => s.codec_type === "audio");
    return { durada: info.durada, teAudio: info.teAudio, teVideo: info.teVideo, codec: a?.codec_name ? String(a.codec_name).slice(0, 40) : null };
  } catch {
    return null;
  }
}

function serialitzarFitxer(f: { id: string; ordre: number; nom: string; mida: number; duradaSegons: number | null; teVideo: boolean; path: string | null }): FitxerAudio {
  return { id: f.id, ordre: f.ordre, nom: f.nom, mida: f.mida, duradaSegons: f.duradaSegons, teVideo: f.teVideo, disponible: !!f.path };
}

/**
 * Registra un fitxer d'àudio/vídeo ja present al disc com a original de la
 * gravació de la reunió: ffprobe (cal pista d'àudio i durada ≤ màxim), el mou a
 * `reunions/<espai>/<reunió>/audio/original-<uuid>.<ext>` i crea la fila
 * MunicipiReunioAudio (ordre = últim + 1). La gravació passa a PUJAT si estava
 * a SENSE_AUDIO/ERROR/CANCELLAT. El fa servir la pujada per parts i l'MCP.
 * `consentiment: true` marca MunicipiReunio.consentimentGravacio.
 * Llança ReunioError (el fitxer temporal NO s'esborra si falla: ho fa qui crida).
 */
export async function adjuntarFitxerAudio(
  espaiId: string,
  reunioId: string,
  userId: string | null,
  f: { absPathTemporal?: string; relPath?: string; nom: string; mida?: number; mime?: string | null },
  opts: { consentiment?: boolean } = {}
): Promise<FitxerAudio> {
  if (!esExtensioAudio(f.nom)) throw new ReunioError("Format no admès: puja un fitxer d'àudio o de vídeo", 415, "TIPUS_NO_SUPORTAT");
  const reunio = await prisma.municipiReunio.findFirst({ where: { id: reunioId, espaiId }, select: { id: true, gravacio: { select: { estat: true } } } });
  if (!reunio) throw new ReunioError("Reunió no trobada", 404, "NOT_FOUND");
  if (reunio.gravacio && ACTIUS.includes(reunio.gravacio.estat)) {
    throw new ReunioError("Hi ha una transcripció en curs: espera que acabi o cancel·la-la", 409, "CONFLICT");
  }
  const origen = f.relPath ? resolvePhysicalPath(f.relPath) : f.absPathTemporal;
  if (!origen) throw new ReunioError("Falta el fitxer", 400, "VALIDATION_ERROR");
  let mida: number;
  try {
    mida = (await fs.stat(origen)).size;
  } catch {
    throw new ReunioError("No s'ha trobat el fitxer pujat", 400, "VALIDATION_ERROR");
  }
  if (!mida) throw new ReunioError("El fitxer és buit", 400, "VALIDATION_ERROR");
  if (mida > audioMaxBytes()) throw new ReunioError(`El fitxer supera el màxim de ${Math.round(audioMaxBytes() / 1024 / 1024)} MB`, 413, "MASSA_GRAN");

  const info = await sondejarAudio(origen);
  if (!info) throw new ReunioError("No s'ha pogut llegir el fitxer: no sembla un àudio o un vídeo vàlid", 415, "TIPUS_NO_SUPORTAT");
  if (!info.teAudio) throw new ReunioError("El fitxer no té cap pista d'àudio", 415, "SENSE_AUDIO");
  const maxH = maxDuradaHores();
  if (info.durada && info.durada > maxH * 3600) throw new ReunioError(`L'àudio dura més de ${maxH} hores`, 413, "MASSA_LLARG");

  const ext = (path.extname(f.nom).toLowerCase().match(/^\.[a-z0-9]{1,5}$/)?.[0]) ?? ".bin";
  const desti = path.join(dirAudioReunio(espaiId, reunioId), `original-${crypto.randomUUID()}${ext}`);
  if (f.relPath) {
    await moveFile(f.relPath, desti);
  } else {
    const abs = resolvePhysicalPath(desti);
    await ensureDir(abs);
    try {
      await fs.rename(origen, abs);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "EXDEV") throw err;
      await fs.copyFile(origen, abs);
      await fs.unlink(origen).catch(() => null);
    }
  }

  try {
    const fila = await prisma.$transaction(async (tx) => {
      const g = await tx.municipiReunioGravacio.upsert({
        where: { reunioId },
        create: { reunioId, espaiId, estat: "PUJAT" },
        update: {},
        select: { id: true, estat: true, audioPath: true },
      });
      if (ACTIUS.includes(g.estat)) throw new ReunioError("Hi ha una transcripció en curs", 409, "CONFLICT");
      // Sense àudio de treball, els fitxers ja esborrats (retenció) només són metadades òrfenes
      if (!g.audioPath) await tx.municipiReunioAudio.deleteMany({ where: { gravacioId: g.id, path: null } });
      if (["SENSE_AUDIO", "ERROR", "CANCELLAT"].includes(g.estat)) {
        await tx.municipiReunioGravacio.update({ where: { id: g.id }, data: { estat: "PUJAT", error: null, fase: null, progres: 0 } });
      }
      const ultim = await tx.municipiReunioAudio.aggregate({ where: { gravacioId: g.id }, _max: { ordre: true } });
      const creat = await tx.municipiReunioAudio.create({
        data: {
          gravacioId: g.id,
          ordre: (ultim._max.ordre ?? -1) + 1,
          nom: f.nom.slice(0, 200),
          mimeType: f.mime?.slice(0, 120) || null,
          mida,
          path: desti,
          duradaSegons: info.durada,
          codec: info.codec,
          teVideo: info.teVideo,
          autorId: userId,
        },
      });
      if (opts.consentiment) await tx.municipiReunio.update({ where: { id: reunioId }, data: { consentimentGravacio: true } });
      return creat;
    });
    return serialitzarFitxer(fila);
  } catch (err) {
    await esborrarFitxerRel(desti);
    throw err;
  }
}

// ─── Pipeline ─────────────────────────────────────────────────────────────────

type GravacioPipeline = Prisma.MunicipiReunioGravacioGetPayload<{ include: { fitxers: true; reunio: { select: { idioma: true } } } }>;

/**
 * Processa una gravació de cap a peus. Reprèn on s'havia quedat: si ja té una
 * feina a RunPod en continua el seguiment; si no, (re)prepara l'àudio (idempotent).
 */
export async function processarGravacio(id: string): Promise<void> {
  const g = await prisma.municipiReunioGravacio.findUnique({
    where: { id },
    include: { fitxers: { orderBy: { ordre: "asc" } }, reunio: { select: { idioma: true } } },
  });
  if (!g || !ACTIUS.includes(g.estat)) return;

  const ctrl = new AbortController();
  controls.set(id, ctrl);
  try {
    const cfg = runpodReunionsConfig();
    if (!cfg) throw new Error("RunPod no està configurat (RUNPOD_API_KEY i RUNPOD_REUNIONS_ENDPOINT_ID o RUNPOD_PLENS_ENDPOINT_ID)");
    if (!plensPublicBaseUrl()) throw new Error("Cal una URL pública perquè RunPod descarregui l'àudio (configura PLENS_PUBLIC_BASE_URL)");

    const ctl = control(id);
    let jobId = g.runpodJobId;
    if (!jobId) {
      const treball = await prepararAudio(g, ctrl.signal);
      await prepararEnviament(g, treball, ctrl.signal);
      jobId = await enviar(g, cfg, ctl);
    }
    const output = await seguirFeinaRunpod(cfg, ctl, jobId, ctrl.signal, { timeoutMin: timeoutMin(), progresBase: 40, progresRang: 57 });
    await desarResultatReunio(id, output, offsetRetall(g));
  } catch (err) {
    if (esCancellacio(err) || (await estatActual(id)) === "CANCELLAT") return;
    const missatge = err instanceof Error ? err.message : String(err);
    logger.warn({ err, gravacioId: id }, "[reunions] Error processant la gravació");
    await actualitzar(id, { estat: "ERROR", error: missatge.slice(0, 1000), fase: null });
  } finally {
    if (controls.get(id) === ctrl) controls.delete(id);
  }
}

export function offsetRetall(g: { retallInici: number | null }): number {
  return g.retallInici && g.retallInici > 0 ? g.retallInici : 0;
}

/** PREPARANT (1 → 30): crea l'àudio de treball si cal. Retorna el seu camí relatiu. */
async function prepararAudio(g: GravacioPipeline, signal: AbortSignal): Promise<string> {
  if (!(await actualitzar(g.id, { estat: "PREPARANT", progres: 1, fase: "Preparant l'àudio", error: null, iniciatAt: new Date() }))) throw new Cancellat();

  const disponibles = new Map<string, boolean>();
  for (const f of g.fitxers) disponibles.set(f.id, await existeix(f.path));
  const treballExisteix = await existeix(g.audioPath);
  const incorporats = treballExisteix ? await llegirIncorporats(g.audioPath) : null;
  const pla = planConversio(g.fitxers.map((f) => ({ id: f.id, disponible: disponibles.get(f.id)! })), incorporats, treballExisteix);
  if (pla.tipus === "ERROR") throw new Error(pla.missatge);
  if (pla.tipus === "CAP") {
    await actualitzar(g.id, { progres: 30, fase: "Àudio preparat" });
    return g.audioPath!;
  }

  const perId = new Map(g.fitxers.map((f) => [f.id, f]));
  const nous = pla.ids.map((x) => perId.get(x)!);
  const entrades: string[] = [];
  let total = 0;
  if (pla.tipus === "AFEGIR") {
    entrades.push(resolvePhysicalPath(g.audioPath!));
    total += g.duradaSegons ?? 0;
  }
  for (const f of nous) {
    entrades.push(resolvePhysicalPath(f.path!));
    total += f.duradaSegons ?? 0;
  }
  const idsResultat = pla.tipus === "AFEGIR" ? [...(incorporats ?? []), ...pla.ids] : pla.ids;

  const relDir = dirAudioReunio(g.espaiId, g.reunioId);
  const rel = path.join(relDir, `treball-${Date.now()}.mp3`);
  const abs = resolvePhysicalPath(rel);
  await ensureDir(abs);
  const tmp = `${abs}.part`;
  let ultima = 0;
  try {
    await executa(ffmpegBin(), argsConversio(entrades, tmp, normalitzar()), {
      signal,
      timeoutMs: 4 * 3600_000,
      nice: 10,
      onLine: (linia) => {
        const t = parseProgresFfmpeg(linia);
        if (t === null || !total) return;
        const ara = Date.now();
        if (ara - ultima < 2000) return;
        ultima = ara;
        const pct = Math.min(100, Math.round((t / total) * 100));
        void actualitzar(g.id, { progres: 1 + Math.round(pct * 0.28), fase: `Convertint l'àudio · ${pct}%` }).catch(() => null);
      },
    });
    await fs.rename(tmp, abs);
  } catch (err) {
    await fs.unlink(tmp).catch(() => null);
    throw err;
  }

  const info = await sondejarAudio(abs);
  const mida = (await fs.stat(abs)).size;
  await fs.writeFile(resolvePhysicalPath(relIncorporats(rel)), JSON.stringify({ fitxers: idsResultat }));
  const ok = await actualitzar(g.id, {
    audioPath: rel,
    audioFormat: "mp3",
    audioMida: mida,
    duradaSegons: info?.durada ?? (total || null),
    audioEsborratAt: null,
    progres: 30,
    fase: "Àudio preparat",
  });
  if (!ok) {
    await esborrarTreball(rel);
    throw new Cancellat();
  }
  if (g.audioPath && g.audioPath !== rel) await esborrarTreball(g.audioPath);
  if (!conservarOriginals()) {
    for (const f of nous) await esborrarFitxerRel(f.path);
    await prisma.municipiReunioAudio.updateMany({ where: { id: { in: nous.map((f) => f.id) } }, data: { path: null } });
  }
  g.audioPath = rel;
  g.duradaSegons = info?.durada ?? g.duradaSegons;
  return rel;
}

/** Retall opcional → enviamentPath (fitxer temporal que llegeix RunPod). */
async function prepararEnviament(g: GravacioPipeline, treball: string, signal: AbortSignal): Promise<void> {
  if (g.enviamentPath && g.enviamentPath !== treball) await esborrarFitxerRel(g.enviamentPath);
  const inici = offsetRetall(g) || null;
  const fi = g.retallFi && g.retallFi > 0 && (!g.duradaSegons || g.retallFi < g.duradaSegons) ? g.retallFi : null;
  if (!inici && !fi) {
    await actualitzar(g.id, { enviamentPath: null });
    return;
  }
  const err = errorRetall(inici, fi, g.duradaSegons);
  if (err) throw new Error(err);
  await actualitzar(g.id, { fase: "Retallant l'àudio" });
  const rel = path.join(dirAudioReunio(g.espaiId, g.reunioId), `enviament-${Date.now()}.mp3`);
  const abs = resolvePhysicalPath(rel);
  await executa(ffmpegBin(), argsRetall(resolvePhysicalPath(treball), abs, inici, fi), { signal, timeoutMs: 30 * 60_000 });
  const mida = (await fs.stat(abs)).size;
  const ok = await actualitzar(g.id, { enviamentPath: rel, progres: 31 });
  if (!ok) {
    await esborrarFitxerRel(rel);
    throw new Cancellat();
  }
  logger.info({ gravacioId: g.id, mida }, "[reunions] Àudio retallat per a l'enviament");
}

async function enviar(g: GravacioPipeline, cfg: RunpodConfig, ctl: ControlTranscripcio): Promise<string> {
  const actual = await prisma.municipiReunioGravacio.findUniqueOrThrow({ where: { id: g.id }, select: { audioToken: true, audioTokenExpira: true } });
  const tMin = timeoutMin();
  let token = actual.audioToken;
  const data: Prisma.MunicipiReunioGravacioUpdateManyMutationInput = { estat: "ENVIAT", progres: 32, fase: "Enviant a RunPod" };
  if (!token || !actual.audioTokenExpira || actual.audioTokenExpira.getTime() - Date.now() < margeFeinaMs(tMin)) {
    const nou = nouTokenAudio(Math.max(24, Math.ceil(margeFeinaMs(tMin) / 3600_000) + 1));
    token = nou.token;
    data.audioToken = nou.token;
    data.audioTokenExpira = nou.expira;
  }
  if (!(await actualitzar(g.id, data))) throw new Cancellat();
  const idioma = (g.idioma ?? g.reunio.idioma ?? "ca").trim();
  return enviarFeinaRunpod(
    cfg,
    ctl,
    {
      audioUrl: enllacAudioReunio(token)!,
      audioFormat: "mp3",
      idioma: !idioma || idioma === "auto" ? null : idioma,
      minParlants: g.parlantsMin,
      maxParlants: g.parlantsMax,
      words: true,
      model: whisperModel(),
    },
    { timeoutMin: tMin }
  );
}

/**
 * Desa el resultat de RunPod: temps desplaçats +offset, arxiu de la
 * transcripció anterior (les assignacions es buiden: la diarització nova
 * renumera les veus), versio++ i COMPLETAT.
 */
export async function desarResultatReunio(gravacioId: string, output: unknown, offset: number): Promise<void> {
  const brut = output && typeof output === "object" && "error" in (output as object) && !("segments" in (output as object)) ? null : normalitzarSortidaRunpod(output);
  if (!brut) throw new Error(`Resposta del worker sense transcripció: ${errorTextRunpod(output)}`);
  if (!brut.segments.length) throw new Error("La transcripció és buida (l'àudio no té veu reconeixible?)");
  const out = desplacarTranscripcio(brut, offset);
  const paraules = desplacarParaules(extreureParaules(output) as ParaulesReunio | null, offset);

  const enviament = await prisma.$transaction(async (tx) => {
    const anterior = await tx.municipiReunioGravacio.findUnique({
      where: { id: gravacioId },
      select: { transcripcio: true, parlantsParticipants: true, segmentsParticipants: true, versio: true, enviamentPath: true },
    });
    if (!anterior) throw new Cancellat();
    const r = await tx.municipiReunioGravacio.updateMany({
      where: { id: gravacioId, estat: { in: ACTIUS } },
      data: {
        estat: "COMPLETAT",
        progres: 100,
        fase: null,
        error: null,
        transcripcio: out as unknown as Prisma.InputJsonValue,
        paraules: paraules ? (paraules as unknown as Prisma.InputJsonValue) : Prisma.DbNull,
        parlantsParticipants: Prisma.DbNull,
        segmentsParticipants: Prisma.DbNull,
        numSegments: out.segments.length,
        numParlants: parlantsDe(out.segments).length || null,
        versio: { increment: 1 },
        completatAt: new Date(),
        enviamentPath: null,
        // L'enllaç públic ja no cal: s'invalida
        audioToken: null,
        audioTokenExpira: null,
      },
    });
    if (!r.count) throw new Cancellat();
    if (anterior.transcripcio) {
      await tx.municipiReunioGravacioArxiu.create({
        data: {
          gravacioId,
          transcripcio: anterior.transcripcio as Prisma.InputJsonValue,
          parlantsParticipants: (anterior.parlantsParticipants ?? undefined) as Prisma.InputJsonValue | undefined,
          segmentsParticipants: (anterior.segmentsParticipants ?? undefined) as Prisma.InputJsonValue | undefined,
          versio: anterior.versio,
          motiu: "Nova transcripció",
        },
      });
    }
    return anterior.enviamentPath;
  });
  await esborrarFitxerRel(enviament);
}

// ─── Iniciar, accions ─────────────────────────────────────────────────────────

export interface OpcionsTranscripcio {
  idioma?: string | null;
  parlantsMin?: number | null;
  parlantsMax?: number | null;
  exacte?: boolean;
  retallInici?: number | null;
  retallFi?: number | null;
  /** ISO; null l'esborra; undefined el manté */
  gravacioIniciAt?: string | null;
}

async function comprovarLimitDia(espaiId: string): Promise<void> {
  const inici = new Date();
  inici.setHours(0, 0, 0, 0);
  const n = await prisma.auditLog.count({ where: { espaiId, action: "MUNICIPI_REUNIO_TRANSCRIPCIO", timestamp: { gte: inici } } });
  const max = maxTranscripcionsDia();
  if (n >= max) throw new ReunioError(`S'ha arribat al límit de ${max} transcripcions de reunions per avui en aquest espai`, 429, "LIMIT_DIARI");
}

/**
 * Encua una transcripció (o la repeteix). 409 si n'hi ha una en curs, 429 si
 * s'ha superat el límit diari. La pista de parlants surt dels participants
 * previstos no ABSENT (pistaParlants), sobreescrivible amb parlantsMin/Max.
 */
export async function iniciarTranscripcio(reunioId: string, opts: OpcionsTranscripcio = {}): Promise<{ gravacioId: string; intent: number; parlantsMin: number | null; parlantsMax: number | null }> {
  if (!runpodReunionsConfig()) throw new ReunioError("La transcripció no està configurada al servidor (RunPod)", 503, "NO_CONFIGURAT");
  if (!plensPublicBaseUrl()) throw new ReunioError("Cal una URL pública perquè RunPod descarregui l'àudio (PLENS_PUBLIC_BASE_URL)", 503, "NO_CONFIGURAT");
  const g = await prisma.municipiReunioGravacio.findUnique({
    where: { reunioId },
    include: { fitxers: { orderBy: { ordre: "asc" }, select: { id: true, path: true } } },
  });
  if (!g || (!g.fitxers.length && !g.audioPath)) throw new ReunioError("Primer cal pujar l'àudio de la reunió", 409, "SENSE_AUDIO");
  if (ACTIUS.includes(g.estat)) throw new ReunioError("Ja hi ha una transcripció en curs per a aquesta reunió", 409, "CONFLICT");

  const treballExisteix = await existeix(g.audioPath);
  const disponibles = await Promise.all(g.fitxers.map(async (f) => ({ id: f.id, disponible: await existeix(f.path) })));
  const pla = planConversio(disponibles, treballExisteix ? await llegirIncorporats(g.audioPath) : null, treballExisteix);
  if (pla.tipus === "ERROR") throw new ReunioError(pla.missatge, 409, "AUDIO_NO_DISPONIBLE");

  const retallInici = opts.retallInici && opts.retallInici > 0 ? opts.retallInici : null;
  const retallFi = opts.retallFi && opts.retallFi > 0 ? opts.retallFi : null;
  const errR = errorRetall(retallInici, retallFi, pla.tipus === "CAP" ? g.duradaSegons : null);
  if (errR) throw new ReunioError(errR, 400, "VALIDATION_ERROR");

  await comprovarLimitDia(g.espaiId);

  const participants = await prisma.municipiReunioParticipant.findMany({ where: { reunioId }, select: { previst: true, assistencia: true } });
  const n = participants.filter((p) => p.previst && p.assistencia !== "ABSENT").length;
  const pista = pistaParlants(n, { exacte: opts.exacte, min: opts.parlantsMin, max: opts.parlantsMax });

  const idioma = opts.idioma && ["ca", "es", "auto"].includes(opts.idioma) ? opts.idioma : null;
  const intent = g.intents + 1;
  const r = await prisma.municipiReunioGravacio.updateMany({
    where: { id: g.id, estat: { notIn: ACTIUS } },
    data: {
      estat: "PENDENT",
      progres: 0,
      fase: "A la cua",
      error: null,
      intents: intent,
      runpodJobId: null,
      idioma,
      parlantsMin: pista.min,
      parlantsMax: pista.max,
      retallInici,
      retallFi,
      ...(opts.gravacioIniciAt !== undefined ? { gravacioIniciAt: opts.gravacioIniciAt ? new Date(opts.gravacioIniciAt) : null } : {}),
    },
  });
  if (!r.count) throw new ReunioError("Ja hi ha una transcripció en curs per a aquesta reunió", 409, "CONFLICT");
  await encuarGravacio(g.id, intent);
  return { gravacioId: g.id, intent, parlantsMin: pista.min, parlantsMax: pista.max };
}

export type AccioTranscripcio = "cancellar" | "reintentar" | "regenerar-enllac";

export async function accioTranscripcio(reunioId: string, accio: AccioTranscripcio): Promise<{ estat: string; enllacExpira?: string }> {
  const g = await prisma.municipiReunioGravacio.findUnique({ where: { reunioId }, select: { id: true, estat: true, intents: true, runpodJobId: true, espaiId: true, audioPath: true } });
  if (!g) throw new ReunioError("Aquesta reunió no té àudio", 404, "NOT_FOUND");

  if (accio === "cancellar") {
    if (!ACTIUS.includes(g.estat)) throw new ReunioError("No hi ha cap transcripció en curs", 409, "CONFLICT");
    await prisma.municipiReunioGravacio.updateMany({
      where: { id: g.id, estat: { in: ACTIUS } },
      data: { estat: "CANCELLAT", fase: null, progres: 0, audioToken: null, audioTokenExpira: null },
    });
    abortarLocal(g.id);
    const i = pendents.indexOf(g.id);
    if (i >= 0) pendents.splice(i, 1);
    const cfg = runpodReunionsConfig();
    if (g.runpodJobId && cfg) await cancelJob(cfg, g.runpodJobId).catch(() => null);
    return { estat: "CANCELLAT" };
  }

  if (accio === "reintentar") {
    if (g.estat !== "ERROR" && g.estat !== "CANCELLAT") throw new ReunioError("Només es pot reintentar una transcripció fallida o cancel·lada", 409, "CONFLICT");
    if (!runpodReunionsConfig()) throw new ReunioError("La transcripció no està configurada al servidor (RunPod)", 503, "NO_CONFIGURAT");
    await comprovarLimitDia(g.espaiId);
    const intent = g.intents + 1;
    const r = await prisma.municipiReunioGravacio.updateMany({
      where: { id: g.id, estat: { in: ["ERROR", "CANCELLAT"] } },
      data: { estat: "PENDENT", progres: 0, fase: "A la cua", error: null, intents: intent, runpodJobId: null },
    });
    if (!r.count) throw new ReunioError("L'estat de la transcripció ha canviat", 409, "CONFLICT");
    await encuarGravacio(g.id, intent);
    return { estat: "PENDENT" };
  }

  // regenerar-enllac: només té sentit mentre RunPod l'ha de llegir
  if (!ACTIUS.includes(g.estat) || !g.audioPath) throw new ReunioError("L'enllaç només es pot regenerar durant una transcripció", 409, "CONFLICT");
  const { token, expira } = nouTokenAudio(Math.max(24, Math.ceil(margeFeinaMs(timeoutMin()) / 3600_000) + 1));
  await prisma.municipiReunioGravacio.update({ where: { id: g.id }, data: { audioToken: token, audioTokenExpira: expira } });
  return { estat: g.estat, enllacExpira: expira.toISOString() };
}

/**
 * Esborra tots els fitxers d'àudio d'una gravació (treball, enviament i
 * originals). La transcripció es conserva. Si no n'hi ha, els fitxers
 * s'esborren de la llista i la gravació torna a SENSE_AUDIO.
 */
export async function esborrarAudiosGravacio(reunioId: string): Promise<{ fitxers: number }> {
  const g = await prisma.municipiReunioGravacio.findUnique({
    where: { reunioId },
    select: { id: true, estat: true, audioPath: true, enviamentPath: true, transcripcio: true, fitxers: { select: { id: true, path: true } } },
  });
  if (!g) return { fitxers: 0 };
  if (ACTIUS.includes(g.estat)) throw new ReunioError("Hi ha una transcripció en curs: cancel·la-la primer", 409, "CONFLICT");
  await esborrarTreball(g.audioPath);
  await esborrarFitxerRel(g.enviamentPath);
  for (const f of g.fitxers) await esborrarFitxerRel(f.path);
  const teTranscripcio = g.transcripcio !== null;
  await prisma.$transaction([
    teTranscripcio
      ? prisma.municipiReunioAudio.updateMany({ where: { gravacioId: g.id }, data: { path: null } })
      : prisma.municipiReunioAudio.deleteMany({ where: { gravacioId: g.id } }),
    prisma.municipiReunioGravacio.update({
      where: { id: g.id },
      data: {
        audioPath: null, enviamentPath: null, audioMida: null, audioToken: null, audioTokenExpira: null, audioEsborratAt: new Date(),
        ...(teTranscripcio ? {} : { estat: "SENSE_AUDIO", duradaSegons: null, progres: 0, fase: null, error: null }),
      },
    }),
  ]);
  return { fitxers: g.fitxers.length };
}

/** Canvia l'ordre d'un fitxer (posició 0..n-1) i renumera la resta. */
export async function moureFitxerAudio(reunioId: string, fitxerId: string, posicio: number): Promise<FitxerAudio[]> {
  const g = await prisma.municipiReunioGravacio.findUnique({ where: { reunioId }, select: { id: true, estat: true, fitxers: { orderBy: { ordre: "asc" } } } });
  const f = g?.fitxers.find((x) => x.id === fitxerId);
  if (!g || !f) throw new ReunioError("Fitxer no trobat", 404, "NOT_FOUND");
  if (ACTIUS.includes(g.estat)) throw new ReunioError("Hi ha una transcripció en curs", 409, "CONFLICT");
  const llista = g.fitxers.filter((x) => x.id !== fitxerId);
  llista.splice(Math.max(0, Math.min(llista.length, Math.round(posicio))), 0, f);
  await prisma.$transaction(llista.map((x, i) => prisma.municipiReunioAudio.update({ where: { id: x.id }, data: { ordre: i } })));
  return llista.map((x, i) => serialitzarFitxer({ ...x, ordre: i }));
}

/** Esborra un fitxer original (només si encara no forma part d'una transcripció feta). */
export async function esborrarFitxerAudio(reunioId: string, fitxerId: string): Promise<void> {
  const g = await prisma.municipiReunioGravacio.findUnique({
    where: { reunioId },
    select: { id: true, estat: true, audioPath: true, transcripcio: true, fitxers: { select: { id: true, path: true } } },
  });
  const f = g?.fitxers.find((x) => x.id === fitxerId);
  if (!g || !f) throw new ReunioError("Fitxer no trobat", 404, "NOT_FOUND");
  if (ACTIUS.includes(g.estat)) throw new ReunioError("Hi ha una transcripció en curs", 409, "CONFLICT");
  if (!f.path && g.audioPath) throw new ReunioError("Aquest fitxer ja s'ha incorporat a l'àudio de treball: esborra tot l'àudio si el vols treure", 409, "CONFLICT");
  if (g.estat === "COMPLETAT") {
    const incorporats = (await llegirIncorporats(g.audioPath)) ?? [];
    if (incorporats.includes(f.id)) throw new ReunioError("Aquest fitxer forma part de la transcripció actual: esborra tot l'àudio si el vols treure", 409, "CONFLICT");
  }
  await esborrarFitxerRel(f.path);
  await prisma.municipiReunioAudio.delete({ where: { id: f.id } });
  if (g.fitxers.length === 1 && !g.transcripcio && !g.audioPath) {
    await prisma.municipiReunioGravacio.update({ where: { id: g.id }, data: { estat: "SENSE_AUDIO", error: null, fase: null, progres: 0 } });
  }
}

// ─── Cua ──────────────────────────────────────────────────────────────────────

const QUEUE_NAME = "municipi-reunions";

let queue: Queue<{ gravacioId: string }> | null | undefined;
function getQueue(): Queue<{ gravacioId: string }> | null {
  if (queue !== undefined) return queue;
  const connection = createQueueConnection();
  queue = connection
    ? new Queue<{ gravacioId: string }>(QUEUE_NAME, {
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
  while (enCurs.size < reunionsConcurrencia() && pendents.length) {
    const id = pendents.shift()!;
    if (enCurs.has(id)) continue;
    enCurs.add(id);
    processarGravacio(id)
      .catch((err) => logger.error({ err, gravacioId: id }, "[reunions] Error inesperat"))
      .finally(() => {
        enCurs.delete(id);
        bombejar();
      });
  }
}

/** Encua una gravació (idempotent per intent). */
export async function encuarGravacio(gravacioId: string, intent: number): Promise<void> {
  const q = getQueue();
  if (q) {
    startReunionsWorker();
    await q.add("reunio", { gravacioId }, { jobId: `reunio-${gravacioId}-${intent}` });
    return;
  }
  if (!pendents.includes(gravacioId) && !enCurs.has(gravacioId)) pendents.push(gravacioId);
  bombejar();
}

let workerStarted = false;

/** Arrenca el worker BullMQ (idempotent) i reprèn les gravacions que van quedar a mitges. */
export function startReunionsWorker(): void {
  if (workerStarted) return;
  workerStarted = true;
  const conn = createQueueConnection();
  if (conn) {
    const worker = new Worker<{ gravacioId: string }>(QUEUE_NAME, (job) => processarGravacio(job.data.gravacioId), {
      connection: conn,
      concurrency: reunionsConcurrencia(),
      lockDuration: 120_000,
    });
    worker.on("failed", (job, err) => logger.error({ err, jobId: job?.id }, "[workers:municipi-reunions] job failed"));
  }
  void recuperarGravacions().catch((err) => logger.warn({ err }, "[reunions] No s'han pogut reprendre les gravacions pendents"));
}

/**
 * Després d'un reinici: torna a encuar les gravacions en curs. Les que eren a
 * PREPARANT han perdut l'ffmpeg: tornen a PENDENT (la conversió és idempotent).
 */
export async function recuperarGravacions(): Promise<number> {
  await prisma.municipiReunioGravacio.updateMany({ where: { estat: "PREPARANT", runpodJobId: null }, data: { estat: "PENDENT", fase: "A la cua" } });
  const actius = await prisma.municipiReunioGravacio.findMany({
    where: { estat: { in: ACTIUS } },
    select: { id: true, intents: true },
    orderBy: { updatedAt: "asc" },
  });
  const q = getQueue();
  for (const g of actius) {
    if (q) {
      const job = await q.getJob(`reunio-${g.id}-${g.intents}`);
      const st = job ? await job.getState() : null;
      if (st === "waiting" || st === "active" || st === "delayed" || st === "prioritized") continue;
      if (job) await job.remove().catch(() => null);
    }
    await encuarGravacio(g.id, g.intents);
  }
  if (actius.length) logger.info({ n: actius.length }, "[reunions] Gravacions pendents represes");
  return actius.length;
}

// ─── Retenció ─────────────────────────────────────────────────────────────────

/**
 * Esborra l'àudio (treball, enviament i originals) de les gravacions acabades
 * fa més de REUNIONS_AUDIO_RETENCIO_DIES, si no s'ha marcat «Conservar l'àudio».
 * La transcripció es conserva. Cron diari.
 */
export async function netejarAudiosReunions(): Promise<number> {
  const limit = new Date(Date.now() - retencioDies() * 86400_000);
  const vells = await prisma.municipiReunioGravacio.findMany({
    where: {
      estat: { in: ["COMPLETAT", "ERROR", "CANCELLAT"] },
      conservarAudio: false,
      updatedAt: { lt: limit },
      OR: [{ audioPath: { not: null } }, { enviamentPath: { not: null } }, { fitxers: { some: { path: { not: null } } } }],
    },
    select: { id: true, audioPath: true, enviamentPath: true, fitxers: { where: { path: { not: null } }, select: { path: true } } },
    take: 500,
  });
  for (const g of vells) {
    await esborrarTreball(g.audioPath);
    await esborrarFitxerRel(g.enviamentPath);
    for (const f of g.fitxers) await esborrarFitxerRel(f.path);
    await prisma.$transaction([
      prisma.municipiReunioAudio.updateMany({ where: { gravacioId: g.id }, data: { path: null } }),
      prisma.municipiReunioGravacio.update({
        where: { id: g.id },
        data: { audioPath: null, enviamentPath: null, audioMida: null, audioToken: null, audioTokenExpira: null, audioEsborratAt: new Date() },
      }),
    ]);
  }
  return vells.length;
}
