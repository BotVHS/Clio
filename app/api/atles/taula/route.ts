import type { NextRequest } from "next/server";
import { calcul, cronometre, empremtaVisibilitat, foraAbast, guarda, potVeureAmbit, respostaMemoritzada } from "@/lib/atles-api";
import { estatRef, filesTaula } from "@/lib/atles-agregats";
import { esAmbitIdValid } from "@/lib/atles-ambits";
import { errorResponse } from "@/lib/api-utils";
import { comarcaPerCodi } from "@/lib/territori-catalunya";
import type { AtlesTaulaResposta } from "@/lib/atles-contracte";

export const dynamic = "force-dynamic";

/**
 * GET /api/atles/taula?ambit=CAT&tipus=MUNICIPI|BARRI|TOTS&eleccio= — files de la vista
 * taula (alternativa accessible al mapa). Només les unitats dins l'abast de l'usuari.
 * Resposta memoritzada per instantània, paràmetres i visibilitat.
 */
export async function GET(req: NextRequest) {
  const crono = cronometre();
  const g = await guarda(req, "atles", "VIEW");
  if (!g.ok) return g.response;
  crono.fase("guarda");
  const sp = req.nextUrl.searchParams;
  const ambit = sp.get("ambit") || "CAT";
  const tipus = sp.get("tipus") || "MUNICIPI";
  if (!esAmbitIdValid(ambit) || !["MUNICIPI", "BARRI", "TOTS"].includes(tipus)) return errorResponse("Paràmetres no vàlids", "VALIDATION_ERROR", 400);
  if (ambit !== "CAT" && !potVeureAmbit(g.ctx, ambit)) return foraAbast();
  const eleccio = sp.get("eleccio")?.slice(0, 64) || null;
  const c = await calcul(eleccio);
  crono.fase("dades");
  return respostaMemoritzada(req, c, `taula|${eleccio ?? ""}|${ambit}|${tipus}|${empremtaVisibilitat(g.ctx)}`, () => {
    const { inst, ctx, alertes, radar } = c;
    const ids = ctx.arbre
      .descendents(ambit)
      .filter((id) => {
        const t = ctx.ambits.get(id)?.tipus;
        return (tipus === "TOTS" ? t === "MUNICIPI" || t === "BARRI" || t === "DISTRICTE" : t === tipus) && potVeureAmbit(g.ctx, id);
      });
    const resposta: AtlesTaulaResposta = {
      files: filesTaula(ctx, ids, { perm: g.ctx.perm, abast: g.ctx.abast, alertes, radar, persones: inst.persones, nomComarca: (cc) => (cc ? comarcaPerCodi(cc)?.nom ?? null : null) }),
      estats: ctx.ix.estatsActius.map((e) => estatRef(e)!),
    };
    return resposta;
  }, crono);
}
