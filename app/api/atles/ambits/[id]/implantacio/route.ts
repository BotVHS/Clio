import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { ambitNode, auditAtles, calcul, conflicte, cos, despresDeCanvi, foraAbast, guarda, noTrobat, potEditarAmbit } from "@/lib/atles-api";
import { implantacioPatch } from "@/lib/atles-schemas";
import { vistaImplantacio } from "@/lib/atles-vistes";

export const dynamic = "force-dynamic";

/**
 * PATCH /api/atles/ambits/[id]/implantacio — estat fixat a mà (override amb motiu),
 * prioritat, etiquetes, cobertura per una agrupació, resum i responsable de seguiment.
 * Concurrència optimista amb `revisio` (409 si ha canviat). Els canvis d'estat queden
 * a l'historial.
 */
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const g = await guarda(req, "atles", "EDIT");
  if (!g.ok) return g.response;
  const id = decodeURIComponent(params.id);
  const ambit = await ambitNode(id);
  if (!ambit) return noTrobat("Àmbit");
  if (!potEditarAmbit(g.ctx, id)) return foraAbast();
  const b = await cos(req, implantacioPatch);
  if (!b.ok) return b.response;
  const v = b.data;

  let estatManualId: string | null | undefined;
  if (v.estatManual !== undefined) {
    if (v.estatManual === null) estatManualId = null;
    else {
      const e = await prisma.atlesEstatImplantacio.findUnique({ where: { clau: v.estatManual }, select: { id: true, actiu: true } });
      if (!e || !e.actiu) return errorResponse("Estat d'implantació desconegut o desactivat", "VALIDATION_ERROR", 400);
      if (!v.motiu?.trim()) return errorResponse("Cal indicar el motiu per fixar l'estat a mà", "VALIDATION_ERROR", 400);
      estatManualId = e.id;
    }
  }
  if (v.cobertPerAmbitId) {
    if (v.cobertPerAmbitId === id || !(await ambitNode(v.cobertPerAmbitId))) return errorResponse("Àmbit de cobertura no vàlid", "VALIDATION_ERROR", 400);
  }

  const actual = await prisma.atlesImplantacio.findUnique({ where: { ambitId: id } });
  if ((actual?.revisio ?? 0) !== v.revisio) {
    const { ctx } = await calcul();
    return conflicte(vistaImplantacio(ctx, id, actual, g.ctx.perm));
  }
  const data = {
    ...(estatManualId !== undefined ? { estatManualId, motiuManual: estatManualId ? v.motiu!.trim() : null } : {}),
    ...(v.prioritat !== undefined ? { prioritat: v.prioritat } : {}),
    ...(v.etiquetes !== undefined ? { etiquetes: Array.from(new Set(v.etiquetes.map((e) => e.toUpperCase()))) } : {}),
    ...(v.cobertPerAmbitId !== undefined ? { cobertPerAmbitId: v.cobertPerAmbitId } : {}),
    ...(v.resum !== undefined ? { resum: v.resum || null } : {}),
    ...(v.responsableUserId !== undefined ? { responsableUserId: v.responsableUserId || null } : {}),
    actualitzatPerId: g.ctx.userId,
  };
  const res = actual
    ? await prisma.atlesImplantacio.updateMany({ where: { ambitId: id, revisio: v.revisio }, data: { ...data, revisio: { increment: 1 } } })
    : await prisma.atlesImplantacio.create({ data: { ambitId: id, ...data, revisio: 1 } }).then(() => ({ count: 1 })).catch(() => ({ count: 0 }));
  if (res.count === 0) {
    const ara = await prisma.atlesImplantacio.findUnique({ where: { ambitId: id } });
    const { ctx } = await calcul();
    return conflicte(vistaImplantacio(ctx, id, ara, g.ctx.perm));
  }

  await auditAtles(g.ctx, "ATLES_IMPLANTACIO_UPDATE", "AtlesImplantacio", id, {
    ambit: ambit.nom,
    camps: Object.keys(v).filter((k) => k !== "revisio" && k !== "motiu"),
    estatManual: v.estatManual,
    prioritat: v.prioritat,
  });
  await despresDeCanvi(g.ctx, [id], v.estatManual !== undefined ? v.motiu?.trim() || "Estat tornat al calculat" : undefined);
  const { ctx } = await calcul();
  const row = await prisma.atlesImplantacio.findUnique({ where: { ambitId: id } });
  return NextResponse.json(vistaImplantacio(ctx, id, row, g.ctx.perm));
}
