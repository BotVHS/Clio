/**
 * Helper LLM compartit (NOMÉS servidor).
 *
 * Una sola funció, `llmComplete`, que tria el proveïdor:
 *  - Anthropic si hi ha ANTHROPIC_API_KEY i `allowExternal` (per defecte true).
 *    Model: ANTHROPIC_MODEL (tier "smart") o ANTHROPIC_FAST_MODEL (tier "fast").
 *  - Si no, Ollama local (OLLAMA_HOST / OLLAMA_CHAT_MODEL / OLLAMA_API_KEY, els
 *    mateixos que lib/drive-ia.ts; per a JSON es reutilitza `ollamaGenerate`).
 *
 * `allowExternal: false` força Ollama: cal usar-ho per a documents confidencials
 * (p. ex. fitxers xifrats en repòs), que no han de sortir del servidor.
 *
 * Amb `json: true` es treuen les tanques ```json i es parseja de forma segura
 * (`data` és null si la resposta no és JSON vàlid). Es registren els tokens per
 * funcionalitat/usuari al logger (`feature`, `userId`).
 *
 * MIGRACIÓ: hi ha diverses crides duplicades a Anthropic/Ollama (drive-ia,
 * drive-ask, drive-folder-suggest, cerca-ia-core, xat de documents, jovent/import…).
 * Les noves funcionalitats haurien d'usar aquest helper, i les existents s'hi
 * poden anar migrant a poc a poc.
 */

import { logger } from "./logger";

export const DEFAULT_ANTHROPIC_SMART_MODEL = "claude-sonnet-4-6";
export const DEFAULT_ANTHROPIC_FAST_MODEL = "claude-haiku-4-5";

export type LlmTier = "fast" | "smart";

/** Imatge adjunta (base64 sense prefix data:). Anthropic: bloc image; Ollama: `images[]` amb OLLAMA_OCR_MODEL. */
export interface LlmImage {
  base64: string;
  mediaType: "image/jpeg" | "image/png" | "image/webp" | "image/gif";
}

export interface LlmCompleteOptions {
  system?: string;
  prompt: string;
  tier: LlmTier;
  /** Demana (i parseja) una resposta JSON */
  json?: boolean;
  maxTokens: number;
  /** Nom curt de la funcionalitat (per al registre de consum) */
  feature: string;
  userId?: string | null;
  /** false = mai proveïdors externs (només Ollama local). Per defecte true. */
  allowExternal?: boolean;
  timeoutMs?: number;
  /** Imatges per a models de visió (opcional; sense imatges el comportament no canvia) */
  images?: LlmImage[];
}

export interface LlmCompleteResult {
  text: string;
  /** Resposta parsejada (només amb json: true; null si no és JSON vàlid) */
  data: unknown;
  provider: "anthropic" | "ollama";
  model: string;
  inputTokens: number;
  outputTokens: number;
}

export class LlmError extends Error {}

/** Treu tanques de codi markdown (```json … ```) i espais. */
export function stripJsonFences(raw: string): string {
  let s = raw.trim();
  const fenced = s.match(/^```[a-zA-Z]*\s*\n?([\s\S]*?)\n?```\s*$/);
  if (fenced) s = fenced[1].trim();
  return s;
}

/**
 * Parseja JSON de forma tolerant: sense tanques, i si hi ha text al voltant,
 * s'intenta el primer bloc {…} / […] equilibrat. Retorna null si no es pot.
 */
export function safeParseJson(raw: string): unknown {
  const s = stripJsonFences(raw);
  try {
    return JSON.parse(s);
  } catch {
    /* es prova d'extreure el bloc */
  }
  const start = s.search(/[[{]/);
  if (start < 0) return null;
  const open = s[start];
  const close = open === "{" ? "}" : "]";
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = start; i < s.length; i++) {
    const c = s[i];
    if (inStr) {
      if (esc) esc = false;
      else if (c === "\\") esc = true;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') inStr = true;
    else if (c === open) depth++;
    else if (c === close && --depth === 0) {
      try {
        return JSON.parse(s.slice(start, i + 1));
      } catch {
        return null;
      }
    }
  }
  return null;
}

function anthropicModel(tier: LlmTier): string {
  return tier === "fast"
    ? process.env.ANTHROPIC_FAST_MODEL || DEFAULT_ANTHROPIC_FAST_MODEL
    : process.env.ANTHROPIC_MODEL || DEFAULT_ANTHROPIC_SMART_MODEL;
}

/** Proveïdor que faria servir `llmComplete` amb aquestes opcions (per a claus de cache, UI…). */
export function llmProviderFor(opts: { tier: LlmTier; allowExternal?: boolean; images?: LlmImage[] }): { provider: "anthropic" | "ollama"; model: string } {
  if (process.env.ANTHROPIC_API_KEY && opts.allowExternal !== false) {
    return { provider: "anthropic", model: anthropicModel(opts.tier) };
  }
  return { provider: "ollama", model: opts.images?.length ? ollamaVisionModel() : ollamaModel() };
}

/** Model de visió d'Ollama per a imatges (OCR d'actes, etc.). */
function ollamaVisionModel(): string {
  return process.env.OLLAMA_OCR_MODEL || process.env.OLLAMA_VISION_MODEL || "llama3.2-vision";
}

function ollamaModel(): string {
  return process.env.OLLAMA_CHAT_MODEL || process.env.OLLAMA_MODEL || "llama3.2:3b";
}

async function callAnthropic(opts: LlmCompleteOptions, model: string) {
  const Anthropic = (await import("@anthropic-ai/sdk")).default;
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  const message = await client.messages.create(
    {
      model,
      max_tokens: opts.maxTokens,
      ...(opts.system ? { system: opts.system } : {}),
      messages: [
        {
          role: "user",
          content: opts.images?.length
            ? [
                ...opts.images.map((img) => ({ type: "image" as const, source: { type: "base64" as const, media_type: img.mediaType, data: img.base64 } })),
                { type: "text" as const, text: opts.prompt },
              ]
            : opts.prompt,
        },
      ],
    },
    { timeout: opts.timeoutMs ?? 120_000 }
  );
  const text = message.content
    .map((b) => (b.type === "text" ? b.text : ""))
    .join("")
    .trim();
  return {
    text,
    inputTokens: message.usage?.input_tokens ?? 0,
    outputTokens: message.usage?.output_tokens ?? 0,
  };
}

async function callOllama(opts: LlmCompleteOptions, model: string) {
  const timeoutMs = opts.timeoutMs ?? 120_000;
  const fullPrompt = opts.system ? `${opts.system}\n\n${opts.prompt}` : opts.prompt;
  if (opts.json && !opts.images?.length) {
    // Reutilitza la crida existent (format: "json")
    const { ollamaGenerate } = await import("./drive-ia");
    const text = await ollamaGenerate(model, fullPrompt, timeoutMs);
    if (text == null) throw new LlmError("Ollama no ha respost");
    // ollamaGenerate no retorna recomptes: estimació ~4 caràcters/token
    return { text: text.trim(), inputTokens: Math.ceil(fullPrompt.length / 4), outputTokens: Math.ceil(text.length / 4) };
  }
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (process.env.OLLAMA_API_KEY) headers.Authorization = `Bearer ${process.env.OLLAMA_API_KEY}`;
  const res = await fetch(`${process.env.OLLAMA_HOST || "http://localhost:11434"}/api/generate`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model,
      prompt: opts.prompt,
      ...(opts.system ? { system: opts.system } : {}),
      ...(opts.images?.length ? { images: opts.images.map((i) => i.base64) } : {}),
      ...(opts.json ? { format: "json" } : {}),
      stream: false,
      options: { num_predict: opts.maxTokens },
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new LlmError(`Ollama error ${res.status}`);
  const data = (await res.json()) as { response?: string; prompt_eval_count?: number; eval_count?: number };
  return {
    text: (data.response ?? "").trim(),
    inputTokens: data.prompt_eval_count ?? Math.ceil(fullPrompt.length / 4),
    outputTokens: data.eval_count ?? Math.ceil((data.response ?? "").length / 4),
  };
}

/**
 * Completa un prompt amb el proveïdor configurat. Llança `LlmError` si el
 * proveïdor falla o respon buit.
 */
export async function llmComplete(opts: LlmCompleteOptions): Promise<LlmCompleteResult> {
  const { provider, model } = llmProviderFor(opts);
  const t0 = Date.now();
  let out: { text: string; inputTokens: number; outputTokens: number };
  try {
    out = provider === "anthropic" ? await callAnthropic(opts, model) : await callOllama(opts, model);
  } catch (err) {
    logger.warn({ err, feature: opts.feature, userId: opts.userId ?? null, provider, model }, "[llm] Error del proveïdor");
    throw err instanceof LlmError ? err : new LlmError(err instanceof Error ? err.message : "Error del proveïdor LLM");
  }
  if (!out.text) throw new LlmError("Resposta buida del LLM");
  logger.info(
    {
      llm: true,
      feature: opts.feature,
      userId: opts.userId ?? null,
      provider,
      model,
      tier: opts.tier,
      inputTokens: out.inputTokens,
      outputTokens: out.outputTokens,
      ms: Date.now() - t0,
    },
    "[llm] consum"
  );
  return {
    text: out.text,
    data: opts.json ? safeParseJson(out.text) : null,
    provider,
    model,
    inputTokens: out.inputTokens,
    outputTokens: out.outputTokens,
  };
}
