import { NextResponse, type NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { aData, auditAtles, cos, despresDeCanvi, guarda, noTrobat } from "@/lib/atles-api";
import { eleccioPatch } from "@/lib/atles-schemas";
import { vistaEleccio } from "@/lib/atles-vistes-eleccio";

export const dynamic = "force-dynamic";

/** PATCH /api/atles/eleccions/[id] — data, convocatòria (recalcula el calendari), regla de paritat, activa… */
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const g = await guarda(req, "atles.configuracio", "EDIT");
  if (!g.ok) return g.response;
  const e = await prisma.atlesEleccio.findUnique({ where: { id: params.id }, select: { id: true } });
  if (!e) return noTrobat("Elecció");
  const b = await cos(req, eleccioPatch);
  if (!b.ok) return b.response;
  const v = b.data;
  const json = (x: unknown) => (x === null ? Prisma.DbNull : (x as Prisma.InputJsonValue));
  const r = await prisma.atlesEleccio.update({
    where: { id: e.id },
    data: {
      ...(v.tipus !== undefined ? { tipus: v.tipus } : {}),
      ...(v.nom !== undefined ? { nom: v.nom } : {}),
      ...(v.data !== undefined ? { data: aData(v.data)! } : {}),
      ...(v.dataConvocatoria !== undefined ? { dataConvocatoria: aData(v.dataConvocatoria) } : {}),
      ...(v.activa !== undefined ? { activa: v.activa } : {}),
      ...(v.reglaParitat !== undefined ? { reglaParitat: json(v.reglaParitat) } : {}),
      ...(v.calendari !== undefined ? { calendari: json(v.calendari) } : {}),
      ...(v.diadEleccioId !== undefined ? { diadEleccioId: v.diadEleccioId } : {}),
      ...(v.notes !== undefined ? { notes: v.notes } : {}),
    },
    include: { _count: { select: { candidatures: true } } },
  });
  await auditAtles(g.ctx, "ATLES_ELECCIO_UPDATE", "AtlesEleccio", e.id, { camps: Object.keys(v) });
  await despresDeCanvi(g.ctx, []);
  return NextResponse.json(vistaEleccio(r));
}
