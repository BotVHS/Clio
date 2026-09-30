/**
 * Catàleg de models d'IA seleccionables per als decrets municipals — part pura.
 *
 * Tots són models al núvol amb nivell gratuït i API compatible amb OpenAI
 * (/chat/completions). Informació verificada el setembre de 2026 a la
 * documentació de cada proveïdor; els límits gratuïts canvien sovint.
 *
 * L'ordre és el de preferència (el primer disponible és el recomanat).
 * La part que fa les crides és a lib/ia-decrets.ts.
 */

export type IaProveidor = "google" | "mistral" | "groq" | "cerebras";

export interface IaModelInfo {
  /** Identificador estable que es desa a EspaiMunicipal.iaModel */
  id: string;
  proveidor: IaProveidor;
  label: string;
  descripcio: string;
  /** Variable d'entorn amb la clau de l'API */
  envKey: string;
  /** Variable opcional per canviar l'id del model sense tocar codi */
  envModel?: string;
  /** Id del model al proveïdor per defecte */
  model: string;
  baseUrl: string;
  /** Límits del nivell gratuït (informatiu) */
  limits: string;
  context: string;
  /** On s'obté la clau */
  urlClau: string;
  /** Avís sobre l'ús de les dades en el nivell gratuït */
  avisDades?: string;
  /** Models de raonament: necessiten més marge de tokens de sortida */
  raonament: boolean;
}

export const IA_MODELS: IaModelInfo[] = [
  {
    id: "gemini-flash",
    proveidor: "google",
    label: "Gemini 3.8 Flash (Google)",
    descripcio: "El model gratuït més potent: el Flash més recent de Google, amb context d'1 milió de tokens i JSON fiable.",
    envKey: "GEMINI_API_KEY",
    envModel: "GEMINI_MODEL",
    model: "gemini-3.8-flash",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    limits: "Nivell gratuït d'AI Studio (sense targeta); els límits per minut i per dia es consulten a AI Studio",
    context: "1M tokens",
    urlClau: "https://aistudio.google.com/apikey",
    avisDades: "En el nivell gratuït, Google pot usar el contingut per millorar els seus productes.",
    raonament: true,
  },
  {
    id: "mistral-large",
    proveidor: "mistral",
    label: "Mistral Large (Mistral AI)",
    descripcio: "Model gran europeu, molt bo en català. Pla gratuït «Experiment» (verificació per SMS).",
    envKey: "MISTRAL_API_KEY",
    envModel: "MISTRAL_MODEL",
    model: "mistral-large-latest",
    baseUrl: "https://api.mistral.ai/v1",
    limits: "Pla Experiment gratuït, amb límits per espai de treball (consulta'ls a la consola)",
    context: "128K tokens",
    urlClau: "https://console.mistral.ai/api-keys",
    avisDades: "Revisa a la consola de Mistral si el pla gratuït pot usar les dades per entrenar.",
    raonament: false,
  },
  {
    id: "groq-gpt-oss-120b",
    proveidor: "groq",
    label: "GPT-OSS 120B (Groq)",
    descripcio: "Model obert d'OpenAI de 120B servit a gran velocitat per Groq.",
    envKey: "GROQ_API_KEY",
    envModel: "GROQ_MODEL",
    model: "openai/gpt-oss-120b",
    baseUrl: "https://api.groq.com/openai/v1",
    limits: "30 peticions/min, 1.000/dia, 8.000 tokens/min i 200.000/dia",
    context: "128K tokens",
    urlClau: "https://console.groq.com/keys",
    raonament: true,
  },
  {
    id: "cerebras-gpt-oss-120b",
    proveidor: "cerebras",
    label: "GPT-OSS 120B (Cerebras)",
    descripcio: "El mateix model obert de 120B a Cerebras: menys peticions per minut però més tokens per dia.",
    envKey: "CEREBRAS_API_KEY",
    envModel: "CEREBRAS_MODEL",
    model: "gpt-oss-120b",
    baseUrl: "https://api.cerebras.ai/v1",
    limits: "5 peticions/min i 1 milió de tokens/dia",
    context: "128K tokens",
    urlClau: "https://cloud.cerebras.ai",
    raonament: true,
  },
];

/** Valor que representa el proveïdor per defecte de Clio (Anthropic / DeepSeek / Ollama). */
export const IA_MODEL_DEFECTE = "defecte";

export const IA_MODEL_MAP: Record<string, IaModelInfo> = Object.fromEntries(IA_MODELS.map((m) => [m.id, m]));

export function isIaModelId(v: unknown): v is string {
  return typeof v === "string" && (v === IA_MODEL_DEFECTE || v in IA_MODEL_MAP);
}

/** Id del model al proveïdor (amb la possible sobreescriptura per variable d'entorn). */
export function iaModelId(m: IaModelInfo, env: Record<string, string | undefined>): string {
  return (m.envModel && env[m.envModel]?.trim()) || m.model;
}

/** Cert si la clau del proveïdor està configurada. */
export function iaModelDisponible(m: IaModelInfo, env: Record<string, string | undefined>): boolean {
  return !!env[m.envKey]?.trim();
}

/**
 * Model efectiu per a un espai: el triat si està disponible; si no (o si no se
 * n'ha triat cap), null = proveïdor per defecte de Clio.
 */
export function resolIaModel(triat: string | null | undefined, env: Record<string, string | undefined>): IaModelInfo | null {
  if (!triat || triat === IA_MODEL_DEFECTE) return null;
  const m = IA_MODEL_MAP[triat];
  return m && iaModelDisponible(m, env) ? m : null;
}

/** Marge de tokens de sortida: els models de raonament gasten tokens pensant abans de respondre. */
export function maxTokensPer(m: IaModelInfo, maxTokens: number): number {
  return m.raonament ? Math.max(maxTokens * 4, 4096) : maxTokens;
}

/** Temps d'espera d'un 429 a partir de la capçalera Retry-After (segons o data HTTP), amb un màxim. */
export function esperaRetryAfter(valor: string | null, maxMs = 20_000, ara = Date.now()): number {
  if (!valor) return 5_000;
  const seg = Number(valor);
  if (Number.isFinite(seg)) return Math.min(Math.max(seg * 1000, 1_000), maxMs);
  const data = Date.parse(valor);
  if (Number.isFinite(data)) return Math.min(Math.max(data - ara, 1_000), maxMs);
  return 5_000;
}
