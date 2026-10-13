/**
 * PATCH  /api/dia-d/eleccions/[id]/persones/[pid] — edició (diad.persones EDIT)
 * DELETE /api/dia-d/eleccions/[id]/persones/[pid] — elimina la persona i les seves assignacions,
 *        coordinacions i accessos (supressió RGPD)
 */
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse, zodErrorResponse } from "@/lib/api-utils";
import { checkPermission } from "@/lib/api-permissions";
import { audit } from "@/lib/audit-logger";
import { personaEditaSchema } from "@/lib/diad-schemas";
import { DadaInvalida, cosInvalid, esUnic, json, llegeixJson, metaReq, minimitzaPersona, noTrobat, xifraDadesPersona } from "@/lib/diad";
import type { Ok, PersonaMinima } from "@/lib/diad-contracte";

export const dynamic = "force-dynamic";
type Params = { params: { id: string; pid: string } };

export async function PATCH(req: NextRequest, { params }: Params) {
  const perm = await checkPermission("diad.persones", "EDIT");
  if (!perm.ok) return perm.response;
  const user = perm.session.user;
  const p = await prisma.diaDPersona.findFirst({ where: { id: params.pid, eleccioId: params.id } });
  if (!p) return noTrobat("Persona");
  const body = await llegeixJson(req);
  if (body === null) return cosInvalid();
  const parsed = personaEditaSchema.safeParse(body);
  if (!parsed.success) return zodErrorResponse(parsed.error);
  const d = parsed.data;
  let xifrat;
  try {
    xifrat = xifraDadesPersona({ dni: d.dni, telefon: d.telefon, email: d.email });
  } catch (err) {
    if (err instanceof DadaInvalida) return errorResponse(err.message, "VALIDATION_ERROR", 400);
    throw err;
  }
  try {
    const act = await prisma.diaDPersona.update({
      where: { id: p.id },
      data: {
        ...(d.nom !== undefined ? { nom: d.nom } : {}),
        ...(d.rolPrincipal !== undefined ? { rolPrincipal: d.rolPrincipal } : {}),
        ...(d.municipiIne !== undefined ? { municipiIne: d.municipiIne } : {}),
        ...(d.userId !== undefined ? { userId: d.userId } : {}),
        ...(d.notes !== undefined ? { notes: d.notes } : {}),
        ...(d.actiu !== undefined ? { actiu: d.actiu } : {}),
        ...(d.consentimentRecollit !== undefined ? { consentimentAt: d.consentimentRecollit ? p.consentimentAt ?? new Date() : null } : {}),
        ...xifrat,
      },
      include: { _count: { select: { assignacions: true } } },
    });
    if (d.actiu === false) {
      // Desactivar = revocar els accessos de camp
      await prisma.diaDAcces.updateMany({ where: { personaId: p.id, revocatAt: null }, data: { revocatAt: new Date() } });
    }
    await audit({
      userId: user.id,
      userEmail: user.email,
      action: "DIAD_PERSONA_UPDATE",
      resource: "DiaDPersona",
      resourceId: p.id,
      details: { eleccioId: params.id, camps: Object.keys(d) },
      ...metaReq(req),
    });
    return json<PersonaMinima>(minimitzaPersona(act));
  } catch (err) {
    if (esUnic(err)) return errorResponse("Ja hi ha una persona amb aquest DNI o aquest usuari en aquesta elecció", "DUPLICAT", 409);
    throw err;
  }
}

export async function DELETE(req: NextRequest, { params }: Params) {
  const perm = await checkPermission("diad.persones", "EDIT");
  if (!perm.ok) return perm.response;
  const user = perm.session.user;
  const p = await prisma.diaDPersona.findFirst({ where: { id: params.pid, eleccioId: params.id }, include: { _count: { select: { assignacions: true, coordinacions: true } } } });
  if (!p) return noTrobat("Persona");
  await prisma.diaDPersona.delete({ where: { id: p.id } });
  await audit({
    userId: user.id,
    userEmail: user.email,
    action: "DIAD_PERSONA_DELETE",
    resource: "DiaDPersona",
    resourceId: p.id,
    details: { eleccioId: params.id, assignacions: p._count.assignacions, coordinacions: p._count.coordinacions },
    severity: "WARN",
    ...metaReq(req),
  });
  return json<Ok>({ ok: true });
}
