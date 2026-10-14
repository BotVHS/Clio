import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { aData, auditAtles, cos, despresDeCanvi, foraAbast, guarda, noTrobat, potEditarAmbit } from "@/lib/atles-api";
import { carrecCessa, carrecPatch } from "@/lib/atles-schemas";
import { includeCarrec, personaExisteix, vistaCarrec } from "@/lib/atles-vistes";

export const dynamic = "force-dynamic";

async function carregaCarrec(id: string) {
  const c = await prisma.atlesCarrec.findUnique({ where: { id }, include: { organ: { select: { ambitId: true, ambitsCoberts: { select: { ambitId: true } } } } } });
  if (!c) return null;
  const ambitId = c.organ?.ambitId ?? c.ambitId;
  return { c, ambitId, afectats: [ambitId, ...(c.organ?.ambitsCoberts.map((x) => x.ambitId) ?? [])] };
}

/** PATCH /api/atles/carrecs/[id] — canvia la persona (o deixa vacant), estat, dates… */
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const g = await guarda(req, "atles.organs", "EDIT");
  if (!g.ok) return g.response;
  const r = await carregaCarrec(params.id);
  if (!r) return noTrobat("Càrrec");
  if (!r.ambitId || !potEditarAmbit(g.ctx, r.ambitId)) return foraAbast();
  if (r.c.dataFi) return errorResponse("Aquest càrrec ja està cessat (és historial)", "VALIDATION_ERROR", 400);
  const b = await cos(req, carrecPatch);
  if (!b.ok) return b.response;
  const v = b.data;
  if (v.personaId !== undefined && !(await personaExisteix(v.personaId))) return errorResponse("Persona desconeguda", "VALIDATION_ERROR", 400);
  const ara = new Date();
  const canviPersona = v.personaId !== undefined && v.personaId !== r.c.personaId;
  if (canviPersona && v.personaId) {
    const ja = await prisma.atlesCarrec.findFirst({
      where: { id: { not: r.c.id }, tipusCarrecId: r.c.tipusCarrecId, personaId: v.personaId, dataFi: null, ...(r.c.organId ? { organId: r.c.organId } : { organId: null, ambitId: r.c.ambitId }) },
      select: { id: true },
    });
    if (ja) return errorResponse("Aquesta persona ja ocupa aquest càrrec", "VALIDATION_ERROR", 400);
  }
  if (canviPersona && r.c.personaId) {
    // Substitució d'una persona per una altra (o per cap): el mandat anterior es tanca i
    // queda a l'historial; el nou ocupant (o la vacant) és una assignació nova.
    const dataCanvi = (v.personaId ? aData(v.dataInici) : null) ?? ara;
    const nou = await prisma.$transaction(async (tx) => {
      await tx.atlesCarrec.update({ where: { id: r.c.id }, data: { dataFi: dataCanvi, motiuFi: v.personaId ? "Substitució" : "Cessament" } });
      return tx.atlesCarrec.create({
        data: {
          tipusCarrecId: r.c.tipusCarrecId,
          organId: r.c.organId,
          ambitId: r.c.ambitId,
          personaId: v.personaId,
          estat: v.estat ?? (v.personaId ? "OCUPAT" : "VACANT"),
          dataInici: v.personaId ? dataCanvi : null,
          vacantDes: v.personaId ? null : dataCanvi,
          origen: v.origen ?? null,
          mandatNum: v.mandatNum ?? null,
          ordre: v.ordre ?? r.c.ordre,
          notes: v.notes ?? null,
          documentDriveNodeId: v.documentDriveNodeId ?? null,
        },
        include: includeCarrec,
      });
    });
    await auditAtles(g.ctx, "ATLES_CARREC_UPDATE", "AtlesCarrec", nou.id, { camps: Object.keys(v), canviPersona, substitueix: r.c.id });
    await despresDeCanvi(g.ctx, r.afectats);
    return NextResponse.json(vistaCarrec(nou, g.ctx.perm));
  }
  const c = await prisma.atlesCarrec.update({
    where: { id: r.c.id },
    data: {
      ...(canviPersona ? { personaId: v.personaId, estat: v.estat ?? (v.personaId ? "OCUPAT" : "VACANT"), vacantDes: v.personaId ? null : ara, dataInici: v.personaId ? aData(v.dataInici) ?? ara : null } : {}),
      ...(!canviPersona && v.estat !== undefined ? { estat: v.estat } : {}),
      ...(!canviPersona && v.dataInici !== undefined ? { dataInici: aData(v.dataInici) } : {}),
      ...(v.origen !== undefined ? { origen: v.origen } : {}),
      ...(v.mandatNum !== undefined ? { mandatNum: v.mandatNum } : {}),
      ...(v.ordre !== undefined ? { ordre: v.ordre } : {}),
      ...(v.notes !== undefined ? { notes: v.notes } : {}),
      ...(v.documentDriveNodeId !== undefined ? { documentDriveNodeId: v.documentDriveNodeId } : {}),
    },
    include: includeCarrec,
  });
  await auditAtles(g.ctx, "ATLES_CARREC_UPDATE", "AtlesCarrec", c.id, { camps: Object.keys(v), canviPersona });
  await despresDeCanvi(g.ctx, r.afectats);
  return NextResponse.json(vistaCarrec(c, g.ctx.perm));
}

/**
 * DELETE /api/atles/carrecs/[id] — cessament: posa dataFi i motiu (el càrrec queda a
 * l'historial). Amb `deixarVacant`, crea una plaça vacant del mateix tipus.
 */
export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const g = await guarda(req, "atles.organs", "EDIT");
  if (!g.ok) return g.response;
  const r = await carregaCarrec(params.id);
  if (!r) return noTrobat("Càrrec");
  if (!r.ambitId || !potEditarAmbit(g.ctx, r.ambitId)) return foraAbast();
  if (r.c.dataFi) return NextResponse.json({ ok: true });
  let opcions: { motiu?: string; dataFi?: string; deixarVacant?: boolean } = {};
  try {
    const p = carrecCessa.safeParse(await req.json());
    if (p.success) opcions = p.data;
  } catch {
    /* sense cos */
  }
  const ara = new Date();
  const dataFi = aData(opcions.dataFi) ?? ara;
  await prisma.$transaction(async (tx) => {
    // Una plaça vacant (sense persona) cessada simplement desapareix de la vista vigent
    await tx.atlesCarrec.update({ where: { id: r.c.id }, data: { dataFi, motiuFi: opcions.motiu ?? (r.c.personaId ? "Cessament" : "Plaça suprimida") } });
    if (opcions.deixarVacant && r.c.personaId) {
      await tx.atlesCarrec.create({ data: { tipusCarrecId: r.c.tipusCarrecId, organId: r.c.organId, ambitId: r.c.ambitId, estat: "VACANT", vacantDes: dataFi, ordre: r.c.ordre } });
    }
  });
  await auditAtles(g.ctx, "ATLES_CARREC_REMOVE", "AtlesCarrec", r.c.id, { motiu: opcions.motiu ?? null, deixarVacant: !!opcions.deixarVacant });
  await despresDeCanvi(g.ctx, r.afectats);
  return NextResponse.json({ ok: true });
}
