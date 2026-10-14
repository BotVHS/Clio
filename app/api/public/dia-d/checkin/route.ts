/**
 * POST /api/public/dia-d/checkin — arribada, relleu, sortida o absència a la mesa.
 * Idempotent per clientId. Mai es desen coordenades (N-11): només, opcionalment, si el
 * dispositiu era dins del radi del col·legi.
 */
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse, zodErrorResponse } from "@/lib/api-utils";
import { audit } from "@/lib/audit-logger";
import { checkRateLimit } from "@/lib/rate-limit";
import { checkinSchema } from "@/lib/diad-schemas";
import { cosInvalid, json, llegeixJson, metaReq } from "@/lib/diad";
import { autorAudit, requireActorDiaD } from "@/lib/diad-acces";
import type { CheckinResposta } from "@/lib/diad-contracte";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const r = await requireActorDiaD(req);
  if (!r.ok) return r.response;
  const a = r.actor;
  if (!a.personaId) return errorResponse("Cal una fitxa d'interventor per fer el check-in", "SENSE_PERSONA", 403);
  if (!checkRateLimit(`diad-checkin:${a.personaId}`, 60, 60_000).allowed) return errorResponse("Massa peticions", "RATE_LIMITED", 429);
  const body = await llegeixJson(req);
  if (body === null) return cosInvalid();
  const parsed = checkinSchema.safeParse(body);
  if (!parsed.success) return zodErrorResponse(parsed.error);
  const d = parsed.data;
  const assignacio = a.assignacions.find((x) => (d.assignacioId ? x.id === d.assignacioId : x.mesaId === d.mesaId));
  if (!assignacio) return errorResponse("No tens cap assignació en aquesta mesa", "FORBIDDEN", 403);
  const existent = await prisma.diaDCheckin.findUnique({ where: { personaId_clientId: { personaId: a.personaId, clientId: d.clientId } } });
  if (existent) return json<CheckinResposta>({ id: existent.id, tipus: existent.tipus, at: existent.at.toISOString(), duplicat: true });
  const clientAt = d.clientAt ? new Date(d.clientAt) : null;
  const ara = new Date();
  // Un check-in fet sense connexió arriba quan es buida la cua: compta l'hora del dispositiu si és
  // plausible (darreres 12 h, sense futur), perquè la cobertura i l'ordre ARRIBADA→SORTIDA siguin
  // els reals i no l'hora de sincronització
  const at = clientAt && clientAt.getTime() <= ara.getTime() + 2 * 60_000 && clientAt.getTime() >= ara.getTime() - 12 * 3600_000 ? new Date(Math.min(clientAt.getTime(), ara.getTime())) : ara;
  const c = await prisma.diaDCheckin.create({ data: { assignacioId: assignacio.id, personaId: a.personaId, tipus: d.tipus, at, clientAt, clientId: d.clientId } }).catch(async (err) => {
    const ja = await prisma.diaDCheckin.findUnique({ where: { personaId_clientId: { personaId: a.personaId!, clientId: d.clientId } } });
    if (ja) return ja;
    throw err;
  });
  await audit({
    ...autorAudit(a),
    action: "DIAD_CHECKIN",
    resource: "DiaDCheckin",
    resourceId: c.id,
    details: { eleccioId: a.eleccioId, personaId: a.personaId, mesaId: assignacio.mesaId, tipus: d.tipus, dinsRadi: d.dinsRadi ?? null, desfasamentRellotgeS: clientAt ? Math.round((ara.getTime() - clientAt.getTime()) / 1000) : null },
    ...metaReq(req),
  });
  return json<CheckinResposta>({ id: c.id, tipus: c.tipus, at: c.at.toISOString(), duplicat: false }, { status: 201 });
}
