import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { aData, auditAtles, conflicte, cos, despresDeCanvi, foraAbast, guarda, noTrobat, potEditarAmbit, potVeureAmbit } from "@/lib/atles-api";
import { candidaturaPatch } from "@/lib/atles-schemas";
import { personaExisteix } from "@/lib/atles-vistes";
import { candidaturaDetall } from "@/lib/atles-candidatures-servei";

export const dynamic = "force-dynamic";

/** GET /api/atles/candidatures/[id] — detall, llista (amb permís), validació LOREG, flux i historial. */
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const g = await guarda(req, "atles.candidatures", "VIEW");
  if (!g.ok) return g.response;
  const c = await prisma.atlesCandidatura.findUnique({ where: { id: params.id }, select: { ambitId: true } });
  if (!c) return noTrobat("Candidatura");
  if (!potVeureAmbit(g.ctx, c.ambitId)) return foraAbast();
  return NextResponse.json(await candidaturaDetall(params.id, g.ctx));
}

/**
 * PATCH /api/atles/candidatures/[id] — canvi d'estat segons el flux editable (transicions
 * del catàleg; estatuts art. 92 i 103), cap de llista, primàries (art. 91), marca, notes.
 */
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const g = await guarda(req, "atles.candidatures", "EDIT");
  if (!g.ok) return g.response;
  const c = await prisma.atlesCandidatura.findUnique({ where: { id: params.id }, include: { estat: true } });
  if (!c) return noTrobat("Candidatura");
  if (!potEditarAmbit(g.ctx, c.ambitId)) return foraAbast();
  const b = await cos(req, candidaturaPatch);
  if (!b.ok) return b.response;
  const v = b.data;
  if (c.revisio !== v.revisio) return conflicte(await candidaturaDetall(c.id, g.ctx));
  let nouEstat: { id: string; clau: string } | null = null;
  if (v.estat && v.estat !== c.estat.clau) {
    const e = await prisma.atlesEstatCandidatura.findFirst({ where: { clau: v.estat, actiu: true }, select: { id: true, clau: true } });
    if (!e) return errorResponse("Estat de candidatura desconegut o desactivat", "VALIDATION_ERROR", 400);
    if (c.estat.transicions.length && !c.estat.transicions.includes(e.clau)) return errorResponse(`No es pot passar de «${c.estat.nom}» a aquest estat (flux de designació)`, "VALIDATION_ERROR", 400);
    nouEstat = e;
  }
  if (v.capDeLlistaId !== undefined && !(await personaExisteix(v.capDeLlistaId))) return errorResponse("Persona desconeguda", "VALIDATION_ERROR", 400);
  const n = await prisma.$transaction(async (tx) => {
    const r = await tx.atlesCandidatura.updateMany({
      where: { id: c.id, revisio: v.revisio },
      data: {
        ...(nouEstat ? { estatId: nouEstat.id } : {}),
        ...(v.capDeLlistaId !== undefined ? { capDeLlistaId: v.capDeLlistaId, ...(v.capDeLlistaId !== c.capDeLlistaId ? { capConfirmat: false, dataDesignacio: v.capDeLlistaId ? new Date() : null } : {}) } : {}),
        ...(v.capConfirmat !== undefined ? { capConfirmat: v.capConfirmat } : {}),
        ...(v.dataDesignacio !== undefined ? { dataDesignacio: aData(v.dataDesignacio) } : {}),
        ...(v.marca !== undefined ? { marca: v.marca } : {}),
        ...(v.primaries !== undefined ? { primaries: v.primaries } : {}),
        ...(v.notes !== undefined ? { notes: v.notes } : {}),
        revisio: { increment: 1 },
      },
    });
    if (r.count && nouEstat) await tx.atlesCandidaturaHistorial.create({ data: { candidaturaId: c.id, estatAbans: c.estat.clau, estatNou: nouEstat.clau, motiu: v.motiu ?? null, autorId: g.ctx.userId } });
    return r.count;
  });
  if (!n) return conflicte(await candidaturaDetall(c.id, g.ctx));
  await auditAtles(g.ctx, "ATLES_CANDIDATURA_UPDATE", "AtlesCandidatura", c.id, { camps: Object.keys(v).filter((k) => k !== "revisio"), estatAbans: nouEstat ? c.estat.clau : undefined, estatNou: nouEstat?.clau });
  await despresDeCanvi(g.ctx, [c.ambitId]);
  return NextResponse.json(await candidaturaDetall(c.id, g.ctx));
}
