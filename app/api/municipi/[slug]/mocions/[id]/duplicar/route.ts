import { NextRequest, NextResponse } from "next/server";
import { errorResponse } from "@/lib/api-utils";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { auditMunicipi } from "@/lib/municipi-audit";
import { accesCorpusSessio } from "@/lib/municipi-preparacio-access";
import { duplicarMocio, obtenirMocio } from "@/lib/municipi-mocions-server";

export async function POST(req: NextRequest, { params }: { params: { slug: string; id: string } }) {
  const perm = await requireMunicipiApi(params.slug, "preparacio", "EDIT");
  if (!perm.ok) return perm.response;
  const espaiId = perm.access.espai.id;
  const nova = await duplicarMocio(espaiId, params.id, perm.session.user.id);
  if (!nova) return errorResponse("No trobat", "NOT_FOUND", 404);
  await auditMunicipi(perm, req, { action: "MUNICIPI_MOCIO_DUPLICATE", resource: "MunicipiMocio", resourceId: nova, details: { origenId: params.id } });
  const acces = await accesCorpusSessio(perm.session);
  return NextResponse.json(await obtenirMocio(espaiId, nova, { potCorpus: acces.intervencions || acces.coneixement }), { status: 201 });
}
