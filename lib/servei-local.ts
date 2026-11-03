/**
 * Servidor local de GPU (servei-local/: WhisperX + pyannote i Ollama en un PC
 * propi) com a alternativa a RunPod. NOMÉS servidor.
 *
 * Parla el mateix contracte que RunPod (POST /v2/{endpoint}/run, GET /status…),
 * així que Clio el fa servir amb el client de lib/runpod.ts i una altra base:
 *  - transcripció (plens, reunions, Parlament): endpoint SERVEI_LOCAL_ENDPOINT_TRANSCRIPCIO;
 *    qui transcriu es tria a Admin → Sistema (AUTO | RUNPOD | LOCAL).
 *  - LLM: proveïdor "LOCAL" del selector Model d'IA de cada espai i de la correcció
 *    de transcripcions (endpoint SERVEI_LOCAL_ENDPOINT_LLM, contracte de runpod/decrets-llm).
 *
 * Variables d'entorn:
 *   SERVEI_LOCAL_URL          https://… (túnel de Cloudflare) o http://IP:47831
 *   SERVEI_LOCAL_API_KEY      la SERVEI_API_KEY del servei
 *   SERVEI_LOCAL_MODEL        etiqueta del model de l'LLM (qwen3.5:35b-a3b)
 *   SERVEI_LOCAL_MAX_CONTEXT  context de l'LLM en tokens (32768)
 *   SERVEI_LOCAL_ENDPOINT_TRANSCRIPCIO (local-plens) · SERVEI_LOCAL_ENDPOINT_LLM (local-llm)
 *   TRANSCRIPCIO_PROVEIDOR    valor per defecte si no s'ha triat a Admin → Sistema (AUTO)
 */

import type { RunpodConfig } from "./runpod";
import type { RunpodLlmConfig } from "./runpod-llm";
import { CLAUS_SISTEMA, valorSistema } from "./configuracio-sistema";

export const DEFAULT_MODEL_LOCAL = "qwen3.5:35b-a3b";
export const DEFAULT_CONTEXT_LOCAL = 32_768;

export interface ServeiLocalConfig {
  url: string;
  apiKey: string;
  endpointTranscripcio: string;
  endpointLlm: string;
  model: string;
}

const ID_ENDPOINT = /^[a-z0-9-]{4,64}$/i;

/** Configuració del servidor local (null si falta la URL o la clau). */
export function serveiLocalConfig(): ServeiLocalConfig | null {
  const url = process.env.SERVEI_LOCAL_URL?.trim().replace(/\/+$/, "");
  const apiKey = process.env.SERVEI_LOCAL_API_KEY?.trim();
  if (!url || !apiKey || !/^https?:\/\/[^/\s]+/i.test(url)) return null;
  const endpointTranscripcio = process.env.SERVEI_LOCAL_ENDPOINT_TRANSCRIPCIO?.trim() || "local-plens";
  const endpointLlm = process.env.SERVEI_LOCAL_ENDPOINT_LLM?.trim() || "local-llm";
  if (!ID_ENDPOINT.test(endpointTranscripcio) || !ID_ENDPOINT.test(endpointLlm)) return null;
  return { url, apiKey, endpointTranscripcio, endpointLlm, model: process.env.SERVEI_LOCAL_MODEL?.trim() || DEFAULT_MODEL_LOCAL };
}

export function motiuSenseServeiLocal(): string | null {
  if (serveiLocalConfig()) return null;
  const url = process.env.SERVEI_LOCAL_URL?.trim();
  if (!url && !process.env.SERVEI_LOCAL_API_KEY?.trim()) return "Falten SERVEI_LOCAL_URL i SERVEI_LOCAL_API_KEY a l'entorn del servidor";
  if (!url) return "Falta SERVEI_LOCAL_URL a l'entorn del servidor";
  if (!process.env.SERVEI_LOCAL_API_KEY?.trim()) return "Falta SERVEI_LOCAL_API_KEY a l'entorn del servidor";
  return "SERVEI_LOCAL_URL no és una URL vàlida (http(s)://…)";
}

/** Endpoint de transcripció del servidor local, amb el contracte de runpod/plens-worker. */
export function transcripcioLocalConfig(): RunpodConfig | null {
  const c = serveiLocalConfig();
  return c ? { apiKey: c.apiKey, endpointId: c.endpointTranscripcio, apiBase: `${c.url}/v2`, local: true, transcripcio: true } : null;
}

/** Endpoint LLM del servidor local, amb el contracte de runpod/decrets-llm. */
export function llmLocalConfig(): RunpodLlmConfig | null {
  const c = serveiLocalConfig();
  return c ? { apiKey: c.apiKey, endpointId: c.endpointLlm, apiBase: `${c.url}/v2`, local: true, model: c.model } : null;
}

export function contextLocal(): number {
  const v = parseInt(process.env.SERVEI_LOCAL_MAX_CONTEXT ?? "", 10);
  return Number.isFinite(v) && v >= 4_096 ? v : DEFAULT_CONTEXT_LOCAL;
}

// ─── Qui transcriu ────────────────────────────────────────────────────────────

export const PROVEIDORS_TRANSCRIPCIO = ["AUTO", "RUNPOD", "LOCAL"] as const;
export type ProveidorTranscripcio = (typeof PROVEIDORS_TRANSCRIPCIO)[number];

const esProveidorTranscripcio = (v: unknown): v is ProveidorTranscripcio => typeof v === "string" && (PROVEIDORS_TRANSCRIPCIO as readonly string[]).includes(v);

/** Preferència d'Admin → Sistema (o TRANSCRIPCIO_PROVEIDOR, o AUTO). */
export function proveidorTranscripcioPreferit(): ProveidorTranscripcio {
  const desat = valorSistema(CLAUS_SISTEMA.TRANSCRIPCIO);
  if (esProveidorTranscripcio(desat)) return desat;
  const env = process.env.TRANSCRIPCIO_PROVEIDOR?.trim().toUpperCase();
  return esProveidorTranscripcio(env) ? env : "AUTO";
}

// ─── Estat (Admin → Sistema) ──────────────────────────────────────────────────

/** Resposta de GET /estat del servei (servei-local/server.py). */
export interface EstatServeiLocal {
  versio: string;
  gpu: { nom: string; memoriaTotalMb: number; memoriaUsadaMb: number; usPercent: number } | null;
  gpuReservadaPerTranscripcio: boolean;
  transcripcio: {
    cua: number;
    enCurs: { id: string; fase: string | null; progres: number | null; iniciMs: number | null } | null;
    completades: number;
    fallides: number;
    endpoints: string[];
    diaritzacio: boolean;
  };
  llm: { endpoint: string; model: string; context: number; enCurs: number; modelInstallat: boolean };
  ollama: { ok: boolean; installats: string[]; carregats: Array<{ nom: string; gpu: boolean }> };
}

export type ResultatEstatServeiLocal = { ok: true; estat: EstatServeiLocal; latenciaMs: number } | { ok: false; error: string };

/** GET/PUT /api/admin/servei-local */
export interface ServeiLocalResponse {
  configurat: boolean;
  motiu: string | null;
  /** Origen de SERVEI_LOCAL_URL (mai la clau) */
  url: string | null;
  model: string | null;
  estat: ResultatEstatServeiLocal | null;
  transcripcio: { preferit: ProveidorTranscripcio; efectiu: "RUNPOD" | "LOCAL" | null; runpodDisponible: boolean; localDisponible: boolean };
  revisio: { preferit: "RUNPOD" | "RUNPOD_QUALITAT" | "LOCAL"; disponibles: Array<"RUNPOD" | "RUNPOD_QUALITAT" | "LOCAL"> };
}

export async function estatServeiLocal(timeoutMs = 8_000): Promise<ResultatEstatServeiLocal> {
  const c = serveiLocalConfig();
  if (!c) return { ok: false, error: motiuSenseServeiLocal() ?? "No configurat" };
  const t0 = Date.now();
  try {
    const res = await fetch(`${c.url}/estat`, { headers: { authorization: `Bearer ${c.apiKey}` }, signal: AbortSignal.timeout(timeoutMs), cache: "no-store" });
    if (res.status === 401) return { ok: false, error: "El servidor local rebutja la clau (SERVEI_LOCAL_API_KEY no coincideix amb la SERVEI_API_KEY del servei)" };
    if (res.status === 429) return { ok: false, error: "El servidor local ha bloquejat temporalment aquesta IP per massa intents amb una clau incorrecta" };
    if (!res.ok) return { ok: false, error: `El servidor local ha respost HTTP ${res.status}` };
    return { ok: true, estat: (await res.json()) as EstatServeiLocal, latenciaMs: Date.now() - t0 };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return { ok: false, error: /timeout|abort/i.test(msg) ? "El servidor local no respon (està engegat? el túnel funciona?)" : `No s'ha pogut connectar amb el servidor local: ${msg.slice(0, 200)}` };
  }
}
