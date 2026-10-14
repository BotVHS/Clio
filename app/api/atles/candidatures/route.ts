import { NextResponse, type NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { ambitNode, auditAtles, calcul, cos, despresDeCanvi, foraAbast, guarda, noTrobat, potEditarAmbit, potVeureAmbit } from "@/lib/atles-api";
import { candidaturaCrea } from "@/lib/atles-schemas";
import { includeCandidatura, personaExisteix, validacioDe, vistaCandidaturaResum } from "@/lib/atles-vistes";
import { candidaturaDetall } from "@/lib/atles-candidatures-servei";
import { necessitatsGlobals } from "@/lib/atles-candidatura";
import { eleccioDe } from "@/lib/atles-dades";
import { arbreAtles } from "@/lib/atles-access";
import type { AtlesCandidaturesLlista } from "@/lib/atles-contracte";

export const dynamic = "force-dynamic";

/** GET /api/atles/candidatures?eleccio=&estat=&ambit= — tauler de candidatures (per defecte, l'elecció activa). */
export async function GET(req: NextRequest) {
  const g = await guarda(req, "atles.candidatures", "VIEW");
  if (!g.ok) return g.response;
  const sp = req.nextUrl.searchParams;
  const eleccio = await eleccioDe(sp.get("eleccio")?.slice(0, 64) || null);
  if (!eleccio) return NextResponse.json({ candidatures: [], perEstat: {}, necessitats: necessitatsGlobals([]) } satisfies AtlesCandidaturesLlista);
  const ambit = sp.get("ambit");
  const ids = ambit ? (await arbreAtles()).arbre.descendents(ambit) : null;
  const files = await prisma.atlesCandidatura.findMany({
    where: { eleccioId: eleccio.id, ...(ids ? { ambitId: { in: ids } } : {}), ...(sp.get("estat") ? { estat: { clau: sp.get("estat")! } } : {}) },
    include: includeCandidatura,
    orderBy: [{ estat: { ordre: "desc" } }, { ambit: { poblacio: "desc" } }],
  });
  const visibles = files.filter((c) => potVeureAmbit(g.ctx, c.ambitId));
  const { ctx, alertes } = await calcul(eleccio.id);
  const perEstat: Record<string, number> = {};
  for (const c of visibles) perEstat[c.estat.clau] = (perEstat[c.estat.clau] ?? 0) + 1;
  const necessitats = necessitatsGlobals(
    visibles
      .filter((c) => c.estat.fase !== "PREVIA" && c.estat.fase !== "DESCARTADA")
      .map((c) => {
        const v = validacioDe(c, ctx);
        return { ambitId: c.ambitId, poblacio: ctx.ix.poblacio.get(c.ambitId) ?? c.ambit.poblacio, titulars: v.titulars, suplents: v.suplents };
      }),
    ctx.ix.dades.parametres.suplentsRecomanats
  );
  const resposta: AtlesCandidaturesLlista = { candidatures: visibles.map((c) => vistaCandidaturaResum(c, ctx, g.ctx.perm, alertes)), perEstat, necessitats };
  return NextResponse.json(resposta);
}

/** POST /api/atles/candidatures — obre una candidatura per a un municipi i una elecció. */
export async function POST(req: NextRequest) {
  const g = await guarda(req, "atles.candidatures", "EDIT");
  if (!g.ok) return g.response;
  const b = await cos(req, candidaturaCrea);
  if (!b.ok) return b.response;
  const v = b.data;
  const [eleccio, ambit] = await Promise.all([prisma.atlesEleccio.findUnique({ where: { id: v.eleccioId }, select: { id: true, tipus: true } }), ambitNode(v.ambitId)]);
  if (!eleccio) return noTrobat("Elecció");
  if (!ambit) return noTrobat("Àmbit");
  if (!potEditarAmbit(g.ctx, ambit.id)) return foraAbast();
  if (eleccio.tipus === "MUNICIPALS" && ambit.tipus !== "MUNICIPI") return errorResponse("Les candidatures municipals són per municipi", "VALIDATION_ERROR", 400);
  if (!(await personaExisteix(v.capDeLlistaId))) return errorResponse("Persona desconeguda", "VALIDATION_ERROR", 400);
  const estat = v.estat
    ? await prisma.atlesEstatCandidatura.findFirst({ where: { clau: v.estat, actiu: true } })
    : (await prisma.atlesEstatCandidatura.findFirst({ where: { clau: "ESBORRANY", actiu: true } })) ?? (await prisma.atlesEstatCandidatura.findFirst({ where: { actiu: true }, orderBy: { ordre: "asc" } }));
  if (!estat) return errorResponse("Estat de candidatura desconegut (revisa el catàleg)", "VALIDATION_ERROR", 400);
  try {
    const c = await prisma.atlesCandidatura.create({
      data: {
        eleccioId: eleccio.id,
        ambitId: ambit.id,
        estatId: estat.id,
        capDeLlistaId: v.capDeLlistaId ?? null,
        dataDesignacio: v.capDeLlistaId ? new Date() : null,
        marca: v.marca ?? "Aliança Catalana",
        notes: v.notes ?? null,
        historial: { create: { estatAbans: null, estatNou: estat.clau, motiu: "Candidatura oberta", autorId: g.ctx.userId } },
      },
    });
    await auditAtles(g.ctx, "ATLES_CANDIDATURA_CREATE", "AtlesCandidatura", c.id, { eleccioId: eleccio.id, ambitId: ambit.id, estat: estat.clau });
    await despresDeCanvi(g.ctx, [ambit.id]);
    return NextResponse.json(await candidaturaDetall(c.id, g.ctx), { status: 201 });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return errorResponse("Ja hi ha una candidatura per a aquest municipi i aquesta elecció", "DUPLICAT", 409);
    throw e;
  }
}
