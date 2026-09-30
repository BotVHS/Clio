import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { checkRateLimit } from "@/lib/rate-limit";
import { errorResponse } from "@/lib/api-utils";
import { iaEspai } from "@/lib/ia-decrets";
import { audit } from "@/lib/audit-logger";

const SYSTEM_PROMPT = `Ets un analitzador documental especialitzat en decrets d'alcaldia d'ajuntaments catalans. Respon ÚNICAMENT amb un objecte JSON vàlid, sense cap text addicional ni explicació, sense fences de markdown.

Donat el text íntegre d'un decret d'alcaldia, extreu-ne l'estructura semàntica i retorna aquest objecte JSON:

{
  "ajuntament": "Nom de l'ajuntament que emet el decret, o null si no apareix",
  "alcalde": "Nom complet de l'alcalde/alcaldessa que signa, o null si no apareix",
  "numero": "Número/referència del decret (ex: '123/2026'), o null",
  "data": "Data de signatura en format ISO YYYY-MM-DD si la trobes, null si no",
  "titolPrincipal": "Títol descriptiu i concís del que resol el decret",
  "resum": "Resum de 2-4 frases en català: què decideix, per quin import (si n'hi ha), a favor de qui, i sota quina justificació legal",
  "importEconomic": "Import econòmic implicat si n'hi ha, amb moneda (ex: '45.000 €'), o null",
  "adjudicatari": "Empresa, entitat o persona beneficiària del decret (contractista, subvencionat...), o null",
  "basaLegal": "Article o normativa que s'invoca com a base legal, o null",
  "temesPrincipals": ["fins a 6 temes clau, en català, en minúscules: ex. 'contractació pública', 'urbanisme', 'subvencions'..."],
  "tags": ["fins a 8 etiquetes específiques i factuals extretes del text"]
}

INSTRUCCIONS IMPORTANTS:
- NO inventis informació. Tot ha de venir del text proporcionat.
- Si no pots determinar algun camp, posa null (per strings) o [] (per arrays).
- El resum ha de ser factual i neutre, no valoratiu.`;

interface EstructuraDecret {
  ajuntament: string | null;
  alcalde: string | null;
  numero: string | null;
  data: string | null;
  titolPrincipal: string;
  resum: string;
  importEconomic: string | null;
  adjudicatari: string | null;
  basaLegal: string | null;
  temesPrincipals: string[];
  tags: string[];
}

function parseJSON(raw: string): EstructuraDecret {
  const cleaned = raw.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/i, "").trim();
  const match = cleaned.match(/\{[\s\S]*\}/);
  if (!match) throw new Error("LLM no ha retornat JSON");
  return JSON.parse(match[0]);
}

type Params = { params: { slug: string } };

/** Decrets per execució: la resta queden pendents per a la següent. */
const MAX_PER_LOT = 200;

export async function POST(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "decrets", "EDIT");
  if (!perm.ok) return perm.response;
  const espaiId = perm.access.espai.id;

  // Cada decret és una crida al LLM: límit de freqüència per usuari i espai
  const rl = checkRateLimit(`municipi-process-ai:${perm.session.user.id}:${espaiId}`, 5, 10 * 60 * 1000);
  if (!rl.allowed) return errorResponse("Massa processaments seguits: torna-ho a provar d'aquí a uns minuts", "RATE_LIMITED", 429);

  let onlyUnprocessed = true;
  let specificIds: string[] | undefined;
  try {
    const body = await req.json().catch(() => ({}));
    if (typeof body?.onlyUnprocessed === "boolean") onlyUnprocessed = body.onlyUnprocessed;
    if (Array.isArray(body?.ids) && body.ids.every((x: unknown) => typeof x === "string" && x.length <= 64)) {
      specificIds = body.ids.slice(0, MAX_PER_LOT);
    }
  } catch { /* empty body OK */ }

  const ia = await iaEspai(espaiId);
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const emit = (data: object) => controller.enqueue(encoder.encode(JSON.stringify(data) + "\n"));
      let done = 0, errors = 0, skipped = 0;

      try {
        const where = specificIds
          ? { espaiId, id: { in: specificIds } }
          : onlyUnprocessed
          ? { espaiId, processedAt: null }
          : { espaiId };

        const batch = await prisma.municipiDecret.findMany({
          where,
          take: MAX_PER_LOT,
          select: { id: true, titol: true, contingut: true },
          orderBy: { createdAt: "asc" },
        });

        emit({ type: "start", total: batch.length, model: ia.model?.label ?? null });

        if (batch.length === 0) {
          emit({ type: "done", total: 0, done: 0, errors: 0, skipped: 0 });
          controller.close();
          return;
        }

        for (const decret of batch) {
          if (!decret.contingut || decret.contingut.trim().length < 50) {
            skipped++;
            emit({ type: "progress", done, errors, skipped, total: batch.length, currentTitol: decret.titol, status: "skipped" });
            continue;
          }

          emit({ type: "progress", done, errors, skipped, total: batch.length, currentTitol: decret.titol, status: "processing" });

          try {
            const raw = await ia.decrets(SYSTEM_PROMPT, decret.contingut.slice(0, 12000));
            const estructura = parseJSON(raw);

            const newTitol = estructura.titolPrincipal || decret.titol;
            const newResum = estructura.resum || null;
            const newTags = Array.isArray(estructura.tags) ? estructura.tags.slice(0, 8) : [];
            const newTemes = Array.isArray(estructura.temesPrincipals) ? estructura.temesPrincipals.slice(0, 6) : [];
            const newData = estructura.data ? new Date(estructura.data) : undefined;

            await prisma.municipiDecret.update({
              where: { id: decret.id },
              data: {
                titol: newTitol,
                resum: newResum,
                ajuntament: estructura.ajuntament || null,
                alcalde: estructura.alcalde || null,
                ...(estructura.numero && { numero: estructura.numero }),
                ...(newData && !isNaN(newData.getTime()) && { data: newData }),
                tags: newTags,
                temesPrincipals: newTemes,
                estructura: estructura as unknown as import("@prisma/client").Prisma.InputJsonValue,
                processedAt: new Date(),
              },
            });

            done++;
            emit({ type: "progress", done, errors, skipped, total: batch.length, currentTitol: newTitol, status: "ok" });
          } catch (err) {
            errors++;
            const errMsg = err instanceof Error ? err.message : String(err);
            logger.error({ err: errMsg, decretId: decret.id }, "AI processing failed for decret");
            emit({ type: "progress", done, errors, skipped, total: batch.length, currentTitol: decret.titol, status: "error", error: errMsg });
          }
        }

        await audit({
          userId: perm.session.user.id, userEmail: perm.session.user.email,
          action: "MUNICIPI_DECRET_PROCESS_AI", resource: "MunicipiDecret",
          details: { espaiId, total: batch.length, processats: done, errors },
          outcome: errors > 0 ? "FAILURE" : "SUCCESS", severity: "INFO",
        });
        emit({ type: "done", total: batch.length, done, errors, skipped });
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

export async function GET(_req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "decrets", "VIEW");
  if (!perm.ok) return perm.response;
  const espaiId = perm.access.espai.id;

  const [total, processed] = await Promise.all([
    prisma.municipiDecret.count({ where: { espaiId } }),
    prisma.municipiDecret.count({ where: { espaiId, processedAt: { not: null } } }),
  ]);

  return Response.json({ total, processed, pending: total - processed });
}
