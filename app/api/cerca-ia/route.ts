import { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { errorResponse } from "@/lib/api-utils";
import { logger } from "@/lib/logger";
import { prisma } from "@/lib/prisma";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { generateEmbedding } from "@/lib/embeddings";

// ─── Prompts ──────────────────────────────────────────────────────────────────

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
  if (process.env.OLLAMA_API_KEY) headers["Authorization"] = `Bearer ${process.env.OLLAMA_API_KEY}`;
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

// ─── Vector math ──────────────────────────────────────────────────────────────

function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0, normA = 0, normB = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

// ─── Search strategies ────────────────────────────────────────────────────────

const RETRIEVAL_ATTRS = ["id", "politic", "resum", "textComplet", "tipusIntervencio", "tipusSessio", "comissio", "data", "tags"];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function meilisearchSearch(query: string, limit: number): Promise<any[]> {
  const { getIndex } = await import("@/lib/meilisearch");
  const index = getIndex();
  const result = await index.search(query, { limit, attributesToRetrieve: RETRIEVAL_ATTRS });
  return result.hits;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function hybridSearch(query: string, queryEmbedding: number[] | null): Promise<{ hits: any[]; mode: string }> {
  const CANDIDATE_LIMIT = 60;
  const FINAL_LIMIT = 20;

  // ── Path A: Meilisearch candidates + embedding re-ranking ─────────────────
  let meilisearchHits: unknown[] = [];
  let meilisearchOk = false;
  try {
    meilisearchHits = await meilisearchSearch(query, CANDIDATE_LIMIT);
    meilisearchOk = true;
  } catch (e) {
    logger.warn({ err: String(e) }, "Meilisearch unavailable, falling back to semantic-only");
  }

  if (meilisearchOk && queryEmbedding) {
    // Fetch embeddings for candidates in a single query
    const ids = (meilisearchHits as Array<{ id: string }>).map((h) => h.id);
    const embRows = await prisma.intervencio.findMany({
      where: { id: { in: ids }, embeddingAt: { not: null } },
      select: { id: true, embedding: true },
    });
    const embMap = new Map(
      embRows.map((r) => [r.id, r.embedding as number[]])
    );

    const n = meilisearchHits.length;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const scored = (meilisearchHits as any[]).map((hit, i) => {
      const emb = embMap.get(hit.id);
      const rankScore = 1 - i / n; // 1.0 → 0.0
      const semanticScore = emb ? cosineSimilarity(queryEmbedding, emb) : 0;
      // Hits with embeddings: hybrid; without: rank only (weighted lower)
      const score = emb
        ? 0.35 * rankScore + 0.65 * semanticScore
        : 0.35 * rankScore * 0.5; // penalise hits without embeddings
      return { ...hit, _score: score, _semantic: semanticScore };
    });

    scored.sort((a, b) => b._score - a._score);
    return { hits: scored.slice(0, FINAL_LIMIT), mode: "hybrid" };
  }

  // ── Path B: Pure semantic search (no Meilisearch) ─────────────────────────
  if (queryEmbedding) {
    const rows = await prisma.intervencio.findMany({
      where: { embeddingAt: { not: null } },
      select: {
        id: true,
        politic: true,
        data: true,
        tipusIntervencio: true,
        tipusSessio: true,
        resum: true,
        textComplet: true,
        embedding: true,
        comissio: { select: { nom: true } },
      },
    });

    const scored = rows
      .map((row) => ({
        ...row,
        comissio: row.comissio?.nom ?? null,
        _score: cosineSimilarity(queryEmbedding, row.embedding as number[]),
      }))
      .sort((a, b) => b._score - a._score)
      .slice(0, FINAL_LIMIT);

    return { hits: scored, mode: "semantic" };
  }

  // ── Path C: Meilisearch only (no embeddings) ──────────────────────────────
  if (meilisearchOk) {
    return { hits: (meilisearchHits as unknown[]).slice(0, FINAL_LIMIT) as never[], mode: "keyword" };
  }

  return { hits: [], mode: "none" };
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatDate(timestamp: number): string {
  const d = new Date(timestamp * 1000);
  return `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${d.getUTCFullYear()}`;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function buildInterpretMessage(query: string, hits: any[]): string {
  const hitsText = hits
    .map((h) => {
      const dateStr = h.data
        ? typeof h.data === "number"
          ? formatDate(h.data)
          : new Date(h.data).toLocaleDateString("ca-ES")
        : "";
      return `---
ID: ${h.id}
Polític: ${h.politic || ""}
Data: ${dateStr}
Tipus: ${h.tipusIntervencio || ""}
Comissió: ${typeof h.comissio === "string" ? h.comissio : h.comissio?.nom || "Ple"}
Resum: ${h.resum || ""}
Text: ${h.textComplet ? String(h.textComplet).slice(0, 1800) : ""}`;
    })
    .join("\n");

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

  const ip = getClientIp(req);
  const ua = getUserAgent(req);
  const encoder = new TextEncoder();
  const userId = session.user.id;

  const stream = new ReadableStream({
    async start(controller) {
      function emit(data: object) {
        controller.enqueue(encoder.encode(JSON.stringify(data) + "\n"));
      }

      try {
        // Step 1: Generate query embedding + check embedding coverage (parallel)
        emit({ type: "step", step: "embedding", msg: "Generant embedding semàntic de la consulta..." });

        const [queryEmbedding, embeddingCount] = await Promise.all([
          generateEmbedding(query).catch((e) => {
            logger.warn({ err: String(e) }, "Query embedding failed, falling back to keyword search");
            return null;
          }),
          prisma.intervencio.count({ where: { embeddingAt: { not: null } } }),
        ]);

        const hasEmbeddings = embeddingCount > 0;
        const useEmbeddings = queryEmbedding !== null && hasEmbeddings;

        emit({
          type: "step",
          step: "searching",
          msg: useEmbeddings
            ? `Cerca híbrida semàntica + full-text (${embeddingCount} intervencions indexades)...`
            : "Cerca full-text (embeddings no disponibles)...",
        });

        // Step 2: Hybrid search (Meilisearch candidates + embedding re-ranking)
        const { hits, mode } = await hybridSearch(query, queryEmbedding);

        emit({
          type: "step",
          step: "interpreting",
          msg: `Interpretant ${hits.length} intervencions (mode: ${mode})...`,
        });

        // Step 3: LLM interpretation
        let answer: string;
        try {
          answer = await callLLM(INTERPRET_PROMPT, buildInterpretMessage(query, hits));
        } catch (e) {
          const msg = String(e);
          const cause = e instanceof Error ? (e as { cause?: unknown }).cause : undefined;
          logger.error({ err: msg, cause: String(cause ?? "") }, "LLM interpret failed");
          answer = `No s'ha pogut generar la resposta (${msg}). A continuació trobaràs les intervencions relacionades.`;
        }

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const uiHits = hits.map((h: any) => ({
          id: h.id,
          politic: h.politic,
          data: h.data,
          resum: h.resum,
          tipusIntervencio: h.tipusIntervencio,
          comissio: typeof h.comissio === "string" ? h.comissio : h.comissio?.nom ?? null,
          score: h._score ?? null,
          semanticScore: h._semantic ?? null,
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

        await audit({
          userId: session.user.id,
          userEmail: session.user.email,
          action: "CERCA_IA_SEARCH",
          resource: "Cerca",
          details: { query, hitsCount: uiHits.length, mode, embeddingCount, useEmbeddings },
          outcome: "SUCCESS",
          severity: "INFO",
          ipAddress: ip,
          userAgent: ua,
        });

        emit({ type: "done", hits: uiHits, answer, mode });
      } catch (e) {
        await audit({
          userId: session.user.id,
          userEmail: session.user.email,
          action: "CERCA_IA_SEARCH",
          resource: "Cerca",
          details: { query, error: String(e) },
          outcome: "ERROR",
          severity: "ERROR",
          ipAddress: ip,
          userAgent: ua,
        });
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
