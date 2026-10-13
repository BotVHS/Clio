import { NextResponse, type NextRequest } from "next/server";
import { calcul, guarda, potVeureAmbit, radarDe } from "@/lib/atles-api";
import { estatRef } from "@/lib/atles-agregats";
import { comarcaPerCodi } from "@/lib/territori-catalunya";
import type { AtlesRadarResposta } from "@/lib/atles-contracte";

export const dynamic = "force-dynamic";

/**
 * GET /api/atles/radar?ambit=&limit=&nomesSensePresencia=1 — radar d'oportunitat (P2):
 * rànquing de municipis per puntuació territorial agregada. No usa dades individuals.
 */
export async function GET(req: NextRequest) {
  const g = await guarda(req, "atles", "VIEW");
  if (!g.ok) return g.response;
  const sp = req.nextUrl.searchParams;
  const { ctx } = await calcul();
  const ambit = sp.get("ambit");
  const dins = ambit ? new Set(ctx.arbre.descendents(ambit)) : null;
  const senseP = sp.get("nomesSensePresencia") === "1";
  const limit = Math.min(947, Math.max(1, Number(sp.get("limit")) || 50));
  const p = ctx.ix.dades.parametres;
  const files = radarDe(ctx)
    .filter((r) => potVeureAmbit(g.ctx, r.ambitId) && (!dins || dins.has(r.ambitId)) && (!senseP || !ctx.estat.get(r.ambitId)?.estat?.presencia))
    .sort((a, b) => b.puntuacio - a.puntuacio)
    .slice(0, limit)
    .map((r) => {
      const a = ctx.ambits.get(r.ambitId)!;
      return { ambitId: r.ambitId, nom: a.nom, comarcaNom: a.comarcaCodi ? comarcaPerCodi(a.comarcaCodi)?.nom ?? null : null, poblacio: a.poblacio ?? null, estat: estatRef(ctx.estat.get(r.ambitId)?.estat), puntuacio: r.puntuacio, factors: r.factors, veinsForts: r.veinsForts };
    });
  const resposta: AtlesRadarResposta = {
    pesos: p.radarPesos,
    radiKm: p.radarRadiKm,
    files,
    nota: "Indicador territorial orientatiu (població, vot de referència, implantació als municipis veïns, militància agregada i presència). No perfila persones.",
  };
  return NextResponse.json(resposta);
}
