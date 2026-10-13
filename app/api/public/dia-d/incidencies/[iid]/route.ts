/**
 * GET   /api/public/dia-d/incidencies/[iid] — detall (element + historial d'escalades)
 * PATCH /api/public/dia-d/incidencies/[iid] — «Afegeix detalls»: descripció, gravetat i
 *       marques (protesta, consta a l'acta, reclamació). Creador o coordinador amb accés.
 */
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse, zodErrorResponse } from "@/lib/api-utils";
import { audit } from "@/lib/audit-logger";
import { incidenciaEditaSchema } from "@/lib/diad-schemas";
import { cosInvalid, json, llegeixJson, metaReq, noTrobat } from "@/lib/diad";
import { autorAudit, requireActorDiaD } from "@/lib/diad-acces";
import { carregaElement, historialEscalat } from "@/lib/diad-triatge";
import { prioritatPerDefecte, estatObert } from "@/lib/diad-core";
import type { ElementCua, EscalatHistoric } from "@/lib/diad-contracte";

export const dynamic = "force-dynamic";
type Params = { params: { iid: string } };

export async function GET(req: NextRequest, { params }: Params) {
  const r = await requireActorDiaD(req);
  if (!r.ok) return r.response;
  const element = await carregaElement(r.actor, "INCIDENCIA", params.iid);
  if (!element) return noTrobat("Incidència");
  return json<{ element: ElementCua; escalades: EscalatHistoric[] }>({ element, escalades: await historialEscalat("INCIDENCIA", params.iid) });
}

export async function PATCH(req: NextRequest, { params }: Params) {
  const r = await requireActorDiaD(req);
  if (!r.ok) return r.response;
  const a = r.actor;
  const element = await carregaElement(a, "INCIDENCIA", params.iid);
  if (!element) return noTrobat("Incidència");
  const esCreador = !!a.personaId && element.creadaPer?.id === a.personaId;
  if (!esCreador && !element.permisos.actuar) return errorResponse("No pots modificar aquesta incidència", "FORBIDDEN", 403);
  const body = await llegeixJson(req);
  if (body === null) return cosInvalid();
  const parsed = incidenciaEditaSchema.safeParse(body);
  if (!parsed.success) return zodErrorResponse(parsed.error);
  const d = parsed.data;
  const prioritat = d.gravetat && estatObert(element.estat) ? prioritatPerDefecte({ kind: "INCIDENCIA", gravetat: d.gravetat }) : undefined;
  await prisma.diaDIncidencia.update({ where: { id: element.id }, data: { ...d, ...(prioritat ? { prioritat } : {}) } });
  await audit({ ...autorAudit(a), action: "DIAD_INCIDENCIA_UPDATE", resource: "DiaDIncidencia", resourceId: element.id, details: { eleccioId: a.eleccioId, camps: Object.keys(d) }, ...metaReq(req) });
  return json<ElementCua>((await carregaElement(a, "INCIDENCIA", element.id))!);
}
