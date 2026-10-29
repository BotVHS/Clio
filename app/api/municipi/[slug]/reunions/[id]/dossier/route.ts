import { NextRequest, NextResponse } from "next/server";
import { errorResponse } from "@/lib/api-utils";
import { auditMunicipi } from "@/lib/municipi-audit";
import { NO_STORE, requireReunioApi } from "@/lib/municipi-reunions-access";
import { accesCorpusSessio } from "@/lib/municipi-preparacio-access";
import { accesDossierDe, construirDossierReunio } from "@/lib/municipi-reunions-dossier";

type Params = { params: { slug: string; id: string } };

/** Dossier en JSON (per fer l'informe amb una IA externa). */
export async function GET(req: NextRequest, { params }: Params) {
  const r = await requireReunioApi(params.slug, params.id, "EDIT");
  if (!r.ok) return r.response;
  const tipus = req.nextUrl.searchParams.get("tipus") === "CONCLUSIONS" ? "CONCLUSIONS" : "PREVIA";
  const d = await construirDossierReunio(r.access.espai.id, params.id, tipus, accesDossierDe(r.access, r.session.user.id, await accesCorpusSessio(r.session)));
  if (!d) return errorResponse("Reunió no trobada", "NOT_FOUND", 404);
  await auditMunicipi(r, req, { action: "MUNICIPI_REUNIO_DOSSIER_VIEW", resource: "MunicipiReunio", resourceId: params.id, details: { reunioId: params.id, tipus, origen: "APP" } });
  return NextResponse.json(d, { headers: { ...NO_STORE, "Content-Disposition": `attachment; filename="dossier-reunio-${tipus.toLowerCase()}.json"` } });
}
