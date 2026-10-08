/**
 * POST /api/municipi/[slug]/programa/punts/:puntId/ia — assistent IA d'un punt.
 * Body: { operacio: OperacioPunt, params?: {...} } (lib/programa/ia-contracte.ts)
 * Resposta: NDJSON {type:"step",message} … {type:"done",resultat} | {type:"error",error}
 *
 * Els permisos (programa.ia + programa EDIT de l'espai), el model d'IA configurat i el rate limit es
 * comproven ABANS d'obrir el stream perquè la UI rebi un error HTTP normal.
 */

import type { NextRequest } from "next/server";
import { ambActor, llegirJson } from "@/lib/programa/api";
import { ProgramaError, resolAcces, exigeix, programaDelPunt } from "@/lib/programa/acces";
import { registrarIA } from "@/lib/programa/servei";
import { executarOperacioPunt, esOperacioPunt, exigeixModelIA, respostaNDJSON, resumResultatIA } from "@/lib/programa/ia";
import { checkRateLimit } from "@/lib/rate-limit";
import { errorResponse } from "@/lib/api-utils";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(req: NextRequest, { params }: { params: { slug: string; puntId: string } }) {
  return ambActor(
    req,
    params.slug,
    "VIEW",
    async (actor) => {
      const body = await llegirJson<{ operacio?: unknown; params?: unknown }>(req);
      const operacio = body.operacio;
      if (!esOperacioPunt(operacio)) throw new ProgramaError("Operació de l'assistent no vàlida", "BAD_INPUT");
      const opParams = body.params && typeof body.params === "object" && !Array.isArray(body.params) ? (body.params as Record<string, unknown>) : {};

      const puntId = params.puntId;
      const programaId = await programaDelPunt(puntId, actor);
      const acces = await resolAcces(actor, programaId);
      exigeix(acces, "ia");
      exigeix(acces, "editar");
      // Model d'IA de l'espai (Configuració → Model d'IA): error HTTP normal si no n'hi ha cap
      await exigeixModelIA(actor.espai.id);

      const rl = checkRateLimit(`programa-ia:${actor.userId}`, 20, 10 * 60_000);
      if (!rl.allowed) {
        return errorResponse("Has superat el límit de 20 operacions de l'assistent cada 10 minuts. Torna-ho a provar d'aquí a una estona.", "RATE_LIMITED", 429);
      }

      return respostaNDJSON(async (emet) => {
        const resultat = await executarOperacioPunt(actor, puntId, operacio, opParams, emet);
        await registrarIA(actor, programaId, { operacio, puntId, resultat: resumResultatIA(resultat) }).catch(() => null);
        return resultat;
      });
    },
    { via: "IA" }
  );
}
