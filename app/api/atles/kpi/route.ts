import type { NextRequest } from "next/server";
import { calcul, cronometre, empremtaVisibilitat, foraAbast, guarda, potVeureAmbit, respostaMemoritzada } from "@/lib/atles-api";
import { calculaKpi } from "@/lib/atles-agregats";
import { esAmbitIdValid } from "@/lib/atles-ambits";
import { errorResponse } from "@/lib/api-utils";

export const dynamic = "force-dynamic";

/** GET /api/atles/kpi?eleccio=&ambit= — indicadors (tauler de direcció) d'un àmbit (per defecte Catalunya). */
export async function GET(req: NextRequest) {
  const crono = cronometre();
  const g = await guarda(req, "atles", "VIEW");
  if (!g.ok) return g.response;
  crono.fase("guarda");
  const ambit = req.nextUrl.searchParams.get("ambit") || "CAT";
  if (!esAmbitIdValid(ambit)) return errorResponse("Àmbit no vàlid", "VALIDATION_ERROR", 400);
  if (ambit !== "CAT" && !potVeureAmbit(g.ctx, ambit)) return foraAbast();
  const eleccio = req.nextUrl.searchParams.get("eleccio")?.slice(0, 64) || null;
  const c = await calcul(eleccio);
  crono.fase("dades");
  return respostaMemoritzada(
    req,
    c,
    `kpi|${eleccio ?? ""}|${ambit}|${empremtaVisibilitat(g.ctx)}`,
    () => calculaKpi(c.ctx, { perm: g.ctx.perm, abast: g.ctx.abast, alertes: c.alertes, radar: c.radar }, ambit),
    crono
  );
}
