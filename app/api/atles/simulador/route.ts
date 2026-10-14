import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { ambitNode, calcul, cos, filtreAbastPersones, guarda } from "@/lib/atles-api";
import { potVeure } from "@/lib/atles-privacitat";
import { simulacio } from "@/lib/atles-schemas";
import { proposaOrdreParitari, validaLlista } from "@/lib/atles-candidatura";
import { reglaDeEleccio } from "@/lib/atles-estats";
import { poblacioLOREG } from "@/lib/atles-model";
import { vistaValidacio } from "@/lib/atles-vistes";
import type { AtlesSimulacioLlista } from "@/lib/atles-contracte";

export const dynamic = "force-dynamic";

/**
 * POST /api/atles/simulador — simulador de llista (P2): valida en viu una llista
 * hipotètica (mida del ple, buits, suplents, paritat) i, si es demana, proposa una
 * ordenació paritària mantenint el número 1. No desa res.
 */
export async function POST(req: NextRequest) {
  const g = await guarda(req, "atles", "VIEW");
  if (!g.ok) return g.response;
  const b = await cos(req, simulacio);
  if (!b.ok) return b.response;
  const v = b.data;
  let poblacio = v.poblacio ?? null;
  const { ctx } = await calcul(v.eleccioId ?? null);
  if (v.ambitId) {
    const a = await ambitNode(v.ambitId);
    if (!a) return errorResponse("Àmbit desconegut", "VALIDATION_ERROR", 400);
    poblacio = poblacioLOREG(ctx.ix.dades.parametres, a.id, a.poblacio) ?? poblacio;
  }
  if (poblacio === null) return errorResponse("Cal la població o l'àmbit", "VALIDATION_ERROR", 400);
  // El sexe desat només el pot fer servir qui el veu (candidatures/persones) i dins el seu abast
  const veuSexe = potVeure(g.ctx.perm.candidatures) || potVeure(g.ctx.perm.persones);
  const senseSexe = veuSexe ? v.candidats.filter((x) => !x.sexe && x.personaId).map((x) => x.personaId!) : [];
  const sexes = new Map(senseSexe.length ? (await prisma.atlesPersona.findMany({ where: { AND: [{ id: { in: senseSexe } }, filtreAbastPersones(g.ctx)] }, select: { id: true, sexe: true } })).map((p) => [p.id, p.sexe]) : []);
  const candidats = v.candidats.map((x) => ({ ...x, sexe: x.sexe ?? (x.personaId ? sexes.get(x.personaId) ?? null : null) }));
  const regla = reglaDeEleccio(ctx.ix.dades);
  const validacio = validaLlista(candidats, poblacio, { regla, taulaSuplents: ctx.ix.dades.parametres.suplentsRecomanats });
  let ordreProposat: number[] | null = null;
  if (v.proposaOrdre) {
    const indexats = candidats.map((x, i) => ({ ...x, i })).sort((a, b) => Number(a.suplent) - Number(b.suplent) || a.ordre - b.ordre);
    ordreProposat = proposaOrdreParitari(indexats, indexats[0]).map((x) => x.i);
  }
  const resposta: AtlesSimulacioLlista = { validacio: vistaValidacio(validacio), ordreProposat };
  return NextResponse.json(resposta);
}
