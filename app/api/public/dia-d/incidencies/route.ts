/**
 * GET  /api/public/dia-d/incidencies — les meves incidències (?ambit=1: les de l'àmbit, per a coordinadors)
 * POST /api/public/dia-d/incidencies — registra una incidència (2 tocs: només cal el codi;
 *      la mesa per defecte és la de l'assignació). Idempotent per clientId.
 */
import { NextRequest } from "next/server";
import { errorResponse, zodErrorResponse } from "@/lib/api-utils";
import { audit } from "@/lib/audit-logger";
import { checkRateLimit } from "@/lib/rate-limit";
import { incidenciaCreaSchema } from "@/lib/diad-schemas";
import { cosInvalid, json, llegeixJson, metaReq } from "@/lib/diad";
import { autorAudit, esCoordinador, requireActorDiaD } from "@/lib/diad-acces";
import { carregaElement, carregaElements, creaIncidencia } from "@/lib/diad-triatge";
import { tipusIncidencia } from "@/lib/diad-incidencies";
import { ubicacioCamp } from "@/lib/diad-camp";
import type { CreacioCampResposta, ElementsCampResposta } from "@/lib/diad-contracte";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const r = await requireActorDiaD(req);
  if (!r.ok) return r.response;
  const a = r.actor;
  const ambit = req.nextUrl.searchParams.get("ambit") === "1" && esCoordinador(a);
  if (!ambit && !a.personaId) return json<ElementsCampResposta>({ items: [] });
  const items = await carregaElements(a, { kind: "INCIDENCIA", ...(ambit ? {} : { creadaPerPersonaId: a.personaId! }), limit: 300 });
  return json<ElementsCampResposta>({ items });
}

export async function POST(req: NextRequest) {
  const r = await requireActorDiaD(req);
  if (!r.ok) return r.response;
  const a = r.actor;
  if (!checkRateLimit(`diad-inc:${a.personaId ?? a.userId}`, 30, 60_000).allowed) return errorResponse("Massa peticions", "RATE_LIMITED", 429);
  const body = await llegeixJson(req);
  if (body === null) return cosInvalid();
  const parsed = incidenciaCreaSchema.safeParse(body);
  if (!parsed.success) return zodErrorResponse(parsed.error);
  const d = parsed.data;
  if (!tipusIncidencia(d.codi)) return errorResponse("Tipus d'incidència desconegut", "VALIDATION_ERROR", 400);
  const u = await ubicacioCamp(a, d);
  if (!u) return errorResponse("No tens accés a aquesta mesa o col·legi", "FORBIDDEN", 403);
  const { incidencia, duplicat } = await creaIncidencia(a.eleccio, {
    clientId: d.clientId,
    codi: d.codi,
    ubicacio: u,
    descripcio: d.descripcio,
    gravetat: d.gravetat,
    fase: d.fase,
    protestaFormulada: d.protestaFormulada,
    consignadaActa: d.consignadaActa,
    reclamacioJE: d.reclamacioJE,
    ocorregudaAt: d.ocorregudaAt ? new Date(d.ocorregudaAt) : undefined,
    creadaPerPersonaId: a.personaId,
    creadaPerUserId: a.personaId ? null : a.userId,
    prioritaria: u.prioritaria,
  });
  if (!duplicat) {
    await audit({
      ...autorAudit(a),
      action: "DIAD_INCIDENCIA_CREATE",
      resource: "DiaDIncidencia",
      resourceId: incidencia.id,
      details: { eleccioId: a.eleccioId, personaId: a.personaId, codi: incidencia.codi, gravetat: incidencia.gravetat, mesaId: incidencia.mesaId, nivell: incidencia.nivellActual },
      ...metaReq(req),
    });
  }
  const element = await carregaElement(a, "INCIDENCIA", incidencia.id);
  if (!element) return errorResponse("Incidència no visible", "NOT_FOUND", 404);
  return json<CreacioCampResposta>({ element, duplicat }, { status: duplicat ? 200 : 201 });
}
