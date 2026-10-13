/**
 * PATCH  /api/dia-d/eleccions/[id]/colegis/[cid] (diad EDIT)
 * DELETE /api/dia-d/eleccions/[id]/colegis/[cid] — les meses queden sense col·legi
 */
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse, zodErrorResponse } from "@/lib/api-utils";
import { checkPermission } from "@/lib/api-permissions";
import { audit } from "@/lib/audit-logger";
import { colegiEditaSchema } from "@/lib/diad-schemas";
import { colegiDTO, cosInvalid, esUnic, json, llegeixJson, metaReq, noTrobat } from "@/lib/diad";
import { resolAmbitMunicipi } from "@/lib/diad-territori";
import type { Colegi, Ok } from "@/lib/diad-contracte";

export const dynamic = "force-dynamic";
type Params = { params: { id: string; cid: string } };

export async function PATCH(req: NextRequest, { params }: Params) {
  const perm = await checkPermission("diad", "EDIT");
  if (!perm.ok) return perm.response;
  const user = perm.session.user;
  const c = await prisma.diaDColegi.findFirst({ where: { id: params.cid, eleccioId: params.id } });
  if (!c) return noTrobat("Col·legi");
  const body = await llegeixJson(req);
  if (body === null) return cosInvalid();
  const parsed = colegiEditaSchema.safeParse(body);
  if (!parsed.success) return zodErrorResponse(parsed.error);
  const d = parsed.data;
  const territori = d.municipiIne && d.municipiIne !== c.municipiIne ? resolAmbitMunicipi(d.municipiIne) : null;
  try {
    const act = await prisma.diaDColegi.update({
      where: { id: c.id },
      data: { ...d, ...(territori ? { comarcaCodi: territori.comarcaCodi, vegueriaCodi: territori.vegueriaCodi, municipiNom: d.municipiNom ?? territori.nom } : {}) },
      include: { _count: { select: { meses: true } } },
    });
    await audit({ userId: user.id, userEmail: user.email, action: "DIAD_COLEGI_UPDATE", resource: "DiaDColegi", resourceId: c.id, details: { eleccioId: params.id, camps: Object.keys(d) }, ...metaReq(req) });
    return json<Colegi>(colegiDTO(act));
  } catch (err) {
    if (esUnic(err)) return errorResponse("Ja hi ha un col·legi amb aquest nom al municipi", "DUPLICAT", 409);
    throw err;
  }
}

export async function DELETE(req: NextRequest, { params }: Params) {
  const perm = await checkPermission("diad", "EDIT");
  if (!perm.ok) return perm.response;
  const user = perm.session.user;
  const c = await prisma.diaDColegi.findFirst({ where: { id: params.cid, eleccioId: params.id } });
  if (!c) return noTrobat("Col·legi");
  await prisma.diaDColegi.delete({ where: { id: c.id } });
  await audit({ userId: user.id, userEmail: user.email, action: "DIAD_COLEGI_DELETE", resource: "DiaDColegi", resourceId: c.id, details: { eleccioId: params.id, municipiIne: c.municipiIne }, ...metaReq(req) });
  return json<Ok>({ ok: true });
}
