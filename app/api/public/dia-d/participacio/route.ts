/**
 * PUT /api/public/dia-d/participacio — participació horària d'una mesa (§5.5): només el
 * darrer número de la llista numerada, MAI noms ni números de cens (N-02).
 */
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse, zodErrorResponse } from "@/lib/api-utils";
import { audit } from "@/lib/audit-logger";
import { participacioSchema } from "@/lib/diad-schemas";
import { cosInvalid, json, llegeixJson, metaReq } from "@/lib/diad";
import { autorAudit, mesaDeActor, requireActorDiaD } from "@/lib/diad-acces";
import { configAlertes, saltsImpossibles } from "@/lib/diad-core";
import type { ParticipacioResposta } from "@/lib/diad-contracte";

export const dynamic = "force-dynamic";

export async function PUT(req: NextRequest) {
  const r = await requireActorDiaD(req);
  if (!r.ok) return r.response;
  const a = r.actor;
  const body = await llegeixJson(req);
  if (body === null) return cosInvalid();
  const parsed = participacioSchema.safeParse(body);
  if (!parsed.success) return zodErrorResponse(parsed.error);
  const d = parsed.data;
  const mesa = await mesaDeActor(a, d.mesaId);
  if (!mesa) return errorResponse("No tens accés a aquesta mesa", "FORBIDDEN", 403);
  await prisma.diaDParticipacio.upsert({
    where: { mesaId_hora: { mesaId: mesa.id, hora: d.hora } },
    create: { mesaId: mesa.id, hora: d.hora, votants: d.votants, personaId: a.personaId, clientId: d.clientId ?? null },
    update: { votants: d.votants, personaId: a.personaId, clientId: d.clientId ?? null },
  });
  const punts = await prisma.diaDParticipacio.findMany({ where: { mesaId: mesa.id }, orderBy: { hora: "asc" } });
  const avisos: string[] = [];
  if (mesa.electors && d.votants > mesa.electors) avisos.push("Més votants que electors: comprova el número");
  const anteriors = punts.filter((p) => p.hora < d.hora);
  if (anteriors.some((p) => p.votants > d.votants)) avisos.push("El número és inferior al d'una hora anterior");
  if (saltsImpossibles(punts, configAlertes(a.eleccio.configAlertes).maxVotantsMinut, a.eleccio).some((s) => s.hora === d.hora)) avisos.push("Increment massa ràpid respecte de l'hora anterior");
  await audit({ ...autorAudit(a), action: "DIAD_PARTICIPACIO", resource: "DiaDMesa", resourceId: mesa.id, details: { eleccioId: a.eleccioId, hora: d.hora, votants: d.votants, avisos: avisos.length }, ...metaReq(req) });
  return json<ParticipacioResposta>({ hora: d.hora, votants: d.votants, percentatge: mesa.electors ? Math.round((d.votants / mesa.electors) * 1000) / 10 : null, avisos });
}
