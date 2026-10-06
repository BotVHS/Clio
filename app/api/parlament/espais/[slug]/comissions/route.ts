import { NextRequest, NextResponse } from "next/server";
import { potSobreOrgan, requireParlamentApi } from "@/lib/parlament-espai-access";
import { carregaComissions } from "@/lib/parlament-sessions-server";

type Params = { params: { slug: string } };

/** GET /api/parlament/espais/[slug]/comissions — comissions i òrgans amb composició, membres propis i sessions. */
export async function GET(req: NextRequest, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, ["comissions.veure", "agenda.veure"]);
  if (!perm.ok) return perm.response;
  const dades = await carregaComissions(perm.access.espai, { legislatura: req.nextUrl.searchParams.get("legislatura") });
  // Àmbit: només els òrgans permesos
  return NextResponse.json({ ...dades, organs: dades.organs.filter((o) => potSobreOrgan(perm.access, ["comissions.veure", "agenda.veure"], [o.codi, o.sigla])) });
}
