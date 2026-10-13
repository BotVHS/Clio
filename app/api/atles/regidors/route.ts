import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { aData, ambitNode, auditAtles, cos, despresDeCanvi, foraAbast, guarda, noTrobat, potEditarAmbit, potVeureAmbit } from "@/lib/atles-api";
import { regidorCrea } from "@/lib/atles-schemas";
import { includeRegidor, personaExisteix, vistaRegidor } from "@/lib/atles-vistes";
import { arbreAtles } from "@/lib/atles-access";
import { ESTATS_REGIDOR } from "@/lib/atles-schemas";
import type { AtlesRegidorsLlista } from "@/lib/atles-contracte";

export const dynamic = "force-dynamic";

/** GET /api/atles/regidors?ambit=&estat= — càrrecs electes propis (dades públiques). `ambit` inclou el subarbre. */
export async function GET(req: NextRequest) {
  const g = await guarda(req, "atles", "VIEW");
  if (!g.ok) return g.response;
  const sp = req.nextUrl.searchParams;
  const ambit = sp.get("ambit");
  const estat = sp.get("estat");
  if (estat && !(ESTATS_REGIDOR as readonly string[]).includes(estat)) return errorResponse("Estat no vàlid", "VALIDATION_ERROR", 400);
  const ids = ambit ? (await arbreAtles()).arbre.descendents(ambit) : null;
  const files = await prisma.atlesRegidor.findMany({
    where: { ...(ids ? { ambitId: { in: ids } } : {}), ...(estat ? { estat: estat as (typeof ESTATS_REGIDOR)[number] } : { estat: { not: "BAIXA" } }) },
    include: includeRegidor,
    orderBy: [{ ambit: { nom: "asc" } }, { govern: "desc" }, { nom: "asc" }],
    take: 5000,
  });
  return NextResponse.json({ regidors: files.filter((r) => potVeureAmbit(g.ctx, r.ambitId)).map((r) => vistaRegidor(r, g.ctx.perm)) } satisfies AtlesRegidorsLlista);
}

/** POST /api/atles/regidors — afegeix un càrrec electe propi (regidor/a, alcalde/ssa, conseller/a…). */
export async function POST(req: NextRequest) {
  const g = await guarda(req, "atles", "EDIT");
  if (!g.ok) return g.response;
  const b = await cos(req, regidorCrea);
  if (!b.ok) return b.response;
  const v = b.data;
  const ambit = await ambitNode(v.ambitId);
  if (!ambit) return noTrobat("Àmbit");
  if (!potEditarAmbit(g.ctx, ambit.id)) return foraAbast();
  if (v.tipusCarrecId) {
    const t = await prisma.atlesTipusCarrec.findUnique({ where: { id: v.tipusCarrecId }, select: { categoria: true } });
    if (!t || t.categoria !== "INSTITUCIONAL") return errorResponse("El tipus de càrrec ha de ser institucional", "VALIDATION_ERROR", 400);
  }
  if (!(await personaExisteix(v.personaId))) return errorResponse("Persona desconeguda", "VALIDATION_ERROR", 400);
  const tipusPerDefecte = v.tipusCarrecId ?? (await prisma.atlesTipusCarrec.findUnique({ where: { clau: "REGIDOR" }, select: { id: true } }))?.id ?? null;
  const r = await prisma.atlesRegidor.create({
    data: {
      ambitId: ambit.id,
      nom: v.nom,
      personaId: v.personaId ?? null,
      tipusCarrecId: tipusPerDefecte,
      eleccioId: v.eleccioId ?? null,
      govern: v.govern ?? false,
      estat: v.estat ?? "ACTIU",
      dataAlta: aData(v.dataAlta) ?? null,
      mandatNum: v.mandatNum ?? null,
      notes: v.notes ?? null,
    },
    include: includeRegidor,
  });
  await auditAtles(g.ctx, "ATLES_REGIDOR_CREATE", "AtlesRegidor", r.id, { ambitId: ambit.id });
  await despresDeCanvi(g.ctx, [ambit.id]);
  return NextResponse.json(vistaRegidor(r, g.ctx.perm), { status: 201 });
}
