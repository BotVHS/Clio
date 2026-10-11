import { NextRequest } from "next/server";
import { errorResponse } from "@/lib/api-utils";
import { logger } from "@/lib/logger";
import { prisma } from "@/lib/prisma";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { generateEmbedding } from "@/lib/embeddings";
import { checkPermission } from "@/lib/api-permissions";

// ─── Prompts ──────────────────────────────────────────────────────────────────

/** Fast query analysis — returns JSON only, 400 tokens max. */
const UNDERSTAND_PROMPT = `Ets un analitzador de consultes per a una base de dades d'intervencions parlamentàries del Parlament de Catalunya. Respon ÚNICAMENT amb un objecte JSON vàlid, sense cap text addicional.

Analitza la consulta i retorna:
- "searchQuery": paraules clau optimitzades per a cerca full-text en català (màxim 12 paraules, no frases, no signes de puntuació)
- "semanticQuery": descripció semàntica de la consulta per a cerca vectorial (1-2 frases en català, amplia amb sinònims i conceptes relacionats)
- "politics": array de cognoms o noms de polítics mencionats explícitament (buit si cap)
- "topics": array de temes principals (màxim 6 paraules clau temàtiques)
- "intent": resum d'una frase de l'objectiu de la cerca

Exemple:
Consulta: "Quan ha parlat l'Orriols de sanitat?"
{"searchQuery":"Orriols salut sanitat sistema sanitari hospital medicaments atenció primària","semanticQuery":"Intervencions de Sílvia Orriols sobre política sanitària, sistema de salut públic, hospitals, medicaments i atenció primària al Parlament de Catalunya","politics":["Orriols"],"topics":["sanitat","salut","hospital"],"intent":"Trobar intervencions d'Orriols sobre sanitat"}`;

const INTERPRET_PROMPT = `Ets un assessor d'ALIANÇA CATALANA que respon a militants i diputats del partit. Els documents que reps SEMPRE són intervencions o propostes NOSTRES (Sílvia Orriols, Rosa Maria Soberana...). Respon sempre en català.

REGLES OBLIGATÒRIES:
1. Primera persona del plural: "defensem", "hem dit", "la nostra posició és". Ets del partit, no un analista extern.
2. NOMÉS la nostra posició. No esmentis mai altres partits (Comuns, CUP, PSC, Junts, ERC, PP, Vox...) ni què opinen ells, encara que ho sàpigues — no interessa.
3. BREU I DIRECTE: 1 paràgraf curt (màxim 3-4 frases). Sense títols, sense seccions, sense llistat final de documents a part.
4. Cita cada document amb [REF:ID] enganxat just després de l'afirmació que en surt (no al final de tot).
5. Si els documents proporcionats no toquen el tema, digues-ho en una sola frase breu.
6. Basa't ÚNICAMENT en els documents proporcionats, no inventis.`;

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
    signal: AbortSignal.timeout(60_000),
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
    signal: AbortSignal.timeout(60_000),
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

// ─── Query understanding ──────────────────────────────────────────────────────

interface QueryUnderstanding {
  searchQuery: string;    // Optimized keywords for Meilisearch
  semanticQuery: string;  // Expanded semantic description for embedding
  politics: string[];     // Politicians detected
  topics: string[];       // Topics detected
  intent: string;         // One-sentence intent summary
}

async function understandQuery(query: string): Promise<QueryUnderstanding> {
  const fallback: QueryUnderstanding = {
    searchQuery: query,
    semanticQuery: query,
    politics: [],
    topics: [],
    intent: query,
  };

  try {
    const raw = await callLLM(UNDERSTAND_PROMPT, query, 400);
    const jsonMatch = raw.match(/\{[\s\S]+\}/);
    if (!jsonMatch) return fallback;
    const parsed = JSON.parse(jsonMatch[0]);
    return {
      searchQuery:   typeof parsed.searchQuery   === "string" ? parsed.searchQuery.trim()   : query,
      semanticQuery: typeof parsed.semanticQuery === "string" ? parsed.semanticQuery.trim() : query,
      politics: Array.isArray(parsed.politics) ? parsed.politics.filter((p: unknown) => typeof p === "string") : [],
      topics:   Array.isArray(parsed.topics)   ? parsed.topics.filter((t: unknown) => typeof t === "string").slice(0, 6) : [],
      intent:   typeof parsed.intent === "string" ? parsed.intent.trim() : query,
    };
  } catch (e) {
    logger.warn({ err: String(e) }, "Query understanding failed, using original query");
    return fallback;
  }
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

type ForceMode = "auto" | "semantic" | "keyword";

const CANDIDATE_LIMIT = 100;
const FINAL_LIMIT     = 50;

const RETRIEVAL_ATTRS = ["id", "politic", "resum", "textComplet", "tipusIntervencio", "tipusSessio", "comissio", "data", "tags"];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function meilisearchSearch(query: string, limit: number): Promise<any[]> {
  const { getIndex } = await import("@/lib/meilisearch");
  const index = getIndex();
  const result = await index.search(query, { limit, attributesToRetrieve: RETRIEVAL_ATTRS });
  return result.hits;
}

/** Hit de Meilisearch o de la cerca semàntica: sempre amb `id`, la resta de camps varia per font. */
type HitCerca = { id: string } & Record<string, unknown>;

async function hybridSearch(
  searchQuery: string,
  queryEmbedding: number[] | null,
  forceMode: ForceMode = "auto"
): Promise<{ hits: HitCerca[]; mode: string }> {

  // ── Forced keyword-only ───────────────────────────────────────────────────
  if (forceMode === "keyword") {
    try {
      const hits = await meilisearchSearch(searchQuery, FINAL_LIMIT);
      return { hits, mode: "keyword" };
    } catch {
      return { hits: [], mode: "none" };
    }
  }

  // ── Forced semantic-only ──────────────────────────────────────────────────
  if (forceMode === "semantic" && queryEmbedding) {
    const [intervRows, prRows] = await Promise.all([
      prisma.intervencio.findMany({
        where: { embeddingAt: { not: null } },
        select: { id: true, politic: true, data: true, tipusIntervencio: true, tipusSessio: true, resum: true, textComplet: true, embedding: true, comissio: { select: { nom: true } } },
      }),
      prisma.propostaResolucio.findMany({
        where: { embeddingAt: { not: null } },
        select: { id: true, titol: true, data: true, estat: true, resum: true, contingut: true, embedding: true },
      }),
    ]);
    const allRows = [
      ...intervRows.map((r) => ({ id: r.id, politic: r.politic, titol: null, data: r.data, tipusIntervencio: r.tipusIntervencio, tipusSessio: r.tipusSessio, resum: r.resum, textComplet: r.textComplet, comissio: r.comissio?.nom ?? null, docType: "intervencio", embedding: r.embedding, estat: null })),
      ...prRows.map((r) => ({ id: r.id, politic: null, titol: r.titol, data: r.data, tipusIntervencio: null, tipusSessio: null, resum: r.resum, textComplet: r.contingut, comissio: null, docType: "proposta_resolucio", embedding: r.embedding, estat: r.estat })),
    ];
    const scored = allRows
      .map((row) => ({ ...row, _score: cosineSimilarity(queryEmbedding, row.embedding as number[]) }))
      .sort((a, b) => b._score - a._score)
      .slice(0, FINAL_LIMIT);
    return { hits: scored, mode: "semantic" };
  }

  // ── Path A: Meilisearch candidates + embedding re-ranking ─────────────────
  let meilisearchHits: unknown[] = [];
  let meilisearchOk = false;
  try {
    meilisearchHits = await meilisearchSearch(searchQuery, CANDIDATE_LIMIT);
    meilisearchOk = true;
  } catch (e) {
    logger.warn({ err: String(e) }, "Meilisearch unavailable, falling back to semantic-only");
  }

  if (meilisearchOk && queryEmbedding) {
    const ids = (meilisearchHits as Array<{ id: string; docType?: string }>).map((h) => h.id);
    const [embRows, prEmbRows] = await Promise.all([
      prisma.intervencio.findMany({ where: { id: { in: ids }, embeddingAt: { not: null } }, select: { id: true, embedding: true } }),
      prisma.propostaResolucio.findMany({ where: { id: { in: ids }, embeddingAt: { not: null } }, select: { id: true, embedding: true } }),
    ]);
    const embMap = new Map([
      ...embRows.map((r) => [r.id, r.embedding as number[]] as [string, number[]]),
      ...prEmbRows.map((r) => [r.id, r.embedding as number[]] as [string, number[]]),
    ]);;

    const n = meilisearchHits.length;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const scored = (meilisearchHits as any[]).map((hit, i) => {
      const emb = embMap.get(hit.id);
      const rankScore = 1 - i / n;
      const semanticScore = emb ? cosineSimilarity(queryEmbedding, emb) : 0;
      const score = emb
        ? 0.35 * rankScore + 0.65 * semanticScore
        : 0.35 * rankScore * 0.5;
      return { ...hit, _score: score, _semantic: semanticScore };
    });

    scored.sort((a, b) => b._score - a._score);
    return { hits: scored.slice(0, FINAL_LIMIT), mode: "hybrid" };
  }

  // ── Path B: Pure semantic (no Meilisearch) ────────────────────────────────
  if (queryEmbedding) {
    const [intervRows, prRows] = await Promise.all([
      prisma.intervencio.findMany({
        where: { embeddingAt: { not: null } },
        select: { id: true, politic: true, data: true, tipusIntervencio: true, tipusSessio: true, resum: true, textComplet: true, embedding: true, comissio: { select: { nom: true } } },
      }),
      prisma.propostaResolucio.findMany({
        where: { embeddingAt: { not: null } },
        select: { id: true, titol: true, data: true, estat: true, resum: true, contingut: true, embedding: true },
      }),
    ]);
    const allRows = [
      ...intervRows.map((r) => ({ id: r.id, politic: r.politic, titol: null, data: r.data, tipusIntervencio: r.tipusIntervencio, tipusSessio: r.tipusSessio, resum: r.resum, textComplet: r.textComplet, comissio: r.comissio?.nom ?? null, docType: "intervencio", embedding: r.embedding, estat: null })),
      ...prRows.map((r) => ({ id: r.id, politic: null, titol: r.titol, data: r.data, tipusIntervencio: null, tipusSessio: null, resum: r.resum, textComplet: r.contingut, comissio: null, docType: "proposta_resolucio", embedding: r.embedding, estat: r.estat })),
    ];
    const scored = allRows
      .map((row) => ({ ...row, _score: cosineSimilarity(queryEmbedding, row.embedding as number[]) }))
      .sort((a, b) => b._score - a._score)
      .slice(0, FINAL_LIMIT);
    return { hits: scored, mode: "semantic" };
  }

  // ── Path C: Meilisearch only ──────────────────────────────────────────────
  if (meilisearchOk) {
    return { hits: (meilisearchHits as unknown[]).slice(0, FINAL_LIMIT) as never[], mode: "keyword" };
  }

  return { hits: [], mode: "none" };
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Joins words split across line-break hyphens (PDF extraction artifact). */
function dehyphenate(text: string): string {
  return text.replace(/(\w)-\s*[\r\n]+\s*(\w)/g, "$1$2");
}

function formatDate(timestamp: number): string {
  const d = new Date(timestamp * 1000);
  return `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${d.getUTCFullYear()}`;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function buildInterpretMessage(query: string, understanding: QueryUnderstanding, hits: any[]): string {
  const hitsText = hits
    .map((h) => {
      const dateStr = h.data
        ? typeof h.data === "number" ? formatDate(h.data) : new Date(h.data).toLocaleDateString("ca-ES")
        : "";
      const isPR = h.docType === "proposta_resolucio";
      const cleanText = (h.textComplet || h.contingut) ? dehyphenate(String(h.textComplet || h.contingut)).slice(0, 3000) : "";
      if (isPR) {
        return `---
ID: ${h.id}
Tipus: Proposta de Resolució
Títol: ${h.titol || ""}
Número: ${h.numero || ""}
Data: ${dateStr}
Estat: ${h.estat || ""}
Resum: ${h.resum || ""}
Text: ${cleanText}`;
      }
      return `---
ID: ${h.id}
Tipus: Intervenció
Polític: ${h.politic || ""}
Data: ${dateStr}
Tipus intervenció: ${h.tipusIntervencio || ""}
Comissió: ${typeof h.comissio === "string" ? h.comissio : h.comissio?.nom || "Ple"}
Resum: ${h.resum || ""}
Text: ${cleanText}`;
    })
    .join("\n");

  const context = understanding.intent !== query
    ? `Pregunta original: ${query}\nIntenció detectada: ${understanding.intent}`
    : `Pregunta: ${query}`;

  return `${context}\n\nIntervencions trobades (${hits.length}):\n${hitsText}`;
}

/**
 * Prisma fallback: searches textComplet using the last 6 chars of each significant
 * query word (length >= 7). This catches hyphenated PDF tokens — e.g. the query
 * word "lendakari" produces suffix "dakari" which matches the stored "le-\nhendakari"
 * (since "hendakari" contains "dakari"). Returns hits not already in `existingIds`.
 */
async function prismaFallbackCandidates(
  words: string[],
  existingIds: Set<string>,
  limit: number,
// eslint-disable-next-line @typescript-eslint/no-explicit-any
): Promise<any[]> {
  const suffixes = words
    .filter((w) => w.length >= 7)
    .map((w) => w.slice(-6));
  if (suffixes.length === 0) return [];

  const rows = await prisma.intervencio.findMany({
    where: {
      id: { notIn: Array.from(existingIds) },
      OR: suffixes.map((s) => ({
        textComplet: { contains: s, mode: "insensitive" as const },
      })),
    },
    select: {
      id: true, politic: true, data: true, tipusIntervencio: true,
      tipusSessio: true, resum: true, textComplet: true,
      comissio: { select: { nom: true } },
    },
    orderBy: { data: "desc" },
    take: limit,
  });

  return rows.map((r) => ({
    ...r,
    comissio: r.comissio?.nom ?? null,
    data: Math.floor(r.data.getTime() / 1000),
    _score: 0,
  }));
}

// ─── Route ────────────────────────────────────────────────────────────────────

export async function POST(req: NextRequest) {
  const perm = await checkPermission("cerca-ia", "VIEW");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  let query: string;
  let forceMode: ForceMode = "auto";
  try {
    const body = await req.json();
    query = typeof body?.query === "string" ? body.query.trim() : "";
    if (["auto", "semantic", "keyword"].includes(body?.forceMode)) {
      forceMode = body.forceMode as ForceMode;
    }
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
        // ── Step 1: Understand the query ─────────────────────────────────────
        emit({ type: "step", step: "understanding", msg: "Entenent la consulta..." });

        const understanding = await understandQuery(query);

        emit({
          type: "understood",
          intent:      understanding.intent,
          topics:      understanding.topics,
          politics:    understanding.politics,
          searchQuery: understanding.searchQuery,
        });

        // ── Step 2: Embedding (parallel with coverage count) ──────────────────
        emit({
          type: "step",
          step: "embedding",
          msg: `Generant embedding semàntic${understanding.topics.length > 0 ? ` (${understanding.topics.slice(0, 3).join(", ")})` : ""}...`,
        });

        const [queryEmbedding, embeddingCount] = await Promise.all([
          forceMode === "keyword"
            ? Promise.resolve(null)
            : generateEmbedding(understanding.semanticQuery).catch((e) => {
                logger.warn({ err: String(e) }, "Query embedding failed, falling back to keyword search");
                return null;
              }),
          Promise.all([
            prisma.intervencio.count({ where: { embeddingAt: { not: null } } }),
            prisma.propostaResolucio.count({ where: { embeddingAt: { not: null } } }),
          ]).then(([a, b]) => a + b),
        ]);

        const useEmbeddings = queryEmbedding !== null && embeddingCount > 0;

        emit({
          type: "step",
          step: "searching",
          msg: useEmbeddings
            ? `Cerca híbrida semàntica + full-text (${embeddingCount} indexades)...`
            : "Cerca full-text (embeddings no disponibles)...",
        });

        // ── Step 3: Hybrid search using enriched queries ──────────────────────
        const { hits, mode } = await hybridSearch(understanding.searchQuery, queryEmbedding, forceMode);

        // Prisma fallback: catches terms missed by Meilisearch due to PDF line-break
        // hyphenation (e.g. "lendakari" → stored as "le-\nhendakari" → not tokenized).
        if (forceMode !== "keyword") {
          const rawWords = query.split(/\s+/);
          const existingIds = new Set(hits.map((h: { id: string }) => h.id));
          const extras = await prismaFallbackCandidates(rawWords, existingIds, 10).catch(() => []);
          hits.push(...extras);
        }

        emit({
          type: "step",
          step: "interpreting",
          msg: `Interpretant ${hits.length} intervencions (mode: ${mode})...`,
        });

        // ── Step 4: LLM interpretation ────────────────────────────────────────
        let answer: string;
        try {
          answer = await callLLM(INTERPRET_PROMPT, buildInterpretMessage(query, understanding, hits));
        } catch (e) {
          const msg = String(e);
          logger.error({ err: msg }, "LLM interpret failed");
          answer = `No s'ha pogut generar la resposta (${msg}). A continuació trobaràs les intervencions relacionades.`;
        }

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const uiHits = hits.map((h: any) => ({
          id: h.id,
          docType: h.docType ?? "intervencio",
          politic: h.politic ?? null,
          titol: h.titol ?? null,
          data: h.data,
          resum: h.resum,
          tipusIntervencio: h.tipusIntervencio ?? null,
          comissio: typeof h.comissio === "string" ? h.comissio : h.comissio?.nom ?? null,
          estat: h.estat ?? null,
          score: h._score ?? null,
          semanticScore: h._semantic ?? null,
        }));

        // Save to history
        try {
          await prisma.cercaIAQuery.create({
            data: {
              id: crypto.randomUUID(),
              userId,
              query,
              answer,
              hits: uiHits as import("@prisma/client").Prisma.InputJsonValue,
            },
          });
        } catch (e) {
          logger.warn({ err: String(e) }, "Failed to save query");
        }

        await audit({
          userId: session.user.id,
          userEmail: session.user.email,
          action: "CERCA_IA_SEARCH",
          resource: "Cerca",
          details: { query, hitsCount: uiHits.length, mode, embeddingCount, useEmbeddings, understanding },
          outcome: "SUCCESS",
          severity: "INFO",
          ipAddress: ip,
          userAgent: ua,
        });

        emit({ type: "done", hits: uiHits, answer, mode, understanding });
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
