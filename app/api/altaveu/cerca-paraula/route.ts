import { NextRequest, NextResponse } from "next/server";
import { requireAltaveuApi, requireProjecte } from "@/lib/altaveu/acces";
import { cercaParaula } from "@/lib/altaveu/text/cerca-server";

export const dynamic = "force-dynamic";

/**
 * GET /api/altaveu/cerca-paraula?q=&projecte= — A6: cerca per paraula dita a
 * tots els mitjans visibles amb transcripció. Amb `projecte`, només els del
 * seu àmbit (per poder-los inserir).
 */
export async function GET(req: NextRequest) {
  const q = (req.nextUrl.searchParams.get("q") ?? "").slice(0, 120);
  const projecteId = req.nextUrl.searchParams.get("projecte");
  if (projecteId) {
    const g = await requireProjecte(projecteId, "VIEW");
    if (!g.ok) return g.response;
    return NextResponse.json(await cercaParaula(g.ctx, q, { espaiMunicipalId: g.projecte.espaiMunicipalId }));
  }
  const g = await requireAltaveuApi("VIEW");
  if (!g.ok) return g.response;
  return NextResponse.json(await cercaParaula(g.ctx, q));
}
