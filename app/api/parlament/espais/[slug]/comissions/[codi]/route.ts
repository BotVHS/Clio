import { NextRequest, NextResponse } from "next/server";
import { errorResponse } from "@/lib/api-utils";
import { denegaForaAmbit, requireParlamentApi } from "@/lib/parlament-espai-access";
import { carregaOrgan } from "@/lib/parlament-sessions-server";

type Params = { params: { slug: string; codi: string } };

/** GET /api/parlament/espais/[slug]/comissions/[codi] — fitxa d'un òrgan: composició i sessions. */
export async function GET(req: NextRequest, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, "comissions.veure");
  if (!perm.ok) return perm.response;
  if (!/^\d{1,6}$/.test(params.codi)) return errorResponse("Òrgan no trobat", "NOT_FOUND", 404);
  const fora = await denegaForaAmbit(perm, "comissions.veure", { organ: params.codi });
  if (fora) return fora;
  const dades = await carregaOrgan(perm.access.espai, params.codi, { legislatura: req.nextUrl.searchParams.get("legislatura") });
  if (!dades) return errorResponse("Òrgan no trobat", "NOT_FOUND", 404);
  return NextResponse.json(dades);
}
