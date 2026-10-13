/**
 * PATCH  /api/dia-d/eleccions/[id]/assignacions/[aid] — canvi de mesa, torn o acreditació (diad.persones EDIT)
 * DELETE /api/dia-d/eleccions/[id]/assignacions/[aid]
 */
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse, zodErrorResponse } from "@/lib/api-utils";
import { checkPermission } from "@/lib/api-permissions";
import { hasPermission } from "@/lib/permissions";
import { audit } from "@/lib/audit-logger";
import { assignacioEditaSchema } from "@/lib/diad-schemas";
import { carregaEleccio, cosInvalid, json, llegeixJson, metaReq, noTrobat } from "@/lib/diad";
import { assignacioDTO, includeAssignacio, validaDestiAssignacio } from "@/lib/diad-assignacions";
import { terminiInterventorsTancat } from "@/lib/diad-core";
import type { Assignacio, Ok } from "@/lib/diad-contracte";

export const dynamic = "force-dynamic";
type Params = { params: { id: string; aid: string } };

export async function PATCH(req: NextRequest, { params }: Params) {
  const perm = await checkPermission("diad.persones", "EDIT");
  if (!perm.ok) return perm.response;
  const user = perm.session.user;
  const e = await carregaEleccio(params.id);
  if (!e) return noTrobat("Elecció");
  const a = await prisma.diaDAssignacio.findFirst({ where: { id: params.aid, eleccioId: e.id } });
  if (!a) return noTrobat("Assignació");
  const body = await llegeixJson(req);
  if (body === null) return cosInvalid();
  const parsed = assignacioEditaSchema.safeParse(body);
  if (!parsed.success) return zodErrorResponse(parsed.error);
  const d = parsed.data;
  const rol = d.rol ?? a.rol;
  const canviDesti = d.mesaId !== undefined || d.colegiId !== undefined || d.municipiIne !== undefined || (d.rol !== undefined && d.rol !== a.rol);
  const meta = metaReq(req);
  const esInterventor = rol === "INTERVENTOR" || rol === "INTERVENTOR_SUPLENT";
  if (canviDesti && esInterventor && terminiInterventorsTancat(e.data, new Date())) {
    const potForcar = d.forcar && (await hasPermission(user.id, user.role, "diad.configuracio", "EDIT"));
    if (!potForcar) return errorResponse("Ha passat el termini de nomenament d'interventors (art. 78.1): no es pot canviar la mesa d'un interventor", "TERMINI_INTERVENTORS", 409);
    await audit({ userId: user.id, userEmail: user.email, action: "DIAD_TERMINI_FORCAT", resource: "DiaDAssignacio", resourceId: a.id, details: { eleccioId: e.id, rol }, severity: "WARN", ...meta });
  }
  let desti: { colegiId: string | null; municipiIne: string | null } = { colegiId: a.colegiId, municipiIne: a.municipiIne };
  const mesaId = d.mesaId !== undefined ? d.mesaId : a.mesaId;
  if (canviDesti) {
    const v = await validaDestiAssignacio(e.id, { rol, personaId: a.personaId, mesaId, colegiId: d.colegiId !== undefined ? d.colegiId : mesaId ? null : a.colegiId, municipiIne: d.municipiIne !== undefined ? d.municipiIne : a.municipiIne }, a.id);
    if (!v.ok) return errorResponse(v.error, v.code, v.status);
    desti = v;
  }
  const act = await prisma.diaDAssignacio.update({
    where: { id: a.id },
    data: {
      rol,
      mesaId,
      colegiId: desti.colegiId,
      municipiIne: desti.municipiIne,
      ...(d.torn !== undefined ? { torn: d.torn } : {}),
      ...(d.estatAcreditacio !== undefined ? { estatAcreditacio: d.estatAcreditacio, acreditacioAt: d.estatAcreditacio === "ACREDITADA" ? new Date() : a.acreditacioAt } : {}),
      ...(d.acreditacioRef !== undefined ? { acreditacioRef: d.acreditacioRef } : {}),
    },
    include: includeAssignacio,
  });
  await audit({ userId: user.id, userEmail: user.email, action: "DIAD_ASSIGNACIO_UPDATE", resource: "DiaDAssignacio", resourceId: a.id, details: { eleccioId: e.id, camps: Object.keys(d), estatAcreditacio: act.estatAcreditacio }, ...meta });
  return json<Assignacio>(assignacioDTO(act, e.tipus));
}

export async function DELETE(req: NextRequest, { params }: Params) {
  const perm = await checkPermission("diad.persones", "EDIT");
  if (!perm.ok) return perm.response;
  const user = perm.session.user;
  const a = await prisma.diaDAssignacio.findFirst({ where: { id: params.aid, eleccioId: params.id } });
  if (!a) return noTrobat("Assignació");
  await prisma.diaDAssignacio.delete({ where: { id: a.id } });
  await audit({ userId: user.id, userEmail: user.email, action: "DIAD_ASSIGNACIO_DELETE", resource: "DiaDAssignacio", resourceId: a.id, details: { eleccioId: params.id, personaId: a.personaId, mesaId: a.mesaId }, ...metaReq(req) });
  return json<Ok>({ ok: true });
}
