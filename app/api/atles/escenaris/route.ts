import { NextResponse, type NextRequest } from "next/server";
import { calcul, cos, foraAbast, guarda, potVeureAmbit } from "@/lib/atles-api";
import { escenari } from "@/lib/atles-schemas";
import { escenariAgregat, escenariMunicipi, pctMinimPerRegidors } from "@/lib/atles-dhondt";
import type { AtlesEscenariResposta } from "@/lib/atles-contracte";

export const dynamic = "force-dynamic";

/**
 * POST /api/atles/escenaris — "què passa si arribem al X %" (P2): regidors previstos amb
 * D'Hondt local (llindar del 5 %, LOREG art. 180) als municipis seleccionats. Orientatiu.
 */
export async function POST(req: NextRequest) {
  const g = await guarda(req, "atles", "VIEW");
  if (!g.ok) return g.response;
  const b = await cos(req, escenari);
  if (!b.ok) return b.response;
  const v = b.data;
  if (v.ambitId && !potVeureAmbit(g.ctx, v.ambitId)) return foraAbast();
  const { ctx } = await calcul();
  const nPartits = v.nPartits ?? ctx.ix.dades.parametres.escenarisNPartits;
  const base = v.ambitId ? ctx.arbre.descendents(v.ambitId) : ctx.unitats;
  const municipis = base
    .filter((id) => ctx.ambits.get(id)?.tipus === "MUNICIPI" && potVeureAmbit(g.ctx, id))
    .map((id) => {
      const a = ctx.ambits.get(id)!;
      const pct = v.perMunicipi?.[id] ?? (a.municipiIne ? v.perMunicipi?.[a.municipiIne] : undefined);
      return { ambitId: id, poblacio: ctx.ix.poblacio.get(id) ?? null, pct: pct ?? null, ambCandidatura: ctx.ix.candidaturaPerAmbit.has(id) };
    });
  const r = escenariAgregat(municipis, v.pct, { nPartits, nomesAmbCandidatura: v.nomesAmbCandidatura });
  let municipi: AtlesEscenariResposta["municipi"] = null;
  if (v.municipi) {
    if (!potVeureAmbit(g.ctx, v.municipi.ambitId)) return foraAbast();
    const a = ctx.ambits.get(v.municipi.ambitId);
    if (a) municipi = { ambitId: a.id, ...escenariMunicipi(ctx.ix.poblacio.get(a.id) ?? null, v.perMunicipi?.[a.id] ?? v.pct, { rivals: v.municipi.rivals, nPartits }) };
  }
  const resposta: AtlesEscenariResposta = {
    pct: r.pct,
    municipis: r.municipis,
    ambCandidatura: r.ambCandidatura,
    regidors: r.regidors,
    majories: r.majories,
    ambRepresentacio: r.ambRepresentacio,
    detall: r.detall
      .sort((x, y) => (y.regidors ?? 0) - (x.regidors ?? 0))
      .slice(0, 300)
      .map((x) => ({ ...x, nom: ctx.ambits.get(x.ambitId)?.nom ?? x.ambitId, pctMinim1: pctMinimPerRegidors(ctx.ix.poblacio.get(x.ambitId) ?? null, 1, { nPartits }) })),
    municipi,
    nota: `Càlcul orientatiu: suposa que la resta del vot es reparteix a parts iguals entre ${nPartits === 1 ? "1 candidatura rival" : `${nPartits} candidatures rivals`} i no considera el vot en blanc ni els municipis amb llistes obertes (fins a 250 habitants).`,
  };
  return NextResponse.json(resposta);
}
