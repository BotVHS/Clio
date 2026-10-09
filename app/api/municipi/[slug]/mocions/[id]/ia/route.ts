import { NextRequest, NextResponse } from "next/server";
import { errorResponse } from "@/lib/api-utils";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { auditMunicipi } from "@/lib/municipi-audit";
import { MocioError, iniciarIA } from "@/lib/municipi-mocions-server";
import { accesMocioSessio } from "@/lib/municipi-mocions-access";
import { zOperacioIA } from "@/lib/municipi-mocions-schemas";

/** Llança una operació d'IA en segon pla (el client fa polling del detall). */
export async function POST(req: NextRequest, { params }: { params: { slug: string; id: string } }) {
  const perm = await requireMunicipiApi(params.slug, "preparacio", "EDIT");
  if (!perm.ok) return perm.response;
  const parsed = zOperacioIA.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Operació no vàlida", "VALIDATION_ERROR", 400);
  try {
    const estat = await iniciarIA(perm.access.espai.id, params.id, perm.session.user.id, parsed.data.operacio, parsed.data, await accesMocioSessio(perm.session, perm.access));
    await auditMunicipi(perm, req, { action: "MUNICIPI_MOCIO_IA", resource: "MunicipiMocio", resourceId: params.id, details: { operacio: parsed.data.operacio } });
    return NextResponse.json({ estat }, { status: 202 });
  } catch (e) {
    if (e instanceof MocioError) {
      await auditMunicipi(perm, req, { action: "MUNICIPI_MOCIO_IA", resource: "MunicipiMocio", resourceId: params.id, details: { operacio: parsed.data.operacio, motiu: e.message.slice(0, 120) }, outcome: "FAILURE" });
      return errorResponse(e.message, "VALIDATION_ERROR", 400);
    }
    throw e;
  }
}
