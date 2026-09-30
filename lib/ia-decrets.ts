/**
 * IA dels decrets municipals — crides al model triat per a cada espai. NOMÉS servidor.
 *
 * Els models del catàleg (lib/ia-models.ts) s'usen per l'API compatible amb
 * OpenAI (/chat/completions). Si l'espai no n'ha triat cap, si la clau no està
 * configurada o si el proveïdor falla, es torna al proveïdor per defecte de
 * Clio (callLLM de lib/cerca-ia-core.ts): el processament no queda mai aturat
 * per un límit gratuït esgotat.
 */

import { prisma } from "./prisma";
import { logger } from "./logger";
import { callLLM } from "./cerca-ia-core";
import { esperaRetryAfter, iaModelId, maxTokensPer, resolIaModel, type IaModelInfo } from "./ia-models";

export type LlmFn = (system: string, user: string, maxTokens?: number) => Promise<string>;

export class IaProveidorError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
  }
}

/** Crida un model del catàleg (una reintentada si el límit gratuït retorna 429). */
export async function callIaModel(m: IaModelInfo, system: string, user: string, maxTokens = 2048, timeoutMs = 120_000): Promise<string> {
  const key = process.env[m.envKey]?.trim();
  if (!key) throw new IaProveidorError(`Falta la clau ${m.envKey}`);

  const body = {
    model: iaModelId(m, process.env),
    messages: [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
    max_tokens: maxTokensPer(m, maxTokens),
    temperature: 0.2,
    // Menys "pensament" = respostes més ràpides i menys consum del límit gratuït
    ...(m.raonament ? { reasoning_effort: "low" } : {}),
  };

  for (let intent = 0; intent < 2; intent++) {
    const res = await fetch(`${m.baseUrl}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (res.status === 429 && intent === 0) {
      await new Promise((r) => setTimeout(r, esperaRetryAfter(res.headers.get("retry-after"))));
      continue;
    }
    if (!res.ok) {
      // El cos de l'error pot contenir detalls del compte: només se'n registra un tros
      const detall = (await res.text().catch(() => "")).slice(0, 300);
      logger.warn({ proveidor: m.proveidor, status: res.status, detall }, "[ia-decrets] Error del proveïdor");
      throw new IaProveidorError(
        res.status === 429
          ? "S'ha esgotat el límit gratuït del proveïdor"
          : res.status === 401 || res.status === 403 || /api[ _-]?key/i.test(detall) // Gemini respon 400 a una clau invàlida
            ? "Clau de l'API no vàlida"
            : `Error del proveïdor (${res.status})`,
        res.status
      );
    }
    const data = (await res.json()) as { choices?: Array<{ message?: { content?: string | null } }> };
    const text = data.choices?.[0]?.message?.content?.trim() ?? "";
    if (!text) throw new IaProveidorError("Resposta buida del model");
    return text;
  }
  throw new IaProveidorError("S'ha esgotat el límit gratuït del proveïdor", 429);
}

export interface IaEspai {
  /** Model triat i disponible, o null (per defecte de Clio) */
  model: IaModelInfo | null;
  /** Funció per als decrets (processament estructural) */
  decrets: LlmFn;
  /** Funció per a l'Analista: el model triat només si l'espai ho ha autoritzat */
  analista: LlmFn;
}

/** Funció LLM que prova el model triat i, si falla, torna al per defecte de Clio. */
function ambFallback(m: IaModelInfo | null): LlmFn {
  if (!m) return callLLM;
  return async (system, user, maxTokens = 2048) => {
    try {
      return await callIaModel(m, system, user, maxTokens);
    } catch (e) {
      logger.warn({ err: String(e), model: m.id }, "[ia-decrets] Es torna al proveïdor per defecte");
      return callLLM(system, user, maxTokens);
    }
  };
}

/** Configuració d'IA d'un espai municipal. */
export async function iaEspai(espaiId: string): Promise<IaEspai> {
  const espai = await prisma.espaiMunicipal.findUnique({ where: { id: espaiId }, select: { iaModel: true, iaAnalista: true } });
  const model = resolIaModel(espai?.iaModel, process.env);
  return {
    model,
    decrets: ambFallback(model),
    analista: ambFallback(espai?.iaAnalista ? model : null),
  };
}
