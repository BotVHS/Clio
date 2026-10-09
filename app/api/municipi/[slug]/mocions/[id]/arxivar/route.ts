import { NextRequest, NextResponse } from "next/server";
import { errorResponse } from "@/lib/api-utils";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { auditMunicipi } from "@/lib/municipi-audit";
import { MocioError, arxivarMocio } from "@/lib/municipi-mocions-server";

/** Copia la moció (amb el resultat) a l'arxiu de la Base de Coneixement. Cal també permís d'edició de la Base de Coneixement. */
export async function POST(req: NextRequest, { params }: { params: { slug: string; id: string } }) {
  const perm = await requireMunicipiApi(params.slug, "preparacio", "EDIT");
  if (!perm.ok) return perm.response;
  const coneixement = await requireMunicipiApi(params.slug, "coneixement", "EDIT");
  if (!coneixement.ok) return coneixement.response;
  try {
    const r = await arxivarMocio(perm.access.espai.id, params.id, perm.session.user.id, "APP");
    await auditMunicipi(perm, req, { action: "MUNICIPI_MOCIO_ARCHIVE", resource: "MunicipiMocio", resourceId: params.id, details: { mocioArxiuId: r.mocioArxiuId, nova: r.nova } });
    return NextResponse.json(r);
  } catch (e) {
    if (e instanceof MocioError) return errorResponse(e.message, "VALIDATION_ERROR", 400);
    throw e;
  }
}
