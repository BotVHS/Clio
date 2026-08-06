import { NextRequest } from "next/server";
import { randomUUID } from "crypto";
import { prisma } from "@/lib/prisma";
import { indexPropostaResolucio, removePropostaResolucio } from "@/lib/meilisearch";
import { logger } from "@/lib/logger";
import { checkPermission } from "@/lib/api-permissions";
import {
  buildPropostaEstructura,
  buildContingutProposta,
  type DocEstructura,
} from "@/lib/propostes-grups";
import { Prisma } from "@prisma/client";
import type { PropostaEstat } from "@prisma/client";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";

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
  "titolPrincipal": "Títol descriptiu del document (o el del debat si és subsegüent)",
  "subpropostes": [
    {
      "numero": "1 | 2 | null (null si és una proposta única sense numerar)",
      "titol": "Títol específic de la proposta",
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
- Si el document conté MÚLTIPLES propostes (típic en documents subsegüents a debats generals), separa-les correctament dins l'array "subpropostes". Cada element serà tractat com una PROPOSTA independent.
- Si el document és una proposta única (un sol bloc d'Exposició + Proposta), "subpropostes" tindrà UN sol element amb "numero": null.
- Mantén el text dels acords ÍNTEGRE, sense resumir-lo. Pots netejar salts de línia innecessaris.
- L'exposició de motius mantén-la com array de paràgrafs (NO concatenat).
- Si no pots determinar algun camp, posa null (per strings) o [] (per arrays).
- NO inventis informació. Tot ha de venir del text proporcionat.`;

// ─── LLM caller: Ollama amb qwen3 cloud (forçat per a aquest endpoint) ──────

const OLLAMA_MODEL_PR = process.env.OLLAMA_PR_MODEL || "minimax-m3:cloud";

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

function parseJSON(raw: string): DocEstructura {
  const cleaned = raw.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/i, "").trim();
  const match = cleaned.match(/\{[\s\S]*\}/);
  if (!match) throw new Error("LLM no ha retornat JSON");
  return JSON.parse(match[0]);
}

// ─── Persistència amb agrupació ────────────────────────────────────────────────

interface AnchorRow {
  id: string;
  grupId: string | null;
  fitxerNom: string | null;
  autorId: string;
  estat: PropostaEstat;
  data: Date;
}

/**
 * Desa l'estructura d'un document dividint-lo en propostes:
 *  - La fila àncora (esSubdivisio=false) queda com la proposta #1 i conserva el
 *    seu `contingut` original (text complet) per a futurs reprocessaments.
 *  - Les propostes 2..N es creen com a files noves (esSubdivisio=true).
 * Retorna el nombre total de propostes del document.
 */
async function persistGroupedProposta(anchor: AnchorRow, doc: DocEstructura): Promise<number> {
  const subs = Array.isArray(doc.subpropostes) && doc.subpropostes.length > 0 ? doc.subpropostes : [
    { numero: null, titol: doc.titolPrincipal, exposicioMotius: [], acords: [], destinatari: null },
  ];
  doc.subpropostes = subs;
  const total = subs.length;
  const grouped = total > 1;

  // Neteja les subdivisions anteriors d'aquest grup (reprocessament)
  if (anchor.grupId) {
    const old = await prisma.propostaResolucio.findMany({
      where: { grupId: anchor.grupId, esSubdivisio: true },
      select: { id: true },
    });
    for (const s of old) await removePropostaResolucio(s.id).catch(() => null);
    await prisma.propostaResolucio.deleteMany({ where: { grupId: anchor.grupId, esSubdivisio: true } });
  }

  const grupId = grouped ? (anchor.grupId ?? randomUUID()) : null;
  const grupTitol = grouped ? (doc.titolPrincipal || null) : null;
  const parsedData = doc.data ? new Date(doc.data) : null;
  const validData = parsedData && !isNaN(parsedData.getTime()) ? parsedData : null;
  const numero = doc.referencia || null;

  // Proposta #1 → actualitza l'àncora (conserva contingut original per a reprocessar)
  const e0 = buildPropostaEstructura(doc, 0);
  const anchorUpdated = await prisma.propostaResolucio.update({
    where: { id: anchor.id },
    data: {
      titol: e0.titol,
      resum: doc.resum || null,
      tags: e0.tags,
      temesPrincipals: e0.temesPrincipals,
      ...(numero ? { numero } : {}),
      ...(validData ? { data: validData } : {}),
      estructura: e0 as unknown as Prisma.InputJsonValue,
      processedAt: new Date(),
      embeddingAt: null,
      embedding: Prisma.DbNull,
      grupId,
      grupTitol,
      grupOrdre: grouped ? 1 : null,
      esSubdivisio: false,
    },
  });
  await indexPropostaResolucio(anchorUpdated).catch((e) => logger.warn({ err: String(e) }, "Meilisearch re-index failed"));

  // Propostes 2..N → files noves
  for (let i = 1; i < total; i++) {
    const ei = buildPropostaEstructura(doc, i);
    const created = await prisma.propostaResolucio.create({
      data: {
        titol: ei.titol,
        numero,
        data: validData ?? anchor.data,
        resum: doc.resum || null,
        contingut: buildContingutProposta(ei),
        tags: ei.tags,
        temesPrincipals: ei.temesPrincipals,
        estat: anchor.estat,
        fitxerNom: anchor.fitxerNom,
        autorId: anchor.autorId,
        estructura: ei as unknown as Prisma.InputJsonValue,
        processedAt: new Date(),
        grupId,
        grupTitol,
        grupOrdre: i + 1,
        esSubdivisio: true,
      },
    });
    await indexPropostaResolucio(created).catch((e) => logger.warn({ err: String(e) }, "Meilisearch index failed"));
  }

  return total;
}

// ─── Route ───────────────────────────────────────────────────────────────────

export async function POST(req: NextRequest) {
  const perm = await checkPermission("admin.sistema", "EDIT");
  if (!perm.ok) return perm.response;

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
      let done = 0, errors = 0, skipped = 0, propostesCreades = 0;

      try {
        // Només es processen documents "àncora" (mai subdivisions autogenerades)
        const where: Prisma.PropostaResolucioWhereInput = specificIds
          ? { id: { in: specificIds }, esSubdivisio: false }
          : onlyUnprocessed
          ? { processedAt: null, esSubdivisio: false }
          : { esSubdivisio: false };

        const total = await prisma.propostaResolucio.count({ where });
        emit({ type: "start", total });

        if (total === 0) {
          emit({ type: "done", total, done: 0, errors: 0, skipped: 0, propostes: 0 });
          controller.close();
          return;
        }

        const batch = await prisma.propostaResolucio.findMany({
          where,
          select: { id: true, titol: true, contingut: true, grupId: true, fitxerNom: true, autorId: true, estat: true, data: true },
          orderBy: { createdAt: "asc" },
        });

        for (const pr of batch) {
          if (!pr.contingut || pr.contingut.trim().length < 50) {
            skipped++;
            emit({ type: "progress", done, errors, skipped, total, currentTitol: pr.titol, status: "skipped" });
            continue;
          }

          emit({ type: "progress", done, errors, skipped, total, currentTitol: pr.titol, status: "processing" });

          try {
            const raw = await callLLM(SYSTEM_PROMPT, pr.contingut.slice(0, 12000));
            const doc = parseJSON(raw);

            if (!Array.isArray(doc.subpropostes)) {
              throw new Error("Estructura invàlida: subpropostes ha de ser un array");
            }

            const n = await persistGroupedProposta(
              { id: pr.id, grupId: pr.grupId, fitxerNom: pr.fitxerNom, autorId: pr.autorId, estat: pr.estat, data: pr.data },
              doc
            );
            propostesCreades += n;

            done++;
            emit({
              type: "progress", done, errors, skipped, total,
              currentTitol: doc.titolPrincipal || pr.titol,
              subpropostes: n,
              status: "ok",
            });
          } catch (err) {
            errors++;
            const errMsg = err instanceof Error ? err.message : String(err);
            logger.error({ err: errMsg, prId: pr.id }, "AI processing failed for PR");
            emit({ type: "progress", done, errors, skipped, total, currentTitol: pr.titol, status: "error", error: errMsg });
          }
        }

        await audit({
          userId: perm.session.user.id, userEmail: perm.session.user.email,
          action: "PROPOSTA_PROCESS_AI", resource: "PropostaResolucio",
          details: { documents: total, processats: done, errors, propostesGenerades: propostesCreades },
          outcome: errors > 0 ? "FAILURE" : "SUCCESS", severity: "INFO",
        });
        emit({ type: "done", total, done, errors, skipped, propostes: propostesCreades });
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

export async function GET() {
  const perm = await checkPermission("admin.sistema", "EDIT");
  if (!perm.ok) return perm.response;

  const [total, processed] = await Promise.all([
    prisma.propostaResolucio.count({ where: { esSubdivisio: false } }),
    prisma.propostaResolucio.count({ where: { esSubdivisio: false, processedAt: { not: null } } }),
  ]);

  return Response.json({ total, processed, pending: total - processed });
}
