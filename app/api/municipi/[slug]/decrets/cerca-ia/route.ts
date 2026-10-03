import { NextRequest } from "next/server";
import { z } from "zod";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { errorResponse } from "@/lib/api-utils";
import { checkRateLimit } from "@/lib/rate-limit";
import { logger } from "@/lib/logger";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { preferenciaIaEspai } from "@/lib/municipi-ia-config";
import { proveidorDecrets } from "@/lib/runpod-llm";
import { executarCercaDecrets } from "@/lib/municipi-decrets-cerca-server";
import type { CercaDecretsEvent } from "@/lib/municipi-decrets-cerca";

// Cerca IA sobre els decrets: entén la pregunta, verifica els candidats amb el
// model propi (RunPod), agrega de forma determinista i redacta la resposta.
// Resposta NDJSON (vegeu CercaDecretsEvent a lib/municipi-decrets-cerca.ts).

export const maxDuration = 900;

const schema = z.object({ query: z.string().trim().min(2).max(500) });

export async function POST(req: NextRequest, { params }: { params: { slug: string } }) {
  const perm = await requireMunicipiApi(params.slug, "decrets", "VIEW");
  if (!perm.ok) return perm.response;
  // Una consulta pot fer fins a ~12 crides al model
  if (!checkRateLimit(`decrets-cerca-ia:${perm.session.user.id}`, 10, 60_000).allowed) {
    return errorResponse("Massa consultes seguides: espera un moment", "RATE_LIMITED", 429);
  }
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Consulta no vàlida", "VALIDATION_ERROR", 400);
  const { query } = parsed.data;
  const espaiId = perm.access.espai.id;
  if (!proveidorDecrets(await preferenciaIaEspai(espaiId))) return errorResponse("No hi ha cap model d'IA configurat", "SERVICE_UNAVAILABLE", 503);
  const encoder = new TextEncoder();
  const ac = new AbortController();

  const stream = new ReadableStream({
    async start(controller) {
      let tancat = false;
      const emit = (e: CercaDecretsEvent) => {
        if (tancat) return;
        try {
          controller.enqueue(encoder.encode(JSON.stringify(e) + "\n"));
        } catch {
          tancat = true;
        }
      };
      try {
        const r = await executarCercaDecrets(espaiId, query, emit, { signal: ac.signal });
        await audit({
          userId: perm.session.user.id, userEmail: perm.session.user.email, action: "CERCA_UNIVERSAL_SEARCH",
          resource: "MunicipiDecret", details: { espaiId, q: query, hits: r.hits, total: r.total, mode: "decrets-ia" },
          outcome: "SUCCESS", severity: "DEBUG",
          ipAddress: getClientIp(req), userAgent: getUserAgent(req),
        }).catch(() => null);
      } catch (err) {
        if (!ac.signal.aborted) {
          logger.error({ err }, "[decrets-cerca-ia] Error");
          emit({
            type: "error",
            msg: err instanceof Error && /proveïdor/i.test(err.message) ? "No hi ha cap proveïdor d'IA configurat" : "No s'ha pogut completar la cerca IA (el model no ha respost)",
          });
        }
      } finally {
        tancat = true;
        try {
          controller.close();
        } catch {
          /* ja tancat */
        }
      }
    },
    cancel() {
      // L'usuari ha tancat la connexió: s'aturen les crides pendents (i es cancel·len a RunPod)
      ac.abort();
    },
  });

  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" } });
}
