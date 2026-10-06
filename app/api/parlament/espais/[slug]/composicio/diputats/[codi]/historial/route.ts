import { NextRequest, NextResponse } from "next/server";
import { errorResponse } from "@/lib/api-utils";
import { requireParlamentApi } from "@/lib/parlament-espai-access";
import { historialPersona } from "@/lib/parlament-siap-api";

type Params = { params: { slug: string; codi: string } };

/**
 * GET /api/parlament/espais/[slug]/composicio/diputats/[codi]/historial?legislatura=15
 * — cronologia de pertinences (altes i baixes amb motius i càrrecs) i personal
 * de suport dels òrgans on té càrrec. Sense `legislatura`, tota la trajectòria.
 */
export async function GET(req: NextRequest, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, "composicio.veure");
  if (!perm.ok) return perm.response;
  if (!/^\d{1,8}$/.test(params.codi)) return errorResponse("Codi de diputat invàlid", "VALIDATION_ERROR", 400);
  const leg = parseInt(req.nextUrl.searchParams.get("legislatura") ?? "", 10);
  const dades = await historialPersona(params.codi, { legislatura: Number.isFinite(leg) && leg > 0 ? leg : null });
  return NextResponse.json(dades);
}
