import { NextResponse, type NextRequest } from "next/server";
import { calcul, foraAbast, guarda, potVeureAmbit } from "@/lib/atles-api";
import { calculaKpi } from "@/lib/atles-agregats";
import { esAmbitIdValid } from "@/lib/atles-ambits";
import { errorResponse } from "@/lib/api-utils";

export const dynamic = "force-dynamic";

/** GET /api/atles/kpi?eleccio=&ambit= — indicadors (tauler de direcció) d'un àmbit (per defecte Catalunya). */
export async function GET(req: NextRequest) {
  const g = await guarda(req, "atles", "VIEW");
  if (!g.ok) return g.response;
  const ambit = req.nextUrl.searchParams.get("ambit") || "CAT";
  if (!esAmbitIdValid(ambit)) return errorResponse("Àmbit no vàlid", "VALIDATION_ERROR", 400);
  if (ambit !== "CAT" && !potVeureAmbit(g.ctx, ambit)) return foraAbast();
  const { ctx, alertes, radar } = await calcul(req.nextUrl.searchParams.get("eleccio")?.slice(0, 64) || null);
  return NextResponse.json(calculaKpi(ctx, { perm: g.ctx.perm, abast: g.ctx.abast, alertes, radar }, ambit), { headers: { "Cache-Control": "private, max-age=30" } });
}
