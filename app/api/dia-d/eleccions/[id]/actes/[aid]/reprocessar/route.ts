/**
 * POST /api/dia-d/eleccions/[id]/actes/[aid]/reprocessar — torna a llegir l'acta amb IA
 * (p. ex. després d'activar la IA externa o canviar el model). No toca una acta validada.
 * Permís diad.actes EDIT.
 */
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { checkPermission } from "@/lib/api-permissions";
import { audit } from "@/lib/audit-logger";
import { carregaEleccio, json, metaReq, noTrobat } from "@/lib/diad";
import { actaResum, includeActa } from "@/lib/diad-actes";
import { encuaLecturaActa } from "@/lib/diad-acta-ia";
import type { ActaResum } from "@/lib/diad-contracte";

export const dynamic = "force-dynamic";
type Params = { params: { id: string; aid: string } };

export async function POST(req: NextRequest, { params }: Params) {
  const perm = await checkPermission("diad.actes", "EDIT");
  if (!perm.ok) return perm.response;
  const user = perm.session.user;
  const e = await carregaEleccio(params.id);
  if (!e) return noTrobat("Elecció");
  const acta = await prisma.diaDActa.findFirst({ where: { id: params.aid, mesa: { eleccioId: e.id } }, include: includeActa });
  if (!acta) return noTrobat("Acta");
  if (acta.estat === "VALIDADA") return errorResponse("L'acta ja està validada", "JA_VALIDADA", 409);
  if (!acta._count.fitxers) return errorResponse("L'acta no té fotos", "SENSE_FOTOS", 409);
  const act = await prisma.diaDActa.update({ where: { id: acta.id }, data: { estat: "PENDENT_IA", iaError: null }, include: includeActa });
  encuaLecturaActa(acta.id);
  await audit({ userId: user.id, userEmail: user.email, action: "DIAD_ACTA_REPROCESSAR", resource: "DiaDActa", resourceId: acta.id, details: { eleccioId: e.id, mesaId: acta.mesaId, iaPermetExterna: e.iaPermetExterna }, ...metaReq(req) });
  return json<ActaResum>(actaResum(act), { status: 202 });
}
