import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { aData, auditAtles, cos, despresDeCanvi, foraAbast, guarda, noTrobat, potEditarAmbit } from "@/lib/atles-api";
import { carrecCrea } from "@/lib/atles-schemas";
import { includeCarrec, personaExisteix, vistaCarrec } from "@/lib/atles-vistes";

export const dynamic = "force-dynamic";

/**
 * POST /api/atles/organs/[id]/carrecs — assigna un càrrec de l'òrgan. Si hi ha una plaça
 * vacant del mateix tipus, s'omple; si no, se'n crea una. Respecta el quadre (el càrrec
 * hi ha de ser i no pot superar-ne el màxim).
 */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const g = await guarda(req, "atles.organs", "EDIT");
  if (!g.ok) return g.response;
  const o = await prisma.atlesOrgan.findUnique({ where: { id: params.id }, include: { ambitsCoberts: true } });
  if (!o) return noTrobat("Òrgan");
  if (o.estat === "DISSOLT") return errorResponse("L'òrgan està dissolt", "VALIDATION_ERROR", 400);
  if (!potEditarAmbit(g.ctx, o.ambitId)) return foraAbast();
  const b = await cos(req, carrecCrea);
  if (!b.ok) return b.response;
  const v = b.data;
  const [tipus, quadre] = await Promise.all([
    prisma.atlesTipusCarrec.findUnique({ where: { id: v.tipusCarrecId } }),
    prisma.atlesQuadreMinim.findUnique({ where: { tipusOrganId_tipusCarrecId: { tipusOrganId: o.tipusId, tipusCarrecId: v.tipusCarrecId } } }),
  ]);
  if (!tipus || !tipus.actiu) return errorResponse("Tipus de càrrec desconegut o desactivat", "VALIDATION_ERROR", 400);
  if (!quadre || !quadre.actiu) return errorResponse(`El càrrec «${tipus.nom}» no forma part del quadre d'aquest tipus d'òrgan (es pot afegir a la configuració)`, "VALIDATION_ERROR", 400);
  if (!(await personaExisteix(v.personaId))) return errorResponse("Persona desconeguda", "VALIDATION_ERROR", 400);
  const vigents = await prisma.atlesCarrec.findMany({ where: { organId: o.id, tipusCarrecId: tipus.id, dataFi: null } });
  if (v.personaId && vigents.some((c) => c.personaId === v.personaId)) return errorResponse("Aquesta persona ja ocupa aquest càrrec", "VALIDATION_ERROR", 400);
  const ocupats = vigents.filter((c) => c.personaId).length;
  const maxim = quadre.maxim ?? (tipus.multiple ? null : 1);
  const vacant = v.personaId ? vigents.find((c) => !c.personaId) : null;
  if (v.personaId && !vacant && maxim !== null && ocupats >= maxim) return errorResponse(`Ja hi ha ${ocupats} ${tipus.nom.toLowerCase()} (màxim ${maxim})`, "VALIDATION_ERROR", 400);
  const ara = new Date();
  const data = {
    personaId: v.personaId ?? null,
    estat: v.estat ?? (v.personaId ? "OCUPAT" : "VACANT"),
    origen: v.origen ?? null,
    dataInici: aData(v.dataInici) ?? (v.personaId ? ara : null),
    mandatNum: v.mandatNum ?? null,
    vacantDes: v.personaId ? null : ara,
    notes: v.notes ?? null,
  } as const;
  const c = vacant
    ? await prisma.atlesCarrec.update({ where: { id: vacant.id }, data, include: includeCarrec })
    : await prisma.atlesCarrec.create({ data: { ...data, tipusCarrecId: tipus.id, organId: o.id, ordre: v.ordre ?? quadre.ordre }, include: includeCarrec });
  await auditAtles(g.ctx, "ATLES_CARREC_CREATE", "AtlesCarrec", c.id, { organId: o.id, tipus: tipus.clau, personaId: v.personaId ?? null, plaçaVacantOmplerta: !!vacant });
  await despresDeCanvi(g.ctx, [o.ambitId, ...o.ambitsCoberts.map((x) => x.ambitId)]);
  return NextResponse.json(vistaCarrec(c, g.ctx.perm), { status: 201 });
}
