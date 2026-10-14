import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { aData, ambitNode, auditAtles, cos, despresDeCanvi, foraAbast, guarda, noTrobat, potEditarAmbit } from "@/lib/atles-api";
import { regidorPatch } from "@/lib/atles-schemas";
import { includeRegidor, personaExisteix, vistaRegidor } from "@/lib/atles-vistes";

export const dynamic = "force-dynamic";

/**
 * PATCH /api/atles/regidors/[id] — dades del càrrec electe. Per a una baixa o expulsió,
 * es posa l'estat (BAIXA, EXPULSAT, NO_ADSCRIT) i la data: el registre públic es conserva.
 */
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const g = await guarda(req, "atles", "EDIT");
  if (!g.ok) return g.response;
  const r = await prisma.atlesRegidor.findUnique({ where: { id: params.id }, select: { ambitId: true } });
  if (!r) return noTrobat("Càrrec electe");
  if (!potEditarAmbit(g.ctx, r.ambitId)) return foraAbast();
  const b = await cos(req, regidorPatch);
  if (!b.ok) return b.response;
  const v = b.data;
  if (v.ambitId && v.ambitId !== r.ambitId) {
    if (!(await ambitNode(v.ambitId))) return errorResponse("Àmbit desconegut", "VALIDATION_ERROR", 400);
    if (!potEditarAmbit(g.ctx, v.ambitId)) return foraAbast();
  }
  if (v.personaId !== undefined && !(await personaExisteix(v.personaId))) return errorResponse("Persona desconeguda", "VALIDATION_ERROR", 400);
  if (v.tipusCarrecId) {
    const t = await prisma.atlesTipusCarrec.findUnique({ where: { id: v.tipusCarrecId }, select: { categoria: true } });
    if (!t || t.categoria !== "INSTITUCIONAL") return errorResponse("El tipus de càrrec ha de ser institucional", "VALIDATION_ERROR", 400);
  }
  const { dataAlta, dataBaixa, ...resta } = v;
  // Reactivar (ACTIU) esborra la baixa anterior: si no, el registre continuaria comptant com a
  // no vigent (dataBaixa) encara que l'estat digui ACTIU.
  const baixa = v.estat === "BAIXA" && dataBaixa === undefined ? new Date() : v.estat === "ACTIU" && dataBaixa === undefined ? null : aData(dataBaixa);
  const nou = await prisma.atlesRegidor.update({
    where: { id: params.id },
    data: { ...resta, ...(dataAlta !== undefined ? { dataAlta: aData(dataAlta) } : {}), ...(baixa !== undefined ? { dataBaixa: baixa } : {}), ...(v.estat === "ACTIU" && v.motiuBaixa === undefined ? { motiuBaixa: null } : {}) },
    include: includeRegidor,
  });
  await auditAtles(g.ctx, "ATLES_REGIDOR_UPDATE", "AtlesRegidor", params.id, { camps: Object.keys(v), estat: v.estat });
  await despresDeCanvi(g.ctx, [r.ambitId, v.ambitId]);
  return NextResponse.json(vistaRegidor(nou, g.ctx.perm));
}

/** DELETE /api/atles/regidors/[id] — elimina un registre introduït per error (per a baixes, PATCH amb estat). */
export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const g = await guarda(req, "atles", "EDIT");
  if (!g.ok) return g.response;
  const r = await prisma.atlesRegidor.findUnique({ where: { id: params.id }, select: { ambitId: true, nom: true, municipiRegidorId: true } });
  if (!r) return noTrobat("Càrrec electe");
  if (!potEditarAmbit(g.ctx, r.ambitId)) return foraAbast();
  if (r.municipiRegidorId) return errorResponse("Aquest registre ve de l'espai municipal: dona'l de baixa allà o canvia'n l'estat", "VALIDATION_ERROR", 400);
  await prisma.atlesRegidor.delete({ where: { id: params.id } });
  await auditAtles(g.ctx, "ATLES_REGIDOR_DELETE", "AtlesRegidor", params.id, { ambitId: r.ambitId }, { severity: "WARN" });
  await despresDeCanvi(g.ctx, [r.ambitId]);
  return NextResponse.json({ ok: true });
}
