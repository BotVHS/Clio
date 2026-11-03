/**
 * Client mínim de l'API de RunPod Serverless (endpoints de cua). NOMÉS servidor.
 *
 *   POST /v2/{endpoint}/run              → { id, status }
 *   GET  /v2/{endpoint}/status/{jobId}   → { id, status, output?, error?, delayTime?, executionTime? }
 *   POST /v2/{endpoint}/cancel/{jobId}
 *   GET  /v2/{endpoint}/health
 *
 * Cost: un endpoint serverless amb "Active workers" = 0 només factura mentre
 * un worker està engegat (arrencada + execució + "idle timeout", 5 s per
 * defecte) i escala a zero sol quan la cua és buida: no cal cap ordre per
 * "aturar" el servidor. El que sí cal és no deixar feines òrfenes: per això
 * cada feina s'envia amb `policy.executionTimeout` i `policy.ttl`, i el
 * pipeline la cancel·la (cancelJob) si l'usuari la cancel·la o si se supera
 * el temps màxim.
 */

import { asseguraConfiguracioSistema } from "./configuracio-sistema";
import { proveidorTranscripcioPreferit, transcripcioLocalConfig } from "./servei-local";

// RUNPOD_API_BASE només per a proves (servidor simulat)
const API_BASE = (process.env.RUNPOD_API_BASE || "https://api.runpod.ai/v2").replace(/\/+$/, "");

export type RunpodJobStatus = "IN_QUEUE" | "IN_PROGRESS" | "COMPLETED" | "FAILED" | "CANCELLED" | "TIMED_OUT";

export interface RunpodStatusResponse {
  id: string;
  status: RunpodJobStatus | string;
  output?: unknown;
  error?: unknown;
  delayTime?: number;
  executionTime?: number;
}

export interface RunpodHealth {
  jobs?: { completed?: number; failed?: number; inProgress?: number; inQueue?: number; retried?: number };
  workers?: { idle?: number; initializing?: number; ready?: number; running?: number; throttled?: number; unhealthy?: number };
}

export class RunpodError extends Error {
  constructor(message: string, readonly status?: number, readonly codi?: string) {
    super(message);
    this.name = "RunpodError";
  }
}

/** Missatge llegible per als errors coneguts de RunPod (null: el genèric). */
export function missatgeErrorRunpod(codi: string | undefined, endpointId: string): string | null {
  if (codi === "ENDPOINT_PAUSED") {
    return `L'endpoint de RunPod ${endpointId} està pausat (Max workers = 0) i no accepta feina. Activa'l a la consola de RunPod (Max workers ≥ 1) i torna a llançar les anàlisis pendents, o tria un altre model a Configuració → Model d'IA.`;
  }
  return null;
}

export interface RunpodConfig {
  apiKey: string;
  endpointId: string;
  /** Base de l'API (servidor local de GPU, lib/servei-local.ts); per defecte la de RunPod */
  apiBase?: string;
  /** És el servidor local (els ids de les seves feines comencen per "local-") */
  local?: boolean;
  /** Endpoint de transcripció triat a Admin → Sistema (vegeu runpodPlensConfig) */
  transcripcio?: boolean;
}

/** Endpoint de transcripció de RunPod (RUNPOD_API_KEY + RUNPOD_PLENS_ENDPOINT_ID). null si falta. */
export function runpodPlensConfigRunpod(): RunpodConfig | null {
  const apiKey = process.env.RUNPOD_API_KEY?.trim();
  const endpointId = (process.env.RUNPOD_PLENS_ENDPOINT_ID ?? process.env.RUNPOD_ENDPOINT_ID)?.trim();
  if (!apiKey || !endpointId) return null;
  if (!/^[a-z0-9-]{4,64}$/i.test(endpointId)) return null;
  return { apiKey, endpointId, transcripcio: true };
}

/**
 * Endpoint de transcripció dels plens (i de les reunions i el Parlament si no en
 * tenen de propi) segons Admin → Sistema: RunPod, el servidor local de GPU o
 * AUTO (RunPod si està configurat; si no, el local). null si no n'hi ha cap.
 */
export function runpodPlensConfig(): RunpodConfig | null {
  const pref = proveidorTranscripcioPreferit();
  if (pref === "LOCAL") return transcripcioLocalConfig();
  if (pref === "RUNPOD") return runpodPlensConfigRunpod();
  return runpodPlensConfigRunpod() ?? transcripcioLocalConfig();
}

/**
 * Una feina es consulta on es va enviar encara que després s'hagi canviat qui
 * transcriu (les del servidor local tenen ids "local-…").
 */
function configDeLaFeina(cfg: RunpodConfig, jobId: string): RunpodConfig {
  if (!cfg.transcripcio) return cfg;
  const esLocal = jobId.startsWith("local-");
  if (esLocal === !!cfg.local) return cfg;
  return (esLocal ? transcripcioLocalConfig() : runpodPlensConfigRunpod()) ?? cfg;
}

async function call<T>(cfg: RunpodConfig, method: "GET" | "POST", path: string, body?: unknown, timeoutMs = 30_000): Promise<T> {
  const res = await fetch(`${cfg.apiBase || API_BASE}/${cfg.endpointId}${path}`, {
    method,
    headers: {
      authorization: `Bearer ${cfg.apiKey}`,
      ...(body !== undefined ? { "content-type": "application/json" } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(timeoutMs),
    cache: "no-store",
  });
  const text = await res.text();
  if (!res.ok) {
    let codi: string | undefined;
    try {
      const c = (JSON.parse(text) as { code?: unknown }).code;
      if (typeof c === "string") codi = c;
    } catch {
      /* cos no JSON */
    }
    // Mai no es retorna el cos sencer: podria ser llarg; la clau no hi apareix
    const qui = cfg.local ? "Servidor local" : "RunPod";
    throw new RunpodError(missatgeErrorRunpod(codi, cfg.endpointId) ?? `${qui} ${method} ${path.split("/")[1]} → HTTP ${res.status}: ${text.slice(0, 300)}`, res.status, codi);
  }
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new RunpodError(`Resposta de RunPod no vàlida (${text.slice(0, 100)})`);
  }
}

export interface RunpodPolicy {
  /** Temps màxim d'execució en ms (5 s - 7 dies) */
  executionTimeout?: number;
  /** Vida total de la feina des de l'enviament, en ms (màx. 7 dies) */
  ttl?: number;
}

export async function submitJob(cfg: RunpodConfig, input: Record<string, unknown>, policy?: RunpodPolicy): Promise<{ id: string; status: string }> {
  if (cfg.transcripcio) {
    // Just després d'arrencar, la tria d'Admin → Sistema pot no ser encara a la memòria cau
    await asseguraConfiguracioSistema();
    cfg = runpodPlensConfig() ?? cfg;
  }
  const r = await call<{ id?: string; status?: string }>(cfg, "POST", "/run", { input, ...(policy ? { policy } : {}) });
  if (!r.id) throw new RunpodError("RunPod no ha retornat cap identificador de feina");
  return { id: r.id, status: r.status ?? "IN_QUEUE" };
}

export function getJobStatus(cfg: RunpodConfig, jobId: string): Promise<RunpodStatusResponse> {
  return call<RunpodStatusResponse>(configDeLaFeina(cfg, jobId), "GET", `/status/${encodeURIComponent(jobId)}`);
}

export async function cancelJob(cfg: RunpodConfig, jobId: string): Promise<void> {
  await call(configDeLaFeina(cfg, jobId), "POST", `/cancel/${encodeURIComponent(jobId)}`, undefined, 15_000);
}

export function getHealth(cfg: RunpodConfig): Promise<RunpodHealth> {
  return call<RunpodHealth>(cfg, "GET", "/health", undefined, 10_000);
}
