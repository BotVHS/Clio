/**
 * Transcriptor dels plens municipals — part pura (també per al client).
 *
 * Dos transcriptors amb la mateixa API (la de RunPod Serverless, vegeu
 * lib/runpod.ts) i el mateix worker (runpod/plens-worker, WhisperX):
 *   - RUNPOD: GPU al núvol, de pagament per segon.
 *   - LOCAL: un PC propi amb GPU NVIDIA que executa local_server.py,
 *     normalment publicat amb un Cloudflare Tunnel (PLENS_LOCAL_URL + PLENS_LOCAL_TOKEN).
 *
 * Cada municipi tria a Configuració → Transcripció: AUTO (el local si està
 * configurat i respon; si no, RunPod), LOCAL o RUNPOD. La part de servidor és a
 * lib/municipi-plens-transcriptor-server.ts.
 */

export const PREFERENCIES_TRANSCRIPTOR = ["AUTO", "LOCAL", "RUNPOD"] as const;
export type PreferenciaTranscriptor = (typeof PREFERENCIES_TRANSCRIPTOR)[number];
export type Transcriptor = Exclude<PreferenciaTranscriptor, "AUTO">;

export const NOM_TRANSCRIPTOR: Record<Transcriptor, string> = {
  LOCAL: "Servidor propi (GPU local)",
  RUNPOD: "RunPod (GPU al núvol)",
};

/** Nom curt per a les fases del progrés («A la cua del servidor propi»...) */
export const NOM_CURT_TRANSCRIPTOR: Record<Transcriptor, string> = {
  LOCAL: "el servidor propi",
  RUNPOD: "RunPod",
};

export function esPreferenciaTranscriptor(v: unknown): v is PreferenciaTranscriptor {
  return typeof v === "string" && (PREFERENCIES_TRANSCRIPTOR as readonly string[]).includes(v);
}

/** Transcriptor d'una feina ja enviada (els plens antics no en tenen: eren de RunPod). */
export function transcriptorDeFeina(v: string | null | undefined): Transcriptor {
  return v === "LOCAL" ? "LOCAL" : "RUNPOD";
}

export interface DisponibilitatTranscriptors {
  /** PLENS_LOCAL_URL i PLENS_LOCAL_TOKEN configurats */
  local: boolean;
  /** El servidor local ha respost al /health (null = no s'ha comprovat) */
  localViu: boolean | null;
  /** RUNPOD_API_KEY i RUNPOD_PLENS_ENDPOINT_ID configurats */
  runpod: boolean;
}

/**
 * Tria el transcriptor per a una feina nova. AUTO: el local si respon; si no,
 * RunPod; si RunPod no hi és, el local igualment (la feina fallarà amb un
 * missatge clar i es podrà reintentar quan torni a estar engegat).
 */
export function triaTranscriptor(pref: PreferenciaTranscriptor, d: DisponibilitatTranscriptors): { transcriptor: Transcriptor | null; motiu: string | null } {
  if (pref === "LOCAL") {
    return d.local
      ? { transcriptor: "LOCAL", motiu: null }
      : { transcriptor: null, motiu: "El municipi té triat el servidor propi, però no està configurat (PLENS_LOCAL_URL i PLENS_LOCAL_TOKEN)" };
  }
  if (pref === "RUNPOD") {
    return d.runpod
      ? { transcriptor: "RUNPOD", motiu: null }
      : { transcriptor: null, motiu: "El municipi té triat RunPod, però no està configurat (RUNPOD_API_KEY i RUNPOD_PLENS_ENDPOINT_ID)" };
  }
  if (d.local && d.localViu !== false) return { transcriptor: "LOCAL", motiu: null };
  if (d.runpod) return { transcriptor: "RUNPOD", motiu: null };
  if (d.local) return { transcriptor: "LOCAL", motiu: null };
  return { transcriptor: null, motiu: "No hi ha cap transcriptor configurat: ni el servidor propi (PLENS_LOCAL_URL) ni RunPod (RUNPOD_API_KEY)" };
}

/** Configuració del servidor propi a partir de l'entorn, o null si falta o no és vàlida. */
export function configLocalDesDe(env: Record<string, string | undefined>): { baseUrl: string; token: string; headers: Record<string, string> } | null {
  const raw = env.PLENS_LOCAL_URL?.trim();
  const token = env.PLENS_LOCAL_TOKEN?.trim();
  if (!raw || !token || token.length < 24) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (url.username || url.password || url.search || url.hash) return null;
  const headers: Record<string, string> = {};
  // Cloudflare Access (opcional): token de servei davant del túnel
  const id = env.PLENS_LOCAL_CF_ACCESS_CLIENT_ID?.trim();
  const secret = env.PLENS_LOCAL_CF_ACCESS_CLIENT_SECRET?.trim();
  if (id && secret) {
    headers["CF-Access-Client-Id"] = id;
    headers["CF-Access-Client-Secret"] = secret;
  }
  return { baseUrl: url.toString().replace(/\/+$/, ""), token, headers };
}

// ─── Contracte de l'API de configuració ───────────────────────────────────────

export interface EstatServidorLocal {
  viu: boolean;
  /** GPU que ha detectat el worker (null si és CPU o no ha respost) */
  gpu: string | null;
  enCua: number;
  enCurs: number;
  error: string | null;
}

/** GET/PUT /api/municipi/{slug}/configuracio/transcripcio */
export interface ConfiguracioTranscripcioResponse {
  preferit: PreferenciaTranscriptor;
  /** El que s'usarà per al pròxim ple (null = cap disponible) */
  efectiu: Transcriptor | null;
  motiu: string | null;
  opcions: Array<{ id: Transcriptor; label: string; disponible: boolean; motiu: string | null }>;
  local: EstatServidorLocal | null;
}
