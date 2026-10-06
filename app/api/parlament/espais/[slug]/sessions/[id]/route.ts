import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/api-utils";
import { potSobreOrgan, requireParlamentApi } from "@/lib/parlament-espai-access";
import { carregaSessio } from "@/lib/parlament-sessions-server";

type Params = { params: { slug: string; id: string } };

/**
 * GET /api/parlament/espais/[slug]/sessions/[id] — detall d'una sessió: ordre
 * del dia, acords i resultats, DSPC i transcripcions, vídeos amb intervencions
 * i intervencions del Govern. Ple: permís «plens»; la resta d'òrgans: «comissions»
 * (o «agenda» per a les sessions convocades).
 */
export async function GET(_req: Request, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, ["plens.veure", "comissions.veure", "agenda.veure"]);
  if (!perm.ok) return perm.response;
  if (!/^[a-z0-9]{10,40}$/i.test(params.id)) return errorResponse("Sessió no trobada", "NOT_FOUND", 404);
  const dades = await carregaSessio(perm.access.espai, params.id);
  if (!dades) return errorResponse("Sessió no trobada", "NOT_FOUND", 404);
  const accio = dades.sessio.organCodi === "46" ? "plens.veure" : "comissions.veure";
  const organ = [dades.sessio.organCodi, dades.sessio.organSigla];
  if (!potSobreOrgan(perm.access, [accio], organ) && !(dades.sessio.estat === "CONVOCADA" && potSobreOrgan(perm.access, ["agenda.veure"], organ))) {
    return errorResponse("Sense permís", "FORBIDDEN", 403);
  }
  return NextResponse.json(dades);
}
