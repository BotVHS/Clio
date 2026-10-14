import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { auditAtles, calcul, conflicte, cos, despresDeCanvi, foraAbast, guarda, noTrobat, potEditarAmbit } from "@/lib/atles-api";
import { candidatsPut } from "@/lib/atles-schemas";
import { validaLlista } from "@/lib/atles-candidatura";
import { poblacioLOREG } from "@/lib/atles-model";
import { reglaDeEleccio } from "@/lib/atles-estats";
import { candidaturaDetall } from "@/lib/atles-candidatures-servei";
import { vistaValidacio } from "@/lib/atles-vistes";

export const dynamic = "force-dynamic";

/**
 * PUT /api/atles/candidatures/[id]/candidats — substitueix la llista (titulars i suplents)
 * i la valida: mida del ple (LOREG 179), suplents (46.3), paritat (44 bis, regla de
 * l'elecció), duplicats. Per defecte desa també llistes incompletes (esborrany); amb
 * `permetreInvalida: false` rebutja les no vàlides (400 amb la validació).
 */
export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  const g = await guarda(req, "atles.candidatures", "EDIT");
  if (!g.ok) return g.response;
  const c = await prisma.atlesCandidatura.findUnique({ where: { id: params.id }, include: { ambit: { select: { poblacio: true } }, eleccio: { select: { reglaParitat: true } } } });
  if (!c) return noTrobat("Candidatura");
  if (!potEditarAmbit(g.ctx, c.ambitId)) return foraAbast();
  const b = await cos(req, candidatsPut);
  if (!b.ok) return b.response;
  const v = b.data;
  if (c.revisio !== v.revisio) return conflicte(await candidaturaDetall(c.id, g.ctx));
  const ids = Array.from(new Set(v.candidats.map((x) => x.personaId)));
  const persones = await prisma.atlesPersona.findMany({ where: { id: { in: ids } }, select: { id: true, sexe: true, anonimitzada: true } });
  if (persones.length !== ids.length || persones.some((p) => p.anonimitzada)) return errorResponse("Hi ha persones desconegudes o anonimitzades a la llista", "VALIDATION_ERROR", 400);
  const sexe = new Map(persones.map((p) => [p.id, p.sexe]));
  const { ctx } = await calcul(c.eleccioId);
  const regla = reglaDeEleccio({ eleccio: { ...(ctx.ix.dades.eleccio ?? { id: c.eleccioId, tipus: "MUNICIPALS", nom: "", data: new Date(), dataConvocatoria: null, calendari: null }), reglaParitat: c.eleccio.reglaParitat }, parametres: ctx.ix.dades.parametres });
  const validacio = validaLlista(v.candidats.map((x) => ({ ...x, sexe: sexe.get(x.personaId) ?? null })), poblacioLOREG(ctx.ix.dades.parametres, c.ambitId, c.ambit.poblacio), { regla, taulaSuplents: ctx.ix.dades.parametres.suplentsRecomanats });
  if (validacio.personesDuplicades.length || validacio.ordresDuplicats.length) return NextResponse.json({ error: "La llista té ordres o persones repetides", code: "VALIDATION_ERROR", validacio: vistaValidacio(validacio) }, { status: 400 });
  if (v.permetreInvalida === false && !validacio.valida) return NextResponse.json({ error: "La llista no és vàlida", code: "VALIDATION_ERROR", validacio: vistaValidacio(validacio) }, { status: 400 });
  const n = await prisma.$transaction(async (tx) => {
    const r = await tx.atlesCandidatura.updateMany({ where: { id: c.id, revisio: v.revisio }, data: { revisio: { increment: 1 } } });
    if (!r.count) return 0;
    await tx.atlesCandidat.deleteMany({ where: { candidaturaId: c.id } });
    if (v.candidats.length) {
      await tx.atlesCandidat.createMany({
        data: v.candidats.map((x) => ({
          candidaturaId: c.id,
          personaId: x.personaId,
          ordre: x.ordre,
          suplent: x.suplent,
          estat: x.estat ?? "PROPOSAT",
          acceptacioSignada: x.acceptacioSignada ?? false,
          elegibilitatVerificada: x.elegibilitatVerificada ?? false,
          excepcioMilitancia: x.excepcioMilitancia ?? false,
          notes: x.notes ?? null,
        })),
      });
    }
    return 1;
  });
  if (!n) return conflicte(await candidaturaDetall(c.id, g.ctx));
  await auditAtles(g.ctx, "ATLES_CANDIDATS_UPDATE", "AtlesCandidatura", c.id, { titulars: validacio.titulars, suplents: validacio.suplents, valida: validacio.valida, completa: validacio.completa, paritat: validacio.paritat.ok });
  await despresDeCanvi(g.ctx, [c.ambitId]);
  return NextResponse.json(await candidaturaDetall(c.id, g.ctx));
}
