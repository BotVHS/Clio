import { NextRequest, NextResponse } from "next/server";
import { requireProjecte } from "@/lib/altaveu/acces";
import { candidatsProjecte } from "@/lib/altaveu/colaboracio/servidor";

type Params = { params: { id: string } };

export const dynamic = "force-dynamic";

/**
 * GET /api/altaveu/projectes/[id]/comentaris/mencions?q=[&aprovadors=1] —
 * autocompletat de mencions (i de revisors, G2): NOMÉS usuaris que poden veure
 * el projecte, recalculant-ne l'accés (àmbit municipal inclòs). Cap usuari d'un
 * altre municipi ni de fora del projecte.
 */
export async function GET(req: NextRequest, { params }: Params) {
  const r = await requireProjecte(params.id, "VIEW");
  if (!r.ok) return r.response;
  const q = (req.nextUrl.searchParams.get("q") ?? "").slice(0, 60);
  const nomesAprovadors = req.nextUrl.searchParams.get("aprovadors") === "1";
  const usuaris = await candidatsProjecte(r.projecte, q, { nomesAprovadors, excloure: [r.ctx.userId] });
  return NextResponse.json({ usuaris });
}
