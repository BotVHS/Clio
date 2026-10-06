import { NextRequest, NextResponse } from "next/server";
import { errorResponse } from "@/lib/api-utils";
import { potSobreOrgan, requireParlamentApi } from "@/lib/parlament-espai-access";
import { carregaPleVisor } from "@/lib/parlament-ple-visor-server";

type Params = { params: { slug: string; id: string } };

/**
 * GET /api/parlament/espais/[slug]/sessions/[id]/visor — dades del visor de la
 * sessió (PleVisorDTO, lib/parlament-ple-visor-contracte.ts): fonts de vídeo del
 * Canal Parlament, punts de l'ordre del dia amb minut, intervencions amb orador
 * (diputat, foto i grup) i transcripció per torns alineada. Ple: permís «plens»;
 * la resta d'òrgans: «comissions».
 *
 * Per defecte, els segments surten de la transcripció pròpia (WhisperX / Qwen)
 * quan n'hi ha; amb ?oficial=1, de la del Parlament (Canal + DSPC), «aparcada».
 */
export async function GET(req: NextRequest, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, ["plens.veure", "comissions.veure"]);
  if (!perm.ok) return perm.response;
  if (!/^[a-z0-9]{10,40}$/i.test(params.id)) return errorResponse("Sessió no trobada", "NOT_FOUND", 404);
  const oficial = req.nextUrl.searchParams.get("oficial") === "1";
  const dades = await carregaPleVisor(perm.access.espai, params.id, { oficial });
  if (!dades) return errorResponse("Sessió no trobada", "NOT_FOUND", 404);
  if (!potSobreOrgan(perm.access, [dades.sessio.organCodi === "46" ? "plens.veure" : "comissions.veure"], [dades.sessio.organCodi])) return errorResponse("Sense permís", "FORBIDDEN", 403);
  return NextResponse.json(dades);
}
