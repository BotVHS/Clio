import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { logger } from "@/lib/logger";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { currentMunicipiUser, potVeureCorpusClio, requireMunicipiApi } from "@/lib/municipi-access";
import { checkRateLimit } from "@/lib/rate-limit";
import { iaEspai } from "@/lib/ia-decrets";
import { generateQuestions, assessQuestion, synthesize, type PreguntaAnalitzada, type AnalisiDecret } from "@/lib/municipi-analista";

export async function POST(
  req: NextRequest,
  { params }: { params: { slug: string; id: string } }
) {
  const perm = await requireMunicipiApi(params.slug, "decrets.analisi", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  // L'anàlisi consulta el corpus intern de Clio: vedat als comptes exclusius i
  // a qui no pot veure intervencions i propostes a Clio.
  if (!(await potVeureCorpusClio(await currentMunicipiUser(session)))) {
    return errorResponse(
      "L'Analista del partit creua el decret amb el corpus de Clio: cal tenir-hi accés (intervencions i propostes)",
      "FORBIDDEN",
      403
    );
  }

  // Una anàlisi són ~8 crides al LLM i diversos escanejos d'embeddings
  const rl = checkRateLimit(`municipi-analitzar:${session.user.id}`, 20, 60 * 60 * 1000);
  if (!rl.allowed) return errorResponse("Has arribat al límit d'anàlisis per hora", "RATE_LIMITED", 429);

  const { id } = params;

  const decret = await prisma.municipiDecret.findFirst({
    where: { id, espaiId: perm.access.espai.id },
    select: { id: true, titol: true, numero: true, ajuntament: true, alcalde: true, resum: true, contingut: true },
  });
  if (!decret) return errorResponse("Decret no trobat", "NOT_FOUND", 404);
  if (!decret.contingut || decret.contingut.trim().length < 50) {
    return errorResponse("El decret no té prou text per analitzar", "VALIDATION_ERROR", 400);
  }

  // Model de l'espai només si s'ha autoritzat per a l'Analista (envia fragments del corpus)
  const ia = await iaEspai(perm.access.espai.id);
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const emit = (data: object) => controller.enqueue(encoder.encode(JSON.stringify(data) + "\n"));

      try {
        // ── Pas 1: generar preguntes d'investigació ────────────────────────────
        emit({ type: "step", step: "questions", msg: "Generant preguntes d'investigació..." });
        const preguntes = await generateQuestions(decret, ia.analista);

        if (preguntes.length === 0) {
          emit({ type: "error", error: "No s'han pogut generar preguntes per a aquest decret" });
          controller.close();
          return;
        }

        emit({ type: "questions", total: preguntes.length, preguntes });

        // ── Pas 2: per a cada pregunta, creuar amb el nostre corpus i valorar ──
        const resultats: PreguntaAnalitzada[] = [];
        for (let i = 0; i < preguntes.length; i++) {
          const p = preguntes[i];
          emit({ type: "progress", done: i, total: preguntes.length, currentPregunta: p.pregunta, status: "processing" });
          try {
            const analitzada = await assessQuestion(decret, p, ia.analista);
            resultats.push(analitzada);
            emit({
              type: "progress",
              done: i + 1,
              total: preguntes.length,
              currentPregunta: p.pregunta,
              status: "ok",
              oportunitat: analitzada.oportunitat,
            });
          } catch (e) {
            logger.error({ err: String(e), decretId: id }, "[municipi-analitzar] Error analitzant pregunta");
            emit({ type: "progress", done: i + 1, total: preguntes.length, currentPregunta: p.pregunta, status: "error" });
          }
        }

        if (resultats.length === 0) {
          emit({ type: "error", error: "No s'ha pogut completar l'anàlisi de cap pregunta" });
          controller.close();
          return;
        }

        // ── Pas 3: síntesi global ────────────────────────────────────────────────
        emit({ type: "step", step: "synthesis", msg: "Sintetitzant veredicte global..." });
        const sintesi = await synthesize(decret, resultats, ia.analista);

        const analisi: AnalisiDecret = {
          ...sintesi,
          preguntes: resultats,
          generatAt: new Date().toISOString(),
        };

        await prisma.municipiDecret.update({
          where: { id },
          data: {
            analisi: analisi as unknown as import("@prisma/client").Prisma.InputJsonValue,
            analisiAt: new Date(),
          },
        });

        await audit({
          userId: session.user.id,
          userEmail: session.user.email,
          action: "MUNICIPI_DECRET_ANALISI",
          resource: "MunicipiDecret",
          resourceId: id,
          details: { espaiId: perm.access.espai.id, preguntes: resultats.length, oportunitatGlobal: sintesi.oportunitatGlobal },
          outcome: "SUCCESS",
          severity: "INFO",
          ipAddress: getClientIp(req),
          userAgent: getUserAgent(req),
        }).catch(() => null);

        emit({ type: "done", analisi });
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
