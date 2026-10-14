import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { aData, ambitNode, auditAtles, conflicte, cos, despresDeCanvi, foraAbast, guarda, noTrobat, potEditarAmbit, potVeureAmbit } from "@/lib/atles-api";
import { organPatch, carrecCessa } from "@/lib/atles-schemas";
import { organDetall, organVigentDuplicat } from "@/lib/atles-organs-servei";

export const dynamic = "force-dynamic";

/** GET /api/atles/organs/[id]?historic=1 — detall amb càrrecs (i historial), quadre mínim i reunions. */
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const g = await guarda(req, "atles.organs", "VIEW");
  if (!g.ok) return g.response;
  const o = await prisma.atlesOrgan.findUnique({ where: { id: params.id }, select: { ambitId: true } });
  if (!o) return noTrobat("Òrgan");
  if (!potVeureAmbit(g.ctx, o.ambitId)) return foraAbast();
  return NextResponse.json(await organDetall(params.id, g.ctx, { historic: req.nextUrl.searchParams.get("historic") === "1" }));
}

/** PATCH /api/atles/organs/[id] — dades de l'òrgan (estat, dates, mandat, àmbits coberts…). */
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const g = await guarda(req, "atles.organs", "EDIT");
  if (!g.ok) return g.response;
  const o = await prisma.atlesOrgan.findUnique({ where: { id: params.id }, include: { ambitsCoberts: true, tipus: { select: { id: true, nivell: true } } } });
  if (!o) return noTrobat("Òrgan");
  if (!potEditarAmbit(g.ctx, o.ambitId)) return foraAbast();
  const b = await cos(req, organPatch);
  if (!b.ok) return b.response;
  const v = b.data;
  if (o.revisio !== v.revisio) return conflicte(await organDetall(o.id, g.ctx));
  if (o.estat === "DISSOLT" && v.estat !== undefined && v.estat !== "DISSOLT") {
    const duplicat = await organVigentDuplicat(o.tipus, o.ambitId, o.id);
    if (duplicat) return NextResponse.json({ error: `No es pot reactivar: ja hi ha un òrgan vigent d'aquest tipus a l'àmbit («${duplicat.nom}»).`, code: "ORGAN_DUPLICAT", organId: duplicat.id }, { status: 409 });
  }
  let coberts: string[] | undefined;
  if (v.ambitsCoberts) {
    coberts = Array.from(new Set(v.ambitsCoberts.filter((x) => x !== o.ambitId)));
    for (const c of coberts) {
      if (!(await ambitNode(c))) return errorResponse(`Àmbit cobert desconegut: ${c}`, "VALIDATION_ERROR", 400);
      if (!potEditarAmbit(g.ctx, c)) return foraAbast();
    }
  }
  const res = await prisma.$transaction(async (tx) => {
    const r = await tx.atlesOrgan.updateMany({
      where: { id: o.id, revisio: v.revisio },
      data: {
        ...(v.nom !== undefined ? { nom: v.nom } : {}),
        ...(v.estat !== undefined ? { estat: v.estat } : {}),
        ...(v.dataConstitucio !== undefined ? { dataConstitucio: aData(v.dataConstitucio) } : {}),
        ...(v.dataEleccio !== undefined ? { dataEleccio: aData(v.dataEleccio) } : {}),
        ...(v.dataFiMandat !== undefined ? { dataFiMandat: aData(v.dataFiMandat) } : {}),
        ...(v.mandatNum !== undefined ? { mandatNum: v.mandatNum } : {}),
        ...(v.notes !== undefined ? { notes: v.notes } : {}),
        ...(v.actaDriveNodeId !== undefined ? { actaDriveNodeId: v.actaDriveNodeId } : {}),
        revisio: { increment: 1 },
      },
    });
    if (r.count && coberts) {
      await tx.atlesOrganAmbit.deleteMany({ where: { organId: o.id } });
      if (coberts.length) await tx.atlesOrganAmbit.createMany({ data: [o.ambitId, ...coberts].map((a) => ({ organId: o.id, ambitId: a })) });
    }
    return r.count;
  });
  if (!res) return conflicte(await organDetall(o.id, g.ctx));
  await auditAtles(g.ctx, "ATLES_ORGAN_UPDATE", "AtlesOrgan", o.id, { camps: Object.keys(v).filter((k) => k !== "revisio"), estat: v.estat });
  await despresDeCanvi(g.ctx, [o.ambitId, ...o.ambitsCoberts.map((x) => x.ambitId), ...(coberts ?? [])]);
  return NextResponse.json(await organDetall(o.id, g.ctx));
}

/**
 * DELETE /api/atles/organs/[id] — dissol l'òrgan (estat DISSOLT) i cessa els càrrecs
 * vigents (queden a l'historial). No s'esborra res.
 */
export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const g = await guarda(req, "atles.organs", "EDIT");
  if (!g.ok) return g.response;
  const o = await prisma.atlesOrgan.findUnique({ where: { id: params.id }, include: { ambitsCoberts: true } });
  if (!o) return noTrobat("Òrgan");
  if (!potEditarAmbit(g.ctx, o.ambitId)) return foraAbast();
  let motiu = "Dissolució de l'òrgan";
  try {
    const body = carrecCessa.safeParse(await req.json());
    if (body.success && body.data.motiu) motiu = body.data.motiu;
  } catch {
    /* sense cos */
  }
  const ara = new Date();
  await prisma.$transaction([
    prisma.atlesCarrec.updateMany({ where: { organId: o.id, dataFi: null }, data: { dataFi: ara, motiuFi: motiu } }),
    prisma.atlesOrgan.update({ where: { id: o.id }, data: { estat: "DISSOLT", revisio: { increment: 1 } } }),
  ]);
  await auditAtles(g.ctx, "ATLES_ORGAN_DELETE", "AtlesOrgan", o.id, { nom: o.nom, motiu }, { severity: "WARN" });
  await despresDeCanvi(g.ctx, [o.ambitId, ...o.ambitsCoberts.map((x) => x.ambitId)]);
  return NextResponse.json({ ok: true });
}
