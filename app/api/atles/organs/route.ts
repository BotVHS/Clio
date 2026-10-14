import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { aData, ambitNode, auditAtles, calcul, cos, despresDeCanvi, foraAbast, guarda, noTrobat, potEditarAmbit, potVeureAmbit } from "@/lib/atles-api";
import { organCrea } from "@/lib/atles-schemas";
import { vistaOrganResum } from "@/lib/atles-vistes";
import { nivellCompatible, nomPerDefecte, organDetall, organVigentDuplicat } from "@/lib/atles-organs-servei";
import { esAmbitIdValid } from "@/lib/atles-ambits";
import type { AtlesOrgansLlista } from "@/lib/atles-contracte";

export const dynamic = "force-dynamic";

/**
 * GET /api/atles/organs?ambit=&tipus=&estat=&nomesAlertes=1 — òrgans vigents (no dissolts)
 * dins l'abast; `ambit` inclou el subarbre.
 */
export async function GET(req: NextRequest) {
  const g = await guarda(req, "atles.organs", "VIEW");
  if (!g.ok) return g.response;
  const sp = req.nextUrl.searchParams;
  const ambit = sp.get("ambit");
  if (ambit && !esAmbitIdValid(ambit)) return errorResponse("Àmbit no vàlid", "VALIDATION_ERROR", 400);
  const tipus = sp.get("tipus");
  const estat = sp.get("estat");
  const nomesAlertes = sp.get("nomesAlertes") === "1";
  const { ctx, alertes } = await calcul();
  const dins = ambit ? new Set(ctx.arbre.descendents(ambit)) : null;
  const ambAlerta = new Set(alertes.filter((a) => a.objecte.tipus === "ORGAN").map((a) => a.objecte.id));
  const organs = ctx.ix.dades.organs.filter(
    (o) =>
      potVeureAmbit(g.ctx, o.ambitId) &&
      (!dins || dins.has(o.ambitId)) &&
      (!tipus || ctx.ix.tipusOrgan.get(o.tipusId)?.clau === tipus || o.tipusId === tipus) &&
      (!estat || o.estat === estat) &&
      (!nomesAlertes || ambAlerta.has(o.id))
  );
  const revisions = new Map((await prisma.atlesOrgan.findMany({ where: { id: { in: organs.map((o) => o.id) } }, select: { id: true, revisio: true } })).map((r) => [r.id, r.revisio]));
  const resposta: AtlesOrgansLlista = {
    organs: organs.map((o) => vistaOrganResum(ctx, o.id, revisions.get(o.id) ?? 1)).filter((x): x is NonNullable<typeof x> => !!x),
  };
  return NextResponse.json(resposta);
}

/** POST /api/atles/organs — crea un òrgan (opcionalment amb els càrrecs del quadre mínim vacants). */
export async function POST(req: NextRequest) {
  const g = await guarda(req, "atles.organs", "EDIT");
  if (!g.ok) return g.response;
  const b = await cos(req, organCrea);
  if (!b.ok) return b.response;
  const v = b.data;
  const [tipus, ambit] = await Promise.all([prisma.atlesTipusOrgan.findUnique({ where: { id: v.tipusId } }), ambitNode(v.ambitId)]);
  if (!tipus || !tipus.actiu) return errorResponse("Tipus d'òrgan desconegut o desactivat", "VALIDATION_ERROR", 400);
  if (!ambit) return noTrobat("Àmbit");
  if (!potEditarAmbit(g.ctx, ambit.id)) return foraAbast();
  if (!nivellCompatible(tipus.nivell, ambit.tipus)) return errorResponse(`Un ${tipus.nom.toLowerCase()} (nivell ${tipus.nivell}) no es pot crear en aquest àmbit`, "VALIDATION_ERROR", 400);
  const duplicat = await organVigentDuplicat(tipus, ambit.id);
  if (duplicat) {
    return NextResponse.json(
      { error: `Ja hi ha un òrgan vigent d'aquest tipus a ${ambit.nom}: «${duplicat.nom}». Dissol-lo abans de crear-ne un de nou.`, code: "ORGAN_DUPLICAT", organId: duplicat.id },
      { status: 409 }
    );
  }
  const coberts = Array.from(new Set((v.ambitsCoberts ?? []).filter((x) => x !== ambit.id)));
  for (const c of coberts) {
    if (!(await ambitNode(c))) return errorResponse(`Àmbit cobert desconegut: ${c}`, "VALIDATION_ERROR", 400);
    if (!potEditarAmbit(g.ctx, c)) return foraAbast();
  }
  const quadre = v.crearVacants ? await prisma.atlesQuadreMinim.findMany({ where: { tipusOrganId: tipus.id, actiu: true, OR: [{ obligatori: true }, { minim: { gt: 0 } }] } }) : [];
  const ara = new Date();
  const organ = await prisma.$transaction(async (tx) => {
    const o = await tx.atlesOrgan.create({
      data: {
        tipusId: tipus.id,
        ambitId: ambit.id,
        nom: v.nom?.trim() || nomPerDefecte(tipus.nom, ambit.nom),
        estat: v.estat ?? "PROVISIONAL",
        dataConstitucio: aData(v.dataConstitucio) ?? null,
        dataEleccio: aData(v.dataEleccio) ?? null,
        dataFiMandat: aData(v.dataFiMandat) ?? null,
        mandatNum: v.mandatNum ?? null,
        notes: v.notes ?? null,
        creatPerId: g.ctx.userId,
        ambitsCoberts: coberts.length ? { create: [ambit.id, ...coberts].map((a) => ({ ambitId: a })) } : undefined,
      },
    });
    for (const q of quadre) {
      for (let i = 0; i < Math.max(1, q.minim); i++) {
        await tx.atlesCarrec.create({ data: { tipusCarrecId: q.tipusCarrecId, organId: o.id, estat: "VACANT", vacantDes: ara, ordre: q.ordre } });
      }
    }
    return o;
  });
  await auditAtles(g.ctx, "ATLES_ORGAN_CREATE", "AtlesOrgan", organ.id, { tipus: tipus.clau, ambitId: ambit.id, nom: organ.nom, coberts: coberts.length, vacantsCreades: quadre.length });
  await despresDeCanvi(g.ctx, [ambit.id, ...coberts]);
  return NextResponse.json(await organDetall(organ.id, g.ctx), { status: 201 });
}
