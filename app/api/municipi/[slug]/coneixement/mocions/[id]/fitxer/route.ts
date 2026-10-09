import { NextRequest } from "next/server";
import { errorResponse } from "@/lib/api-utils";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { auditMunicipi } from "@/lib/municipi-audit";
import { fitxerMocioArxiu } from "@/lib/municipi-coneixement-server";
import { respostaFitxer } from "@/lib/municipi-mocions-access";

export const runtime = "nodejs";

/** Descarrega el fitxer original (Content-Disposition a respostaFitxer). */
export async function GET(req: NextRequest, { params }: { params: { slug: string; id: string } }) {
  const perm = await requireMunicipiApi(params.slug, "coneixement", "VIEW");
  if (!perm.ok) return perm.response;
  const f = await fitxerMocioArxiu(perm.access.espai.id, params.id).catch(() => null);
  if (!f) return errorResponse("No trobat", "NOT_FOUND", 404);
  await auditMunicipi(perm, req, {
    action: "MUNICIPI_CONEIXEMENT_MOCIO_DOWNLOAD", resource: "MunicipiMocioArxiu", resourceId: params.id,
    details: { mida: f.buffer.length, mimeType: f.mimeType },
  });
  return respostaFitxer(req, f);
}
