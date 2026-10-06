import { NextRequest, NextResponse } from "next/server";
import { ambitParlament, requireParlamentApi } from "@/lib/parlament-espai-access";
import { whereIniciativesAmbit } from "@/lib/parlament-permisos-db";
import { llegeixFiltresRadar } from "@/lib/parlament-iniciatives-core";
import { llistaRadar } from "@/lib/parlament-iniciatives-server";

type Params = { params: { slug: string } };

/**
 * GET /api/parlament/espais/[slug]/iniciatives — radar d'iniciatives de la
 * legislatura de l'espai amb filtres (q, tipologia, categoria, grup, estat,
 * organ, propies, seguides, ordre, pagina, mida), recomptes i facetes.
 */
export async function GET(req: NextRequest, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, "iniciatives.veure");
  if (!perm.ok) return perm.response;
  const filtres = llegeixFiltresRadar(req.nextUrl.searchParams);
  // Àmbit del membre (òrgans/tipologies): només les iniciatives que hi entren
  const restriccio = await whereIniciativesAmbit(perm.access.espai.id, ambitParlament(perm.access, "iniciatives.veure"));
  return NextResponse.json(await llistaRadar(perm.access.espai, filtres, { restriccio }));
}
