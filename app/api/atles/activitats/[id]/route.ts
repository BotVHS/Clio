import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { aData, auditAtles, calcul, cos, despresDeCanvi, foraAbast, guarda, noTrobat, potEditarAmbit } from "@/lib/atles-api";
import { activitatPatch } from "@/lib/atles-schemas";
import { vistaActivitat } from "@/lib/atles-vistes";
import { potEditarNivell } from "@/lib/atles-privacitat";

export const dynamic = "force-dynamic";

async function carrega(id: string) {
  return prisma.atlesActivitat.findUnique({ where: { id } });
}

/** PATCH /api/atles/activitats/[id] — l'autor/a (o qui té atles.persones EDIT) la pot modificar; qualsevol editor la pot marcar com a feta. */
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const g = await guarda(req, "atles", "EDIT");
  if (!g.ok) return g.response;
  const x = await carrega(params.id);
  if (!x) return noTrobat("Activitat");
  if (!potEditarAmbit(g.ctx, x.ambitId)) return foraAbast();
  const b = await cos(req, activitatPatch);
  if (!b.ok) return b.response;
  const v = b.data;
  const nomesFeta = Object.keys(v).every((k) => k === "feta");
  if (!nomesFeta && x.autorId !== g.ctx.userId && !potEditarNivell(g.ctx.perm.persones)) return errorResponse("Només l'autor/a pot modificar aquesta activitat", "FORBIDDEN", 403);
  const { data, venciment, ...resta } = v;
  const nou = await prisma.atlesActivitat.update({ where: { id: x.id }, data: { ...resta, ...(data !== undefined ? { data: aData(data)! } : {}), ...(venciment !== undefined ? { venciment: aData(venciment) } : {}) } });
  await auditAtles(g.ctx, "ATLES_ACTIVITAT_UPDATE", "AtlesActivitat", x.id, { camps: Object.keys(v) });
  await despresDeCanvi(g.ctx, [x.ambitId]);
  const { ctx } = await calcul();
  return NextResponse.json(vistaActivitat(nou, ctx.ambits, g.ctx.perm, g.ctx.userId));
}

export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const g = await guarda(req, "atles", "EDIT");
  if (!g.ok) return g.response;
  const x = await carrega(params.id);
  if (!x) return noTrobat("Activitat");
  if (!potEditarAmbit(g.ctx, x.ambitId)) return foraAbast();
  if (x.autorId !== g.ctx.userId && !potEditarNivell(g.ctx.perm.persones)) return errorResponse("Només l'autor/a pot esborrar aquesta activitat", "FORBIDDEN", 403);
  await prisma.atlesActivitat.delete({ where: { id: x.id } });
  await auditAtles(g.ctx, "ATLES_ACTIVITAT_DELETE", "AtlesActivitat", x.id, { ambitId: x.ambitId, tipus: x.tipus });
  await despresDeCanvi(g.ctx, [x.ambitId]);
  return NextResponse.json({ ok: true });
}
