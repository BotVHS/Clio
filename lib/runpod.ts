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
  constructor(message: string, readonly status?: number) {
    super(message);
    this.name = "RunpodError";
  }
}

export interface RunpodConfig {
  apiKey: string;
  endpointId: string;
  /**
   * Servidor amb la mateixa API però propi (runpod/plens-worker/local_server.py):
   * URL base sense barra final; les rutes hi van directament (/run, /status/{id}...).
   */
  baseUrl?: string;
  /** Capçaleres addicionals (p. ex. el token de servei de Cloudflare Access) */
  headers?: Record<string, string>;
  /** Nom per als missatges d'error (per defecte «RunPod») */
  nom?: string;
}

/** Configuració per als plens (RUNPOD_API_KEY + RUNPOD_PLENS_ENDPOINT_ID). null si falta. */
export function runpodPlensConfig(): RunpodConfig | null {
  const apiKey = process.env.RUNPOD_API_KEY?.trim();
  const endpointId = (process.env.RUNPOD_PLENS_ENDPOINT_ID ?? process.env.RUNPOD_ENDPOINT_ID)?.trim();
  if (!apiKey || !endpointId) return null;
  if (!/^[a-z0-9-]{4,64}$/i.test(endpointId)) return null;
  return { apiKey, endpointId };
}

async function call<T>(cfg: RunpodConfig, method: "GET" | "POST", path: string, body?: unknown, timeoutMs = 30_000): Promise<T> {
  const res = await fetch(cfg.baseUrl ? `${cfg.baseUrl}${path}` : `${API_BASE}/${cfg.endpointId}${path}`, {
    method,
    headers: {
      ...cfg.headers,
      authorization: `Bearer ${cfg.apiKey}`,
      ...(body !== undefined ? { "content-type": "application/json" } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(timeoutMs),
    cache: "no-store",
  });
  const text = await res.text();
  if (!res.ok) {
    // Mai no es retorna el cos sencer: podria ser llarg; la clau no hi apareix
    throw new RunpodError(`${cfg.nom ?? "RunPod"} ${method} ${path.split("/")[1]} → HTTP ${res.status}: ${text.slice(0, 300)}`, res.status);
  }
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new RunpodError(`Resposta de ${cfg.nom ?? "RunPod"} no vàlida (${text.slice(0, 100)})`);
  }
}

export interface RunpodPolicy {
  /** Temps màxim d'execució en ms (5 s - 7 dies) */
  executionTimeout?: number;
  /** Vida total de la feina des de l'enviament, en ms (màx. 7 dies) */
  ttl?: number;
}

export async function submitJob(cfg: RunpodConfig, input: Record<string, unknown>, policy?: RunpodPolicy): Promise<{ id: string; status: string }> {
  const r = await call<{ id?: string; status?: string }>(cfg, "POST", "/run", { input, ...(policy ? { policy } : {}) });
  if (!r.id) throw new RunpodError("RunPod no ha retornat cap identificador de feina");
  return { id: r.id, status: r.status ?? "IN_QUEUE" };
}

export function getJobStatus(cfg: RunpodConfig, jobId: string): Promise<RunpodStatusResponse> {
  return call<RunpodStatusResponse>(cfg, "GET", `/status/${encodeURIComponent(jobId)}`);
}

export async function cancelJob(cfg: RunpodConfig, jobId: string): Promise<void> {
  await call(cfg, "POST", `/cancel/${encodeURIComponent(jobId)}`, undefined, 15_000);
}

export function getHealth(cfg: RunpodConfig): Promise<RunpodHealth> {
  return call<RunpodHealth>(cfg, "GET", "/health", undefined, 10_000);
}
