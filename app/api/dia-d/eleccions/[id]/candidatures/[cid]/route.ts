/**
 * PATCH  /api/dia-d/eleccions/[id]/candidatures/[cid] (diad.configuracio EDIT)
 * DELETE /api/dia-d/eleccions/[id]/candidatures/[cid] — no es pot si ja té vots registrats
 */
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse, zodErrorResponse } from "@/lib/api-utils";
import { checkPermission } from "@/lib/api-permissions";
import { audit } from "@/lib/audit-logger";
import { candidaturaEditaSchema } from "@/lib/diad-schemas";
import { candidaturaDTO, cosInvalid, esUnic, json, llegeixJson, metaReq, noTrobat } from "@/lib/diad";
import type { Candidatura, Ok } from "@/lib/diad-contracte";

export const dynamic = "force-dynamic";
type Params = { params: { id: string; cid: string } };

export async function PATCH(req: NextRequest, { params }: Params) {
  const perm = await checkPermission("diad.configuracio", "EDIT");
  if (!perm.ok) return perm.response;
  const user = perm.session.user;
  const c = await prisma.diaDCandidatura.findFirst({ where: { id: params.cid, eleccioId: params.id } });
  if (!c) return noTrobat("Candidatura");
  const body = await llegeixJson(req);
  if (body === null) return cosInvalid();
  const parsed = candidaturaEditaSchema.safeParse(body);
  if (!parsed.success) return zodErrorResponse(parsed.error);
  try {
    const act = await prisma.diaDCandidatura.update({ where: { id: c.id }, data: parsed.data });
    await audit({ userId: user.id, userEmail: user.email, action: "DIAD_CANDIDATURA_UPDATE", resource: "DiaDCandidatura", resourceId: c.id, details: { eleccioId: params.id, camps: Object.keys(parsed.data) }, ...metaReq(req) });
    return json<Candidatura>(candidaturaDTO(act));
  } catch (err) {
    if (esUnic(err)) return errorResponse("Ja hi ha una candidatura amb aquestes sigles en aquest àmbit", "DUPLICAT", 409);
    throw err;
  }
}

export async function DELETE(req: NextRequest, { params }: Params) {
  const perm = await checkPermission("diad.configuracio", "EDIT");
  if (!perm.ok) return perm.response;
  const user = perm.session.user;
  const c = await prisma.diaDCandidatura.findFirst({ where: { id: params.cid, eleccioId: params.id }, include: { _count: { select: { linies: true } } } });
  if (!c) return noTrobat("Candidatura");
  if (c._count.linies > 0) return errorResponse("La candidatura ja té vots registrats en recomptes: no es pot eliminar", "TE_VOTS", 409);
  await prisma.diaDCandidatura.delete({ where: { id: c.id } });
  await audit({ userId: user.id, userEmail: user.email, action: "DIAD_CANDIDATURA_DELETE", resource: "DiaDCandidatura", resourceId: c.id, details: { eleccioId: params.id, sigles: c.sigles }, ...metaReq(req) });
  return json<Ok>({ ok: true });
}
