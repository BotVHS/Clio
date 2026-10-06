import { NextRequest, NextResponse } from "next/server";
import { requireParlamentApi } from "@/lib/parlament-espai-access";
import { llegeixFiltresRadar } from "@/lib/parlament-iniciatives-core";
import { llistaRadar } from "@/lib/parlament-iniciatives-server";

type Params = { params: { slug: string } };

/**
 * GET /api/parlament/espais/[slug]/iniciatives — radar d'iniciatives de la
 * legislatura de l'espai amb filtres (q, tipologia, categoria, grup, estat,
 * organ, propies, seguides, ordre, pagina, mida), recomptes i facetes.
 */
export async function GET(req: NextRequest, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, "iniciatives", "VIEW");
  if (!perm.ok) return perm.response;
  const filtres = llegeixFiltresRadar(req.nextUrl.searchParams);
  return NextResponse.json(await llistaRadar(perm.access.espai, filtres));
}
