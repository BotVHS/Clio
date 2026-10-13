/**
 * POST /api/public/dia-d/sollicituds/[sid]/cancel — «Ja no ho necessito» (creador o war room).
 */
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit } from "@/lib/audit-logger";
import { json, metaReq, noTrobat } from "@/lib/diad";
import { autorAudit, requireActorDiaD } from "@/lib/diad-acces";
import { carregaElement } from "@/lib/diad-triatge";
import { estatObert } from "@/lib/diad-core";
import type { ElementCua } from "@/lib/diad-contracte";

export const dynamic = "force-dynamic";
type Params = { params: { sid: string } };

export async function POST(req: NextRequest, { params }: Params) {
  const r = await requireActorDiaD(req);
  if (!r.ok) return r.response;
  const a = r.actor;
  const element = await carregaElement(a, "SOLLICITUD", params.sid);
  if (!element) return noTrobat("Sol·licitud");
  if (!element.permisos.cancellar) {
    if (!estatObert(element.estat)) return json<ElementCua>(element);
    return errorResponse("No pots cancel·lar aquesta sol·licitud", "FORBIDDEN", 403);
  }
  await prisma.diaDSollicitud.update({ where: { id: element.id }, data: { estat: "CANCELLADA", escalaAt: null, resoltaAt: new Date() } });
  await audit({ ...autorAudit(a), action: "DIAD_SOLLICITUD_CANCEL", resource: "DiaDSollicitud", resourceId: element.id, details: { eleccioId: a.eleccioId }, ...metaReq(req) });
  return json<ElementCua>((await carregaElement(a, "SOLLICITUD", element.id))!);
}
