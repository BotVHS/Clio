import { NextRequest, NextResponse } from "next/server";
import { potSobreOrgan, requireParlamentApi } from "@/lib/parlament-espai-access";
import { carregaAgenda } from "@/lib/parlament-sessions-server";

type Params = { params: { slug: string } };

/**
 * GET /api/parlament/espais/[slug]/agenda?desde=2026-10-05&dies=14&nostres=1 —
 * sessions (convocades, celebrades i suspeses) dels òrgans en el rang, amb els
 * primers punts de l'ordre del dia. `nostres=1`: només òrgans on hi ha diputats propis.
 */
export async function GET(req: NextRequest, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, ["agenda.veure", "plens.veure", "comissions.veure"]);
  if (!perm.ok) return perm.response;
  const sp = req.nextUrl.searchParams;
  const dies = parseInt(sp.get("dies") ?? "", 10);
  const dades = await carregaAgenda(perm.access.espai, {
    desde: sp.get("desde"),
    dies: Number.isFinite(dies) ? dies : undefined,
    nostres: sp.get("nostres") === "1",
    legislatura: sp.get("legislatura"),
  });
  // Àmbit: només les sessions dels òrgans permesos (Ple: plens; resta: comissions; o l'agenda)
  return NextResponse.json({
    ...dades,
    sessions: dades.sessions.filter((s) =>
      potSobreOrgan(perm.access, [s.organCodi === "46" ? "plens.veure" : "comissions.veure", "agenda.veure"], [s.organCodi, s.organSigla])
    ),
  });
}
