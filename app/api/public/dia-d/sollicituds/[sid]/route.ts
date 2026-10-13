/**
 * GET   /api/public/dia-d/sollicituds/[sid] — detall (element + historial d'escalades)
 * PATCH /api/public/dia-d/sollicituds/[sid] — el creador hi afegeix detalls o la marca urgent
 *       («Torna a avisar»: puja la prioritat i reinicia el temps d'escalada).
 */
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse, zodErrorResponse } from "@/lib/api-utils";
import { audit } from "@/lib/audit-logger";
import { sollicitudEditaSchema } from "@/lib/diad-schemas";
import { cosInvalid, json, llegeixJson, metaReq, noTrobat } from "@/lib/diad";
import { autorAudit, requireActorDiaD } from "@/lib/diad-acces";
import { carregaElement, historialEscalat } from "@/lib/diad-triatge";
import { calculaEscalaAt, configEscalat, estatObert } from "@/lib/diad-core";
import type { ElementCua, EscalatHistoric } from "@/lib/diad-contracte";

export const dynamic = "force-dynamic";
type Params = { params: { sid: string } };

export async function GET(req: NextRequest, { params }: Params) {
  const r = await requireActorDiaD(req);
  if (!r.ok) return r.response;
  const element = await carregaElement(r.actor, "SOLLICITUD", params.sid);
  if (!element) return noTrobat("Sol·licitud");
  return json<{ element: ElementCua; escalades: EscalatHistoric[] }>({ element, escalades: await historialEscalat("SOLLICITUD", params.sid) });
}

export async function PATCH(req: NextRequest, { params }: Params) {
  const r = await requireActorDiaD(req);
  if (!r.ok) return r.response;
  const a = r.actor;
  const element = await carregaElement(a, "SOLLICITUD", params.sid);
  if (!element) return noTrobat("Sol·licitud");
  if (!a.personaId || element.creadaPer?.id !== a.personaId) return errorResponse("Només qui l'ha creada la pot modificar", "FORBIDDEN", 403);
  const body = await llegeixJson(req);
  if (body === null) return cosInvalid();
  const parsed = sollicitudEditaSchema.safeParse(body);
  if (!parsed.success) return zodErrorResponse(parsed.error);
  const d = parsed.data;
  const urgentNou = d.urgent && element.prioritat !== "URGENT" && estatObert(element.estat);
  await prisma.diaDSollicitud.update({
    where: { id: element.id },
    data: {
      ...(d.descripcio !== undefined ? { descripcio: d.descripcio } : {}),
      ...(urgentNou ? { prioritat: "URGENT", escalaAt: element.primeraRespostaAt || element.presaAt ? null : calculaEscalaAt("URGENT", configEscalat(a.eleccio.configEscalat), new Date()) } : {}),
    },
  });
  await audit({ ...autorAudit(a), action: "DIAD_SOLLICITUD_UPDATE", resource: "DiaDSollicitud", resourceId: element.id, details: { eleccioId: a.eleccioId, camps: Object.keys(d), urgent: !!urgentNou }, ...metaReq(req) });
  return json<ElementCua>((await carregaElement(a, "SOLLICITUD", element.id))!);
}
