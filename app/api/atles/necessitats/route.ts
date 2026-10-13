import { NextResponse, type NextRequest } from "next/server";
import { calcul, foraAbast, guarda, potVeureAmbit } from "@/lib/atles-api";
import { necessitatsGlobals } from "@/lib/atles-candidatura";
import { esAmbitIdValid } from "@/lib/atles-ambits";
import { errorResponse } from "@/lib/api-utils";
import { indicadorsDe } from "@/lib/atles-resum";
import type { AtlesNecessitats } from "@/lib/atles-contracte";

export const dynamic = "force-dynamic";

/**
 * GET /api/atles/necessitats?ambit=&eleccio=&tots=1 — "quantes persones ens falten":
 * titulars necessaris (= ple) i recomanats (+ suplents) contra els confirmats. Per
 * defecte només els municipis amb candidatura; amb `tots=1`, tots els de l'àmbit.
 */
export async function GET(req: NextRequest) {
  const g = await guarda(req, "atles", "VIEW");
  if (!g.ok) return g.response;
  const sp = req.nextUrl.searchParams;
  const ambit = sp.get("ambit") || "CAT";
  if (!esAmbitIdValid(ambit)) return errorResponse("Àmbit no vàlid", "VALIDATION_ERROR", 400);
  if (ambit !== "CAT" && !potVeureAmbit(g.ctx, ambit)) return foraAbast();
  const tots = sp.get("tots") === "1";
  const { ctx } = await calcul(sp.get("eleccio")?.slice(0, 64) || null);
  const municipis = ctx.arbre.descendents(ambit).filter((id) => ctx.ambits.get(id)?.tipus === "MUNICIPI" && potVeureAmbit(g.ctx, id) && (tots || ctx.ix.candidaturaPerAmbit.has(id)));
  const resposta: AtlesNecessitats = necessitatsGlobals(
    municipis.map((id) => {
      const c = ctx.ix.candidaturaPerAmbit.get(id);
      const vius = (c?.candidats ?? []).filter((x) => x.estat !== "RENUNCIA");
      return { ambitId: id, poblacio: ctx.ambits.get(id)?.poblacio ?? null, titulars: indicadorsDe(ctx, id).titulars, suplents: vius.filter((x) => x.suplent).length };
    }),
    ctx.ix.dades.parametres.suplentsRecomanats
  );
  return NextResponse.json(resposta);
}
