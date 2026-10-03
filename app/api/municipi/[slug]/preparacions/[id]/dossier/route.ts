import { NextRequest, NextResponse } from "next/server";
import { errorResponse } from "@/lib/api-utils";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { construirDossier } from "@/lib/municipi-preparacio-server";
import { accesCorpusSessio } from "@/lib/municipi-preparacio-access";

/** El dossier complet que rep la IA (per transparència i per exportar-lo). */
export async function GET(_req: NextRequest, { params }: { params: { slug: string; id: string } }) {
  const perm = await requireMunicipiApi(params.slug, "preparacio", "VIEW");
  if (!perm.ok) return perm.response;
  const d = await construirDossier(perm.access.espai.id, params.id, await accesCorpusSessio(perm.session));
  if (!d) return errorResponse("No trobat", "NOT_FOUND", 404);
  return NextResponse.json(d, { headers: { "Cache-Control": "private, no-store" } });
}
