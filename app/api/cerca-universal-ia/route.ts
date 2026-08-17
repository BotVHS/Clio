import { NextRequest } from "next/server";
import { errorResponse } from "@/lib/api-utils";
import { logger } from "@/lib/logger";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { generateEmbedding } from "@/lib/embeddings";
import { hasPermission } from "@/lib/permissions";
import { cosineSimilarity } from "@/lib/vector-math";
import { callLLM } from "@/lib/cerca-ia-core";

// ─── Cerca IA universal ────────────────────────────────────────────────────────
// Versió de "Cerca IA" (app/api/cerca-ia/route.ts) que amplia l'abast a totes
// les fonts documentals pròpies: intervencions, propostes de resolució i base
// de coneixement (programes electorals, programa marc, notes de premsa). Pensada
// per a la pestanya "Cerca IA" dins /cerca-universal.

// ─── Prompts ──────────────────────────────────────────────────────────────────

const UNDERSTAND_PROMPT = `Ets un analitzador de consultes per a una base documental d'ALIANÇA CATALANA: intervencions parlamentàries, propostes de resolució i documents de la base de coneixement (programes electorals, programa marc, notes de premsa). Respon ÚNICAMENT amb un objecte JSON vàlid, sense cap text addicional.

Analitza la consulta i retorna:
- "searchQuery": paraules clau optimitzades per a cerca full-text en català (màxim 12 paraules, no frases, no signes de puntuació)
- "semanticQuery": descripció semàntica de la consulta per a cerca vectorial (1-2 frases en català, amplia amb sinònims i conceptes relacionats)
- "politics": array de cognoms o noms de polítics mencionats explícitament (buit si cap)
- "topics": array de temes principals (màxim 6 paraules clau temàtiques)
- "intent": resum d'una frase de l'objectiu de la cerca

Exemple:
Consulta: "Que opinem de la sanitat?"
{"searchQuery":"sanitat salut sistema sanitari hospital medicaments atenció primària","semanticQuery":"Posició sobre política sanitària, sistema de salut públic, hospitals, medicaments i atenció primària","politics":[],"topics":["sanitat","salut","hospital"],"intent":"Trobar la nostra posició sobre sanitat"}`;

const INTERPRET_PROMPT = `Ets un assessor d'ALIANÇA CATALANA que respon a militants i diputats del partit. Els documents que reps SEMPRE són NOSTRES: intervencions o propostes de resolució (Sílvia Orriols, Rosa Maria Soberana...) o documents interns de la nostra base de coneixement (programa electoral, programa marc, notes de premsa). Respon sempre en català.

REGLES OBLIGATÒRIES:
1. Primera persona del plural: "defensem", "hem dit", "la nostra posició és". Ets del partit, no un analista extern.
2. NOMÉS la nostra posició. No esmentis mai altres partits (Comuns, CUP, PSC, Junts, ERC, PP, Vox...) ni què opinen ells, encara que ho sàpigues — no interessa.
3. BREU I DIRECTE: 1 paràgraf curt (màxim 3-4 frases). Sense títols, sense seccions, sense llistat final de documents a part.
4. Cita cada document amb [REF:ID] enganxat just després de l'afirmació que en surt (no al final de tot).
5. Si els documents proporcionats no toquen el tema, digues-ho en una sola frase breu.
6. Basa't ÚNICAMENT en els documents proporcionats, no inventis.`;

// ─── Cerca híbrida: intervencions + propostes de resolució ───────────────────

const CANDIDATE_LIMIT = 100;
const FINAL_LIMIT = 50;
const CONEIXEMENT_LIMIT = 15;
const CONEIXEMENT_MIN_SCORE = 0.25;

const RETRIEVAL_ATTRS = ["id", "politic", "resum", "textComplet", "tipusIntervencio", "tipusSessio", "comissio", "data", "tags"];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function meilisearchSearch(query: string, limit: number): Promise<any[]> {
  const { getIndex } = await import("@/lib/meilisearch");
  const index = getIndex();
  const result = await index.search(query, { limit, attributesToRetrieve: RETRIEVAL_ATTRS });
  return result.hits;
}

async function hybridSearchIntervPropostes(
  searchQuery: string,
  queryEmbedding: number[] | null,
  canInterv: boolean,
  canPropostes: boolean
// eslint-disable-next-line @typescript-eslint/no-explicit-any
): Promise<{ hits: any[]; mode: string }> {
  if (!canInterv && !canPropostes) return { hits: [], mode: "none" };

  let meilisearchHits: unknown[] = [];
  let meilisearchOk = false;
  try {
    meilisearchHits = await meilisearchSearch(searchQuery, CANDIDATE_LIMIT);
    meilisearchOk = true;
  } catch (e) {
    logger.warn({ err: String(e) }, "Meilisearch unavailable, falling back to semantic-only");
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  meilisearchHits = (meilisearchHits as any[]).filter((h) =>
    h.docType === "proposta_resolucio" ? canPropostes : canInterv
  );

  if (meilisearchOk && queryEmbedding) {
    const ids = (meilisearchHits as Array<{ id: string; docType?: string }>).map((h) => h.id);
    const [embRows, prEmbRows] = await Promise.all([
      canInterv
        ? prisma.intervencio.findMany({ where: { id: { in: ids }, embeddingAt: { not: null } }, select: { id: true, embedding: true } })
        : Promise.resolve([]),
      canPropostes
        ? prisma.propostaResolucio.findMany({ where: { id: { in: ids }, embeddingAt: { not: null } }, select: { id: true, embedding: true } })
        : Promise.resolve([]),
    ]);
    const embMap = new Map([
      ...embRows.map((r) => [r.id, r.embedding as number[]] as [string, number[]]),
      ...prEmbRows.map((r) => [r.id, r.embedding as number[]] as [string, number[]]),
    ]);

    const n = meilisearchHits.length;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const scored = (meilisearchHits as any[]).map((hit, i) => {
      const emb = embMap.get(hit.id);
      const rankScore = 1 - i / n;
      const semanticScore = emb ? cosineSimilarity(queryEmbedding, emb) : 0;
      const score = emb ? 0.35 * rankScore + 0.65 * semanticScore : 0.35 * rankScore * 0.5;
      return { ...hit, _score: score, _semantic: semanticScore };
    });

    scored.sort((a, b) => b._score - a._score);
    return { hits: scored.slice(0, FINAL_LIMIT), mode: "hybrid" };
  }

  if (queryEmbedding) {
    const [intervRows, prRows] = await Promise.all([
      canInterv
        ? prisma.intervencio.findMany({
            where: { embeddingAt: { not: null } },
            select: { id: true, politic: true, data: true, tipusIntervencio: true, tipusSessio: true, resum: true, textComplet: true, embedding: true, comissio: { select: { nom: true } } },
          })
        : Promise.resolve([]),
      canPropostes
        ? prisma.propostaResolucio.findMany({
            where: { embeddingAt: { not: null } },
            select: { id: true, titol: true, data: true, estat: true, resum: true, contingut: true, embedding: true },
          })
        : Promise.resolve([]),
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

  if (meilisearchOk) {
    return { hits: (meilisearchHits as unknown[]).slice(0, FINAL_LIMIT) as never[], mode: "keyword" };
  }

  return { hits: [], mode: "none" };
}

// ─── Cerca semàntica: base de coneixement ─────────────────────────────────────

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function coneixementSearch(queryEmbedding: number[] | null, canConeixement: boolean): Promise<any[]> {
  if (!canConeixement || !queryEmbedding) return [];
  const rows = await prisma.documentConeixement.findMany({
    where: { embeddingAt: { not: null } },
    select: { id: true, nom: true, tipus: true, contingut: true, createdAt: true, embedding: true },
  });
  return rows
    .map((r) => ({ ...r, _score: cosineSimilarity(queryEmbedding, r.embedding as number[]) }))
    .filter((r) => r._score > CONEIXEMENT_MIN_SCORE)
    .sort((a, b) => b._score - a._score)
    .slice(0, CONEIXEMENT_LIMIT)
    .map((r) => ({
      id: r.id,
      docType: "coneixement" as const,
      titol: r.nom,
      politic: null,
      data: r.createdAt,
      tipusIntervencio: null,
      tipusConeixement: r.tipus,
      comissio: null,
      estat: null,
      resum: null,
      textComplet: r.contingut,
      _score: r._score,
    }));
}

// ─── Cerca semàntica: xarxes socials (posts marcats per a la Base de Coneixement) ──

const POST_SOCIAL_LIMIT = 15;
const POST_SOCIAL_MIN_SCORE = 0.25;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function postSocialSearch(queryEmbedding: number[] | null, canXarxesSocials: boolean): Promise<any[]> {
  if (!canXarxesSocials || !queryEmbedding) return [];
  const rows = await prisma.postSocial.findMany({
    where: { enBaseConeixement: true, embeddingAt: { not: null } },
    select: {
      id: true, textPost: true, resumIA: true, dataPublicacio: true, embedding: true,
      compte: { select: { nom: true, plataforma: true } },
    },
  });
  return rows
    .map((r) => ({ ...r, _score: cosineSimilarity(queryEmbedding, r.embedding as number[]) }))
    .filter((r) => r._score > POST_SOCIAL_MIN_SCORE)
    .sort((a, b) => b._score - a._score)
    .slice(0, POST_SOCIAL_LIMIT)
    .map((r) => ({
      id: r.id,
      docType: "post_social" as const,
      titol: `Post de ${r.compte.nom} (${r.compte.plataforma})`,
      politic: null,
      data: r.dataPublicacio,
      tipusIntervencio: null,
      tipusConeixement: null,
      comissio: null,
      estat: null,
      resum: r.resumIA,
      textComplet: r.textPost,
      _score: r._score,
    }));
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function dehyphenate(text: string): string {
  return text.replace(/(\w)-\s*[\r\n]+\s*(\w)/g, "$1$2");
}

const TIPUS_CONEIXEMENT_LABEL: Record<string, string> = {
  PROGRAMA_ELECTORAL: "Programa electoral",
  PROGRAMA_MARC: "Programa marc",
  NOTA_PREMSA: "Nota de premsa",
  ALTRE: "Document intern",
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function buildInterpretMessage(query: string, intent: string, hits: any[]): string {
  const hitsText = hits
    .map((h) => {
      const dateStr = h.data instanceof Date ? h.data.toLocaleDateString("ca-ES") : "";
      const cleanText = (h.textComplet || h.contingut) ? dehyphenate(String(h.textComplet || h.contingut)).slice(0, 3000) : "";
      if (h.docType === "proposta_resolucio") {
        return `---
ID: ${h.id}
Tipus: Proposta de Resolució
Títol: ${h.titol || ""}
Data: ${dateStr}
Estat: ${h.estat || ""}
Resum: ${h.resum || ""}
Text: ${cleanText}`;
      }
      if (h.docType === "coneixement") {
        return `---
ID: ${h.id}
Tipus: Document de la base de coneixement (${TIPUS_CONEIXEMENT_LABEL[h.tipusConeixement] || "Document intern"})
Títol: ${h.titol || ""}
Text: ${cleanText}`;
      }
      if (h.docType === "post_social") {
        return `---
ID: ${h.id}
Tipus: Post de xarxes socials (marcat per a la Base de Coneixement)
Títol: ${h.titol || ""}
Data: ${dateStr}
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

  const context = intent !== query ? `Pregunta original: ${query}\nIntenció detectada: ${intent}` : `Pregunta: ${query}`;

  return `${context}\n\nDocuments trobats (${hits.length}):\n${hitsText}`;
}

// ─── Route ────────────────────────────────────────────────────────────────────

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  const userId = session.user.id;
  const role = session.user.role;

  const canInterv = await hasPermission(userId, role, "cerca-ia", "VIEW");
  const canPropostes = canInterv;
  const canConeixement = await hasPermission(userId, role, "coneixement", "VIEW");
  const canXarxesSocials = await hasPermission(userId, role, "xarxes-socials", "VIEW");

  if (!canInterv && !canConeixement && !canXarxesSocials) {
    return errorResponse("No tens accés a aquesta funcionalitat", "FORBIDDEN", 403);
  }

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

  const stream = new ReadableStream({
    async start(controller) {
      function emit(data: object) {
        controller.enqueue(encoder.encode(JSON.stringify(data) + "\n"));
      }

      try {
        emit({ type: "step", step: "understanding", msg: "Entenent la consulta..." });

        let understanding = { searchQuery: query, semanticQuery: query, topics: [] as string[], intent: query };
        try {
          const raw = await callLLM(UNDERSTAND_PROMPT, query, 400);
          const jsonMatch = raw.match(/\{[\s\S]+\}/);
          if (jsonMatch) {
            const parsed = JSON.parse(jsonMatch[0]);
            understanding = {
              searchQuery: typeof parsed.searchQuery === "string" ? parsed.searchQuery.trim() : query,
              semanticQuery: typeof parsed.semanticQuery === "string" ? parsed.semanticQuery.trim() : query,
              topics: Array.isArray(parsed.topics) ? parsed.topics.filter((t: unknown) => typeof t === "string").slice(0, 6) : [],
              intent: typeof parsed.intent === "string" ? parsed.intent.trim() : query,
            };
          }
        } catch (e) {
          logger.warn({ err: String(e) }, "Query understanding failed, using original query");
        }

        emit({ type: "understood", intent: understanding.intent, topics: understanding.topics, searchQuery: understanding.searchQuery });

        emit({
          type: "step",
          step: "embedding",
          msg: `Generant embedding semàntic${understanding.topics.length > 0 ? ` (${understanding.topics.slice(0, 3).join(", ")})` : ""}...`,
        });

        const [queryEmbedding, embeddingCount] = await Promise.all([
          generateEmbedding(understanding.semanticQuery).catch((e) => {
            logger.warn({ err: String(e) }, "Query embedding failed, falling back to keyword search");
            return null;
          }),
          Promise.all([
            canInterv ? prisma.intervencio.count({ where: { embeddingAt: { not: null } } }) : Promise.resolve(0),
            canPropostes ? prisma.propostaResolucio.count({ where: { embeddingAt: { not: null } } }) : Promise.resolve(0),
            canConeixement ? prisma.documentConeixement.count({ where: { embeddingAt: { not: null } } }) : Promise.resolve(0),
            canXarxesSocials ? prisma.postSocial.count({ where: { enBaseConeixement: true, embeddingAt: { not: null } } }) : Promise.resolve(0),
          ]).then(([a, b, c, d]) => a + b + c + d),
        ]);

        emit({
          type: "step",
          step: "searching",
          msg: queryEmbedding
            ? `Cerca híbrida semàntica + full-text (${embeddingCount} indexats)...`
            : "Cerca full-text (embeddings no disponibles)...",
        });

        const [{ hits: mainHits, mode }, coneixementHits, postSocialHits] = await Promise.all([
          hybridSearchIntervPropostes(understanding.searchQuery, queryEmbedding, canInterv, canPropostes),
          coneixementSearch(queryEmbedding, canConeixement),
          postSocialSearch(queryEmbedding, canXarxesSocials),
        ]);

        const hits = [...mainHits, ...coneixementHits, ...postSocialHits].sort((a, b) => (b._score ?? 0) - (a._score ?? 0));

        emit({ type: "step", step: "interpreting", msg: `Interpretant ${hits.length} documents (mode: ${mode})...` });

        let answer: string;
        try {
          answer = await callLLM(INTERPRET_PROMPT, buildInterpretMessage(query, understanding.intent, hits));
        } catch (e) {
          const msg = String(e);
          logger.error({ err: msg }, "LLM interpret failed");
          answer = `No s'ha pogut generar la resposta (${msg}). A continuació trobaràs els documents relacionats.`;
        }

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const uiHits = hits.map((h: any) => ({
          id: h.id,
          docType: h.docType ?? "intervencio",
          politic: h.politic ?? null,
          titol: h.titol ?? null,
          data: h.data instanceof Date ? Math.floor(h.data.getTime() / 1000) : h.data,
          resum: h.resum ?? (h.docType === "coneixement" ? (h.textComplet ? String(h.textComplet).replace(/\s+/g, " ").trim().slice(0, 180) : null) : null),
          tipusIntervencio: h.tipusIntervencio ?? null,
          tipusConeixement: h.tipusConeixement ?? null,
          comissio: typeof h.comissio === "string" ? h.comissio : h.comissio?.nom ?? null,
          estat: h.estat ?? null,
          score: h._score ?? null,
        }));

        await audit({
          userId: session.user.id,
          userEmail: session.user.email,
          action: "CERCA_UNIVERSAL_IA_SEARCH",
          resource: "Cerca",
          details: { query, hitsCount: uiHits.length, mode, embeddingCount, canInterv, canConeixement, canXarxesSocials },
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
          action: "CERCA_UNIVERSAL_IA_SEARCH",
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
