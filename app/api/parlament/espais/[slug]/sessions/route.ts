import { NextRequest, NextResponse } from "next/server";
import { denegaForaAmbit, potSobreOrgan, requireParlamentApi } from "@/lib/parlament-espai-access";
import { carregaSessions } from "@/lib/parlament-sessions-server";

type Params = { params: { slug: string } };

/**
 * GET /api/parlament/espais/[slug]/sessions?ambit=ple|comissions[&organ=474][&estat=CELEBRADA][&pagina=1][&nostres=1] —
 * sessions del Ple (permís «plens») o de les comissions (permís «comissions»).
 */
export async function GET(req: NextRequest, { params }: Params) {
  const sp = req.nextUrl.searchParams;
  const ambit = sp.get("ambit") === "ple" ? "ple" : "comissions";
  const perm = await requireParlamentApi(params.slug, ambit === "ple" ? "plens.veure" : "comissions.veure");
  if (!perm.ok) return perm.response;
  const pagina = parseInt(sp.get("pagina") ?? "1", 10);
  const organ = sp.get("organ");
  if (ambit === "comissions" && organ) {
    const fora = await denegaForaAmbit(perm, "comissions.veure", { organ });
    if (fora) return fora;
  }
  // Àmbit: només les sessions dels òrgans permesos (filtrat a la consulta, abans de paginar)
  const accio = ambit === "ple" ? "plens.veure" : "comissions.veure";
  const dades = await carregaSessions(perm.access.espai, {
    ambit,
    organCodi: organ && /^\d{1,6}$/.test(organ) ? organ : null,
    estat: sp.get("estat"),
    pagina: Number.isFinite(pagina) ? pagina : 1,
    nostres: sp.get("nostres") === "1",
    legislatura: sp.get("legislatura"),
    permetOrgan: (codi, sigla) => potSobreOrgan(perm.access, [accio], [codi, sigla]),
  });
  return NextResponse.json(dades);
}
