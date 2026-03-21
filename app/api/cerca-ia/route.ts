import { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { errorResponse } from "@/lib/api-utils";
import { logger } from "@/lib/logger";
import { prisma } from "@/lib/prisma";

// ─── Prompts ──────────────────────────────────────────────────────────────────

const EXPAND_PROMPT = (query: string) =>
  `La consulta és: "${query}"
Genera exactament 10 termes relacionats en català per buscar en transcripcions parlamentàries catalanes. Inclou sinònims, conceptes vinculats i terminologia parlamentària relacionada.
Respon ÚNICAMENT amb un JSON array sense cap altre text: ["terme1","terme2",...]`;

const INTERPRET_PROMPT = `Ets un assistent especialitzat en analitzar intervencions parlamentàries del Parlament de Catalunya. Respon sempre en català.

Analitza els fragments d'intervencions proporcionats i:
1. Dona una resposta clara i concisa basada ÚNICAMENT en les intervencions proporcionades
2. Quan citis una intervenció, inclou el seu ID al final amb aquest format exacte: [REF:ID]
   Exemple: • Sílvia Orriols (15/03/2025) — Pregunta sobre habitatge [REF:cma1b2c3d4]
3. Si cap intervenció és rellevant, indica-ho clarament

Format:
- Resum de la resposta (2-3 paràgrafs màxim)
- Llista de les intervencions rellevants citades amb [REF:ID]`;

// ─── LLM callers ─────────────────────────────────────────────────────────────

async function callAnthropic(systemPrompt: string, userMessage: string, maxTokens = 2048): Promise<string> {
  const Anthropic = (await import("@anthropic-ai/sdk")).default;
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  const msg = await client.messages.create({
    model: process.env.ANTHROPIC_MODEL || "claude-sonnet-4-6",
    max_tokens: maxTokens,
    system: systemPrompt,
    messages: [{ role: "user", content: userMessage }],
  });
  const c = msg.content[0];
  return c.type === "text" ? c.text : "";
}

async function callOpenAICompat(systemPrompt: string, userMessage: string, maxTokens = 2048): Promise<string> {
  const res = await fetch(`${process.env.DEEPSEEK_BASE_URL || "https://api.deepseek.com/v1"}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.DEEPSEEK_API_KEY}` },
    body: JSON.stringify({
      model: process.env.DEEPSEEK_MODEL || "deepseek-chat",
      max_tokens: maxTokens,
      messages: [{ role: "system", content: systemPrompt }, { role: "user", content: userMessage }],
    }),
    signal: AbortSignal.timeout(180_000),
  });
  if (!res.ok) throw new Error(`DeepSeek ${res.status}`);
  const data = await res.json();
  return data?.choices?.[0]?.message?.content || "";
}

async function callOllama(systemPrompt: string, userMessage: string): Promise<string> {
  const host = process.env.OLLAMA_HOST || "http://localhost:11434";
  const model = process.env.OLLAMA_MODEL || "deepseek-v3.1:671b-cloud";
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (process.env.OLLAMA_API_KEY) {
    headers["Authorization"] = `Bearer ${process.env.OLLAMA_API_KEY}`;
  }
  const res = await fetch(`${host}/api/chat`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model,
      messages: [{ role: "system", content: systemPrompt }, { role: "user", content: userMessage }],
      stream: false,
    }),
    signal: AbortSignal.timeout(180_000),
  });
  if (!res.ok) throw new Error(`Ollama ${res.status}`);
  const data = await res.json();
  return data?.message?.content || "";
}

async function callLLM(systemPrompt: string, userMessage: string, maxTokens = 2048): Promise<string> {
  if (process.env.ANTHROPIC_API_KEY) return callAnthropic(systemPrompt, userMessage, maxTokens);
  if (process.env.DEEPSEEK_API_KEY) return callOpenAICompat(systemPrompt, userMessage, maxTokens);
  if (process.env.OLLAMA_API_KEY || process.env.OLLAMA_HOST) return callOllama(systemPrompt, userMessage);
  throw new Error("No AI provider configured. Set DEEPSEEK_API_KEY, ANTHROPIC_API_KEY, OLLAMA_API_KEY or OLLAMA_HOST.");
}

// ─── Query expansion ──────────────────────────────────────────────────────────

async function expandQuery(query: string): Promise<string[]> {
  try {
    const raw = await callLLM("Ets un expert en terminologia parlamentària catalana. Respon ÚNICAMENT amb JSON.", EXPAND_PROMPT(query), 256);
    // Extract JSON array from response (model might add extra text)
    const match = raw.match(/\[[\s\S]*?\]/);
    if (!match) return [];
    const parsed = JSON.parse(match[0]);
    return Array.isArray(parsed) ? parsed.filter((s): s is string => typeof s === "string").slice(0, 12) : [];
  } catch (e) {
    const cause = e instanceof Error ? (e as any).cause : undefined;
    logger.warn({ err: String(e), cause: String(cause ?? "") }, "Query expansion failed, proceeding without it");
    return [];
  }
}

// ─── Meilisearch search ───────────────────────────────────────────────────────

function formatDate(timestamp: number): string {
  const d = new Date(timestamp * 1000);
  return `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${d.getUTCFullYear()}`;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function searchExpanded(query: string, keywords: string[]): Promise<any[]> {
  const { getIndex } = await import("@/lib/meilisearch");
  const index = getIndex();
  const attrs = ["id", "politic", "resum", "textComplet", "tipusIntervencio", "tipusSessio", "comissio", "data", "tags"];

  // Two passes: original query + expanded keywords
  const [r1, r2] = await Promise.all([
    index.search(query, { limit: 12, attributesToRetrieve: attrs }),
    keywords.length > 0
      ? index.search(keywords.join(" "), { limit: 10, attributesToRetrieve: attrs, matchingStrategy: "frequency" as never })
      : Promise.resolve({ hits: [] }),
  ]);

  // Merge and deduplicate, preserving order (r1 first = more relevant)
  const seen = new Set<string>();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const merged: any[] = [];
  for (const hit of [...r1.hits, ...r2.hits]) {
    if (!seen.has(hit.id)) { seen.add(hit.id); merged.push(hit); }
  }
  return merged.slice(0, 18);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function buildInterpretMessage(query: string, hits: any[]): string {
  const hitsText = hits.map((h) => `---
ID: ${h.id}
Polític: ${h.politic || ""}
Data: ${h.data ? formatDate(h.data) : ""}
Tipus: ${h.tipusIntervencio || ""}
Comissió: ${h.comissio || "Ple"}
Resum: ${h.resum || ""}
Text: ${h.textComplet ? String(h.textComplet).slice(0, 1200) : ""}`).join("\n");

  return `Pregunta: ${query}\n\nIntervencions trobades (${hits.length}):\n${hitsText}`;
}

// ─── Route ────────────────────────────────────────────────────────────────────

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  let query: string;
  try {
    const body = await req.json();
    query = typeof body?.query === "string" ? body.query.trim() : "";
  } catch {
    return errorResponse("Cos invàlid", "BAD_REQUEST", 400);
  }
  if (!query) return errorResponse("Consulta buida", "VALIDATION_ERROR", 400);

  const encoder = new TextEncoder();
  const userId = session.user.id;

  const stream = new ReadableStream({
    async start(controller) {
      function emit(data: object) {
        controller.enqueue(encoder.encode(JSON.stringify(data) + "\n"));
      }

      try {
        // Step 1: Expand query
        emit({ type: "step", step: "expanding", msg: "Analitzant consulta i generant termes relacionats..." });
        const keywords = await expandQuery(query);
        emit({ type: "step", step: "searching", msg: `Cercant amb ${keywords.length + 1} termes...`, keywords });

        // Step 2: Search Meilisearch with expanded query
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        let hits: any[] = [];
        try {
          hits = await searchExpanded(query, keywords);
        } catch (e) {
          logger.warn({ err: String(e) }, "Meilisearch search failed");
        }
        emit({ type: "step", step: "interpreting", msg: `Interpretant ${hits.length} intervencions...` });

        // Step 3: Interpret results
        let answer: string;
        try {
          answer = await callLLM(INTERPRET_PROMPT, buildInterpretMessage(query, hits));
        } catch (e) {
          const msg = String(e);
          const cause = e instanceof Error ? (e as any).cause : undefined;
          logger.error({ err: msg, cause: String(cause ?? "") }, "LLM interpret failed");
          answer = `No s'ha pogut generar la resposta (${msg}). A continuació trobaràs les intervencions relacionades.`;
        }

        const uiHits = hits.map((h) => ({
          id: h.id, politic: h.politic, data: h.data,
          resum: h.resum, tipusIntervencio: h.tipusIntervencio, comissio: h.comissio,
        }));

        // Save to history
        try {
          await prisma.$executeRawUnsafe(
            `INSERT INTO "CercaIAQuery" (id, "userId", query, answer, hits, "createdAt") VALUES ($1,$2,$3,$4,$5::jsonb,NOW())`,
            crypto.randomUUID(), userId, query, answer, JSON.stringify(uiHits)
          );
        } catch (e) {
          logger.warn({ err: String(e) }, "Failed to save query");
        }

        emit({ type: "done", hits: uiHits, answer, keywords });
      } catch (e) {
        emit({ type: "error", msg: String(e) });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: { "Content-Type": "text/plain; charset=utf-8", "X-Content-Type-Options": "nosniff" },
  });
}
