/**
 * Transcripció amb RunPod (worker runpod/plens-worker: WhisperX + pyannote) —
 * part genèrica, independent de la taula on es desa l'estat. NOMÉS servidor.
 *
 * El cridador aporta un `ControlTranscripcio` que actualitza el seu registre
 * NOMÉS si continua en un estat actiu (així una cancel·lació mai no es
 * trepitja) i en llegeix l'estat. De moment l'usen les reunions
 * (lib/municipi-reunions-pipeline.ts); els plens mantenen la seva còpia.
 */

import crypto from "crypto";
import { cancelJob, getJobStatus, submitJob, RunpodError, type RunpodConfig } from "./runpod";

export interface ControlTranscripcio {
  /** Actualitza l'estat NOMÉS si continua actiu; false = cancel·lat */
  actualitzar(data: { estat?: string; progres?: number; fase?: string | null; runpodJobId?: string }): Promise<boolean>;
  /** Estat actual a la BD (per detectar cancel·lacions) */
  estat(): Promise<string | null>;
}

export interface EntradaRunpod {
  audioUrl: string;
  audioFormat: string;
  idioma: string | null;
  minParlants?: number | null;
  maxParlants?: number | null;
  words?: boolean;
  model?: string;
  /** Vocabulari (el worker actual l'ignora) */
  initialPrompt?: string | null;
}

export class CancellatTranscripcio extends Error {
  constructor() {
    super("Cancel·lat");
    this.name = "CancellatTranscripcio";
  }
}

const POLL_MS = 10_000;
/** Errors de xarxa consecutius tolerats en consultar l'estat a RunPod */
const MAX_ERRORS_POLL = 12;

export function intEnv(name: string, def: number, min: number, max: number): number {
  const v = parseInt(process.env[name] ?? "", 10);
  return Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : def;
}

/** Progrés que el worker envia amb runpod.serverless.progress_update: { fase, progres } */
export function progresWorker(output: unknown): { fase?: string; progres?: number } {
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

export function errorTextRunpod(e: unknown): string {
  if (!e) return "error desconegut";
  if (typeof e === "string") return e.slice(0, 500);
  if (typeof e === "object" && "error" in (e as object)) return errorTextRunpod((e as { error: unknown }).error);
  try {
    return JSON.stringify(e).slice(0, 500);
  } catch {
    return "error desconegut";
  }
}

export function espera(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve();
    const t = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => { clearTimeout(t); resolve(); }, { once: true });
  });
}

/** Token de 256 bits (43 caràcters base64url) per a l'enllaç públic de l'àudio. */
export function nouTokenAudio(hores = 24): { token: string; expira: Date } {
  return { token: crypto.randomBytes(32).toString("base64url"), expira: new Date(Date.now() + hores * 3600_000) };
}

/** Marge de vida de l'enllaç i de la feina: execució + 2 h de cua i arrencada. */
export function margeFeinaMs(timeoutMin: number): number {
  return (timeoutMin + 120) * 60_000;
}

/** Envia la feina a RunPod i desa el jobId. Llança CancellatTranscripcio si s'ha cancel·lat mentrestant. */
export async function enviarFeinaRunpod(cfg: RunpodConfig, ctl: ControlTranscripcio, e: EntradaRunpod, opts: { timeoutMin: number }): Promise<string> {
  const margeMs = margeFeinaMs(opts.timeoutMin);
  const min = e.minParlants && e.minParlants > 0 ? Math.round(e.minParlants) : null;
  let max = e.maxParlants && e.maxParlants > 0 ? Math.round(e.maxParlants) : null;
  if (min && max && max < min) max = min;
  const job = await submitJob(
    cfg,
    {
      audio_url: e.audioUrl,
      audio_format: e.audioFormat,
      model: e.model || "large-v3",
      language: e.idioma || null,
      diarize: true,
      words: e.words !== false,
      ...(min ? { min_speakers: min } : {}),
      ...(max ? { max_speakers: max } : {}),
      ...(e.initialPrompt ? { initial_prompt: e.initialPrompt.slice(0, 1000) } : {}),
    },
    { executionTimeout: opts.timeoutMin * 60_000, ttl: Math.min(7 * 24 * 3600_000, margeMs + 24 * 3600_000) }
  );
  const ok = await ctl.actualitzar({ runpodJobId: job.id, progres: 35, fase: "A la cua de RunPod (arrencant la GPU)" });
  if (!ok) {
    // Cancel·lat mentre s'enviava: que la GPU no treballi de franc
    await cancelJob(cfg, job.id).catch(() => null);
    throw new CancellatTranscripcio();
  }
  return job.id;
}

/**
 * Segueix la feina fins que acaba i en retorna l'output. Cancel·la la feina a
 * RunPod si l'estat deixa de ser ENVIAT/TRANSCRIVINT o si se supera el temps.
 */
export async function seguirFeinaRunpod(
  cfg: RunpodConfig,
  ctl: ControlTranscripcio,
  jobId: string,
  signal: AbortSignal,
  opts: { timeoutMin: number; progresBase: number; progresRang: number; pollMs?: number }
): Promise<unknown> {
  const limit = Date.now() + margeFeinaMs(opts.timeoutMin);
  const pollMs = opts.pollMs ?? POLL_MS;
  let errors = 0;

  while (true) {
    const estat = signal.aborted ? null : await ctl.estat();
    if (estat !== "ENVIAT" && estat !== "TRANSCRIVINT") {
      await cancelJob(cfg, jobId).catch(() => null);
      throw new CancellatTranscripcio();
    }
    if (Date.now() > limit) {
      await cancelJob(cfg, jobId).catch(() => null);
      throw new Error("La transcripció ha superat el temps màxim i s'ha cancel·lat a RunPod");
    }

    let st;
    try {
      st = await getJobStatus(cfg, jobId);
      errors = 0;
    } catch (err) {
      if (err instanceof RunpodError && err.status === 404) {
        throw new Error("RunPod ja no troba la feina (ha caducat o s'ha esborrat): torna-ho a provar");
      }
      if (err instanceof RunpodError && (err.status === 401 || err.status === 403)) {
        throw new Error("RunPod rebutja la clau d'API (RUNPOD_API_KEY)");
      }
      if (++errors >= MAX_ERRORS_POLL) throw err;
      await espera(pollMs, signal);
      continue;
    }

    switch (st.status) {
      case "IN_QUEUE":
        await ctl.actualitzar({ estat: "ENVIAT", progres: Math.max(0, opts.progresBase - 5), fase: "A la cua de RunPod (arrencant la GPU)" });
        break;
      case "IN_PROGRESS": {
        const p = progresWorker(st.output);
        await ctl.actualitzar({
          estat: "TRANSCRIVINT",
          progres: opts.progresBase + Math.round(((p.progres ?? 0) * opts.progresRang) / 100),
          fase: p.fase ?? "Transcrivint amb Whisper",
        });
        break;
      }
      case "COMPLETED":
        return st.output;
      case "FAILED":
        throw new Error(`La transcripció ha fallat a RunPod: ${errorTextRunpod(st.error ?? st.output)}`);
      case "CANCELLED":
        throw new Error("La feina s'ha cancel·lat a RunPod");
      case "TIMED_OUT":
        throw new Error("La feina ha superat el temps màxim d'execució a RunPod");
    }
    await espera(pollMs, signal);
  }
}
