import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { aData, ambitNode, auditAtles, calcul, cos, despresDeCanvi, foraAbast, guarda, noTrobat, potEditarAmbit, potVeureAmbit } from "@/lib/atles-api";
import { recompteCrea } from "@/lib/atles-schemas";
import { comptador } from "@/lib/atles-privacitat";
import type { AtlesRecompte, AtlesRecomptesLlista } from "@/lib/atles-contracte";

export const dynamic = "force-dynamic";

/** GET /api/atles/recomptes?ambit=&tipus= — sèrie de recomptes agregats (afiliats, simpatitzants…), emmascarats sota el llindar. */
export async function GET(req: NextRequest) {
  const g = await guarda(req, "atles", "VIEW");
  if (!g.ok) return g.response;
  const sp = req.nextUrl.searchParams;
  const { ctx } = await calcul();
  const ambit = sp.get("ambit");
  const files = await prisma.atlesRecompte.findMany({
    where: { ...(ambit ? { ambitId: { in: ctx.arbre.descendents(ambit) } } : {}), ...(sp.get("tipus") ? { tipus: sp.get("tipus")! } : {}) },
    orderBy: [{ data: "desc" }],
    take: 5000,
  });
  const llindar = ctx.ix.dades.parametres.llindarComptadors;
  const recomptes: AtlesRecompte[] = files
    .filter((r) => potVeureAmbit(g.ctx, r.ambitId))
    .map((r) => ({ id: r.id, ambitId: r.ambitId, tipus: r.tipus as AtlesRecompte["tipus"], data: r.data.toISOString().slice(0, 10), valor: comptador(r.valor, llindar, g.ctx.perm), font: r.font }));
  return NextResponse.json({ recomptes } satisfies AtlesRecomptesLlista);
}

/** POST /api/atles/recomptes — registra (o substitueix) un recompte agregat d'una data. */
export async function POST(req: NextRequest) {
  const g = await guarda(req, "atles", "EDIT");
  if (!g.ok) return g.response;
  const b = await cos(req, recompteCrea);
  if (!b.ok) return b.response;
  const v = b.data;
  if (!(await ambitNode(v.ambitId))) return noTrobat("Àmbit");
  if (!potEditarAmbit(g.ctx, v.ambitId)) return foraAbast();
  const data = aData(v.data)!;
  const r = await prisma.atlesRecompte.upsert({
    where: { ambitId_tipus_data: { ambitId: v.ambitId, tipus: v.tipus, data } },
    update: { valor: v.valor, font: v.font ?? null },
    create: { ambitId: v.ambitId, tipus: v.tipus, data, valor: v.valor, font: v.font ?? null },
  });
  await auditAtles(g.ctx, "ATLES_RECOMPTE_CREATE", "AtlesRecompte", r.id, { ambitId: v.ambitId, tipus: v.tipus, data: v.data });
  await despresDeCanvi(g.ctx, [v.ambitId]);
  return NextResponse.json({ id: r.id, ambitId: r.ambitId, tipus: r.tipus as AtlesRecompte["tipus"], data: v.data.slice(0, 10), valor: r.valor, font: r.font } satisfies AtlesRecompte, { status: 201 });
}
