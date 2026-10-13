import { NextResponse, type NextRequest } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { aData, ambitNode, auditAtles, calcul, cos, despresDeCanvi, foraAbast, guarda, noTrobat, potEditarAmbit, potVeureAmbit } from "@/lib/atles-api";
import { activitatCrea, TIPUS_ACTIVITAT } from "@/lib/atles-schemas";
import { vistaActivitat } from "@/lib/atles-vistes";
import type { AtlesActivitatsLlista } from "@/lib/atles-contracte";

export const dynamic = "force-dynamic";

/** GET /api/atles/activitats?ambit=&organ=&tipus=&pendents=1&limit= — registre d'activitat i tasques. */
export async function GET(req: NextRequest) {
  const g = await guarda(req, "atles", "VIEW");
  if (!g.ok) return g.response;
  const sp = req.nextUrl.searchParams;
  const { ctx } = await calcul();
  const ambit = sp.get("ambit");
  const tipus = sp.get("tipus");
  if (tipus && !(TIPUS_ACTIVITAT as readonly string[]).includes(tipus)) return errorResponse("Tipus no vàlid", "VALIDATION_ERROR", 400);
  const where: Prisma.AtlesActivitatWhereInput = {
    ...(ambit ? { ambitId: { in: ctx.arbre.descendents(ambit) } } : {}),
    ...(sp.get("organ") ? { organId: sp.get("organ")! } : {}),
    ...(tipus ? { tipus: tipus as (typeof TIPUS_ACTIVITAT)[number] } : {}),
    ...(sp.get("pendents") === "1" ? { feta: false, OR: [{ venciment: { not: null } }, { properaAccio: { not: null } }] } : {}),
  };
  const files = await prisma.atlesActivitat.findMany({ where, orderBy: sp.get("pendents") === "1" ? [{ venciment: "asc" }] : [{ data: "desc" }], take: Math.min(500, Number(sp.get("limit")) || 100) });
  return NextResponse.json({ activitats: files.filter((x) => potVeureAmbit(g.ctx, x.ambitId)).map((x) => vistaActivitat(x, ctx.ambits, g.ctx.perm, g.ctx.userId)) } satisfies AtlesActivitatsLlista);
}

/** POST /api/atles/activitats — nota, reunió (d'un òrgan), contacte, acte, incidència o tasca. */
export async function POST(req: NextRequest) {
  const g = await guarda(req, "atles", "EDIT");
  if (!g.ok) return g.response;
  const b = await cos(req, activitatCrea);
  if (!b.ok) return b.response;
  const v = b.data;
  if (!(await ambitNode(v.ambitId))) return noTrobat("Àmbit");
  if (!potEditarAmbit(g.ctx, v.ambitId)) return foraAbast();
  if (v.organId) {
    const o = await prisma.atlesOrgan.findUnique({ where: { id: v.organId }, select: { ambitId: true } });
    if (!o) return errorResponse("Òrgan desconegut", "VALIDATION_ERROR", 400);
    if (!potEditarAmbit(g.ctx, o.ambitId)) return foraAbast();
  }
  const u = await prisma.user.findUnique({ where: { id: g.ctx.userId }, select: { name: true } });
  const x = await prisma.atlesActivitat.create({
    data: {
      ambitId: v.ambitId,
      organId: v.organId ?? null,
      tipus: v.tipus ?? (v.organId ? "REUNIO" : "NOTA"),
      titol: v.titol ?? null,
      text: v.text,
      data: aData(v.data) ?? new Date(),
      properaAccio: v.properaAccio ?? null,
      venciment: aData(v.venciment) ?? null,
      privada: v.privada ?? false,
      autorId: g.ctx.userId,
      autorNom: u?.name ?? null,
    },
  });
  await auditAtles(g.ctx, "ATLES_ACTIVITAT_CREATE", "AtlesActivitat", x.id, { ambitId: v.ambitId, tipus: x.tipus, organId: v.organId ?? null });
  await despresDeCanvi(g.ctx, [v.ambitId]);
  const { ctx } = await calcul();
  return NextResponse.json(vistaActivitat(x, ctx.ambits, g.ctx.perm, g.ctx.userId), { status: 201 });
}
