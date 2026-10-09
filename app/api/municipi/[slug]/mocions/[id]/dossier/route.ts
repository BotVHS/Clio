import { NextRequest, NextResponse } from "next/server";
import { errorResponse } from "@/lib/api-utils";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { auditMunicipi } from "@/lib/municipi-audit";
import { construirDossierMocio } from "@/lib/municipi-mocions-server";
import { NO_STORE, accesMocioSessio } from "@/lib/municipi-mocions-access";

/** El dossier que rep la IA (transparència). */
export async function GET(req: NextRequest, { params }: { params: { slug: string; id: string } }) {
  const perm = await requireMunicipiApi(params.slug, "preparacio", "VIEW");
  if (!perm.ok) return perm.response;
  const d = await construirDossierMocio(perm.access.espai.id, params.id, await accesMocioSessio(perm.session, perm.access));
  if (!d) return errorResponse("No trobat", "NOT_FOUND", 404);
  await auditMunicipi(perm, req, { action: "MUNICIPI_MOCIO_DOSSIER_VIEW", resource: "MunicipiMocio", resourceId: params.id });
  return NextResponse.json(d, { headers: NO_STORE });
}
