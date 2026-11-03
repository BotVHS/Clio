/**
 * Transcripció pròpia amb IA dels vídeos del Canal Parlament. NOMÉS servidor.
 * És la font principal del visor i del cercador (la del Parlament queda
 * «aparcada»: visor amb ?oficial=1, cercador amb oficial=1).
 *
 * Equivalent parlamentari del pipeline dels plens municipals
 * (lib/municipi-plens-pipeline.ts), amb el mateix worker de RunPod
 * (runpod/plens-worker: WhisperX large-v3 + alineació de paraules + pyannote):
 *
 *   PENDENT → EXTRAIENT (ffmpeg: HLS d'àudio del Canal → mp3 mono 16 kHz a
 *   DRIVE_ROOT_PATH/parlament-audio/<espai>/) → ENVIAT (enllaç públic temporal
 *   /api/public/parlament/audio/<token>; feina a RunPod) → TRANSCRIVINT
 *   → COMPLETAT (transcripció + atribució dels parlants; l'àudio s'esborra).
 *   Qualsevol fase pot acabar en ERROR (reintents automàtics amb espera) o CANCELLAT.
 *
 * Selecció (font de sincronització «transcripcio-ia», cada hora): vídeos que el
 * Canal no ha partit en intervencions passats PARLAMENT_IA_DIES_ESPERA dies (o
 * la lectura dels quals ha esgotat els reintents), sense les còpies en llengua
 * de signes; primer el Ple, després els òrgans amb iniciatives pròpies o
 * seguides i la resta, del més nou al més antic; dins del límit d'hores d'àudio
 * diàries (PARLAMENT_IA_MAX_HORES_DIA). També a mà: «Transcriu amb IA» / «Refés»
 * a la sessió (tots els vídeos, també els que tenen torns del Canal) i, a
 * Configuració → Sincronització / IA, «Transcriu en bloc» i les campanyes
 * «Transcriu tots els plens / totes les comissions amb IA» (ParlamentTranscripcioIaCampanya:
 * tots els vídeos de l'àmbit, del més nou al més antic, pausa/cancel·lació i
 * límit diari propi; opcionalment, revisió automàtica amb Qwen en acabar).
 *
 * Atribució dels parlants: rangs de temps de les intervencions del Canal (quan
 * es poden situar dins de l'àudio), text oficial alineat, mencions «té la
 * paraula», presidència i composició; correcció manual per veu; i la revisió
 * amb Qwen (lib/parlament-transcripcio-revisio.ts).
 *
 * Concurrència: cua en memòria (PARLAMENT_IA_CONCURRENCIA) + bloqueig a la BD
 * (`bloquejatFins`) perquè dos processos no tractin el mateix vídeo. Els
 * vídeos a mitges es reprenen en arrencar i a cada execució de la font.
 *
 * Variables d'entorn: vegeu configIa() a lib/parlament-transcripcio-ia-core.ts i
 * RUNPOD_API_KEY, RUNPOD_PARLAMENT_ENDPOINT_ID (o RUNPOD_PLENS_ENDPOINT_ID),
 * PARLAMENT_IA_PUBLIC_BASE_URL (o PLENS_PUBLIC_BASE_URL), PARLAMENT_IA_AUDIO_RETENCIO_DIES (7), FFMPEG_PATH.
 */

import { spawn } from "child_process";
import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { logger } from "./logger";
import { ensureDir, resolvePhysicalPath } from "./drive-storage";
import { cancelJob, getJobStatus, RunpodError, runpodPlensConfig, submitJob, type RunpodConfig } from "./runpod";
import { esUrlPublica, normalitzarSortidaRunpod } from "./municipi-plens";
import { clauNomOrgan, dataLocalIso } from "./parlament-sessions-core";
import { faseEsgotada, llegeixSyncInfo, percentatge } from "./parlament-sessions-historic-core";
import {
  ambParaules,
  analitzaPlaylist,
  argsFfmpeg,
  atribueixParlants,
  configIa,
  ambitVideo,
  esActiu,
  esCandidatCampanya,
  limitHoresEfectiu,
  ordenaNousPrimer,
  progresCampanya,
  rangsCanalUtilitzables,
  IA_ESTATS_ACTIUS,
  IA_MAX_INTENTS,
  llegeixCorreccions,
  clauSegment,
  esClauSegment,
  motiuCandidat,
  nivellPrioritat,
  ordenaCandidats,
  origensDe,
  parseProgresFfmpeg,
  resumIa,
  segonsRestantsAvui,
  seleccionaLot,
  DURADA_ESTIMADA_SEG,
  ORGAN_PLE,
  type AmbitCampanya,
  type ConfigIa,
  type IaEstat,
  type ProgresCampanya,
  type PersonaRef,
  type TornOficial,
  type VideoCandidat,
} from "./parlament-transcripcio-ia-core";
import { resultatBuit, afegeixError, registraFallada, tempsEsgotat, type ContextSync, type FontSync, type ResultatSync, type SalutDades } from "./parlament-sync-tipus";

export const CLAU_FONT_TRANSCRIPCIO_IA = "transcripcio-ia";

// ─── Configuració ─────────────────────────────────────────────────────────────

export function runpodParlamentConfig(): RunpodConfig | null {
  const endpointId = process.env.RUNPOD_PARLAMENT_ENDPOINT_ID?.trim();
  // Sense endpoint propi, el dels plens (amb la seva base i clau: pot ser el servei local)
  if (!endpointId) return runpodPlensConfig();
  const apiKey = process.env.RUNPOD_API_KEY?.trim();
  if (!apiKey || !/^[a-z0-9-]{4,64}$/i.test(endpointId)) return null;
  return { apiKey, endpointId };
}

/** URL base pública de Clio (RunPod hi descarrega l'àudio), o null. */
export function urlBasePublica(): string | null {
  for (const c of [process.env.PARLAMENT_IA_PUBLIC_BASE_URL, process.env.PLENS_PUBLIC_BASE_URL, process.env.NEXT_PUBLIC_APP_URL, process.env.NEXTAUTH_URL]) {
    const v = c?.trim().replace(/\/+$/, "");
    if (v && esUrlPublica(v)) return v;
  }
  return null;
}

const ENLLAC_HORES = 24;
/** Interval de consulta de l'estat a RunPod (PARLAMENT_IA_POLL_MS només per a proves) */
const pollMs = () => Math.max(10, parseInt(process.env.PARLAMENT_IA_POLL_MS ?? "", 10) || 15_000);
const MAX_ERRORS_POLL = 12;
const BLOQUEIG_MS = 10 * 60_000;

function retencioDies(): number {
  const v = parseInt(process.env.PARLAMENT_IA_AUDIO_RETENCIO_DIES ?? "", 10);
  return Number.isFinite(v) ? Math.min(3650, Math.max(1, v)) : 7;
}

// ─── Estat a la BD ────────────────────────────────────────────────────────────

/** Canvia d'estat només si la transició és permesa (no trepitja una cancel·lació). */
async function transicio(id: string, a: IaEstat, data: Prisma.ParlamentTranscripcioIaUpdateManyMutationInput = {}): Promise<boolean> {
  const r = await prisma.parlamentTranscripcioIa.updateMany({ where: { id, estat: { in: origensDe(a) } }, data: { ...data, estat: a } });
  return r.count > 0;
}

/** Actualitza camps (progrés, fase...) mentre continuï actiu. */
async function actualitza(id: string, data: Prisma.ParlamentTranscripcioIaUpdateManyMutationInput): Promise<boolean> {
  const r = await prisma.parlamentTranscripcioIa.updateMany({ where: { id, estat: { in: [...IA_ESTATS_ACTIUS] } }, data });
  return r.count > 0;
}

async function estatActual(id: string): Promise<string | null> {
  return (await prisma.parlamentTranscripcioIa.findUnique({ where: { id }, select: { estat: true } }))?.estat ?? null;
}

class Cancellat extends Error {
  constructor() {
    super("Cancel·lat");
  }
}

/** Error que no té sentit reintentar automàticament (vídeo massa llarg, sense HLS...). */
class ErrorDefinitiu extends Error {}

// ─── Fitxers i enllaç ─────────────────────────────────────────────────────────

function nouToken(): { token: string; expira: Date } {
  return { token: crypto.randomBytes(32).toString("base64url"), expira: new Date(Date.now() + ENLLAC_HORES * 3600_000) };
}

export function enllacAudio(token: string): string | null {
  const base = urlBasePublica();
  return base ? `${base}/api/public/parlament/audio/${token}` : null;
}

async function esborraFitxer(rel: string | null | undefined): Promise<void> {
  if (!rel) return;
  await fs.unlink(resolvePhysicalPath(rel)).catch(() => null);
}

async function existeix(rel: string | null): Promise<boolean> {
  if (!rel) return false;
  return fs.access(resolvePhysicalPath(rel)).then(() => true, () => false);
}

// ─── ffmpeg ───────────────────────────────────────────────────────────────────

/** Durada (segons) d'una llista HLS, seguint la primera variant si és mestra. null si no es pot saber. */
export async function duradaHls(url: string, signal?: AbortSignal): Promise<number | null> {
  let actual = url;
  for (let i = 0; i < 2; i++) {
    const res = await fetch(actual, { signal: signal ?? AbortSignal.timeout(30_000), cache: "no-store" }).catch(() => null);
    if (!res?.ok) return null;
    const p = analitzaPlaylist(await res.text(), actual);
    if (p.duradaSeg !== null || !p.variant) return p.duradaSeg;
    actual = p.variant;
  }
  return null;
}

/** Extreu l'àudio d'un HLS a mp3 (mono 16 kHz) amb ffmpeg. `onSegons` rep els segons processats. */
export function extreuAudio(url: string, sortidaAbs: string, opts: { kbps: number; maxSeg?: number; signal?: AbortSignal; onSegons?: (s: number) => void; timeoutMs?: number }): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.env.FFMPEG_PATH || "ffmpeg", argsFfmpeg(url, sortidaAbs, opts), { stdio: ["ignore", "pipe", "pipe"] });
    let stderr = "";
    let buf = "";
    const kill = () => child.kill("SIGKILL");
    const timer = setTimeout(kill, opts.timeoutMs ?? 4 * 3600_000);
    opts.signal?.addEventListener("abort", kill, { once: true });
    child.stdout.on("data", (d: Buffer) => {
      buf += d.toString();
      const linies = buf.split(/\r?\n/);
      buf = linies.pop() ?? "";
      for (const l of linies) {
        const s = parseProgresFfmpeg(l);
        if (s !== null) opts.onSegons?.(s);
      }
    });
    child.stderr.on("data", (d: Buffer) => {
      stderr = (stderr + d.toString()).slice(-3000);
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      reject((err as NodeJS.ErrnoException).code === "ENOENT" ? new ErrorDefinitiu("No s'ha trobat ffmpeg al servidor (instal·la'l o configura FFMPEG_PATH)") : err);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      opts.signal?.removeEventListener("abort", kill);
      if (opts.signal?.aborted) return reject(new Cancellat());
      if (code === 0) return resolve();
      reject(new Error(`ffmpeg ha fallat (codi ${code}): ${stderr.trim().split("\n").pop()?.slice(0, 300) ?? ""}`));
    });
  });
}

// ─── Pipeline ─────────────────────────────────────────────────────────────────

const controls = new Map<string, AbortController>();

/** Processa una transcripció de cap a peus (reprèn on s'havia quedat). */
export async function processaTranscripcio(id: string): Promise<void> {
  // Bloqueig entre processos
  const ara = new Date();
  const presa = await prisma.parlamentTranscripcioIa.updateMany({
    where: { id, estat: { in: [...IA_ESTATS_ACTIUS] }, OR: [{ bloquejatFins: null }, { bloquejatFins: { lt: ara } }] },
    data: { bloquejatFins: new Date(ara.getTime() + BLOQUEIG_MS) },
  });
  if (!presa.count) return;
  const ctrl = new AbortController();
  controls.set(id, ctrl);
  const cfg = configIa();
  try {
    const rp = runpodParlamentConfig();
    if (!rp) throw new Error("RunPod no està configurat (RUNPOD_API_KEY i RUNPOD_PARLAMENT_ENDPOINT_ID o RUNPOD_PLENS_ENDPOINT_ID)");
    if (!urlBasePublica()) throw new Error("Cal una URL pública perquè RunPod descarregui l'àudio (PARLAMENT_IA_PUBLIC_BASE_URL o PLENS_PUBLIC_BASE_URL)");
    const t = await prisma.parlamentTranscripcioIa.findUniqueOrThrow({ where: { id }, include: { video: { select: { urlAudio: true, urlHls: true, duradaSeg: true, videoId: true } } } });
    let jobId = t.runpodJobId;
    if (!jobId) {
      if (!(await existeix(t.audioPath))) await extreu(id, t.espaiId, t.video, cfg, ctrl.signal);
      if (!(await dinsDelLimit(id, cfg))) return;
      jobId = await envia(id, rp, cfg);
    }
    await segueix(id, rp, jobId, cfg, ctrl.signal);
  } catch (err) {
    if (err instanceof Cancellat || (await estatActual(id)) === "CANCELLAT") return;
    const missatge = err instanceof Error ? err.message : String(err);
    logger.warn({ err: missatge, id }, "[parlament-ia] Error transcrivint el vídeo");
    const prev = await prisma.parlamentTranscripcioIa.findUnique({ where: { id }, select: { intents: true } });
    await transicio(id, "ERROR", { error: missatge.slice(0, 1000), fase: null, runpodJobId: null, intents: err instanceof ErrorDefinitiu ? IA_MAX_INTENTS : (prev?.intents ?? 0) + 1 });
  } finally {
    if (controls.get(id) === ctrl) controls.delete(id);
    await prisma.parlamentTranscripcioIa.update({ where: { id }, data: { bloquejatFins: null } }).catch(() => null);
  }
}

async function renovaBloqueig(id: string): Promise<void> {
  await prisma.parlamentTranscripcioIa.update({ where: { id }, data: { bloquejatFins: new Date(Date.now() + BLOQUEIG_MS) } }).catch(() => null);
}

async function extreu(id: string, espaiId: string, v: { urlAudio: string | null; urlHls: string | null; duradaSeg: number | null; videoId: string }, cfg: ConfigIa, signal: AbortSignal): Promise<void> {
  const origen = v.urlAudio || v.urlHls;
  if (!origen) throw new ErrorDefinitiu("El Canal no ha publicat l'HLS del vídeo");
  if (!(await transicio(id, "EXTRAIENT", { progres: 1, fase: "Llegint la durada de l'HLS", error: null, iniciatAt: new Date(), audioOrigen: origen }))) throw new Cancellat();
  const durada = (await duradaHls(origen).catch(() => null)) ?? v.duradaSeg ?? null;
  if (durada && durada > cfg.maxDuradaHores * 3600) throw new ErrorDefinitiu(`L'àudio dura més de ${cfg.maxDuradaHores} hores (PARLAMENT_IA_MAX_DURADA_HORES)`);

  const relDir = path.join("parlament-audio", espaiId);
  await ensureDir(path.join(resolvePhysicalPath(relDir), "x"));
  const rel = path.join(relDir, `${v.videoId}-${Date.now()}.mp3`);
  let ultim = 0;
  let segons = 0;
  try {
    await extreuAudio(origen, resolvePhysicalPath(rel), {
      kbps: cfg.audioKbps,
      signal,
      onSegons: (s) => {
        segons = s;
        const ara = Date.now();
        if (ara - ultim < 5000) return;
        ultim = ara;
        const pct = durada ? Math.min(100, Math.round((s / durada) * 100)) : null;
        void actualitza(id, { progres: 2 + Math.round((pct ?? 50) * 0.28), fase: `Extraient l'àudio${pct !== null ? ` · ${pct}%` : ` · ${Math.round(s / 60)} min`}`, bloquejatFins: new Date(ara + BLOQUEIG_MS) }).catch(() => null);
      },
    });
  } catch (e) {
    await esborraFitxer(rel);
    throw e;
  }
  const mida = (await fs.stat(resolvePhysicalPath(rel)).catch(() => null))?.size ?? 0;
  if (mida < 1000) {
    await esborraFitxer(rel);
    throw new Error("ffmpeg no ha produït àudio (HLS buit o inaccessible)");
  }
  const anterior = await prisma.parlamentTranscripcioIa.findUnique({ where: { id }, select: { audioPath: true } });
  const { token, expira } = nouToken();
  const ok = await actualitza(id, { audioPath: rel, audioFormat: "mp3", audioMida: mida, audioSeg: durada ?? (segons || null), audioToken: token, audioTokenExpira: expira, progres: 30, fase: "Àudio preparat" });
  if (anterior?.audioPath && anterior.audioPath !== rel) await esborraFitxer(anterior.audioPath);
  if (!ok) {
    await esborraFitxer(rel);
    throw new Cancellat();
  }
}

/** Segons d'àudio enviats a RunPod les darreres 24 h (tots els espais: el cost és global). */
async function enviatsUltimes24h(): Promise<number> {
  const r = await prisma.parlamentTranscripcioIa.aggregate({ where: { enviatAt: { gte: new Date(Date.now() - 86_400_000) } }, _sum: { audioSeg: true } });
  return r._sum.audioSeg ?? 0;
}

/** Límit de cost: si enviar aquest àudio supera les hores del dia, torna a PENDENT (es reprendrà). */
async function dinsDelLimit(id: string, cfg: ConfigIa): Promise<boolean> {
  const t = await prisma.parlamentTranscripcioIa.findUniqueOrThrow({ where: { id }, select: { audioSeg: true, espaiId: true } });
  const max = await maxHoresDia(cfg, t.espaiId);
  const resta = segonsRestantsAvui(max, await enviatsUltimes24h());
  if ((t.audioSeg ?? DURADA_ESTIMADA_SEG) <= resta) return true;
  await transicio(id, "PENDENT", { fase: `Esperant el límit diari d'hores d'àudio (${max} h cada 24 h)`, progres: 30 });
  return false;
}

/** Límit d'hores d'àudio cada 24 h: el de l'entorn o el més alt de les campanyes actives de l'espai. */
export async function maxHoresDia(cfg: ConfigIa, espaiId?: string | null): Promise<number> {
  if (!espaiId) return cfg.maxHoresDia;
  try {
    const camps = await prisma.parlamentTranscripcioIaCampanya.findMany({ where: { espaiId, estat: "ACTIVA" }, select: { estat: true, maxHoresDia: true } });
    return limitHoresEfectiu(cfg.maxHoresDia, camps ?? []);
  } catch {
    return cfg.maxHoresDia;
  }
}

async function envia(id: string, rp: RunpodConfig, cfg: ConfigIa): Promise<string> {
  let t = await prisma.parlamentTranscripcioIa.findUniqueOrThrow({ where: { id }, select: { audioToken: true, audioTokenExpira: true } });
  const margeMs = (cfg.timeoutMin + 120) * 60_000;
  if (!t.audioToken || !t.audioTokenExpira || t.audioTokenExpira.getTime() - Date.now() < margeMs) {
    const { token, expira } = nouToken();
    await actualitza(id, { audioToken: token, audioTokenExpira: new Date(Math.max(expira.getTime(), Date.now() + margeMs)) });
    t = { audioToken: token, audioTokenExpira: expira };
  }
  if (!(await transicio(id, "ENVIAT", { progres: 32, fase: "Enviant a RunPod", enviatAt: new Date(), model: cfg.model }))) throw new Cancellat();
  const job = await submitJob(
    rp,
    {
      audio_url: enllacAudio(t.audioToken!)!,
      audio_format: "mp3",
      model: cfg.model,
      language: cfg.idioma,
      diarize: true,
      max_speakers: cfg.maxParlants,
      // Temps per paraula (camp additiu del worker; els antics l'ignoren)
      words: true,
    },
    { executionTimeout: cfg.timeoutMin * 60_000, ttl: Math.min(7 * 24 * 3600_000, margeMs + 24 * 3600_000) }
  );
  if (!(await actualitza(id, { runpodJobId: job.id, progres: 35, fase: "A la cua de RunPod (arrencant la GPU)" }))) {
    await cancelJob(rp, job.id).catch(() => null);
    throw new Cancellat();
  }
  return job.id;
}

function espera(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const t = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => (clearTimeout(t), resolve()), { once: true });
  });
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

async function segueix(id: string, rp: RunpodConfig, jobId: string, cfg: ConfigIa, signal: AbortSignal): Promise<void> {
  const limit = Date.now() + (cfg.timeoutMin + 120) * 60_000;
  let errors = 0;
  while (true) {
    const estat = signal.aborted ? null : await estatActual(id);
    if (estat !== "ENVIAT" && estat !== "TRANSCRIVINT") {
      await cancelJob(rp, jobId).catch(() => null);
      throw new Cancellat();
    }
    if (Date.now() > limit) {
      await cancelJob(rp, jobId).catch(() => null);
      throw new Error("La transcripció ha superat el temps màxim i s'ha cancel·lat a RunPod");
    }
    await renovaBloqueig(id);
    let st;
    try {
      st = await getJobStatus(rp, jobId);
      errors = 0;
    } catch (err) {
      if (err instanceof RunpodError && err.status === 404) throw new Error("RunPod ja no troba la feina (ha caducat o s'ha esborrat)");
      if (err instanceof RunpodError && (err.status === 401 || err.status === 403)) throw new Error("RunPod rebutja la clau d'API (RUNPOD_API_KEY)");
      if (++errors >= MAX_ERRORS_POLL) throw err;
      await espera(pollMs(), signal);
      continue;
    }
    switch (st.status) {
      case "IN_QUEUE":
        await actualitza(id, { progres: 35, fase: "A la cua de RunPod (arrencant la GPU)" });
        break;
      case "IN_PROGRESS": {
        const o = (typeof st.output === "object" && st.output ? st.output : {}) as { fase?: unknown; progres?: unknown };
        const p = Number(o.progres);
        await transicio(id, "TRANSCRIVINT", { progres: 40 + Math.round((Number.isFinite(p) ? Math.min(100, Math.max(0, p)) : 0) * 0.55), fase: typeof o.fase === "string" ? o.fase.slice(0, 120) : "Transcrivint amb WhisperX" });
        break;
      }
      case "COMPLETED":
        await desaResultat(id, st.output, cfg);
        return;
      case "FAILED":
        throw new Error(`La transcripció ha fallat a RunPod: ${errorText(st.error ?? st.output)}`);
      case "CANCELLED":
        throw new Error("La feina s'ha cancel·lat a RunPod");
      case "TIMED_OUT":
        throw new Error("La feina ha superat el temps màxim d'execució a RunPod");
    }
    await espera(pollMs(), signal);
  }
}

/** Desa la sortida del worker, n'atribueix els parlants i esborra l'àudio. Exportat per a les proves. */
export async function desaResultat(id: string, output: unknown, cfg: ConfigIa = configIa()): Promise<void> {
  const base = output && typeof output === "object" && "error" in (output as object) && !("segments" in (output as object)) ? null : normalitzarSortidaRunpod(output);
  if (!base) throw new Error(`Resposta del worker sense transcripció: ${errorText(output)}`);
  if (!base.segments.length) throw new ErrorDefinitiu("La transcripció és buida (el vídeo no té veu reconeixible?)");
  const t = ambParaules(base, output);
  const durada = output && typeof output === "object" ? Number((output as { duration?: unknown }).duration) : NaN;
  const prev = await prisma.parlamentTranscripcioIa.findUnique({ where: { id }, select: { audioPath: true, audioSeg: true } });
  const ok = await transicio(id, "COMPLETAT", {
    progres: 100, fase: null, error: null, intents: 0,
    transcripcio: t as unknown as Prisma.InputJsonValue,
    numSegments: t.segments.length,
    numParlants: new Set(t.segments.map((s) => s.speaker).filter(Boolean)).size || null,
    audioSeg: prev?.audioSeg ?? (Number.isFinite(durada) ? durada : null),
    completatAt: new Date(),
    // Correccions manuals d'una transcripció anterior: la diarització nova renumera els parlants
    parlantsManual: Prisma.DbNull,
    // La revisió amb Qwen d'una transcripció anterior ja no casa (els segments canvien); les versions queden a l'historial
    revisio: Prisma.DbNull, revisioProposta: Prisma.DbNull, revisioEstat: null, revisioVersio: 0, revisioProgres: 0, revisioFase: null, revisioError: null,
    ...(cfg.esborraAudio ? { audioPath: null, audioMida: null, audioToken: null, audioTokenExpira: null } : {}),
  });
  if (!ok) throw new Cancellat();
  if (cfg.esborraAudio) await esborraFitxer(prev?.audioPath);
  await atribueix(id).catch((err) => logger.warn({ err: String(err), id }, "[parlament-ia] No s'han pogut atribuir els parlants"));
  await despresDeTranscriure(id).catch((err) => logger.warn({ err: String(err), id }, "[parlament-ia] No s'ha pogut encuar la revisió amb Qwen"));
  // Anàlisi IA automàtica de la sessió (espera la revisió amb Qwen si s'hi acaba d'encuar)
  await import("./parlament-plens-ia-worker")
    .then((m) => m.despresDeTranscripcio(id))
    .catch((err) => logger.warn({ err: String(err), id }, "[parlament-ia] No s'ha pogut avaluar l'anàlisi IA de la sessió"));
}

/** Si la transcripció és d'una campanya amb «corregeix amb Qwen», n'encua la revisió (aplicació automàtica). */
async function despresDeTranscriure(id: string): Promise<void> {
  const t = await prisma.parlamentTranscripcioIa.findUnique({
    where: { id },
    select: { espaiId: true, video: { select: { agrupacio: true, organNom: true, sessio: { select: { organCodi: true } } } } },
  });
  if (!t?.video) return;
  const ambit = ambitVideo({ organCodi: t.video.sessio?.organCodi ?? null, agrupacio: t.video.agrupacio, organNom: t.video.organNom });
  const camp = await prisma.parlamentTranscripcioIaCampanya.findUnique({ where: { espaiId_ambit: { espaiId: t.espaiId, ambit } }, select: { estat: true, revisaQwen: true, creadaPer: true } });
  if (!camp?.revisaQwen || camp.estat !== "ACTIVA") return;
  const { encuaRevisio } = await import("./parlament-transcripcio-revisio");
  await encuaRevisio(id, { auto: true, disparadaPer: camp.creadaPer });
}

// ─── Atribució dels parlants ──────────────────────────────────────────────────

/** Persones, presidència i torns oficials per atribuir els parlants d'una sessió. */
export async function contextSessio(sessioId: string | null, espaiId: string) {
  const s = sessioId
    ? await prisma.parlamentSessio.findUnique({
        where: { id: sessioId },
        select: { legislatura: true, organCodi: true, organId: true, torns: { select: { id: true, orador: true, nom: true, carrec: true, diputatCodi: true, text: true, font: true, document: true, ordre: true, createdAt: true }, orderBy: [{ document: "asc" }, { ordre: "asc" }] } },
      })
    : null;
  const legislatura = s?.legislatura ?? (await prisma.espaiParlamentari.findUnique({ where: { id: espaiId }, select: { legislatura: true } }))?.legislatura ?? "";
  const [dips, cataleg, membres] = await Promise.all([
    prisma.parlamentDiputat.findMany({ where: { espaiId, legislatura }, select: { codi: true, nomComplet: true } }),
    prisma.parlamentParlamentari.findMany({ where: { legislatures: { has: parseInt(legislatura, 10) || 0 } }, select: { codi: true, nomComplet: true } }).catch(() => [] as PersonaRef[]),
    prisma.parlamentOrganMembre.findMany({
      where: { actiu: true, organ: { espaiId, legislatura, codi: { in: Array.from(new Set(["53", s?.organCodi ?? "46"])) } } },
      select: { diputatCodi: true, nom: true, carrec: true, organ: { select: { codi: true } } },
    }),
  ]);
  const codis = new Set(dips.map((d) => d.codi));
  const persones: PersonaRef[] = [...dips, ...cataleg.filter((c) => !codis.has(c.codi))];
  // Presidència: al Ple, el president del Parlament (Mesa); a la resta, el president de l'òrgan
  const organPresidencia = !s || s.organCodi === ORGAN_PLE ? "53" : s.organCodi;
  const pres = membres.find((m) => m.organ.codi === organPresidencia && m.carrec === "PRESIDENT");
  const presidencia = pres ? persones.find((p) => p.codi === pres.diputatCodi) ?? { codi: pres.diputatCodi, nomComplet: pres.nom } : null;
  const esperats = new Set(membres.map((m) => m.diputatCodi));
  // Torns oficials: el DSPC si n'hi ha; si no, la transcripció en brut
  const tots = s?.torns ?? [];
  const dspc = tots.filter((t) => t.font === "DSPC");
  const torns: TornOficial[] = (dspc.length ? dspc : tots).map((t) => ({ id: t.id, orador: t.orador, nom: t.nom, carrec: t.carrec, diputatCodi: t.diputatCodi, text: t.text }));
  const tornsAt = tots.reduce<Date | null>((m, t) => (!m || t.createdAt > m ? t.createdAt : m), null);
  return { persones, presidencia, esperats, torns, tornsAt };
}

/** (Re)calcula l'atribució dels parlants d'una transcripció completada. */
export async function atribueix(id: string): Promise<void> {
  const t = await prisma.parlamentTranscripcioIa.findUnique({
    where: { id },
    select: {
      espaiId: true, transcripcio: true, audioOrigen: true,
      video: { select: { sessioId: true, intervencions: { select: { fragmentId: true, urlHls: true, offsetSeg: true, fiSeg: true, duradaSeg: true, orador: true, grup: true, diputatCodi: true } } } },
    },
  });
  if (!t?.transcripcio) return;
  const ctx = await contextSessio(t.video.sessioId, t.espaiId);
  const segments = ((t.transcripcio as { segments?: unknown }).segments ?? []) as Parameters<typeof atribueixParlants>[0];
  // Rangs de temps del Canal (si n'hi ha i es poden situar dins de l'àudio transcrit)
  const rangsCanal = rangsCanalUtilitzables(t.video.intervencions ?? [], t.audioOrigen);
  const atr = atribueixParlants(segments, { ...ctx, rangsCanal });
  await prisma.parlamentTranscripcioIa.update({ where: { id }, data: { atribucio: atr as unknown as Prisma.InputJsonValue, atribucioAt: new Date() } });
}

/** Correcció manual del parlant d'una diarització (codi o nom; null = treu la correcció). */
export async function corregeixParlant(id: string, speaker: string, valor: { codi: string | null; nom: string | null } | null): Promise<boolean> {
  const t = await prisma.parlamentTranscripcioIa.findUnique({ where: { id }, select: { parlantsManual: true } });
  if (!t) return false;
  const m = llegeixCorreccions(t.parlantsManual);
  if (valor) m[speaker] = valor;
  else delete m[speaker];
  await prisma.parlamentTranscripcioIa.update({ where: { id }, data: { parlantsManual: Object.keys(m).length ? (m as Prisma.InputJsonValue) : Prisma.DbNull } });
  return true;
}

/**
 * Corregeix l'orador d'uns segments concrets (una intervenció): mana sobre la
 * veu i sobre l'atribució automàtica. `valor` null treu la correcció; amb
 * `senseIdentificar` els marca com a parlant desconegut.
 */
export async function corregeixSegments(
  id: string,
  segments: number[],
  valor: { codi: string | null; nom: string | null } | null
): Promise<boolean> {
  const t = await prisma.parlamentTranscripcioIa.findUnique({ where: { id }, select: { parlantsManual: true } });
  if (!t) return false;
  const m = llegeixCorreccions(t.parlantsManual);
  for (const i of segments) {
    if (valor) m[clauSegment(i)] = valor;
    else delete m[clauSegment(i)];
  }
  await prisma.parlamentTranscripcioIa.update({ where: { id }, data: { parlantsManual: Object.keys(m).length ? (m as Prisma.InputJsonValue) : Prisma.DbNull } });
  return true;
}

// ─── Cua (en memòria, amb bloqueig a la BD) ───────────────────────────────────

type EstatCua = { pendents: string[]; enCurs: Set<string> };
const G = globalThis as unknown as { __parlamentIaCua?: EstatCua };
const cua: EstatCua = (G.__parlamentIaCua ??= { pendents: [], enCurs: new Set() });

function bombeja(): void {
  const max = configIa().concurrencia;
  while (cua.enCurs.size < max && cua.pendents.length) {
    const id = cua.pendents.shift()!;
    if (cua.enCurs.has(id)) continue;
    cua.enCurs.add(id);
    processaTranscripcio(id)
      .catch((err) => logger.error({ err, id }, "[parlament-ia] Error inesperat"))
      .finally(() => {
        cua.enCurs.delete(id);
        bombeja();
      });
  }
}

export function encua(id: string): void {
  if (!cua.pendents.includes(id) && !cua.enCurs.has(id)) cua.pendents.push(id);
  bombeja();
}

/** Torna a encuar les transcripcions actives que no s'estan processant en aquest procés. */
export async function reprenActives(espaiId?: string): Promise<number> {
  const actius = await prisma.parlamentTranscripcioIa.findMany({
    where: { estat: { in: [...IA_ESTATS_ACTIUS] }, ...(espaiId ? { espaiId } : {}), OR: [{ bloquejatFins: null }, { bloquejatFins: { lt: new Date() } }] },
    select: { id: true },
    orderBy: { createdAt: "asc" },
  });
  actius.forEach((a) => encua(a.id));
  return actius.length;
}

let arrencat = false;
/** En arrencar el servidor: reprèn les transcripcions a mitges (idempotent). */
export function startTranscripcioIaWorker(): void {
  if (arrencat) return;
  arrencat = true;
  void prisma.parlamentTranscripcioIa
    .updateMany({ where: { bloquejatFins: { not: null } }, data: { bloquejatFins: null } })
    .then(() => reprenActives())
    .then((n) => n && logger.info({ n }, "[parlament-ia] Transcripcions represes"))
    .then(async () => {
      // Revisions amb Qwen a mitges
      await prisma.parlamentTranscripcioIa.updateMany({ where: { revisioBloquejatFins: { not: null } }, data: { revisioBloquejatFins: null } });
      const { reprenRevisions } = await import("./parlament-transcripcio-revisio");
      const n = await reprenRevisions();
      if (n) logger.info({ n }, "[parlament-revisio] Revisions represes");
      // Anàlisis IA de sessions a mitges
      const { startAnalisiWorker } = await import("./parlament-plens-ia-worker");
      await startAnalisiWorker();
    })
    .catch((err) => logger.warn({ err: String(err) }, "[parlament-ia] No s'han pogut reprendre les transcripcions"));
}

export async function cancella(id: string): Promise<boolean> {
  const t = await prisma.parlamentTranscripcioIa.findUnique({ where: { id }, select: { runpodJobId: true } });
  if (!t || !(await transicio(id, "CANCELLAT", { fase: null }))) return false;
  controls.get(id)?.abort();
  const rp = runpodParlamentConfig();
  if (rp && t.runpodJobId) await cancelJob(rp, t.runpodJobId).catch(() => null);
  return true;
}

// ─── Selecció ─────────────────────────────────────────────────────────────────

async function organsRellevants(espaiId: string, legislatura: string): Promise<Set<string>> {
  const [inis, organs] = await Promise.all([
    prisma.parlamentIniciativa
      .findMany({ where: { espaiId, OR: [{ propia: true }, { seguida: true }], organ: { not: null } }, select: { organ: true }, distinct: ["organ"] })
      .catch(() => [] as Array<{ organ: string | null }>),
    prisma.parlamentOrgan.findMany({ where: { espaiId, legislatura }, select: { codi: true, sigla: true, nom: true } }),
  ]);
  const claus = new Set(inis.map((i) => clauNomOrgan(i.organ ?? "")).filter(Boolean));
  return new Set(organs.filter((o) => (o.sigla && claus.has(clauNomOrgan(o.sigla))) || claus.has(clauNomOrgan(o.nom))).map((o) => o.codi));
}

type VideoSel = VideoCandidat & { sessioId: string | null };

/** Vídeos de l'espai que es podrien transcriure, ja ordenats per prioritat. */
async function candidats(espaiId: string, legislatura: string, cfg: Pick<ConfigIa, "diesEspera" | "maxDuradaHores" | "nomesPrioritaris">, ara = new Date()): Promise<VideoSel[]> {
  const rows = await prisma.parlamentSessioVideo.findMany({
    where: { espaiId, signes: false, intervencions: { none: {} }, OR: [{ transcripcioIa: { is: null } }, { transcripcioIa: { is: { estat: "ERROR" } } }] },
    select: {
      id: true, data: true, signes: true, numEstrats: true, estratsAt: true, syncInfo: true, urlAudio: true, urlHls: true, duradaSeg: true, organNom: true, sessioId: true,
      sessio: { select: { organCodi: true } },
      transcripcioIa: { select: { estat: true, intents: true, updatedAt: true } },
    },
  });
  const prioritaris = await organsRellevants(espaiId, legislatura);
  const out: VideoSel[] = [];
  for (const r of rows) {
    const v: VideoSel = {
      id: r.id, data: r.data, signes: r.signes, nIntervencions: 0, numEstrats: r.numEstrats, estratsAt: r.estratsAt,
      estratsEsgotats: faseEsgotada(llegeixSyncInfo(r.syncInfo).estrats), urlAudio: r.urlAudio, urlHls: r.urlHls, duradaSeg: r.duradaSeg,
      organCodi: r.sessio?.organCodi ?? (clauNomOrgan(r.organNom ?? "").startsWith("ple ") ? ORGAN_PLE : null), ia: r.transcripcioIa, sessioId: r.sessioId,
    };
    if (!motiuCandidat(v, ara, cfg)) continue;
    if (cfg.nomesPrioritaris && nivellPrioritat(v.organCodi, prioritaris) > 1) continue;
    out.push(v);
  }
  return ordenaCandidats(out, prioritaris);
}

/** Crea (o reinicia) la fila PENDENT d'un vídeo i l'encua. */
async function creaIEncua(espaiId: string, videoId: string, origen: "AUTO" | "MANUAL" | "CAMPANYA", disparadaPer: string | null): Promise<{ id: string; nou: boolean } | null> {
  const ex = await prisma.parlamentTranscripcioIa.findUnique({ where: { videoId }, select: { id: true, estat: true } });
  if (ex) {
    if (esActiu(ex.estat)) {
      encua(ex.id);
      return { id: ex.id, nou: false };
    }
    if (!(await transicio(ex.id, "PENDENT", { origen, disparadaPer, progres: 0, fase: null, error: null, runpodJobId: null, ...(origen !== "AUTO" ? { intents: 0 } : {}) }))) return null;
    encua(ex.id);
    return { id: ex.id, nou: false };
  }
  const nou = await prisma.parlamentTranscripcioIa.create({ data: { espaiId, videoId, origen, disparadaPer, estat: "PENDENT" }, select: { id: true } }).catch(() => null);
  if (!nou) return null;
  encua(nou.id);
  return { id: nou.id, nou: true };
}

/** Segons d'àudio encara disponibles avui, descomptant els pendents d'enviar. */
async function pressupostSeg(cfg: ConfigIa, espaiId?: string): Promise<number> {
  const [enviats, pendents, max] = await Promise.all([
    enviatsUltimes24h(),
    prisma.parlamentTranscripcioIa.findMany({ where: { estat: { in: ["PENDENT", "EXTRAIENT"] } }, select: { audioSeg: true, video: { select: { duradaSeg: true } } } }),
    maxHoresDia(cfg, espaiId),
  ]);
  const reservat = pendents.reduce((s, p) => s + (p.audioSeg ?? p.video.duradaSeg ?? DURADA_ESTIMADA_SEG), 0);
  return Math.max(0, segonsRestantsAvui(max, enviats) - reservat);
}

/**
 * «Transcriu en bloc»: encua els millors candidats de l'espai dins del límit
 * d'hores del dia. `diesEspera` es pot escurçar (manual: n'hi ha prou que el
 * Canal hagi llegit el vídeo i no l'hagi partit).
 */
export async function encuaLot(espaiId: string, opts: { max?: number; disparadaPer?: string | null; diesEspera?: number; origen?: "AUTO" | "MANUAL" } = {}): Promise<{ encuats: number; candidats: number; restantHores: number }> {
  const cfg = configIa();
  const espai = await prisma.espaiParlamentari.findUnique({ where: { id: espaiId }, select: { legislatura: true } });
  if (!espai?.legislatura) return { encuats: 0, candidats: 0, restantHores: 0 };
  const llista = await candidats(espaiId, espai.legislatura, { ...cfg, diesEspera: opts.diesEspera ?? cfg.diesEspera });
  const resta = await pressupostSeg(cfg, espaiId);
  const lot = seleccionaLot(llista, resta, opts.max ?? cfg.maxPerExecucio);
  let encuats = 0;
  for (const v of lot) if (await creaIEncua(espaiId, v.id, opts.origen ?? "MANUAL", opts.disparadaPer ?? null)) encuats++;
  return { encuats, candidats: llista.length, restantHores: Math.round((resta / 3600) * 10) / 10 };
}

/**
 * «Transcriu amb IA» d'una sessió: tots els vídeos de la sessió, tinguin o no
 * torns del Canal (la transcripció pròpia és la font principal), sense les
 * còpies en llengua de signes si hi ha l'emissió principal.
 * `forca` («Refés»): torna a transcriure també els ja completats.
 */
export async function encuaSessio(espaiId: string, sessioId: string, opts: { disparadaPer?: string | null; forca?: boolean } = {}): Promise<{ encuats: number; motiu: string | null }> {
  if (!runpodParlamentConfig()) return { encuats: 0, motiu: "RunPod no està configurat (RUNPOD_API_KEY i RUNPOD_PARLAMENT_ENDPOINT_ID)" };
  if (!urlBasePublica()) return { encuats: 0, motiu: "Cal una URL pública de Clio (PARLAMENT_IA_PUBLIC_BASE_URL)" };
  const videos = await prisma.parlamentSessioVideo.findMany({
    where: { espaiId, sessioId },
    select: { id: true, data: true, signes: true, urlAudio: true, urlHls: true, _count: { select: { intervencions: true } }, transcripcioIa: { select: { estat: true } } },
  });
  const principals = new Set(videos.filter((v) => !v.signes).map((v) => dataLocalIso(v.data)));
  let encuats = 0;
  for (const v of videos) {
    if (!v.urlAudio && !v.urlHls) continue;
    if (v.signes && principals.has(dataLocalIso(v.data))) continue;
    if (v.transcripcioIa?.estat === "COMPLETAT" && !opts.forca) continue;
    if (await creaIEncua(espaiId, v.id, "MANUAL", opts.disparadaPer ?? null)) encuats++;
  }
  return { encuats, motiu: encuats ? null : "Cap vídeo d'aquesta sessió necessita transcripció (ja s'han transcrit o no tenen HLS)" };
}

// ─── Campanyes («Transcriu tots els plens / totes les comissions amb IA») ─────

type VideoCampanya = {
  id: string; data: Date; signes: boolean; urlAudio: string | null; urlHls: string | null; duradaSeg: number | null; agrupacio: string; organNom: string | null;
  sessio: { organCodi: string } | null;
  transcripcioIa: { id: string; estat: string; intents: number; updatedAt: Date; origen: string; audioSeg: number | null; revisioVersio: number } | null;
};

/** Vídeos de l'espai d'un àmbit (Ple o comissions); sense àmbit, tots. */
async function videosAmbit(espaiId: string, ambit: AmbitCampanya | null): Promise<VideoCampanya[]> {
  const rows = await prisma.parlamentSessioVideo.findMany({
    where: { espaiId },
    select: {
      id: true, data: true, signes: true, urlAudio: true, urlHls: true, duradaSeg: true, agrupacio: true, organNom: true,
      sessio: { select: { organCodi: true } },
      transcripcioIa: { select: { id: true, estat: true, intents: true, updatedAt: true, origen: true, audioSeg: true, revisioVersio: true } },
    },
  });
  return ambit ? rows.filter((r) => ambitDe(r) === ambit) : rows;
}

const ambitDe = (r: { agrupacio: string; organNom: string | null; sessio: { organCodi: string } | null }) =>
  ambitVideo({ organCodi: r.sessio?.organCodi ?? null, agrupacio: r.agrupacio, organNom: r.organNom });

/** Encua el lot següent d'una campanya activa (del més nou al més antic, dins del límit d'hores). */
export async function encuaCampanya(espaiId: string, ambit: AmbitCampanya, ara = new Date()): Promise<{ encuats: number; candidats: number; restantHores: number }> {
  const cfg = configIa();
  const camp = await prisma.parlamentTranscripcioIaCampanya.findUnique({ where: { espaiId_ambit: { espaiId, ambit } } });
  if (!camp || camp.estat !== "ACTIVA") return { encuats: 0, candidats: 0, restantHores: 0 };
  const vids = await videosAmbit(espaiId, ambit);
  const cands = ordenaNousPrimer(vids.filter((v) => esCandidatCampanya({ ...v, ia: v.transcripcioIa }, ara, cfg)));
  const resta = await pressupostSeg(cfg, espaiId);
  const lot = seleccionaLot(cands, resta, Math.max(cfg.maxPerExecucio, 10));
  let encuats = 0;
  for (const v of lot) if (await creaIEncua(espaiId, v.id, "CAMPANYA", camp.creadaPer)) encuats++;
  if (!cands.length && !vids.some((v) => v.transcripcioIa && esActiu(v.transcripcioIa.estat))) {
    await prisma.parlamentTranscripcioIaCampanya.update({ where: { id: camp.id }, data: { estat: "COMPLETADA" } });
  }
  return { encuats, candidats: cands.length, restantHores: Math.round((resta / 3600) * 10) / 10 };
}

/** Engega (o reprèn) una campanya i n'encua el primer lot. */
export async function iniciaCampanya(espaiId: string, ambit: AmbitCampanya, opts: { maxHoresDia?: number | null; revisaQwen?: boolean; creadaPer?: string | null }) {
  await prisma.parlamentTranscripcioIaCampanya.upsert({
    where: { espaiId_ambit: { espaiId, ambit } },
    create: { espaiId, ambit, estat: "ACTIVA", maxHoresDia: opts.maxHoresDia ?? null, revisaQwen: !!opts.revisaQwen, creadaPer: opts.creadaPer ?? null },
    update: {
      estat: "ACTIVA",
      ...(opts.maxHoresDia !== undefined ? { maxHoresDia: opts.maxHoresDia } : {}),
      ...(opts.revisaQwen !== undefined ? { revisaQwen: opts.revisaQwen } : {}),
      ...(opts.creadaPer ? { creadaPer: opts.creadaPer } : {}),
    },
  });
  return encuaCampanya(espaiId, ambit);
}

/** Transcripcions encara no acabades d'una campanya (origen CAMPANYA) d'un àmbit. */
async function activesCampanya(espaiId: string, ambit: AmbitCampanya, nomesALaCua: boolean): Promise<string[]> {
  const rows = await prisma.parlamentTranscripcioIa.findMany({
    where: { espaiId, origen: "CAMPANYA", estat: { in: nomesALaCua ? ["PENDENT"] : [...IA_ESTATS_ACTIUS] } },
    select: { id: true, video: { select: { agrupacio: true, organNom: true, sessio: { select: { organCodi: true } } } } },
  });
  return rows.filter((r) => ambitVideo({ organCodi: r.video.sessio?.organCodi ?? null, agrupacio: r.video.agrupacio, organNom: r.video.organNom }) === ambit).map((r) => r.id);
}

/**
 * Pausa (les que encara són a la cua es cancel·len i es reprendran; les que ja
 * s'estan transcrivint acaben) o cancel·la (s'aturen totes, també a RunPod).
 */
export async function aturaCampanya(espaiId: string, ambit: AmbitCampanya, mode: "PAUSA" | "CANCELLA"): Promise<{ aturades: number }> {
  const camp = await prisma.parlamentTranscripcioIaCampanya.findUnique({ where: { espaiId_ambit: { espaiId, ambit } } });
  if (!camp) return { aturades: 0 };
  await prisma.parlamentTranscripcioIaCampanya.update({ where: { id: camp.id }, data: { estat: mode === "PAUSA" ? "PAUSADA" : "CANCELLADA" } });
  let aturades = 0;
  for (const id of await activesCampanya(espaiId, ambit, mode === "PAUSA")) if (await cancella(id)) aturades++;
  return { aturades };
}

export async function configuraCampanya(espaiId: string, ambit: AmbitCampanya, dades: { maxHoresDia?: number | null; revisaQwen?: boolean }): Promise<boolean> {
  const r = await prisma.parlamentTranscripcioIaCampanya.updateMany({
    where: { espaiId, ambit },
    data: { ...(dades.maxHoresDia !== undefined ? { maxHoresDia: dades.maxHoresDia } : {}), ...(dades.revisaQwen !== undefined ? { revisaQwen: dades.revisaQwen } : {}) },
  });
  return r.count > 0;
}

export interface CampanyaDTO {
  ambit: AmbitCampanya;
  estat: string | null;
  maxHoresDia: number | null;
  revisaQwen: boolean;
  creadaAt: string | null;
  actualitzadaAt: string | null;
  progres: ProgresCampanya;
}

/** Estat de les dues campanyes de l'espai (amb el recompte de vídeos de cada àmbit). */
export async function estatCampanyes(espaiId: string): Promise<CampanyaDTO[]> {
  const [camps, tots] = await Promise.all([prisma.parlamentTranscripcioIaCampanya.findMany({ where: { espaiId } }), videosAmbit(espaiId, null)]);
  const out: CampanyaDTO[] = [];
  for (const ambit of ["PLE", "COMISSIONS"] as const) {
    const c = camps.find((x) => x.ambit === ambit);
    const vids = tots.filter((v) => ambitDe(v) === ambit);
    out.push({
      ambit,
      estat: c?.estat ?? null,
      maxHoresDia: c?.maxHoresDia ?? null,
      revisaQwen: c?.revisaQwen ?? false,
      creadaAt: c?.createdAt.toISOString() ?? null,
      actualitzadaAt: c?.updatedAt.toISOString() ?? null,
      progres: progresCampanya(vids.map((v) => ({ ...v, ia: v.transcripcioIa }))),
    });
  }
  return out;
}

// ─── Font de sincronització ───────────────────────────────────────────────────

/** Esborra l'àudio de les transcripcions acabades fa més de PARLAMENT_IA_AUDIO_RETENCIO_DIES. */
async function netejaAudios(): Promise<number> {
  const vells = await prisma.parlamentTranscripcioIa.findMany({
    where: { estat: { in: ["COMPLETAT", "ERROR", "CANCELLAT"] }, audioPath: { not: null }, updatedAt: { lt: new Date(Date.now() - retencioDies() * 86_400_000) } },
    select: { id: true, audioPath: true },
  });
  for (const t of vells) {
    await esborraFitxer(t.audioPath);
    await prisma.parlamentTranscripcioIa.update({ where: { id: t.id }, data: { audioPath: null, audioMida: null, audioToken: null, audioTokenExpira: null } });
  }
  return vells.length;
}

async function executa(ctx: ContextSync): Promise<ResultatSync> {
  const r = resultatBuit();
  const { espaiId, legislatura, log } = ctx;
  const cfg = configIa();

  // 1. Atribucions desfasades (ha arribat el DSPC o la transcripció després de transcriure)
  const completats = await prisma.parlamentTranscripcioIa.findMany({
    where: { espaiId, estat: "COMPLETAT" },
    select: { id: true, atribucioAt: true, video: { select: { sessioId: true } } },
  });
  const sessions = Array.from(new Set(completats.map((c) => c.video.sessioId).filter((x): x is string => !!x)));
  const tornsAt = new Map(
    (await prisma.parlamentTornTranscripcio.groupBy({ by: ["sessioId"], where: { sessioId: { in: sessions } }, _max: { createdAt: true } })).map((g) => [g.sessioId, g._max.createdAt])
  );
  let reatribuits = 0;
  for (const c of completats) {
    if (tempsEsgotat(ctx)) break;
    const at = c.video.sessioId ? tornsAt.get(c.video.sessioId) : null;
    if (c.atribucioAt && (!at || at <= c.atribucioAt)) continue;
    try {
      await atribueix(c.id);
      reatribuits++;
    } catch (e) {
      registraFallada(r, `Atribució ${c.id}`, e, "IA");
    }
  }
  r.actualitzats += reatribuits;

  // 2. Represa i neteja
  const represos = await reprenActives(espaiId);
  const netejats = await netejaAudios();

  // 3. Selecció automàtica
  let encuats = 0;
  let nCandidats = 0;
  let restantHores: number | null = null;
  if (!runpodParlamentConfig()) afegeixError(r, "RunPod no està configurat (RUNPOD_API_KEY i RUNPOD_PARLAMENT_ENDPOINT_ID o RUNPOD_PLENS_ENDPOINT_ID): no s'encua res");
  else if (!urlBasePublica()) afegeixError(r, "Falta una URL pública de Clio (PARLAMENT_IA_PUBLIC_BASE_URL o PLENS_PUBLIC_BASE_URL): no s'encua res");
  else if (!cfg.auto) log("Selecció automàtica desactivada (PARLAMENT_IA_AUTO=0)");
  else {
    const lot = await encuaLot(espaiId, { origen: "AUTO" });
    encuats = lot.encuats;
    nCandidats = lot.candidats;
    restantHores = lot.restantHores;
    log(`${nCandidats} vídeos candidats; ${encuats} encuats (queden ${restantHores} h d'àudio avui)`);
  }
  // 4. Campanyes actives («Transcriu tots els plens / totes les comissions amb IA»)
  const camps = await prisma.parlamentTranscripcioIaCampanya.findMany({ where: { espaiId, estat: "ACTIVA" }, select: { ambit: true } }).catch(() => [] as Array<{ ambit: string }>);
  if (camps.length && runpodParlamentConfig() && urlBasePublica()) {
    for (const c of camps) {
      if (c.ambit !== "PLE" && c.ambit !== "COMISSIONS") continue;
      try {
        const x = await encuaCampanya(espaiId, c.ambit);
        encuats += x.encuats;
        nCandidats += x.candidats;
        log(`Campanya ${c.ambit}: ${x.candidats} vídeos per transcriure; ${x.encuats} encuats`);
      } catch (e) {
        registraFallada(r, `Campanya ${c.ambit}`, e, "IA");
      }
    }
  }
  // 5. Revisions amb Qwen a mitges
  try {
    const { reprenRevisions } = await import("./parlament-transcripcio-revisio");
    const n = await reprenRevisions(espaiId);
    if (n) log(`${n} revisions amb Qwen represes`);
  } catch (e) {
    registraFallada(r, "Revisions amb Qwen", e, "IA");
  }
  // 6. Anàlisi IA automàtica de les sessions ja transcrites (si s'ha perdut algun disparador)
  try {
    const { escombraAuto, reprenFeines } = await import("./parlament-plens-ia-worker");
    const n = await escombraAuto(espaiId);
    await reprenFeines(espaiId);
    if (n) log(`${n} sessions encuades per a l'anàlisi IA`);
  } catch (e) {
    registraFallada(r, "Anàlisi IA de les sessions", e, "IA");
  }
  r.creats = encuats;
  const resum = resumIa(await prisma.parlamentTranscripcioIa.findMany({ where: { espaiId }, select: { estat: true, audioSeg: true, enviatAt: true } }), new Date());
  r.pendents = Math.max(0, nCandidats - encuats) + resum.pendents + resum.enCurs;
  r.detalls = { legislatura, candidats: nCandidats, encuats, represos, reatribuits, audiosEsborrats: netejats, restantHoresAvui: restantHores, ...resum };
  return r;
}

async function salut(espaiId: string, legislatura: string): Promise<SalutDades> {
  const cfg = configIa();
  const [rows, videos, cands] = await Promise.all([
    prisma.parlamentTranscripcioIa.findMany({ where: { espaiId }, select: { estat: true, audioSeg: true, enviatAt: true } }),
    prisma.parlamentSessioVideo.findMany({ where: { espaiId, signes: false }, select: { _count: { select: { intervencions: true } }, transcripcioIa: { select: { estat: true } } } }),
    candidats(espaiId, legislatura, cfg).catch(() => [] as VideoSel[]),
  ]);
  const r = resumIa(rows, new Date());
  const principals = videos.length;
  const ambCanal = videos.filter((v) => v._count.intervencions > 0).length;
  const ambIa = videos.filter((v) => v._count.intervencions === 0 && v.transcripcioIa?.estat === "COMPLETAT").length;
  const senseTorns = principals - ambCanal - ambIa;
  const avisos: string[] = [];
  if (!runpodParlamentConfig()) avisos.push("RunPod no està configurat (RUNPOD_API_KEY i RUNPOD_PARLAMENT_ENDPOINT_ID o RUNPOD_PLENS_ENDPOINT_ID)");
  if (!urlBasePublica()) avisos.push("Falta una URL pública de Clio perquè RunPod descarregui l'àudio (PARLAMENT_IA_PUBLIC_BASE_URL)");
  if (!cfg.auto) avisos.push("Selecció automàtica desactivada (PARLAMENT_IA_AUTO=0): només «Transcriu amb IA» i «Transcriu en bloc»");
  if (r.errors) avisos.push(`${r.errors} vídeos amb error de transcripció`);
  if (r.horesUltimes24h >= cfg.maxHoresDia) avisos.push(`S'ha arribat al límit diari de ${cfg.maxHoresDia} h d'àudio (PARLAMENT_IA_MAX_HORES_DIA)`);
  const c = (clau: string, etiqueta: string, n: number, total: number) => ({ clau, etiqueta, n, total, percent: percentatge(n, total) });
  return {
    historic: false,
    historicComplet: null,
    pendents: cands.length + r.pendents + r.enCurs,
    cursors: [],
    cobertura: [
      c("videosAmbTornsCanal", "Vídeos amb torns del Canal", ambCanal, principals),
      c("videosAmbTornsIa", "Vídeos amb torns de la transcripció amb IA", ambIa, principals),
      c("videosSenseTorns", "Vídeos encara sense torns", senseTorns, principals),
      c("iaCandidats", "Vídeos candidats a transcriure amb IA", cands.length, principals),
      c("iaPendents", "Transcripcions IA a la cua", r.pendents, rows.length),
      c("iaEnCurs", "Transcripcions IA en curs", r.enCurs, rows.length),
      c("iaFetes", "Transcripcions IA fetes", r.fets, rows.length),
      c("iaErrors", "Transcripcions IA amb error", r.errors, rows.length),
      c("iaHoresAudio", "Hores d'àudio transcrites", Math.round(r.horesAudio), Math.round(r.horesAudio)),
      c("iaHores24h", "Hores d'àudio enviades les darreres 24 h", Math.round(r.horesUltimes24h * 10) / 10, cfg.maxHoresDia),
    ],
    avisos,
  };
}

export const FONT_TRANSCRIPCIO_IA: FontSync = {
  clau: CLAU_FONT_TRANSCRIPCIO_IA,
  titol: "Transcripció amb IA dels vídeos",
  descripcio:
    "Transcripció pròpia dels vídeos del Ple i de les comissions (font principal del visor i del cercador): n'extreu l'àudio, el transcriu i diaritza amb WhisperX (RunPod) i n'identifica els oradors amb els rangs de temps del Canal, el DSPC, les mencions i la composició. Automàticament, els vídeos sense torns del Canal; amb les campanyes de Configuració, tots.",
  cadencia: "HORARIA",
  tempsMaxim: 10 * 60_000,
  executa,
  salut,
};

// ─── Consultes per a l'API ────────────────────────────────────────────────────

export interface TranscripcioIaEstatDTO {
  id: string;
  videoId: string;
  canalVideoId: string;
  titol: string;
  estat: string;
  progres: number;
  fase: string | null;
  error: string | null;
  origen: string;
  model: string | null;
  audioHores: number | null;
  numParlants: number | null;
  completatAt: string | null;
  parlants: Array<{ speaker: string; codi: string | null; nom: string | null; confianca: number; metode: string | null; manual: boolean }>;
  /** El vídeo té intervencions del Canal (la transcripció pròpia les substitueix al visor) */
  ambTornsCanal: boolean;
  /** Revisió amb Qwen: estat, progrés i versió vigent (0 = crua de WhisperX) */
  revisio: { estat: string | null; progres: number; fase: string | null; error: string | null; versio: number; teProposta: boolean; at: string | null; auto: boolean };
  versions: Array<{ versio: number; origen: string; model: string | null; createdAt: string; resum: unknown }>;
}

export async function estatSessio(espaiId: string, sessioId: string): Promise<{ disponible: boolean; motiu: string | null; videos: TranscripcioIaEstatDTO[]; candidats: number; persones: Array<{ codi: string; nom: string }> }> {
  const videos = await prisma.parlamentSessioVideo.findMany({
    where: { espaiId, sessioId },
    select: {
      id: true, videoId: true, titol: true, signes: true, urlAudio: true, urlHls: true, data: true, _count: { select: { intervencions: true } },
      transcripcioIa: { include: { versions: { select: { versio: true, origen: true, model: true, createdAt: true, resum: true }, orderBy: { versio: "desc" }, take: 20 } } },
    },
    orderBy: { data: "asc" },
  });
  const sessio = await prisma.parlamentSessio.findUnique({ where: { id: sessioId }, select: { legislatura: true } });
  const out: TranscripcioIaEstatDTO[] = [];
  for (const v of videos) {
    const t = v.transcripcioIa;
    if (!t) continue;
    const atr = (t.atribucio ?? null) as { parlants?: Record<string, { codi: string | null; nom: string | null; confianca: number; metode: string | null }> } | null;
    const manual = llegeixCorreccions(t.parlantsManual);
    const qwen = (t.revisio && typeof t.revisio === "object" ? (t.revisio as { parlants?: Record<string, { codi: string | null; nom: string | null; confianca: number; metode: string | null }> }).parlants : null) ?? null;
    const speakers = Array.from(new Set([...Object.keys(atr?.parlants ?? {}), ...Object.keys(manual).filter((k) => !esClauSegment(k))])).sort();
    out.push({
      id: t.id, videoId: v.id, canalVideoId: v.videoId, titol: v.titol, estat: t.estat, progres: t.progres, fase: t.fase, error: t.error, origen: t.origen, model: t.model,
      audioHores: t.audioSeg ? Math.round((t.audioSeg / 3600) * 10) / 10 : null, numParlants: t.numParlants, completatAt: t.completatAt?.toISOString() ?? null,
      parlants: speakers.map((sp) => {
        const m = manual[sp];
        const a = qwen?.[sp] && (!atr?.parlants?.[sp]?.nom || qwen[sp].confianca >= 0.5) ? qwen[sp] : atr?.parlants?.[sp];
        return m ? { speaker: sp, codi: m.codi, nom: m.nom, confianca: 1, metode: "MANUAL", manual: true } : { speaker: sp, codi: a?.codi ?? null, nom: a?.nom ?? null, confianca: a?.confianca ?? 0, metode: a?.metode ?? null, manual: false };
      }),
      ambTornsCanal: v._count.intervencions > 0,
      revisio: {
        estat: t.revisioEstat, progres: t.revisioProgres, fase: t.revisioFase, error: t.revisioError, versio: t.revisioVersio,
        teProposta: t.revisioProposta !== null, at: t.revisioAt?.toISOString() ?? null, auto: t.revisioAuto,
      },
      versions: t.versions.map((x) => ({ versio: x.versio, origen: x.origen, model: x.model, createdAt: x.createdAt.toISOString(), resum: x.resum })),
    });
  }
  // Candidats: tots els vídeos (també els que tenen torns del Canal), sense les còpies en signes si hi ha l'emissió principal
  const principals = new Set(videos.filter((v) => !v.signes).map((v) => dataLocalIso(v.data)));
  const candidatsN = videos.filter((v) => !(v.signes && principals.has(dataLocalIso(v.data))) && (v.urlAudio || v.urlHls) && v.transcripcioIa?.estat !== "COMPLETAT" && !esActiu(v.transcripcioIa?.estat ?? "")).length;
  const persones = sessio
    ? (await prisma.parlamentDiputat.findMany({ where: { espaiId, legislatura: sessio.legislatura }, select: { codi: true, nomComplet: true }, orderBy: { nomComplet: "asc" } })).map((d) => ({ codi: d.codi, nom: d.nomComplet }))
    : [];
  const motiu = !runpodParlamentConfig() ? "RunPod no està configurat" : !urlBasePublica() ? "Falta la URL pública de Clio (PARLAMENT_IA_PUBLIC_BASE_URL)" : null;
  return { disponible: !motiu, motiu, videos: out, candidats: candidatsN, persones };
}

export async function resumEspai(espaiId: string): Promise<{ disponible: boolean; motiu: string | null; resum: ReturnType<typeof resumIa>; candidats: number; maxHoresDia: number; maxHoresDiaEntorn: number; auto: boolean; campanyes: CampanyaDTO[] }> {
  const cfg = configIa();
  const [campanyes, maxHores] = await Promise.all([estatCampanyes(espaiId), maxHoresDia(cfg, espaiId)]);
  const espai = await prisma.espaiParlamentari.findUnique({ where: { id: espaiId }, select: { legislatura: true } });
  const [rows, cands] = await Promise.all([
    prisma.parlamentTranscripcioIa.findMany({ where: { espaiId }, select: { estat: true, audioSeg: true, enviatAt: true } }),
    espai?.legislatura ? candidats(espaiId, espai.legislatura, { ...cfg, diesEspera: 1 }) : Promise.resolve([] as VideoSel[]),
  ]);
  const motiu = !runpodParlamentConfig() ? "RunPod no està configurat (RUNPOD_API_KEY i RUNPOD_PARLAMENT_ENDPOINT_ID)" : !urlBasePublica() ? "Falta la URL pública de Clio (PARLAMENT_IA_PUBLIC_BASE_URL)" : null;
  return { disponible: !motiu, motiu, resum: resumIa(rows, new Date()), candidats: cands.length, maxHoresDia: maxHores, maxHoresDiaEntorn: cfg.maxHoresDia, auto: cfg.auto, campanyes };
}
