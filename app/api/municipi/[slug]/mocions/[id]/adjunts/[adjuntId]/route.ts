import { NextRequest, NextResponse } from "next/server";
import { errorResponse } from "@/lib/api-utils";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { auditMunicipi } from "@/lib/municipi-audit";
import { esborrarAdjunt, fitxerAdjunt } from "@/lib/municipi-mocions-server";
import { respostaFitxer } from "@/lib/municipi-mocions-access";

export const runtime = "nodejs";

type Params = { params: { slug: string; id: string; adjuntId: string } };

/** Descarrega el fitxer original de l'adjunt (Content-Disposition a respostaFitxer). */
export async function GET(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "preparacio", "VIEW");
  if (!perm.ok) return perm.response;
  const f = await fitxerAdjunt(perm.access.espai.id, params.id, params.adjuntId).catch(() => null);
  if (!f) return errorResponse("No trobat", "NOT_FOUND", 404);
  await auditMunicipi(perm, req, {
    action: "MUNICIPI_MOCIO_ADJUNT_DOWNLOAD", resource: "MunicipiMocioAdjunt", resourceId: params.adjuntId,
    details: { mocioId: params.id, mida: f.buffer.length, mimeType: f.mimeType },
  });
  return respostaFitxer(req, f);
}

export async function DELETE(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "preparacio", "EDIT");
  if (!perm.ok) return perm.response;
  if (!(await esborrarAdjunt(perm.access.espai.id, params.id, params.adjuntId))) return errorResponse("No trobat", "NOT_FOUND", 404);
  await auditMunicipi(perm, req, { action: "MUNICIPI_MOCIO_ADJUNT_DELETE", resource: "MunicipiMocioAdjunt", resourceId: params.adjuntId, details: { mocioId: params.id } });
  return NextResponse.json({ ok: true });
}
