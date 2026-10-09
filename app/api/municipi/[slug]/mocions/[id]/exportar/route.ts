import { NextRequest } from "next/server";
import { errorResponse } from "@/lib/api-utils";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { auditMunicipi } from "@/lib/municipi-audit";
import { exportarMocio } from "@/lib/municipi-mocions-server";
import { respostaFitxer } from "@/lib/municipi-mocions-access";

export const runtime = "nodejs";

/** Exporta la moció en DOCX o Markdown (Content-Disposition a respostaFitxer). */
export async function GET(req: NextRequest, { params }: { params: { slug: string; id: string } }) {
  const perm = await requireMunicipiApi(params.slug, "preparacio", "VIEW");
  if (!perm.ok) return perm.response;
  const format = req.nextUrl.searchParams.get("format") === "md" ? "md" : "docx";
  const f = await exportarMocio(perm.access.espai.id, params.id, format);
  if (!f) return errorResponse("No trobat", "NOT_FOUND", 404);
  await auditMunicipi(perm, req, { action: "MUNICIPI_MOCIO_EXPORT", resource: "MunicipiMocio", resourceId: params.id, details: { format } });
  return respostaFitxer(req, f);
}
