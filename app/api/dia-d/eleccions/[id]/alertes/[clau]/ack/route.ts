/**
 * POST   /api/dia-d/eleccions/[id]/alertes/[clau]/ack — marca una alerta com a revisada (diad.warroom EDIT)
 * DELETE /api/dia-d/eleccions/[id]/alertes/[clau]/ack — la torna a obrir
 */
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse, zodErrorResponse } from "@/lib/api-utils";
import { checkPermission } from "@/lib/api-permissions";
import { audit } from "@/lib/audit-logger";
import { alertaAckSchema } from "@/lib/diad-schemas";
import { carregaEleccio, json, llegeixJson, metaReq, noTrobat } from "@/lib/diad";
import type { Ok } from "@/lib/diad-contracte";

export const dynamic = "force-dynamic";
type Params = { params: { id: string; clau: string } };

function clauValida(c: string): string | null {
  const d = decodeURIComponent(c);
  return /^[A-Z_]+:[A-Za-z0-9:_-]{1,150}$/.test(d) ? d : null;
}

export async function POST(req: NextRequest, { params }: Params) {
  const perm = await checkPermission("diad.warroom", "EDIT");
  if (!perm.ok) return perm.response;
  const user = perm.session.user;
  const e = await carregaEleccio(params.id);
  if (!e) return noTrobat("Elecció");
  const clau = clauValida(params.clau);
  if (!clau) return errorResponse("Clau d'alerta invàlida", "VALIDATION_ERROR", 400);
  const body = (await llegeixJson(req)) ?? {};
  const parsed = alertaAckSchema.safeParse(body);
  if (!parsed.success) return zodErrorResponse(parsed.error);
  await prisma.diaDAlertaAck.upsert({
    where: { eleccioId_clau: { eleccioId: e.id, clau } },
    create: { eleccioId: e.id, clau, ackPerUserId: user.id, nota: parsed.data.nota ?? null },
    update: { ackPerUserId: user.id, nota: parsed.data.nota ?? null, at: new Date() },
  });
  await audit({ userId: user.id, userEmail: user.email, action: "DIAD_ALERTA_ACK", resource: "DiaDAlertaAck", resourceId: clau, details: { eleccioId: e.id, revisada: true }, ...metaReq(req) });
  return json<Ok>({ ok: true });
}

export async function DELETE(req: NextRequest, { params }: Params) {
  const perm = await checkPermission("diad.warroom", "EDIT");
  if (!perm.ok) return perm.response;
  const user = perm.session.user;
  const clau = clauValida(params.clau);
  if (!clau) return errorResponse("Clau d'alerta invàlida", "VALIDATION_ERROR", 400);
  await prisma.diaDAlertaAck.deleteMany({ where: { eleccioId: params.id, clau } });
  await audit({ userId: user.id, userEmail: user.email, action: "DIAD_ALERTA_ACK", resource: "DiaDAlertaAck", resourceId: clau, details: { eleccioId: params.id, revisada: false }, ...metaReq(req) });
  return json<Ok>({ ok: true });
}
