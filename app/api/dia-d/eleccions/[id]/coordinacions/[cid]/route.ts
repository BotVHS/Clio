/**
 * PATCH  /api/dia-d/eleccions/[id]/coordinacions/[cid] — titular, actiu, torn (diad.coordinacio EDIT)
 * DELETE /api/dia-d/eleccions/[id]/coordinacions/[cid] — ?reassignaA=<personaId> reassigna els
 *        elements oberts; si no, queden sense assignar (tornen a la safata de l'àmbit)
 */
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse, zodErrorResponse } from "@/lib/api-utils";
import { checkPermission } from "@/lib/api-permissions";
import { audit } from "@/lib/audit-logger";
import { coordinacioEditaSchema } from "@/lib/diad-schemas";
import { cosInvalid, json, llegeixJson, metaReq, noTrobat } from "@/lib/diad";
import { coordinacioDTO } from "@/lib/diad-assignacions";
import type { Coordinacio, CoordinacioEliminadaResposta } from "@/lib/diad-contracte";

export const dynamic = "force-dynamic";
type Params = { params: { id: string; cid: string } };

export async function PATCH(req: NextRequest, { params }: Params) {
  const perm = await checkPermission("diad.coordinacio", "EDIT");
  if (!perm.ok) return perm.response;
  const user = perm.session.user;
  const c = await prisma.diaDCoordinacio.findFirst({ where: { id: params.cid, eleccioId: params.id } });
  if (!c) return noTrobat("Coordinació");
  const body = await llegeixJson(req);
  if (body === null) return cosInvalid();
  const parsed = coordinacioEditaSchema.safeParse(body);
  if (!parsed.success) return zodErrorResponse(parsed.error);
  const d = parsed.data;
  if (d.principal && !c.principal) {
    const titular = await prisma.diaDCoordinacio.findFirst({
      where: { eleccioId: c.eleccioId, nivell: c.nivell, vegueriaCodi: c.vegueriaCodi, comarcaCodi: c.comarcaCodi, municipiIne: c.municipiIne, colegiId: c.colegiId, principal: true, actiu: true, NOT: { id: c.id } },
      include: { persona: { select: { nom: true } } },
    });
    if (titular) return errorResponse(`Aquest àmbit ja té titular: ${titular.persona.nom}`, "TITULAR_EXISTENT", 409);
  }
  const act = await prisma.diaDCoordinacio.update({
    where: { id: c.id },
    data: {
      ...(d.principal !== undefined ? { principal: d.principal } : {}),
      ...(d.actiu !== undefined ? { actiu: d.actiu } : {}),
      ...(d.tornInici !== undefined ? { tornInici: d.tornInici ? new Date(d.tornInici) : null } : {}),
      ...(d.tornFi !== undefined ? { tornFi: d.tornFi ? new Date(d.tornFi) : null } : {}),
    },
    include: { persona: { select: { nom: true, telefonXifrat: true } } },
  });
  await audit({ userId: user.id, userEmail: user.email, action: "DIAD_COORDINACIO_UPDATE", resource: "DiaDCoordinacio", resourceId: c.id, details: { eleccioId: params.id, camps: Object.keys(d) }, ...metaReq(req) });
  const colegis = new Map<string, string>();
  if (act.colegiId) {
    const col = await prisma.diaDColegi.findUnique({ where: { id: act.colegiId }, select: { nom: true } });
    if (col) colegis.set(act.colegiId, col.nom);
  }
  return json<Coordinacio>(await coordinacioDTO(act, colegis, new Map()));
}

export async function DELETE(req: NextRequest, { params }: Params) {
  const perm = await checkPermission("diad.coordinacio", "EDIT");
  if (!perm.ok) return perm.response;
  const user = perm.session.user;
  const c = await prisma.diaDCoordinacio.findFirst({ where: { id: params.cid, eleccioId: params.id } });
  if (!c) return noTrobat("Coordinació");
  const reassignaA = req.nextUrl.searchParams.get("reassignaA");
  if (reassignaA && !(await prisma.diaDPersona.findFirst({ where: { id: reassignaA, eleccioId: params.id, actiu: true }, select: { id: true } }))) {
    return errorResponse("La persona a qui es reassigna no existeix", "NOT_FOUND", 404);
  }
  // Si la persona no té cap altra coordinació, els seus elements oberts es reassignen o s'alliberen
  const altres = await prisma.diaDCoordinacio.count({ where: { personaId: c.personaId, actiu: true, NOT: { id: c.id } } });
  let reassignats = 0;
  if (!altres) {
    const where = { eleccioId: params.id, assignadaAId: c.personaId, estat: { in: ["OBERTA", "PRESA", "EN_CURS"] as ("OBERTA" | "PRESA" | "EN_CURS")[] } };
    const data = reassignaA ? { assignadaAId: reassignaA } : { assignadaAId: null, estat: "OBERTA" as const, presaAt: null };
    const [a, b] = await prisma.$transaction([prisma.diaDIncidencia.updateMany({ where, data }), prisma.diaDSollicitud.updateMany({ where, data })]);
    reassignats = a.count + b.count;
  }
  await prisma.diaDCoordinacio.delete({ where: { id: c.id } });
  await audit({ userId: user.id, userEmail: user.email, action: "DIAD_COORDINACIO_DELETE", resource: "DiaDCoordinacio", resourceId: c.id, details: { eleccioId: params.id, personaId: c.personaId, nivell: c.nivell, reassignats, reassignaA }, ...metaReq(req) });
  return json<CoordinacioEliminadaResposta>({ ok: true, reassignats });
}
