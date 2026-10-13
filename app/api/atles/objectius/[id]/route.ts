import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { aData, auditAtles, calcul, cos, despresDeCanvi, foraAbast, guarda, noTrobat, potEditarAmbit } from "@/lib/atles-api";
import { objectiuPatch } from "@/lib/atles-schemas";
import { vistaObjectiu } from "@/lib/atles-vistes";

export const dynamic = "force-dynamic";

/** PATCH /api/atles/objectius/[id] — inclou `assolit` (marca manual). */
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const g = await guarda(req, "atles", "EDIT");
  if (!g.ok) return g.response;
  const o = await prisma.atlesObjectiu.findUnique({ where: { id: params.id }, select: { ambitId: true } });
  if (!o) return noTrobat("Objectiu");
  if (!potEditarAmbit(g.ctx, o.ambitId)) return foraAbast();
  const b = await cos(req, objectiuPatch);
  if (!b.ok) return b.response;
  const { assolit, dataLimit, ...v } = b.data;
  const nou = await prisma.atlesObjectiu.update({
    where: { id: params.id },
    data: { ...v, ...(dataLimit !== undefined ? { dataLimit: aData(dataLimit) } : {}), ...(assolit !== undefined ? { assolitAt: assolit ? new Date() : null } : {}) },
  });
  await auditAtles(g.ctx, "ATLES_OBJECTIU_UPDATE", "AtlesObjectiu", params.id, { camps: Object.keys(b.data) });
  await despresDeCanvi(g.ctx, []);
  const { ctx } = await calcul();
  return NextResponse.json(vistaObjectiu(nou, ctx));
}

export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const g = await guarda(req, "atles", "EDIT");
  if (!g.ok) return g.response;
  const o = await prisma.atlesObjectiu.findUnique({ where: { id: params.id }, select: { ambitId: true, tipus: true } });
  if (!o) return noTrobat("Objectiu");
  if (!potEditarAmbit(g.ctx, o.ambitId)) return foraAbast();
  await prisma.atlesObjectiu.delete({ where: { id: params.id } });
  await auditAtles(g.ctx, "ATLES_OBJECTIU_DELETE", "AtlesObjectiu", params.id, { ambitId: o.ambitId, tipus: o.tipus });
  await despresDeCanvi(g.ctx, []);
  return NextResponse.json({ ok: true });
}
