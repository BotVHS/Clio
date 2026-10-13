import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { aData, ambitNode, auditAtles, cos, despresDeCanvi, foraAbast, guarda, noTrobat, potEditarAmbit, potVeureAmbit } from "@/lib/atles-api";
import { carrecCrea } from "@/lib/atles-schemas";
import { includeCarrec, personaExisteix, vistaCarrec } from "@/lib/atles-vistes";
import { carrecTerritorialPermes } from "@/lib/atles-organs-servei";
import { arbreAtles } from "@/lib/atles-access";
import { esAmbitIdValid } from "@/lib/atles-ambits";
import type { AtlesCarrecsLlista } from "@/lib/atles-contracte";

export const dynamic = "force-dynamic";

/**
 * GET /api/atles/carrecs?ambit=&historic=1 — càrrecs territorials (sense òrgan): responsables
 * locals, coordinadors de districte, delegats, representants generals… `ambit` inclou el subarbre.
 */
export async function GET(req: NextRequest) {
  const g = await guarda(req, "atles.organs", "VIEW");
  if (!g.ok) return g.response;
  const sp = req.nextUrl.searchParams;
  const ambit = sp.get("ambit");
  if (ambit && !esAmbitIdValid(ambit)) return errorResponse("Àmbit no vàlid", "VALIDATION_ERROR", 400);
  const { arbre } = await arbreAtles();
  const ids = ambit ? arbre.descendents(ambit) : undefined;
  const files = await prisma.atlesCarrec.findMany({
    where: { organId: null, ...(ids ? { ambitId: { in: ids } } : {}), ...(sp.get("historic") === "1" ? {} : { dataFi: null }) },
    include: includeCarrec,
    orderBy: [{ ambitId: "asc" }, { ordre: "asc" }],
    take: 2000,
  });
  return NextResponse.json({ carrecs: files.filter((c) => c.ambitId && potVeureAmbit(g.ctx, c.ambitId)).map((c) => vistaCarrec(c, g.ctx.perm)) } satisfies AtlesCarrecsLlista);
}

/** POST /api/atles/carrecs — assigna un càrrec territorial a un àmbit (nivell compatible). */
export async function POST(req: NextRequest) {
  const g = await guarda(req, "atles.organs", "EDIT");
  if (!g.ok) return g.response;
  const b = await cos(req, carrecCrea);
  if (!b.ok) return b.response;
  const v = b.data;
  if (!v.ambitId) return errorResponse("Cal indicar l'àmbit", "VALIDATION_ERROR", 400);
  const [tipus, ambit] = await Promise.all([prisma.atlesTipusCarrec.findUnique({ where: { id: v.tipusCarrecId } }), ambitNode(v.ambitId)]);
  if (!ambit) return noTrobat("Àmbit");
  if (!potEditarAmbit(g.ctx, ambit.id)) return foraAbast();
  if (!tipus || !tipus.actiu) return errorResponse("Tipus de càrrec desconegut o desactivat", "VALIDATION_ERROR", 400);
  if (!carrecTerritorialPermes(tipus.nivells, ambit)) return errorResponse(`El càrrec «${tipus.nom}» no s'assigna en aquest nivell territorial`, "VALIDATION_ERROR", 400);
  if (!(await personaExisteix(v.personaId))) return errorResponse("Persona desconeguda", "VALIDATION_ERROR", 400);
  const ara = new Date();
  const vacant = v.personaId ? await prisma.atlesCarrec.findFirst({ where: { ambitId: ambit.id, organId: null, tipusCarrecId: tipus.id, dataFi: null, personaId: null } }) : null;
  if (v.personaId && !vacant && !tipus.multiple) {
    const ocupat = await prisma.atlesCarrec.count({ where: { ambitId: ambit.id, organId: null, tipusCarrecId: tipus.id, dataFi: null, personaId: { not: null } } });
    if (ocupat) return errorResponse(`Ja hi ha un/a ${tipus.nom.toLowerCase()} en aquest àmbit: cal cessar-lo abans`, "VALIDATION_ERROR", 400);
  }
  const data = {
    personaId: v.personaId ?? null,
    estat: v.estat ?? (v.personaId ? "OCUPAT" : "VACANT"),
    origen: v.origen ?? "NOMENAMENT",
    dataInici: aData(v.dataInici) ?? (v.personaId ? ara : null),
    mandatNum: v.mandatNum ?? null,
    vacantDes: v.personaId ? null : ara,
    notes: v.notes ?? null,
  } as const;
  const c = vacant
    ? await prisma.atlesCarrec.update({ where: { id: vacant.id }, data, include: includeCarrec })
    : await prisma.atlesCarrec.create({ data: { ...data, tipusCarrecId: tipus.id, ambitId: ambit.id, ordre: v.ordre ?? 0 }, include: includeCarrec });
  await auditAtles(g.ctx, "ATLES_CARREC_CREATE", "AtlesCarrec", c.id, { ambitId: ambit.id, tipus: tipus.clau, personaId: v.personaId ?? null });
  await despresDeCanvi(g.ctx, [ambit.id]);
  return NextResponse.json(vistaCarrec(c, g.ctx.perm), { status: 201 });
}
