/**
 * PATCH  /api/dia-d/eleccions/[id]/meses/[mid] — electors, col·legi, prioritària, fites (diad EDIT)
 * DELETE /api/dia-d/eleccions/[id]/meses/[mid] — no es pot si ja té actes o recomptes
 */
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse, zodErrorResponse } from "@/lib/api-utils";
import { checkPermission } from "@/lib/api-permissions";
import { audit } from "@/lib/audit-logger";
import { mesaEditaSchema } from "@/lib/diad-schemas";
import { cosInvalid, json, llegeixJson, mesaDTO, metaReq, noTrobat } from "@/lib/diad";
import type { Mesa, Ok } from "@/lib/diad-contracte";

export const dynamic = "force-dynamic";
type Params = { params: { id: string; mid: string } };

export async function PATCH(req: NextRequest, { params }: Params) {
  const perm = await checkPermission("diad", "EDIT");
  if (!perm.ok) return perm.response;
  const user = perm.session.user;
  const m = await prisma.diaDMesa.findFirst({ where: { id: params.mid, eleccioId: params.id } });
  if (!m) return noTrobat("Mesa");
  const body = await llegeixJson(req);
  if (body === null) return cosInvalid();
  const parsed = mesaEditaSchema.safeParse(body);
  if (!parsed.success) return zodErrorResponse(parsed.error);
  const d = parsed.data;
  if (d.colegiId) {
    const c = await prisma.diaDColegi.findFirst({ where: { id: d.colegiId, eleccioId: params.id }, select: { municipiIne: true } });
    if (!c || c.municipiIne !== m.municipiIne) return errorResponse("El col·legi no existeix o és d'un altre municipi", "VALIDATION_ERROR", 400);
  }
  const act = await prisma.diaDMesa.update({
    where: { id: m.id },
    data: {
      ...(d.electors !== undefined ? { electors: d.electors } : {}),
      ...(d.colegiId !== undefined ? { colegiId: d.colegiId } : {}),
      ...(d.prioritaria !== undefined ? { prioritaria: d.prioritaria } : {}),
      ...(d.constituidaAt !== undefined ? { constituidaAt: d.constituidaAt ? new Date(d.constituidaAt) : null } : {}),
      ...(d.tancadaAt !== undefined ? { tancadaAt: d.tancadaAt ? new Date(d.tancadaAt) : null } : {}),
    },
    include: { colegi: { select: { nom: true, municipiNom: true } } },
  });
  await audit({ userId: user.id, userEmail: user.email, action: "DIAD_MESA_UPDATE", resource: "DiaDMesa", resourceId: m.id, details: { eleccioId: params.id, camps: Object.keys(d) }, ...metaReq(req) });
  return json<Mesa>(mesaDTO(act));
}

export async function DELETE(req: NextRequest, { params }: Params) {
  const perm = await checkPermission("diad", "EDIT");
  if (!perm.ok) return perm.response;
  const user = perm.session.user;
  const m = await prisma.diaDMesa.findFirst({ where: { id: params.mid, eleccioId: params.id }, include: { _count: { select: { actes: true, recomptes: true } } } });
  if (!m) return noTrobat("Mesa");
  if (m._count.actes || m._count.recomptes) return errorResponse("La mesa ja té actes o recomptes: no es pot eliminar", "TE_DADES", 409);
  await prisma.diaDMesa.delete({ where: { id: m.id } });
  await audit({ userId: user.id, userEmail: user.email, action: "DIAD_MESA_DELETE", resource: "DiaDMesa", resourceId: m.id, details: { eleccioId: params.id, codi: mesaDTO(m).codi }, ...metaReq(req) });
  return json<Ok>({ ok: true });
}
