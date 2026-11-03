/**
 * Client del model de llenguatge propi a RunPod Serverless (runpod/decrets-llm:
 * vLLM + Qwen/Qwen3.5-9B en FP8 amb 262K tokens de context, GPU de 48 GB). NOMÉS servidor.
 *
 *  - `xatRunpod`: envia una feina (POST /run) i en fa el seguiment
 *    (GET /status cada ~2 s) fins que acaba. Si se supera el temps màxim, la
 *    cancel·la (no deixa feines òrfenes facturant).
 *  - `decretsLLM`: punt d'entrada de l'anàlisi i la cerca IA dels decrets. Fa
 *    servir RunPod si està configurat i, si no (o si falla en una crida
 *    interactiva), el proveïdor general de Clio (callLLM de cerca-ia-core).
 *
 * Variables d'entorn:
 *   RUNPOD_DECRETS_ENDPOINT_ID                   (endpoint del worker decrets-llm)
 *   RUNPOD_DECRETS_API_KEY                       clau amb accés a aquest endpoint; si no
 *                                                n'hi ha, RUNPOD_API_KEY (la de les transcripcions,
 *                                                que serveix si no està restringida a un sol endpoint)
 *   RUNPOD_DECRETS_MODEL                         etiqueta del model (Qwen/Qwen3.5-9B)
 *   RUNPOD_DECRETS_MAX_CONTEXT                   context del worker en tokens (defecte 262144)
 *   RUNPOD_PERFILS_ENDPOINT_ID / _API_KEY / _MODEL / _MAX_CONTEXT
 *                                                endpoint d'alta qualitat per a les fitxes dels regidors
 *   DECRETS_IA_TIMEOUT_MIN                       espera màxima per feina (15)
 */

import { cancelJob, getJobStatus, submitJob, RunpodError, type RunpodConfig } from "./runpod";
import { contextLocal, llmLocalConfig, motiuSenseServeiLocal } from "./servei-local";

export const DEFAULT_DECRETS_MODEL = "Qwen/Qwen3.5-9B";
/** Model per defecte de l'endpoint d'alta qualitat (fitxes dels regidors). */
export const DEFAULT_QUALITAT_MODEL = "Qwen/Qwen3.8-27B-FP8";

// ─── Context del model (pressupost de text) ──────────────────────────────────

/** Context per defecte del worker (MAX_MODEL_LEN de runpod/decrets-llm): el natiu de Qwen. */
export const DEFAULT_CONTEXT_RUNPOD = 262_144;
/** Caràcters per token (català, tokenitzador de Qwen/Claude), a la baixa per no passar-se'n. */
const CARACTERS_PER_TOKEN = 3.2;
/** Marge per al prompt de sistema, el format i les variacions de tokenització */
const MARGE_TOKENS = 4_000;

/** Context que ha informat cada endpoint a la darrera resposta (max_model_len), per id d'endpoint. */
const contextRunpodVist = new Map<string, number>();

/** Tokens de context del proveïdor (entrada + sortida). */
export function contextTokens(id: ProveidorConcret): number {
  const env = (k: string) => {
    const v = parseInt(process.env[k] ?? "", 10);
    return Number.isFinite(v) && v >= 4_096 ? v : null;
  };
  if (id === "RUNPOD" || id === "RUNPOD_QUALITAT") {
    const cfg = runpodLlmConfig(id);
    const vist = cfg ? contextRunpodVist.get(cfg.endpointId) : undefined;
    return env(id === "RUNPOD" ? "RUNPOD_DECRETS_MAX_CONTEXT" : "RUNPOD_PERFILS_MAX_CONTEXT") ?? vist ?? DEFAULT_CONTEXT_RUNPOD;
  }
  if (id === "LOCAL") return contextLocal();
  if (id === "ANTHROPIC") return env("ANTHROPIC_MAX_CONTEXT") ?? 200_000;
  if (id === "DEEPSEEK") return env("DEEPSEEK_MAX_CONTEXT") ?? 64_000;
  return env("OLLAMA_MAX_CONTEXT") ?? 32_768;
}

/**
 * Caràcters d'entrada que hi caben deixant lloc a la sortida. Amb el worker per
 * defecte (262K tokens) són uns 800.000 caràcters: no cal retallar res a la pràctica.
 */
export function pressupostCaracters(id: ProveidorConcret, maxSortida: number): number {
  return Math.max(20_000, Math.floor((contextTokens(id) - maxSortida - MARGE_TOKENS) * CARACTERS_PER_TOKEN));
}

/** Tradueix l'error de context de vLLM a un missatge que diu què cal fer. */
export function missatgeErrorContext(text: string): string | null {
  const m = text.match(/maximum context length is (\d+)/i);
  if (!m) return null;
  const entrada = text.match(/(?:contains at least|has) (\d+) input tokens/i)?.[1];
  return (
    `El text no cap al context del model (${Number(m[1]).toLocaleString("ca-ES")} tokens` +
    (entrada ? `; se n'han enviat ${Number(entrada).toLocaleString("ca-ES")} d'entrada` : "") +
    `). Augmenta MAX_MODEL_LEN del worker de RunPod (fins a 262144, el natiu de Qwen) i, si cal, una GPU amb més memòria; ` +
    `si l'has canviat, indica-ho a Clio amb RUNPOD_DECRETS_MAX_CONTEXT.`
  );
}

export interface RunpodLlmConfig extends RunpodConfig {
  /** Etiqueta del model que serveix l'endpoint (només informativa) */
  model: string;
}

/**
 * Clau de l'API de RunPod per a l'endpoint de decrets: la pròpia si n'hi ha
 * (les claus de RunPod es poden restringir a uns endpoints concrets) i, si no,
 * la general de les transcripcions.
 */
function clauDecrets(): string | undefined {
  return process.env.RUNPOD_DECRETS_API_KEY?.trim() || process.env.RUNPOD_API_KEY?.trim() || undefined;
}

/** Configuració de l'endpoint de decrets. null si falta la clau o l'endpoint. */
export function runpodDecretsConfig(): RunpodLlmConfig | null {
  return runpodLlmConfig("RUNPOD");
}

/**
 * Endpoints de RunPod: RUNPOD (decrets: barat, milers de crides) i RUNPOD_QUALITAT
 * (fitxes dels regidors: el mateix worker amb un model més gran). La clau de
 * l'endpoint d'alta qualitat és RUNPOD_PERFILS_API_KEY o, si no n'hi ha, la dels decrets.
 */
export function runpodLlmConfig(id: "RUNPOD" | "RUNPOD_QUALITAT" | "LOCAL"): RunpodLlmConfig | null {
  if (id === "LOCAL") return llmLocalConfig();
  const qualitat = id === "RUNPOD_QUALITAT";
  const apiKey = qualitat ? process.env.RUNPOD_PERFILS_API_KEY?.trim() || clauDecrets() : clauDecrets();
  const endpointId = process.env[qualitat ? "RUNPOD_PERFILS_ENDPOINT_ID" : "RUNPOD_DECRETS_ENDPOINT_ID"]?.trim();
  if (!apiKey || !endpointId) return null;
  if (!/^[a-z0-9-]{4,64}$/i.test(endpointId)) return null;
  const model = qualitat ? process.env.RUNPOD_PERFILS_MODEL?.trim() || DEFAULT_QUALITAT_MODEL : process.env.RUNPOD_DECRETS_MODEL?.trim() || DEFAULT_DECRETS_MODEL;
  return { apiKey, endpointId, model };
}

/**
 * Per què no es fa servir RunPod (null si està configurat). Es mostra a la UI:
 * l'error típic és que la variable no arriba al contenidor (docker-compose).
 */
export function motiuSenseRunpod(): string | null {
  const apiKey = clauDecrets();
  const endpointId = process.env.RUNPOD_DECRETS_ENDPOINT_ID?.trim();
  if (!apiKey && !endpointId) return "Falten RUNPOD_DECRETS_API_KEY (o RUNPOD_API_KEY) i RUNPOD_DECRETS_ENDPOINT_ID a l'entorn del servidor";
  if (!apiKey) return "Falta RUNPOD_DECRETS_API_KEY (o RUNPOD_API_KEY) a l'entorn del servidor";
  if (!endpointId) return "Falta RUNPOD_DECRETS_ENDPOINT_ID a l'entorn del servidor (comprova que el docker-compose la passi al contenidor)";
  if (!/^[a-z0-9-]{4,64}$/i.test(endpointId)) return "RUNPOD_DECRETS_ENDPOINT_ID no té el format d'un identificador d'endpoint (només l'id, no l'URL sencera)";
  return null;
}

export interface XatMissatge {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface XatOpcions {
  messages: XatMissatge[];
  maxTokens?: number;
  temperature?: number;
  topP?: number;
  /** Força una resposta JSON (response_format json_object) */
  json?: boolean;
  /** Raonament de Qwen3/Qwen3.5 (<think>): per defecte desactivat */
  thinking?: boolean;
}

export interface XatControl {
  /** Temps màxim total (cua + arrencada en fred + execució). Per defecte DECRETS_IA_TIMEOUT_MIN o 15 min */
  timeoutMs?: number;
  /** Interval de seguiment (per defecte 2 s; el primer, 1,5 s) */
  pollMs?: number;
  signal?: AbortSignal;
  /** Injectables per a les proves */
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  now?: () => number;
}

export interface XatResultat {
  /** Context del worker (max_model_len), si l'informa */
  maxModelLen?: number | null;
  content: string;
  reasoning: string | null;
  usage: { promptTokens: number; completionTokens: number };
  model: string;
}

export function decretsTimeoutMs(): number {
  const v = parseInt(process.env.DECRETS_IA_TIMEOUT_MIN ?? "", 10);
  const min = Number.isFinite(v) ? Math.min(120, Math.max(1, v)) : 15;
  return min * 60_000;
}

const THINK_RE = /<think>[\s\S]*?<\/think>/gi;

/** Treu els blocs <think>…</think> i un </think> orfe (si el model n'ha deixat). */
export function netejaRaonament(text: string): string {
  let t = (text ?? "").replace(THINK_RE, "");
  const i = t.indexOf("</think>");
  if (i >= 0) t = t.slice(i + "</think>".length);
  return t.trim();
}

/** Normalitza la sortida del worker (objecte, text o llista de trossos). */
export function parseSortidaLlm(output: unknown, modelDefecte: string): XatResultat {
  let o: unknown = output;
  if (Array.isArray(o)) {
    // Handlers generadors: llista de trossos
    if (o.every((x) => typeof x === "string")) o = { content: o.join("") };
    else o = o[o.length - 1];
  }
  if (typeof o === "string") return { content: netejaRaonament(o), reasoning: null, usage: { promptTokens: 0, completionTokens: 0 }, model: modelDefecte };
  if (!o || typeof o !== "object") throw new RunpodError("Resposta buida del model");
  const r = o as Record<string, unknown>;
  if (typeof r.error === "string" && r.error) throw new RunpodError(missatgeErrorContext(r.error) ?? `Worker: ${r.error.slice(0, 300)}`);
  const content = typeof r.content === "string" ? r.content : typeof r.text === "string" ? r.text : null;
  if (content == null) throw new RunpodError("Resposta del model sense contingut");
  const u = (r.usage ?? {}) as Record<string, unknown>;
  return {
    content: netejaRaonament(content),
    reasoning: typeof r.reasoning === "string" && r.reasoning ? r.reasoning : null,
    usage: { promptTokens: Number(u.prompt_tokens) || 0, completionTokens: Number(u.completion_tokens) || 0 },
    model: typeof r.model === "string" && r.model ? r.model : modelDefecte,
    maxModelLen: Number(r.max_model_len) || null,
  };
}

function esperaDefecte(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new RunpodError("Cancel·lat"));
    const t = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(t);
      reject(new RunpodError("Cancel·lat"));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

function textError(e: unknown): string {
  if (typeof e === "string") return e;
  if (e && typeof e === "object") {
    try {
      return JSON.stringify(e).slice(0, 300);
    } catch {
      return "error";
    }
  }
  return "error desconegut";
}

/** Endpoints que RunPod ha dit que estan pausats (max_workers=0): es recorda 1 min. */
const PAUSA_RECORDADA_MS = 60_000;
const endpointsPausats = new Map<string, { fins: number; missatge: string }>();

/** Per als tests */
export function _oblidarEndpointsPausats(): void {
  endpointsPausats.clear();
}

/** Una crida de xat al worker de RunPod (submit + seguiment + cancel·lació en excedir el temps). */
export async function xatRunpod(cfg: RunpodLlmConfig, opts: XatOpcions, ctl: XatControl = {}): Promise<XatResultat> {
  const timeoutMs = ctl.timeoutMs ?? decretsTimeoutMs();
  const pollMs = ctl.pollMs ?? 2000;
  const sleep = ctl.sleep ?? esperaDefecte;
  const now = ctl.now ?? Date.now;
  const inici = now();

  const input: Record<string, unknown> = {
    messages: opts.messages,
    max_tokens: opts.maxTokens ?? 4096,
    enable_thinking: !!opts.thinking,
  };
  if (opts.temperature != null) input.temperature = opts.temperature;
  if (opts.topP != null) input.top_p = opts.topP;
  if (opts.json) input.response_format = { type: "json_object" };

  // Endpoint pausat fa poc: es falla de seguida, sense tornar a cridar RunPod per a cada feina de la cua
  const pausat = endpointsPausats.get(cfg.endpointId);
  if (pausat && pausat.fins > Date.now()) throw new RunpodError(pausat.missatge, 409, "ENDPOINT_PAUSED");

  const job = await submitJob(cfg, input, {
    // Temps d'execució a la GPU (sense la cua) i vida total de la feina
    executionTimeout: Math.max(60_000, Math.min(timeoutMs, 30 * 60_000)),
    ttl: timeoutMs + 5 * 60_000,
  }).catch((e) => {
    if (e instanceof RunpodError && e.codi === "ENDPOINT_PAUSED") {
      endpointsPausats.set(cfg.endpointId, { fins: Date.now() + PAUSA_RECORDADA_MS, missatge: e.message });
      throw e;
    }
    if (e instanceof RunpodError && cfg.local && (e.status === 401 || e.status === 403 || e.status === 429)) {
      throw new RunpodError(
        e.status === 429
          ? "El servidor local ha bloquejat temporalment Clio per massa intents amb una clau incorrecta"
          : `El servidor local ha rebutjat la clau (HTTP ${e.status}): SERVEI_LOCAL_API_KEY ha de ser la SERVEI_API_KEY del servei`,
        e.status
      );
    }
    if (e instanceof RunpodError && (e.status === 401 || e.status === 403)) {
      throw new RunpodError(
        `RunPod ha rebutjat la clau (HTTP ${e.status}) per a l'endpoint ${cfg.endpointId}: la clau no té permís sobre aquest endpoint ` +
          `(p. ex. està restringida al de transcripcions). Crea'n una amb accés a l'endpoint de decrets i posa-la a RUNPOD_DECRETS_API_KEY.`,
        e.status
      );
    }
    throw e;
  });

  let errorsSeguits = 0;
  let primer = true;
  try {
    while (true) {
      await sleep(primer ? Math.min(1500, pollMs) : pollMs, ctl.signal);
      primer = false;
      if (now() - inici > timeoutMs) {
        throw new RunpodError(`El model no ha respost en ${Math.round(timeoutMs / 60_000)} min`);
      }
      let st;
      try {
        st = await getJobStatus(cfg, job.id);
        errorsSeguits = 0;
      } catch (e) {
        // Errors de xarxa puntuals: es reintenta; si es repeteixen, es falla
        if (++errorsSeguits >= 5) throw e;
        continue;
      }
      if (st.status === "COMPLETED") {
        const r = parseSortidaLlm(st.output, cfg.model);
        if (r.maxModelLen) contextRunpodVist.set(cfg.endpointId, r.maxModelLen);
        return r;
      }
      if (st.status === "FAILED" || st.status === "CANCELLED" || st.status === "TIMED_OUT") {
        const out = st.output as Record<string, unknown> | undefined;
        const msg = st.error ?? out?.error;
        const text = textError(msg);
        throw new RunpodError(missatgeErrorContext(text) ?? `Feina ${st.status.toLowerCase()}: ${text}`);
      }
      // IN_QUEUE | IN_PROGRESS: seguim esperant
    }
  } catch (e) {
    // Timeout o cancel·lació: que la feina no continuï a la GPU
    const terminal = e instanceof RunpodError && /^(Feina |Worker:|Resposta)/.test(e.message);
    if (!terminal) {
      await cancelJob(cfg, job.id).catch(() => null);
    }
    throw e;
  }
}

// ─── Selecció del proveïdor (Configuració municipal → Model d'IA) ─────────────

/** Proveïdors seleccionables. AUTO: RunPod si està configurat; si no, el primer general. */
export const PROVEIDORS_IA = ["AUTO", "RUNPOD", "RUNPOD_QUALITAT", "LOCAL", "ANTHROPIC", "DEEPSEEK", "OLLAMA"] as const;
/** Per a què es fa servir el model: decrets (milers de crides, barat) o fitxes dels regidors (poques, qualitat) */
export type UsIA = "DECRETS" | "PERFILS" | "PREPARACIO" | "REUNIONS";
/** Ordre de l'automàtic segons l'ús */
const ORDRE_AUTO: Record<UsIA, ProveidorConcretBase[]> = {
  DECRETS: ["RUNPOD", "ANTHROPIC", "DEEPSEEK", "OLLAMA", "RUNPOD_QUALITAT"],
  PERFILS: ["RUNPOD_QUALITAT", "ANTHROPIC", "RUNPOD", "DEEPSEEK", "OLLAMA"],
  // Preparació del ple (informe i xat): poques crides, raonament i redacció
  PREPARACIO: ["ANTHROPIC", "RUNPOD_QUALITAT", "RUNPOD", "DEEPSEEK", "OLLAMA"],
  // Reunions (anàlisi prèvia i conclusions): contingut sensible, primer el model propi
  REUNIONS: ["RUNPOD_QUALITAT", "RUNPOD", "ANTHROPIC", "DEEPSEEK", "OLLAMA"],
};
type ProveidorConcretBase = "RUNPOD" | "RUNPOD_QUALITAT" | "ANTHROPIC" | "DEEPSEEK" | "OLLAMA";
/** Proveïdors amb el contracte de runpod/decrets-llm (xatRunpod): RunPod i el servidor local de GPU */
const esRunpod = (id: string): id is "RUNPOD" | "RUNPOD_QUALITAT" | "LOCAL" => id === "RUNPOD" || id === "RUNPOD_QUALITAT" || id === "LOCAL";
export type PreferenciaIA = (typeof PROVEIDORS_IA)[number];
export type ProveidorConcret = Exclude<PreferenciaIA, "AUTO">;

export interface OpcioIA {
  id: ProveidorConcret;
  label: string;
  model: string;
  descripcio: string;
  disponible: boolean;
  /** Per què no està disponible (variable que falta...) */
  motiu: string | null;
}

/** Proveïdors i si estan configurats al servidor. */
export function opcionsIA(): OpcioIA[] {
  const rp = runpodDecretsConfig();
  const rq = runpodLlmConfig("RUNPOD_QUALITAT");
  return [
    {
      id: "RUNPOD", label: "Model propi (RunPod)", model: rp?.model ?? (process.env.RUNPOD_DECRETS_MODEL?.trim() || DEFAULT_DECRETS_MODEL),
      descripcio: "Autoallotjat a RunPod, 262K de context i molt barat: pensat per analitzar milers de decrets. La primera crida pot trigar 1-3 min (arrencada en fred).",
      disponible: !!rp, motiu: rp ? null : motiuSenseRunpod(),
    },
    {
      id: "RUNPOD_QUALITAT", label: "Model propi d'alta qualitat (RunPod)", model: rq?.model ?? (process.env.RUNPOD_PERFILS_MODEL?.trim() || DEFAULT_QUALITAT_MODEL),
      descripcio: "Segon endpoint de RunPod amb un model més gran (GPU de 80 GB): més qualitat per a poques anàlisis llargues, com les fitxes dels regidors.",
      disponible: !!rq,
      motiu: rq ? null : "Falta RUNPOD_PERFILS_ENDPOINT_ID (i, si la clau és restringida, RUNPOD_PERFILS_API_KEY) a l'entorn del servidor",
    },
    {
      id: "LOCAL", label: "Servidor local (GPU pròpia)", model: llmLocalConfig()?.model ?? (process.env.SERVEI_LOCAL_MODEL?.trim() || "qwen3.5:35b-a3b"),
      descripcio: "Model propi al PC amb GPU de l'organització (servei-local/): cap dada surt de casa i no té cost per ús. Més lent que RunPod; context de 32K tokens.",
      disponible: !!llmLocalConfig(), motiu: motiuSenseServeiLocal(),
    },
    {
      id: "ANTHROPIC", label: "Anthropic (Claude)", model: process.env.ANTHROPIC_MODEL || "claude-sonnet-4-6",
      descripcio: "Màxima qualitat de redacció i raonament; cost per ús més alt.",
      disponible: !!process.env.ANTHROPIC_API_KEY, motiu: process.env.ANTHROPIC_API_KEY ? null : "Falta ANTHROPIC_API_KEY a l'entorn del servidor",
    },
    {
      id: "DEEPSEEK", label: "DeepSeek", model: process.env.DEEPSEEK_MODEL || "deepseek-chat",
      descripcio: "API externa econòmica.",
      disponible: !!process.env.DEEPSEEK_API_KEY, motiu: process.env.DEEPSEEK_API_KEY ? null : "Falta DEEPSEEK_API_KEY a l'entorn del servidor",
    },
    {
      id: "OLLAMA", label: "Ollama", model: process.env.OLLAMA_MODEL || "gpt-oss:120b-cloud",
      descripcio: "Servidor Ollama (local o al núvol).",
      disponible: !!(process.env.OLLAMA_API_KEY || process.env.OLLAMA_HOST),
      motiu: process.env.OLLAMA_API_KEY || process.env.OLLAMA_HOST ? null : "Falta OLLAMA_HOST (o OLLAMA_API_KEY) a l'entorn del servidor",
    },
  ];
}

export function esPreferenciaIA(v: unknown): v is PreferenciaIA {
  return typeof v === "string" && (PROVEIDORS_IA as readonly string[]).includes(v);
}

export interface ProveidorResolt {
  id: ProveidorConcret;
  /** runpod | reserva (qualsevol proveïdor general): decideix límits de context */
  proveidor: ProveidorDecrets;
  model: string;
  /** El triat a la configuració no està disponible i s'ha fet servir l'automàtic */
  substitut: boolean;
}

/** Resol la preferència de l'espai al proveïdor que es farà servir (null: cap de disponible). */
export function resolProveidor(preferit?: string | null, us: UsIA = "DECRETS"): ProveidorResolt | null {
  const ops = opcionsIA();
  const pref = esPreferenciaIA(preferit) ? preferit : "AUTO";
  const tria = (o: OpcioIA, substitut: boolean): ProveidorResolt => ({ id: o.id, proveidor: esRunpod(o.id) ? "runpod" : "reserva", model: o.model, substitut });
  if (pref !== "AUTO") {
    const o = ops.find((x) => x.id === pref);
    if (o?.disponible) return tria(o, false);
  }
  for (const id of ORDRE_AUTO[us]) {
    const o = ops.find((x) => x.id === id && x.disponible);
    if (o) return tria(o, pref !== "AUTO");
  }
  return null;
}

/** GET/PUT /api/municipi/{slug}/configuracio/ia */
export interface ConfiguracioIaResponse {
  opcions: OpcioIA[];
  /** Per a cada ús: la preferència de l'espai i el proveïdor que es fa servir realment (null: cap) */
  usos: Record<UsIA, { preferit: PreferenciaIA; efectiu: ProveidorResolt | null }>;
}

/** Hi ha algun proveïdor general (Anthropic, DeepSeek, Ollama)? */
export function hiHaLlmReserva(): boolean {
  return opcionsIA().some((o) => !esRunpod(o.id) && o.disponible);
}

/** Etiqueta del model del proveïdor general (el mateix ordre que callLLM). */
export function modelReserva(): string | null {
  return opcionsIA().find((o) => !esRunpod(o.id) && o.disponible)?.model ?? null;
}

export type ProveidorDecrets = "runpod" | "reserva";

/** Quin proveïdor farà servir decretsLLM amb aquesta preferència (null: cap). */
export function proveidorDecrets(preferit?: string | null, us: UsIA = "DECRETS"): { proveidor: ProveidorDecrets; model: string; id: ProveidorConcret; substitut: boolean } | null {
  const r = resolProveidor(preferit, us);
  return r ? { proveidor: r.proveidor, model: r.model, id: r.id, substitut: r.substitut } : null;
}

export interface DecretsLlmOpcions {
  maxTokens?: number;
  temperature?: number;
  json?: boolean;
  thinking?: boolean;
  timeoutMs?: number;
  signal?: AbortSignal;
  /** Crida interactiva (cerca): si RunPod falla, prova el proveïdor general */
  interactiu?: boolean;
  /** Preferència de l'espai (EspaiMunicipal.iaProveidor / iaProveidorPerfils); per defecte AUTO */
  preferit?: string | null;
  /** Ús: decideix l'ordre de l'automàtic (per defecte DECRETS) */
  us?: UsIA;
}

export interface DecretsLlmResultat {
  text: string;
  model: string;
  proveidor: ProveidorDecrets;
  usage?: { promptTokens: number; completionTokens: number };
}

/** Crida LLM per als decrets: RunPod si està configurat; si no, el proveïdor general. */
export async function decretsLLM(system: string, user: string, opts: DecretsLlmOpcions = {}): Promise<DecretsLlmResultat> {
  return decretsLLMXat(system, [{ role: "user", content: user }], opts);
}

/**
 * Com decretsLLM però amb una conversa (p. ex. per demanar una correcció amb la
 * resposta anterior i la llista d'errors). El proveïdor general només accepta un
 * missatge d'usuari: la conversa s'hi aplana.
 */
export async function decretsLLMXat(
  system: string,
  messages: XatMissatge[],
  opts: DecretsLlmOpcions = {}
): Promise<DecretsLlmResultat> {
  const conversa = messages.filter((m) => m.role !== "system");
  const tria = resolProveidor(opts.preferit, opts.us);
  if (!tria) throw new Error("Cap proveïdor IA configurat");
  const cfg = esRunpod(tria.id) ? runpodLlmConfig(tria.id) : null;
  if (cfg) {
    try {
      const r = await xatRunpod(
        cfg,
        {
          messages: [{ role: "system", content: system }, ...conversa],
          maxTokens: opts.maxTokens,
          temperature: opts.temperature,
          json: opts.json,
          thinking: opts.thinking,
        },
        { timeoutMs: opts.timeoutMs, signal: opts.signal }
      );
      return { text: r.content, model: r.model, proveidor: "runpod", usage: r.usage };
    } catch (e) {
      if (!opts.interactiu || !hiHaLlmReserva() || opts.signal?.aborted) throw e;
      // Cerca interactiva: millor una resposta del proveïdor general que cap
    }
  }
  const { callLLMAmb } = await import("./cerca-ia-core");
  // Proveïdor general triat (o, si RunPod ha fallat en una cerca, el primer general disponible)
  const general = !esRunpod(tria.id) ? tria : resolProveidor(opcionsIA().find((o) => !esRunpod(o.id) && o.disponible)?.id);
  if (!general || esRunpod(general.id)) throw new Error("Cap proveïdor IA general configurat");
  const user =
    conversa.length === 1
      ? conversa[0].content
      : conversa.map((m) => (m.role === "assistant" ? `RESPOSTA ANTERIOR DEL MODEL:\n${m.content}` : m.content)).join("\n\n");
  const text = await callLLMAmb(general.id, system, user, opts.maxTokens ?? 2048);
  return { text: netejaRaonament(text), model: general.model, proveidor: "reserva" };
}
