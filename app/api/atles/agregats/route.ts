import { NextResponse, type NextRequest } from "next/server";
import { calcul, guarda } from "@/lib/atles-api";
import { agregats } from "@/lib/atles-agregats";
import { errorResponse } from "@/lib/api-utils";
import { comarcaPerCodi, vegueriaPerCodi } from "@/lib/territori-catalunya";
import type { AtlesAgregatsResposta, AtlesNivellAgregat } from "@/lib/atles-contracte";

export const dynamic = "force-dynamic";

const NIVELLS: AtlesNivellAgregat[] = ["comarca", "vegueria", "demarcacio", "districte"];

/** GET /api/atles/agregats?nivell=comarca|vegueria|demarcacio|districte&eleccio= */
export async function GET(req: NextRequest) {
  const g = await guarda(req, "atles", "VIEW");
  if (!g.ok) return g.response;
  const nivell = (req.nextUrl.searchParams.get("nivell") ?? "comarca") as AtlesNivellAgregat;
  if (!NIVELLS.includes(nivell)) return errorResponse("Nivell no vàlid", "VALIDATION_ERROR", 400);
  const { ctx, alertes, radar } = await calcul(req.nextUrl.searchParams.get("eleccio")?.slice(0, 64) || null);
  const resposta: AtlesAgregatsResposta = {
    nivell,
    agregats: agregats(ctx, nivell, { perm: g.ctx.perm, abast: g.ctx.abast, alertes, radar }, { comarca: (c) => comarcaPerCodi(c)?.nom ?? null, vegueria: (c) => vegueriaPerCodi(c)?.nom ?? null }),
  };
  return NextResponse.json(resposta, { headers: { "Cache-Control": "private, max-age=30" } });
}
