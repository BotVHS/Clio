import { NextRequest } from "next/server";
import { z } from "zod";
import { canMunicipi, requireMunicipiApi } from "@/lib/municipi-access";
import { errorResponse } from "@/lib/api-utils";
import { checkRateLimit } from "@/lib/rate-limit";
import { logger } from "@/lib/logger";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { generateEmbedding } from "@/lib/embeddings";
import { callLLM } from "@/lib/cerca-ia-core";
import { cercaPlens } from "@/lib/municipi-plens-cerca-server";
import { formatPeriode, formatTemps } from "@/lib/municipi-plens";
import type { CercaHit, CercaIaEvent } from "@/lib/municipi-plens-cerca";

// Cerca IA dels plens: entén la consulta, recupera fragments (cerca híbrida) i
// en redacta una resposta citada. Mateix format NDJSON que /api/cerca-universal-ia.

const UNDERSTAND_PROMPT = `Ets un analitzador de consultes sobre les transcripcions dels plens d'un ajuntament (intervencions de l'alcaldia i dels regidors dels grups municipals), els seus ordres del dia i els decrets d'alcaldia. Respon ÚNICAMENT amb un objecte JSON vàlid:
- "searchQuery": paraules clau per a cerca literal en català (màxim 10, sense signes de puntuació)
- "semanticQuery": la consulta reformulada i ampliada amb sinònims i conceptes relacionats (1-2 frases en català)
- "topics": temes principals (màxim 6)
- "intent": l'objectiu de la consulta en una frase`;

const INTERPRET_PROMPT = `Ets un analista polític municipal rigorós. Respons preguntes sobre els plens d'un ajuntament a partir ÚNICAMENT dels fragments de transcripció, ordres del dia i decrets que se't proporcionen. Respon sempre en català.

REGLES:
1. Basa't només en els documents. Si no hi ha prou informació, digues-ho clarament i breument.
2. Atribueix cada afirmació a qui la fa (nom i grup, si consta) i cita el fragment amb [REF:ID] just després de l'afirmació.
3. Distingeix fets (què es va dir o votar) de valoracions. No inventis vots, xifres ni dates.
4. Sigues concís: 1-3 paràgrafs curts; si la pregunta ho demana, una llista breu.
5. Quan sigui útil, indica de quin ple és (període) perquè l'usuari ho pugui situar.`;

const schema = z.object({
  query: z.string().trim().min(1).max(500),
  filtres: z
    .object({
      pleId: z.string().max(40).nullable().optional(),
      regidorId: z.string().max(40).nullable().optional(),
      grupId: z.string().max(40).nullable().optional(),
      desde: z.string().regex(/^\d{4}-\d{2}$/).nullable().optional(),
      fins: z.string().regex(/^\d{4}-\d{2}$/).nullable().optional(),
    })
    .optional(),
});

function contextHit(h: CercaHit): string {
  const periode = h.periodeAny && h.periodeMes ? formatPeriode({ any: h.periodeAny, mes: h.periodeMes }) : "";
  const qui = h.regidor ? `${h.regidor.nom}${h.regidor.grupNom ? ` (${h.regidor.grupNom})` : ""}` : h.parlant ?? "";
  const tipus = h.tipus === "decret" ? "Decret d'alcaldia" : h.tipus === "ple" ? "Dades del ple (títol, descripció, ordre del dia)" : "Fragment de transcripció";
  return [
    "---",
    `ID: ${h.id}`,
    `Tipus: ${tipus}`,
    `Ple/Document: ${h.titol}${periode ? ` — ${periode}` : ""}`,
    qui && `Parla: ${qui}`,
    h.inici != null && `Moment del vídeo: ${formatTemps(h.inici)}`,
    `Text: ${h.text}`,
  ]
    .filter(Boolean)
    .join("\n");
}

export async function POST(req: NextRequest, { params }: { params: { slug: string } }) {
  const perm = await requireMunicipiApi(params.slug, "plens", "VIEW");
  if (!perm.ok) return perm.response;
  if (!checkRateLimit(`plens-cerca-ia:${perm.session.user.id}`, 15, 60_000).allowed) {
    return errorResponse("Massa consultes seguides: espera un moment", "RATE_LIMITED", 429);
  }
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Consulta no vàlida", "VALIDATION_ERROR", 400);
  const { query, filtres } = parsed.data;
  const espaiId = perm.access.espai.id;
  const potDecrets = canMunicipi(perm.access, "decrets", "VIEW");
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const emit = (e: CercaIaEvent) => controller.enqueue(encoder.encode(JSON.stringify(e) + "\n"));
      try {
        emit({ type: "step", step: "understanding", msg: "Entenent la consulta..." });
        let u = { searchQuery: query, semanticQuery: query, topics: [] as string[], intent: query };
        try {
          const raw = await callLLM(UNDERSTAND_PROMPT, query, 400);
          const m = raw.match(/\{[\s\S]+\}/);
          if (m) {
            const p = JSON.parse(m[0]);
            u = {
              searchQuery: typeof p.searchQuery === "string" ? p.searchQuery : query,
              semanticQuery: typeof p.semanticQuery === "string" ? p.semanticQuery : query,
              topics: Array.isArray(p.topics) ? p.topics.filter((t: unknown) => typeof t === "string").slice(0, 6) : [],
              intent: typeof p.intent === "string" ? p.intent : query,
            };
          }
        } catch (err) {
          logger.warn({ err: String(err) }, "[plens-cerca-ia] No s'ha pogut interpretar la consulta");
        }
        emit({ type: "understood", intent: u.intent, topics: u.topics, searchQuery: u.searchQuery });

        emit({ type: "step", step: "searching", msg: "Cercant als plens..." });
        let qEmb: number[] | null = null;
        try {
          qEmb = await generateEmbedding(u.semanticQuery);
        } catch {
          qEmb = null;
        }
        const r = await cercaPlens(espaiId, `${u.searchQuery} ${query}`, { ...filtres, limit: 30 }, { potDecrets, queryEmbedding: qEmb });
        const hits = r.hits.slice(0, 25);
        emit({ type: "hits", hits });

        if (!hits.length) {
          emit({ type: "done", hits, answer: "No he trobat cap fragment dels plens que tracti aquest tema. Prova-ho amb altres paraules o amplia el període." });
        } else {
          emit({ type: "step", step: "interpreting", msg: `Analitzant ${hits.length} fragments...` });
          const missatge = `Pregunta: ${query}\nIntenció: ${u.intent}\n\nDocuments (${hits.length}):\n${hits.map(contextHit).join("\n")}`;
          const answer = await callLLM(INTERPRET_PROMPT, missatge, 1500);
          emit({ type: "done", hits, answer });
        }
        await audit({
          userId: perm.session.user.id, userEmail: perm.session.user.email, action: "CERCA_UNIVERSAL_SEARCH",
          resource: "MunicipiPle", details: { espaiId, q: query, hits: hits.length, mode: "ia" }, outcome: "SUCCESS", severity: "DEBUG",
          ipAddress: getClientIp(req), userAgent: getUserAgent(req),
        }).catch(() => null);
      } catch (err) {
        logger.error({ err }, "[plens-cerca-ia] Error");
        emit({ type: "error", msg: err instanceof Error && /proveïdor/i.test(err.message) ? "No hi ha cap proveïdor d'IA configurat" : "No s'ha pogut completar la cerca IA" });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" } });
}
