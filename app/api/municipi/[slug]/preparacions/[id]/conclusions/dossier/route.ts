import { NextRequest, NextResponse } from "next/server";
import { errorResponse } from "@/lib/api-utils";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { auditMunicipi } from "@/lib/municipi-audit";
import { construirDossierConclusions } from "@/lib/municipi-conclusions-server";

/** El dossier de conclusions que rep la IA (per transparència i per exportar-lo). */
export async function GET(req: NextRequest, { params }: { params: { slug: string; id: string } }) {
  const perm = await requireMunicipiApi(params.slug, "preparacio", "VIEW");
  if (!perm.ok) return perm.response;
  const d = await construirDossierConclusions(perm.access.espai.id, params.id);
  if (!d) return errorResponse("No trobat", "NOT_FOUND", 404);
  await auditMunicipi(perm, req, {
    action: "MUNICIPI_PREPARACIO_CONCLUSIONS_DOSSIER_VIEW", resource: "MunicipiPreparacio", resourceId: params.id,
    details: { pleId: d.ple?.id ?? null, documents: d.documents.length },
  });
  return NextResponse.json(d, { headers: { "Cache-Control": "private, no-store" } });
}
