/**
 * GET  /api/dia-d/eleccions/[id]/missatges — avisos enviats amb acusos de lectura (diad.warroom VIEW)
 * POST /api/dia-d/eleccions/[id]/missatges — envia un avís a un segment (àmbit i/o rol)
 *      (diad.warroom EDIT). Només comunicació interna operativa.
 */
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse, zodErrorResponse } from "@/lib/api-utils";
import { checkPermission } from "@/lib/api-permissions";
import { audit } from "@/lib/audit-logger";
import { notify } from "@/lib/notificacions";
import { missatgeDifusioSchema } from "@/lib/diad-schemas";
import { carregaEleccio, cosInvalid, json, llegeixJson, metaReq, noTrobat } from "@/lib/diad";
import { destinataris, missatgeDTO, personesUbicades, esDestinatari } from "@/lib/diad-missatges";
import type { MissatgeDifusio, MissatgesResposta } from "@/lib/diad-contracte";

export const dynamic = "force-dynamic";
type Params = { params: { id: string } };

export async function GET(_req: NextRequest, { params }: Params) {
  const perm = await checkPermission("diad.warroom", "VIEW");
  if (!perm.ok) return perm.response;
  const e = await carregaEleccio(params.id);
  if (!e) return noTrobat("Elecció");
  const [rows, persones] = await Promise.all([prisma.diaDMissatge.findMany({ where: { eleccioId: e.id }, orderBy: { createdAt: "desc" }, take: 200 }), personesUbicades(e.id)]);
  const items = await Promise.all(rows.map((m) => missatgeDTO(m, persones.filter((p) => esDestinatari(p, m)).length)));
  return json<MissatgesResposta>({ items });
}

export async function POST(req: NextRequest, { params }: Params) {
  const perm = await checkPermission("diad.warroom", "EDIT");
  if (!perm.ok) return perm.response;
  const user = perm.session.user;
  const e = await carregaEleccio(params.id);
  if (!e) return noTrobat("Elecció");
  const body = await llegeixJson(req);
  if (body === null) return cosInvalid();
  const parsed = missatgeDifusioSchema.safeParse(body);
  if (!parsed.success) return zodErrorResponse(parsed.error);
  const d = parsed.data;
  if (d.destiNivell && d.destiNivell !== "NACIONAL" && !d.destiRef) return errorResponse("Cal indicar l'àmbit de destí", "VALIDATION_ERROR", 400);
  const m = await prisma.diaDMissatge.create({
    data: { eleccioId: e.id, tipus: d.tipus, text: d.text, destiNivell: d.destiNivell ?? null, destiRef: d.destiRef ?? null, destiRol: d.destiRol ?? null, requereixConfirmacio: d.requereixConfirmacio ?? false, autorUserId: user.id },
  });
  const ids = await destinataris(e.id, m);
  // Campana de Clio per a les persones amb compte (la resta ho veuen a l'app de camp)
  const usuaris = await prisma.diaDPersona.findMany({ where: { id: { in: ids }, userId: { not: null } }, select: { userId: true } });
  await notify(usuaris.map((u) => u.userId), { tipus: "DIA_D", titol: d.tipus === "ALERTA" ? "Alerta del Dia D" : "Avís del Dia D", cos: d.text, url: "/interventor", actorId: user.id });
  await audit({ userId: user.id, userEmail: user.email, action: "DIAD_MISSATGE_DIFUSIO", resource: "DiaDMissatge", resourceId: m.id, details: { eleccioId: e.id, tipus: m.tipus, destiNivell: m.destiNivell, destiRol: m.destiRol, destinataris: ids.length }, ...metaReq(req) });
  return json<MissatgeDifusio>(await missatgeDTO(m, ids.length), { status: 201 });
}
