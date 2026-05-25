import { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { indexPropostaResolucio } from "@/lib/meilisearch";
import { logger } from "@/lib/logger";

const SYSTEM_PROMPT = `Ets un analitzador documental especialitzat en propostes de resolució del Parlament de Catalunya. Respon ÚNICAMENT amb un objecte JSON vàlid, sense cap text addicional ni explicació, sense fences de markdown.

Donat el text íntegre d'una proposta de resolució, extreu-ne l'estructura semàntica i retorna aquest objecte JSON:

{
  "referencia": "Ref. del document si apareix (ex: 250SOS18062500001), null si no",
  "presentador": "Nom complet de la persona/grup que la presenta",
  "carrec": "Càrrec del presentador (ex: presidenta-portaveu del Grup Mixt)",
  "comissio": "Comissió davant la qual es presenta, o 'Ple' o null",
  "articles": "Articles del Reglament citats (ex: '167 i 168'), o null",
  "tipusDocument": "individual | subsegüent_debat | transaccional",
  "tramRelacionat": "Tram relacionat si és subsegüent a un debat (ex: 'tram. 255-00008/15'), null si no",
  "titolPrincipal": "Títol descriptiu de la proposta (o el del debat si és subsegüent)",
  "subpropostes": [
    {
      "numero": "1 | 2 | null (null si és una proposta única sense numerar)",
      "titol": "Títol específic de la subproposta",
      "exposicioMotius": ["paràgraf 1", "paràgraf 2", ...],
      "acords": [
        { "numero": "1", "text": "text complet de l'acord" },
        { "numero": "2", "text": "..." }
      ],
      "destinatari": "Qui s'insta: 'Govern de la Generalitat' | 'Govern de l'Estat' | 'Mesa del Parlament' | etc."
    }
  ],
  "data": "data de signatura en format ISO YYYY-MM-DD si la trobes, null si no",
  "signatari": "Nom de qui signa al final",
  "resum": "Resum de 2-3 frases en català que descrigui el contingut global",
  "temesPrincipals": ["fins a 6 temes clau, en català, en minúscules: ex. 'sanitat', 'habitatge', 'esport'..."],
  "tags": ["fins a 8 etiquetes específiques: ex. 'mecenatge', 'IRPF', 'mossos d'esquadra'..."]
}

INSTRUCCIONS IMPORTANTS:
- Si la PR conté MÚLTIPLES subpropostes (típic en propostes subsegüents a debats generals), separa-les correctament dins l'array "subpropostes".
- Si la PR és única (un sol bloc d'Exposició + Proposta), "subpropostes" tindrà UN sol element amb "numero": null.
- Mantén el text dels acords ÍNTEGRE, sense resumir-lo. Pots netejar saltos de línia innecessaris.
- L'exposició de motius mantén-la com array de paràgrafs (NO concatenat).
- Si no pots determinar algun camp, posa null (per strings) o [] (per arrays).
- NO inventis informació. Tot ha de venir del text proporcionat.`;

interface SubProposta {
  numero: string | null;
  titol: string;
  exposicioMotius: string[];
  acords: { numero: string; text: string }[];
  destinatari: string | null;
}

interface EstructuraIA {
  referencia: string | null;
  presentador: string | null;
  carrec: string | null;
  comissio: string | null;
  articles: string | null;
  tipusDocument: string;
  tramRelacionat: string | null;
  titolPrincipal: string;
  subpropostes: SubProposta[];
  data: string | null;
  signatari: string | null;
  resum: string;
  temesPrincipals: string[];
  tags: string[];
}

// ─── LLM caller: Ollama amb qwen3 cloud (forçat per a aquest endpoint) ──────

const OLLAMA_MODEL_PR = process.env.OLLAMA_PR_MODEL || "qwen3-coder:480b-cloud";

async function callLLM(systemPrompt: string, userMessage: string): Promise<string> {
  const host = process.env.OLLAMA_HOST || "http://localhost:11434";
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (process.env.OLLAMA_API_KEY) headers["Authorization"] = `Bearer ${process.env.OLLAMA_API_KEY}`;

  const res = await fetch(`${host}/api/chat`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model: OLLAMA_MODEL_PR,
      messages: [{ role: "system", content: systemPrompt }, { role: "user", content: userMessage }],
      stream: false,
      format: "json",
      options: { temperature: 0.2 },
    }),
    signal: AbortSignal.timeout(180_000),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Ollama ${res.status}: ${body}`);
  }
  const data = await res.json();
  return data?.message?.content || "";
}

function parseJSON(raw: string): EstructuraIA {
  // Strip markdown code fences if present
  const cleaned = raw.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/i, "").trim();
  const match = cleaned.match(/\{[\s\S]*\}/);
  if (!match) throw new Error("LLM no ha retornat JSON");
  return JSON.parse(match[0]);
}

// ─── Route ───────────────────────────────────────────────────────────────────

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  if (session.user.role !== "ADMIN") return errorResponse("No autoritzat", "FORBIDDEN", 403);

  // Optional body: { onlyUnprocessed?: boolean, ids?: string[] }
  let onlyUnprocessed = true;
  let specificIds: string[] | undefined;
  try {
    const body = await req.json().catch(() => ({}));
    if (typeof body?.onlyUnprocessed === "boolean") onlyUnprocessed = body.onlyUnprocessed;
    if (Array.isArray(body?.ids) && body.ids.every((x: unknown) => typeof x === "string")) {
      specificIds = body.ids;
    }
  } catch { /* empty body OK */ }

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const emit = (data: object) => controller.enqueue(encoder.encode(JSON.stringify(data) + "\n"));
      let done = 0, errors = 0, skipped = 0;

      try {
        const where = specificIds
          ? { id: { in: specificIds } }
          : onlyUnprocessed
          ? { processedAt: null }
          : {};

        const total = await prisma.propostaResolucio.count({ where });
        emit({ type: "start", total });

        if (total === 0) {
          emit({ type: "done", total, done: 0, errors: 0, skipped: 0 });
          controller.close();
          return;
        }

        const batch = await prisma.propostaResolucio.findMany({
          where,
          select: { id: true, titol: true, contingut: true },
          orderBy: { createdAt: "asc" },
        });

        for (const pr of batch) {
          if (!pr.contingut || pr.contingut.trim().length < 50) {
            skipped++;
            emit({ type: "progress", done, errors, skipped, total, currentTitol: pr.titol, status: "skipped" });
            continue;
          }

          // Emit "processing" abans de la crida LLM perquè el frontend vegi activitat
          emit({ type: "progress", done, errors, skipped, total, currentTitol: pr.titol, status: "processing" });

          try {
            // Limit raonable: 12000 chars normalment cobreix tot el document (les PRs solen tenir 3-8k)
            const raw = await callLLM(SYSTEM_PROMPT, pr.contingut.slice(0, 12000));
            const estructura = parseJSON(raw);

            // Validate minimum shape
            if (!Array.isArray(estructura.subpropostes)) {
              throw new Error("Estructura invàlida: subpropostes ha de ser un array");
            }

            // Determine the final stored values (preserve manually-entered ones if AI returns null)
            const newTitol = estructura.titolPrincipal || pr.titol;
            const newResum = estructura.resum || null;
            const newTags = Array.isArray(estructura.tags) ? estructura.tags.slice(0, 8) : [];
            const newTemes = Array.isArray(estructura.temesPrincipals) ? estructura.temesPrincipals.slice(0, 6) : [];
            const newNumero = estructura.referencia || null;
            const newData = estructura.data ? new Date(estructura.data) : undefined;

            const updated = await prisma.propostaResolucio.update({
              where: { id: pr.id },
              data: {
                titol: newTitol,
                resum: newResum,
                tags: newTags,
                temesPrincipals: newTemes,
                ...(newNumero && { numero: newNumero }),
                ...(newData && !isNaN(newData.getTime()) && { data: newData }),
                estructura: estructura as unknown as import("@prisma/client").Prisma.InputJsonValue,
                processedAt: new Date(),
              },
            });

            // Re-index in Meilisearch with the updated fields
            try { await indexPropostaResolucio(updated); } catch (e) { logger.warn({ err: String(e) }, "Meilisearch re-index failed"); }

            done++;
            emit({
              type: "progress", done, errors, skipped, total,
              currentTitol: newTitol,
              subpropostes: estructura.subpropostes.length,
              status: "ok",
            });
          } catch (err) {
            errors++;
            const errMsg = err instanceof Error ? err.message : String(err);
            logger.error({ err: errMsg, prId: pr.id }, "AI processing failed for PR");
            emit({ type: "progress", done, errors, skipped, total, currentTitol: pr.titol, status: "error", error: errMsg });
          }
        }

        emit({ type: "done", total, done, errors, skipped });
      } catch (err) {
        emit({ type: "error", error: err instanceof Error ? err.message : String(err) });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: { "Content-Type": "text/plain; charset=utf-8", "X-Content-Type-Options": "nosniff", "Cache-Control": "no-cache" },
  });
}

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  if (session.user.role !== "ADMIN") return errorResponse("No autoritzat", "FORBIDDEN", 403);

  const [total, processed] = await Promise.all([
    prisma.propostaResolucio.count(),
    prisma.propostaResolucio.count({ where: { processedAt: { not: null } } }),
  ]);

  return Response.json({ total, processed, pending: total - processed });
}
