import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { aData, ambitNode, auditAtles, calcul, cos, despresDeCanvi, foraAbast, guarda, noTrobat, potEditarAmbit, potVeureAmbit } from "@/lib/atles-api";
import { objectiuCrea } from "@/lib/atles-schemas";
import { vistaObjectiu } from "@/lib/atles-vistes";
import type { AtlesObjectiusLlista } from "@/lib/atles-contracte";

export const dynamic = "force-dynamic";

/** GET /api/atles/objectius?ambit=&eleccio= — objectius amb el progrés calculat (`ambit` inclou el subarbre). */
export async function GET(req: NextRequest) {
  const g = await guarda(req, "atles", "VIEW");
  if (!g.ok) return g.response;
  const sp = req.nextUrl.searchParams;
  const { ctx } = await calcul();
  const ambit = sp.get("ambit");
  const ids = ambit ? ctx.arbre.descendents(ambit) : null;
  const files = await prisma.atlesObjectiu.findMany({
    where: { ...(ids ? { ambitId: { in: ids } } : {}), ...(sp.get("eleccio") ? { eleccioId: sp.get("eleccio")! } : {}) },
    orderBy: [{ dataLimit: "asc" }, { createdAt: "asc" }],
    take: 2000,
  });
  return NextResponse.json({ objectius: files.filter((o) => potVeureAmbit(g.ctx, o.ambitId)).map((o) => vistaObjectiu(o, ctx)) } satisfies AtlesObjectiusLlista);
}

/** POST /api/atles/objectius */
export async function POST(req: NextRequest) {
  const g = await guarda(req, "atles", "EDIT");
  if (!g.ok) return g.response;
  const b = await cos(req, objectiuCrea);
  if (!b.ok) return b.response;
  const v = b.data;
  if (!(await ambitNode(v.ambitId))) return noTrobat("Àmbit");
  if (!potEditarAmbit(g.ctx, v.ambitId)) return foraAbast();
  const o = await prisma.atlesObjectiu.create({
    data: { ambitId: v.ambitId, tipus: v.tipus, valorObjectiu: v.valorObjectiu, eleccioId: v.eleccioId ?? null, dataLimit: aData(v.dataLimit) ?? null, responsableUserId: v.responsableUserId ?? null, notes: v.notes ?? null, creatPerId: g.ctx.userId },
  });
  await auditAtles(g.ctx, "ATLES_OBJECTIU_CREATE", "AtlesObjectiu", o.id, { ambitId: v.ambitId, tipus: v.tipus, valor: v.valorObjectiu });
  await despresDeCanvi(g.ctx, []);
  const { ctx } = await calcul();
  return NextResponse.json(vistaObjectiu(o, ctx), { status: 201 });
}
