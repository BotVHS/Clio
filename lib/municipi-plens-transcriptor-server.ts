/**
 * Transcriptor dels plens municipals — part de servidor: configuració dels
 * clients (RunPod o servidor propi), estat del servidor propi i preferència de
 * cada municipi. Vegeu lib/municipi-plens-transcriptor.ts.
 *
 * Variables d'entorn del servidor propi:
 *   PLENS_LOCAL_URL                     https://plens-gpu.exemple.cat (Cloudflare Tunnel)
 *   PLENS_LOCAL_TOKEN                   el mateix que LOCAL_WORKER_TOKEN del worker (≥ 24 caràcters)
 *   PLENS_LOCAL_CF_ACCESS_CLIENT_ID     opcionals: token de servei de Cloudflare Access
 *   PLENS_LOCAL_CF_ACCESS_CLIENT_SECRET
 *   PLENS_LOCAL_AUDIO_BASE_URL          opcional: URL de Clio des del PC de la GPU per baixar
 *                                       l'àudio (p. ex. http://192.168.1.50:3638). Per defecte,
 *                                       PLENS_PUBLIC_BASE_URL.
 */

import { prisma } from "./prisma";
import { getHealth, runpodPlensConfig, type RunpodConfig } from "./runpod";
import {
  configLocalDesDe,
  esPreferenciaTranscriptor,
  triaTranscriptor,
  type EstatServidorLocal,
  type PreferenciaTranscriptor,
  type Transcriptor,
} from "./municipi-plens-transcriptor";

/** Client del servidor propi (mateixa API que RunPod), o null si no està configurat. */
export function localPlensConfig(): RunpodConfig | null {
  const c = configLocalDesDe(process.env);
  if (!c) return null;
  return { apiKey: c.token, endpointId: "local", baseUrl: c.baseUrl, headers: c.headers, nom: "Servidor propi" };
}

/** Client del transcriptor d'una feina. */
export function configTranscriptor(t: Transcriptor): RunpodConfig | null {
  return t === "LOCAL" ? localPlensConfig() : runpodPlensConfig();
}

// ─── Estat del servidor propi ─────────────────────────────────────────────────

const TTL_ESTAT_MS = 60_000;
let estatCache: { valor: EstatServidorLocal; fins: number } | null = null;

/** /health del servidor propi (amb memòria cau d'un minut; `fresc` la salta). */
export async function estatServidorLocal(fresc = false): Promise<EstatServidorLocal | null> {
  const cfg = localPlensConfig();
  if (!cfg) return null;
  if (!fresc && estatCache && estatCache.fins > Date.now()) return estatCache.valor;
  let valor: EstatServidorLocal;
  try {
    const h = (await getHealth(cfg)) as Awaited<ReturnType<typeof getHealth>> & { gpu?: unknown };
    valor = {
      viu: true,
      gpu: typeof h.gpu === "string" ? h.gpu : null,
      enCua: h.jobs?.inQueue ?? 0,
      enCurs: h.jobs?.inProgress ?? 0,
      error: null,
    };
  } catch (err) {
    valor = { viu: false, gpu: null, enCua: 0, enCurs: 0, error: (err instanceof Error ? err.message : String(err)).slice(0, 300) };
  }
  estatCache = { valor, fins: Date.now() + TTL_ESTAT_MS };
  return valor;
}

// ─── Preferència del municipi ─────────────────────────────────────────────────

export async function preferenciaTranscriptor(espaiId: string): Promise<PreferenciaTranscriptor> {
  const e = await prisma.espaiMunicipal.findUnique({ where: { id: espaiId }, select: { transcriptorPlens: true } });
  return esPreferenciaTranscriptor(e?.transcriptorPlens) ? e!.transcriptorPlens as PreferenciaTranscriptor : "AUTO";
}

export async function desarPreferenciaTranscriptor(espaiId: string, valor: PreferenciaTranscriptor): Promise<void> {
  await prisma.espaiMunicipal.update({ where: { id: espaiId }, data: { transcriptorPlens: valor } });
}

/** Transcriptor per a una feina nova d'aquest municipi (comprova si el servidor propi respon). */
export async function resolTranscriptor(espaiId: string, pref?: PreferenciaTranscriptor): Promise<{ transcriptor: Transcriptor | null; motiu: string | null; preferit: PreferenciaTranscriptor }> {
  const preferit = pref ?? (await preferenciaTranscriptor(espaiId));
  const local = !!localPlensConfig();
  const localViu = local && preferit === "AUTO" ? (await estatServidorLocal())?.viu ?? null : null;
  return { ...triaTranscriptor(preferit, { local, localViu, runpod: !!runpodPlensConfig() }), preferit };
}
