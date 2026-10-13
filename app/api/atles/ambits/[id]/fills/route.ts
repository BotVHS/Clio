import { NextResponse, type NextRequest } from "next/server";
import { ambitRef, calcul, foraAbast, guarda, noTrobat, potVeureAmbit } from "@/lib/atles-api";
import { agregatDeAmbit, filesTaula } from "@/lib/atles-agregats";
import { comarcaPerCodi } from "@/lib/territori-catalunya";
import type { AtlesFillsResposta } from "@/lib/atles-contracte";

export const dynamic = "force-dynamic";

/**
 * GET /api/atles/ambits/[id]/fills?eleccio= — taula dels fills d'un àmbit amb indicadors:
 * municipis d'una demarcació o vegueria, districtes i barris de Barcelona, etc.
 * Per a una vegueria o Catalunya, retorna els municipis de tot el subarbre.
 */
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const g = await guarda(req, "atles", "VIEW");
  if (!g.ok) return g.response;
  const id = decodeURIComponent(params.id);
  const { inst, ctx, alertes, radar } = await calcul(req.nextUrl.searchParams.get("eleccio")?.slice(0, 64) || null);
  const a = ctx.ambits.get(id);
  if (!a) return noTrobat("Àmbit");
  if (!potVeureAmbit(g.ctx, id) && !(!g.ctx.abast.total && g.ctx.abast.arrels.some((r) => ctx.arbre.ancestres(r).includes(id)))) return foraAbast();
  let ids: string[];
  if (a.tipus === "MUNICIPI") ids = ctx.arbre.fills.get(id) ?? [];
  else if (a.tipus === "DISTRICTE") ids = ctx.arbre.fills.get(id) ?? [];
  else if (a.tipus === "DEMARCACIO" || a.tipus === "ALTRE") ids = ctx.arbre.fills.get(id) ?? [];
  else ids = ctx.arbre.descendents(id).filter((x) => ctx.ambits.get(x)?.tipus === "MUNICIPI");
  ids = ids.filter((x) => potVeureAmbit(g.ctx, x) && ctx.ambits.get(x)?.actiu !== false);
  const opcions = { perm: g.ctx.perm, abast: g.ctx.abast, alertes, radar, persones: inst.persones, nomComarca: (c: string | null | undefined) => (c ? comarcaPerCodi(c)?.nom ?? null : null) };
  const resposta: AtlesFillsResposta = {
    ambit: ambitRef(a),
    files: filesTaula(ctx, ids, opcions).sort((x, y) => (y.poblacio ?? 0) - (x.poblacio ?? 0)),
    agregat: agregatDeAmbit(ctx, id, opcions),
  };
  return NextResponse.json(resposta);
}
