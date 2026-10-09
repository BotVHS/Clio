import { NextRequest, NextResponse } from "next/server";
import { errorResponse } from "@/lib/api-utils";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { auditMunicipi } from "@/lib/municipi-audit";
import { accesCorpusSessio } from "@/lib/municipi-preparacio-access";
import { obtenirMocio, restaurarVersio } from "@/lib/municipi-mocions-server";

export async function POST(req: NextRequest, { params }: { params: { slug: string; id: string; versioId: string } }) {
  const perm = await requireMunicipiApi(params.slug, "preparacio", "EDIT");
  if (!perm.ok) return perm.response;
  const espaiId = perm.access.espai.id;
  if (!(await restaurarVersio(espaiId, params.id, params.versioId, perm.session.user.id))) return errorResponse("No trobat", "NOT_FOUND", 404);
  await auditMunicipi(perm, req, { action: "MUNICIPI_MOCIO_RESTORE", resource: "MunicipiMocio", resourceId: params.id, details: { versioId: params.versioId } });
  const acces = await accesCorpusSessio(perm.session);
  return NextResponse.json(await obtenirMocio(espaiId, params.id, { potCorpus: acces.intervencions || acces.coneixement }));
}
