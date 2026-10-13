/**
 * GET /api/dia-d/eleccions/[id]/resultats — recompte propi vs provisional/oficial per
 * circumscripció, diferències en punts, simulació D'Hondt (regidor en joc i marges) i projecció
 * de la mostra. ?municipiIne= filtra. Permís diad.actes VIEW. Ús intern (N-05, N-07).
 */
import { NextRequest } from "next/server";
import { checkPermission } from "@/lib/api-permissions";
import { getOrSetCache } from "@/lib/cache";
import { carregaEleccio, json, noTrobat } from "@/lib/diad";
import { construeixResultats } from "@/lib/diad-resultats";
import type { ResultatsResposta } from "@/lib/diad-contracte";

export const dynamic = "force-dynamic";
type Params = { params: { id: string } };

export async function GET(req: NextRequest, { params }: Params) {
  const perm = await checkPermission("diad.actes", "VIEW");
  if (!perm.ok) return perm.response;
  const e = await carregaEleccio(params.id);
  if (!e) return noTrobat("Elecció");
  const ine = req.nextUrl.searchParams.get("municipiIne");
  const dades = await getOrSetCache<ResultatsResposta>(`diad:resultats:${e.id}:${ine ?? "-"}`, 5, () => construeixResultats(e, { municipiIne: ine }));
  return json<ResultatsResposta>(dades);
}
