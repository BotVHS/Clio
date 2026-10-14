/**
 * GET  /api/public/dia-d/sollicituds — les meves sol·licituds (?ambit=1 per a coordinadors)
 * POST /api/public/dia-d/sollicituds — «Demanar ajuda» (2 tocs: tipus + urgència). Idempotent
 *      per clientId. Si ja n'hi ha una d'oberta del mateix tipus → 409 JA_OBERTA (amb l'id)
 *      excepte `novaIgualment`.
 */
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse, zodErrorResponse } from "@/lib/api-utils";
import { audit } from "@/lib/audit-logger";
import { checkRateLimit } from "@/lib/rate-limit";
import { sollicitudCreaSchema } from "@/lib/diad-schemas";
import { CAPCALERES_DIAD, cosInvalid, json, llegeixJson, metaReq } from "@/lib/diad";
import { autorAudit, esCoordinador, requireActorDiaD } from "@/lib/diad-acces";
import { carregaElement, carregaElements, creaSollicitud } from "@/lib/diad-triatge";
import { ubicacioCamp } from "@/lib/diad-camp";
import type { CreacioCampResposta, ElementsCampResposta } from "@/lib/diad-contracte";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const r = await requireActorDiaD(req);
  if (!r.ok) return r.response;
  const a = r.actor;
  const ambit = req.nextUrl.searchParams.get("ambit") === "1" && esCoordinador(a);
  if (!ambit && !a.personaId) return json<ElementsCampResposta>({ items: [] });
  const items = await carregaElements(a, { kind: "SOLLICITUD", ...(ambit ? {} : { creadaPerPersonaId: a.personaId! }), limit: 300 });
  return json<ElementsCampResposta>({ items });
}

export async function POST(req: NextRequest) {
  const r = await requireActorDiaD(req);
  if (!r.ok) return r.response;
  const a = r.actor;
  if (!checkRateLimit(`diad-sol:${a.personaId ?? a.userId}`, 30, 60_000).allowed) return errorResponse("Massa peticions", "RATE_LIMITED", 429);
  const body = await llegeixJson(req);
  if (body === null) return cosInvalid();
  const parsed = sollicitudCreaSchema.safeParse(body);
  if (!parsed.success) return zodErrorResponse(parsed.error);
  const d = parsed.data;
  const u = await ubicacioCamp(a, d);
  if (!u) return errorResponse("No tens accés a aquesta mesa o col·legi", "FORBIDDEN", 403);
  // Un reintent de la cua (mateix clientId) ha de tornar la mateixa sol·licitud (200), no un 409
  const jaEnviada = a.personaId && d.clientId ? await prisma.diaDSollicitud.findFirst({ where: { creadaPerPersonaId: a.personaId, clientId: d.clientId }, select: { id: true } }) : null;
  if (a.personaId && !d.novaIgualment && !jaEnviada) {
    const oberta = await prisma.diaDSollicitud.findFirst({
      where: { creadaPerPersonaId: a.personaId, tipus: d.tipus, estat: { in: ["OBERTA", "PRESA", "EN_CURS"] }, NOT: { clientId: d.clientId } },
      select: { id: true, createdAt: true },
    });
    if (oberta) {
      return NextResponse.json({ error: "Ja tens una sol·licitud oberta d'aquest tipus", code: "JA_OBERTA", sollicitudId: oberta.id, createdAt: oberta.createdAt.toISOString() }, { status: 409, headers: CAPCALERES_DIAD });
    }
  }
  const { sollicitud, duplicat } = await creaSollicitud(a.eleccio, {
    clientId: d.clientId,
    tipus: d.tipus,
    urgent: d.urgent,
    ubicacio: u,
    descripcio: d.descripcio,
    creadaPerPersonaId: a.personaId,
    creadaPerUserId: a.personaId ? null : a.userId,
    prioritaria: u.prioritaria,
  });
  if (!duplicat) {
    await audit({
      ...autorAudit(a),
      action: "DIAD_SOLLICITUD_CREATE",
      resource: "DiaDSollicitud",
      resourceId: sollicitud.id,
      details: { eleccioId: a.eleccioId, personaId: a.personaId, tipus: sollicitud.tipus, prioritat: sollicitud.prioritat, nivell: sollicitud.nivellActual },
      ...metaReq(req),
    });
  }
  const element = await carregaElement(a, "SOLLICITUD", sollicitud.id);
  if (!element) return errorResponse("Sol·licitud no visible", "NOT_FOUND", 404);
  return json<CreacioCampResposta>({ element, duplicat }, { status: duplicat ? 200 : 201 });
}
