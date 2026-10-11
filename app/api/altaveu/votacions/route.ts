import { NextRequest, NextResponse } from "next/server";
import { errorResponse } from "@/lib/api-utils";
import { requireAltaveuApi } from "@/lib/altaveu/acces";
import { plensAmbVotacions, votacionsDePle } from "@/lib/altaveu/grafics/votacions";

export const dynamic = "force-dynamic";

/**
 * GET /api/altaveu/votacions — (E2) plens recents amb votacions a l'anàlisi.
 * GET /api/altaveu/votacions?pleId= — les votacions d'un ple amb els colors dels grups.
 */
export async function GET(req: NextRequest) {
  const r = await requireAltaveuApi("VIEW");
  if (!r.ok) return r.response;
  const pleId = req.nextUrl.searchParams.get("pleId");
  if (!pleId) return NextResponse.json({ plens: await plensAmbVotacions(r.ctx) });
  const v = await votacionsDePle(r.ctx, pleId);
  if (!v) return errorResponse("Ple no trobat", "NOT_FOUND", 404);
  return NextResponse.json({ votacions: v });
}
